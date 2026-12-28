import Tpdb from '@server/api/tpdb';
import { MediaRequestStatus, MediaType } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import { MediaRequest } from '@server/entity/MediaRequest';
import { findScene, whisparrV3 } from '@server/lib/requestProgress';
import { getSettings } from '@server/lib/settings';
import { resolveStashId } from '@server/lib/whisparrV3';
import logger from '@server/logger';

export const NOT_ON_STASHDB = 'Niet gevonden op StashDB';

// Daily: search again for approved scenes without a file, and resend failed
// ones that StashDB knows by now. A request that would fail again is left
// alone, so nobody gets the same failure notification every day.
export const retryRequests = async (): Promise<void> => {
  const whisparr = whisparrV3();
  if (!whisparr) return;

  const repository = getRepository(MediaRequest);
  const requests = (
    await repository.find({
      relations: { media: true, requestedBy: true, modifiedBy: true },
    })
  ).filter((r) => r.media.mediaType === MediaType.SCENE);

  // An approved request pointing at a scene Whisparr does not have would wait
  // forever: fail it, so the loop below (or the user) can send it again.
  const scenes = await whisparr.getScenes();
  const known = new Set(scenes.map((s) => s.id));
  for (const request of requests) {
    const movieId = request.media.externalServiceId;
    if (
      request.status === MediaRequestStatus.APPROVED &&
      movieId &&
      !known.has(movieId) &&
      // confirmed per id: a short or empty list must not fail everything
      (await findScene(whisparr, movieId)) === null
    ) {
      request.status = MediaRequestStatus.FAILED;
      request.failureReason = NOT_ON_STASHDB;
      request.sentToServiceAt = null;
      await repository.save(request);
    }
  }

  if (getSettings().whisparr.searchOnRequest) {
    const approved = new Set(
      requests
        .filter((r) => r.status === MediaRequestStatus.APPROVED)
        .map((r) => r.media.externalServiceId)
    );
    const queued = new Set(
      (await whisparr.getQueue()).map(
        (item) => (item as { movieId?: number }).movieId
      )
    );
    const missing = scenes
      .filter(
        (s) =>
          s.id &&
          approved.has(s.id) &&
          s.monitored &&
          !s.hasFile &&
          !queued.has(s.id)
      )
      .map((s) => s.id as number);
    if (missing.length) await whisparr.searchScenes(missing);
    logger.info(`Searching again for ${missing.length} requested scenes`, {
      label: 'Request Retry',
    });
  }

  for (const request of requests) {
    if (
      request.status !== MediaRequestStatus.FAILED ||
      request.failureReason !== NOT_ON_STASHDB ||
      !request.media.tpdbId
    ) {
      continue;
    }
    try {
      const scene = await new Tpdb().getScene({
        sceneId: request.media.tpdbId,
      });
      if (await resolveStashId(scene)) {
        request.status = MediaRequestStatus.APPROVED;
        await repository.save(request);
      }
    } catch (e) {
      logger.warn('Could not retry a failed request', {
        label: 'Request Retry',
        requestId: request.id,
        errorMessage: e.message,
      });
    }
    // gentle on ThePornDB and StashDB
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
};
