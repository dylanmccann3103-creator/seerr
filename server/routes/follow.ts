import type { FollowKind } from '@server/api/servarr/whisparr-v3';
import WhisparrV3API from '@server/api/servarr/whisparr-v3';
import { MediaRequestStatus } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import { MediaRequest } from '@server/entity/MediaRequest';
import {
  BYTES_PER_SCENE,
  exactMatch,
  oldSceneIds,
  scenesOf,
} from '@server/lib/follow';
import { Permission } from '@server/lib/permissions';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import { isAuthenticated } from '@server/middleware/auth';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';

const followRoutes = Router();
// Following can start hundreds of downloads: admins and request managers only.
followRoutes.use(isAuthenticated(Permission.MANAGE_REQUESTS));

// Performers/studios Whisparr is still adding scenes for.
const syncing = new Set<string>();

const api = () => {
  const { whisparr } = getSettings();
  if (!whisparr.enabled || whisparr.apiVersion !== 'v3') {
    throw new Error('Following needs Whisparr with API version v3');
  }
  return new WhisparrV3API({
    apiKey: whisparr.apiKey,
    url: WhisparrV3API.buildUrl(whisparr, '/api/v3'),
  });
};

const requestedSceneIds = async (): Promise<Set<number>> => {
  const requests = await getRepository(MediaRequest).find({
    relations: { media: true },
  });
  return new Set(
    requests
      .filter((r) => r.status !== MediaRequestStatus.DECLINED)
      .map((r) => r.media.externalServiceId)
      .filter((id): id is number => !!id)
  );
};

const state = async (kind: FollowKind, foreignId: string) => {
  const whisparr = api();
  const item = await whisparr.getFollowable(kind, foreignId);
  const scenes = scenesOf(await whisparr.getScenes(), kind, foreignId);
  const { activeDirectory } = getSettings().whisparr;
  const free = await whisparr.getFreeSpace(activeDirectory);
  return {
    foreignId,
    following: !!item?.monitored,
    syncing: syncing.has(foreignId),
    total: scenes.length,
    downloaded: scenes.filter((s) => s.hasFile).length,
    wanted: scenes.filter((s) => s.monitored && !s.hasFile).length,
    bytesPerScene: BYTES_PER_SCENE,
    freeBytes: free,
  };
};

const fail =
  (req: Request, next: NextFunction) =>
  (e: Error): void => {
    logger.error('Follow request failed', {
      label: 'Follow',
      errorMessage: e.message,
      path: req.path,
    });
    next({ status: 500, message: e.message });
  };

const kindOf = (req: Request): FollowKind =>
  req.params.kind === 'studio' ? 'studio' : 'performer';

// Who on StashDB is this? `match` is set when there is no doubt.
followRoutes.get('/:kind', (req: Request, res: Response, next) => {
  const kind = kindOf(req);
  const name = String(req.query.name);
  api()
    .lookupFollowable(kind, name)
    .then(async (found) => {
      const match = exactMatch(found, {
        name,
        tpdbId: req.query.tpdbId ? String(req.query.tpdbId) : undefined,
      });
      res.status(200).json({
        match: match ? await state(kind, match.foreignId) : null,
        candidates: found.slice(0, 8).map((c) => ({
          foreignId: c.foreignId,
          name: c.fullName ?? c.title,
          detail: c.disambiguation ?? c.network,
          image: c.images?.[0]?.remoteUrl,
        })),
      });
    })
    .catch(fail(req, next));
});

followRoutes.get('/:kind/:foreignId', (req, res, next) => {
  state(kindOf(req), req.params.foreignId)
    .then((s) => res.status(200).json(s))
    .catch(fail(req, next));
});

followRoutes.post('/:kind/:foreignId', async (req, res, next) => {
  const kind = kindOf(req);
  const { foreignId } = req.params;
  const all = req.body.mode === 'all';

  try {
    if (syncing.has(foreignId)) {
      return res.status(202).json(await state(kind, foreignId));
    }
    syncing.add(foreignId);

    const whisparr = api();
    const settings = getSettings().whisparr;
    const existing = await whisparr.getFollowable(kind, foreignId);
    const item =
      existing ??
      (await whisparr.lookupFollowable(kind, `stash:${foreignId}`))[0];
    if (!item) {
      syncing.delete(foreignId);
      return next({ status: 404, message: 'Not found on StashDB.' });
    }
    const id = await whisparr.saveFollowable(kind, {
      ...item,
      id: existing?.id,
      monitored: true,
      searchOnAdd: false,
      qualityProfileId: existing?.qualityProfileId || settings.activeProfileId,
      rootFolderPath: existing?.rootFolderPath || settings.activeDirectory,
    });

    // ponytail: in-process; a restart mid-sync leaves old scenes monitored
    // (not searched). Pressing the button again repairs it.
    const finish = async () => {
      await whisparr.syncFollowable(kind, id);
      const scenes = scenesOf(await whisparr.getScenes(), kind, foreignId);
      if (all) {
        const missing = scenes.filter((s) => !s.hasFile && s.id);
        const ids = missing.map((s) => s.id as number);
        const free = await whisparr.getFreeSpace(settings.activeDirectory);
        if (free !== undefined && ids.length * BYTES_PER_SCENE > free) {
          throw new Error(`Not enough disk space for ${ids.length} scenes`);
        }
        if (ids.length) {
          await whisparr.setScenesMonitored(ids, true);
          await whisparr.searchScenes(ids);
        }
      } else {
        const ids = oldSceneIds(
          scenes,
          await requestedSceneIds(),
          new Date().toISOString().slice(0, 10)
        );
        if (ids.length) await whisparr.setScenesMonitored(ids, false);
      }
    };
    finish()
      .catch((e) =>
        logger.error('Following did not complete', {
          label: 'Follow',
          errorMessage: e.message,
          foreignId,
        })
      )
      .finally(() => syncing.delete(foreignId));

    return res.status(202).json(await state(kind, foreignId));
  } catch (e) {
    syncing.delete(foreignId);
    fail(req, next)(e);
  }
});

followRoutes.delete('/:kind/:foreignId', async (req, res, next) => {
  const kind = kindOf(req);
  const { foreignId } = req.params;
  try {
    const whisparr = api();
    const item = await whisparr.getFollowable(kind, foreignId);
    if (item) {
      await whisparr.saveFollowable(kind, { ...item, monitored: false });
      const ids = oldSceneIds(
        scenesOf(await whisparr.getScenes(), kind, foreignId),
        await requestedSceneIds(),
        '9999'
      );
      if (ids.length) await whisparr.setScenesMonitored(ids, false);
    }
    return res.status(200).json(await state(kind, foreignId));
  } catch (e) {
    fail(req, next)(e);
  }
});

export default followRoutes;
