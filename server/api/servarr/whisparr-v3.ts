import logger from '@server/logger';
import ServarrBase from './base';

// Whisparr v3 drops the Sonarr-shaped site/season/episode model entirely and
// adopts Radarr's movie-style API: every StashDB scene is a single "movie"
// item, keyed by the StashDB UUID instead of a TMDB id. There is no
// site/series concept in v3 at all.
//
// UNVERIFIED against a live v3 instance: this user's v3 host
// (192.168.6.2:6969) answered the API probe with 401 (reachable, needs a key
// we don't have), so the shape below is built from Radarr's known v3
// contract rather than a live Whisparr v3 response. If your instance uses a
// different field name for the StashDB id, `foreignId` below (and the
// `stash:<id>` lookup term) is the one place to change.
export interface WhisparrV3Movie {
  id?: number;
  title: string;
  foreignId: string;
  year?: number;
  hasFile: boolean;
  monitored: boolean;
  qualityProfileId: number;
  path?: string;
  rootFolderPath?: string;
  tags: number[];
  added?: string;
  movieFile?: { id: number; path: string; relativePath?: string };
  releaseDate?: string;
  lastSearchTime?: string;
  studioForeignId?: string;
  performerForeignIds?: string[];
  images?: { coverType: string; url: string }[];
}

export interface AddSceneOptions {
  foreignId: string;
  title?: string;
  profileId: number;
  rootFolderPath: string;
  tags?: number[];
  monitored?: boolean;
  searchNow?: boolean;
}

export type FollowKind = 'performer' | 'studio';

// A performer or studio; `monitored` is what makes Whisparr add their scenes.
export interface WhisparrV3Followable {
  id?: number;
  foreignId: string;
  fullName?: string;
  title?: string;
  tpdbId?: string;
  disambiguation?: string;
  network?: string;
  monitored: boolean;
  qualityProfileId: number;
  rootFolderPath?: string;
  searchOnAdd: boolean;
  images?: { coverType: string; remoteUrl?: string }[];
}

class WhisparrV3API extends ServarrBase<{ movieId: number }> {
  constructor({ url, apiKey }: { url: string; apiKey: string }) {
    super({ url, apiKey, apiName: 'Whisparr v3', cacheName: 'whisparr' });
  }

  public async getScenes(): Promise<WhisparrV3Movie[]> {
    try {
      const response = await this.axios.get<WhisparrV3Movie[]>('/movie');
      return response.data;
    } catch (e) {
      throw new Error(`[Whisparr v3] Failed to retrieve scenes: ${e.message}`, {
        cause: e,
      });
    }
  }

  // Lookup term verified against the Radarr contract's `tmdb:<id>` pattern;
  // v3's equivalent for a StashDB-keyed scene is `stash:<id>`. Returns
  // undefined (rather than throwing) when nothing matches so callers can
  // distinguish "not found on StashDB-in-Whisparr" from a real API failure.
  public async getSceneByStashId(
    stashId: string
  ): Promise<WhisparrV3Movie | undefined> {
    try {
      const response = await this.axios.get<WhisparrV3Movie[]>(
        '/movie/lookup',
        { params: { term: `stash:${stashId}` } }
      );
      return response.data[0];
    } catch (e) {
      logger.error('Error retrieving scene by StashDB ID', {
        label: 'Whisparr v3 API',
        errorMessage: e.message,
        stashId,
      });
      throw e;
    }
  }

  public async addScene(options: AddSceneOptions): Promise<WhisparrV3Movie> {
    try {
      const lookup = await this.getSceneByStashId(options.foreignId);
      if (!lookup) {
        throw new Error('Scene not found in Whisparr v3 lookup');
      }

      if (lookup.id) {
        logger.info('Scene already exists in Whisparr v3', {
          label: 'Whisparr v3',
          movieId: lookup.id,
        });
        return lookup;
      }

      const response = await this.axios.post<WhisparrV3Movie>('/movie', {
        title: options.title ?? lookup.title,
        foreignId: options.foreignId,
        qualityProfileId: options.profileId,
        rootFolderPath: options.rootFolderPath,
        monitored: options.monitored ?? true,
        tags: options.tags ?? [],
        addOptions: {
          searchForMovie: options.searchNow ?? false,
        },
      } as Partial<WhisparrV3Movie>);

      if (!response.data.id) {
        logger.error('Failed to add scene to Whisparr v3', {
          label: 'Whisparr v3',
          options,
        });
        throw new Error('Failed to add scene to Whisparr v3');
      }

      logger.info('Whisparr v3 accepted scene', { label: 'Whisparr v3' });
      logger.debug('Whisparr v3 add details', {
        label: 'Whisparr v3',
        scene: response.data,
      });

      if (options.searchNow && response.data.id) {
        this.searchScene(response.data.id);
      }

      return response.data;
    } catch (e) {
      logger.error(
        'Something went wrong while adding a scene to Whisparr v3.',
        {
          label: 'Whisparr v3 API',
          errorMessage: e.message,
          options,
          response: e?.response?.data,
        }
      );
      throw new Error('Failed to add scene', { cause: e });
    }
  }

  public async lookupFollowable(
    kind: FollowKind,
    term: string
  ): Promise<WhisparrV3Followable[]> {
    const response = await this.axios.get<
      ({ id?: number } & Record<FollowKind, WhisparrV3Followable>)[]
    >(`/lookup/${kind}`, { params: { term } });
    return response.data.map((hit) => hit[kind]);
  }

  public async getFollowable(
    kind: FollowKind,
    foreignId: string
  ): Promise<WhisparrV3Followable | undefined> {
    const response = await this.axios.get<WhisparrV3Followable[]>(`/${kind}`, {
      params: { stashId: foreignId },
    });
    return response.data.find((f) => f.foreignId === foreignId);
  }

  public async saveFollowable(
    kind: FollowKind,
    item: WhisparrV3Followable
  ): Promise<number> {
    if (item.id) {
      await this.axios.put(`/${kind}/${item.id}`, item);
      return item.id;
    }
    const response = await this.axios.post<WhisparrV3Followable>(
      `/${kind}`,
      item
    );
    const id =
      response.data.id ?? (await this.getFollowable(kind, item.foreignId))?.id;
    if (!id) {
      throw new Error(`Whisparr v3 returned a ${kind} without an id`);
    }
    return id;
  }

  // Resolves once Whisparr has added every scene of this performer/studio.
  public async syncFollowable(kind: FollowKind, id: number): Promise<void> {
    const response = await this.axios.post<{ id: number }>('/command', {
      name: kind === 'performer' ? 'RefreshPerformers' : 'RefreshStudios',
      [`${kind}Ids`]: [id],
    });
    for (let attempt = 0; attempt < 720; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const { data } = await this.axios.get<{ status: string }>(
        `/command/${response.data.id}`
      );
      if (data.status === 'completed') return;
      if (data.status === 'failed' || data.status === 'aborted') break;
    }
    throw new Error(`Whisparr v3 did not finish syncing the ${kind}`);
  }

  public async setScenesMonitored(
    movieIds: number[],
    monitored: boolean
  ): Promise<void> {
    await this.axios.put('/movie/editor', { movieIds, monitored });
  }

  public async searchScenes(movieIds: number[]): Promise<void> {
    await this.runCommand('MoviesSearch', { movieIds });
  }

  public async getFreeSpace(path: string): Promise<number | undefined> {
    const response =
      await this.axios.get<{ path: string; freeSpace?: number }[]>(
        '/rootfolder'
      );
    return response.data.find((f) => f.path === path)?.freeSpace;
  }

  public async getSceneById(movieId: number): Promise<WhisparrV3Movie> {
    // errors keep their response, so a caller can tell 404 from an outage
    const response = await this.axios.get<WhisparrV3Movie>(`/movie/${movieId}`);
    return response.data;
  }

  public async searchScene(movieId: number): Promise<void> {
    logger.info('Executing scene search command.', {
      label: 'Whisparr v3 API',
      movieId,
    });

    try {
      await this.runCommand('MoviesSearch', { movieIds: [movieId] });
    } catch (e) {
      logger.error(
        'Something went wrong while executing Whisparr v3 scene search.',
        {
          label: 'Whisparr v3 API',
          errorMessage: e.message,
          movieId,
        }
      );
    }
  }

  public removeScene = async (foreignId: string): Promise<void> => {
    const existing = await this.getSceneByStashId(foreignId);

    if (!existing?.id) {
      logger.info('[Whisparr v3] Scene not in library, nothing to remove', {
        foreignId,
      });
      return;
    }

    try {
      await this.axios.delete(`/movie/${existing.id}`, {
        params: { deleteFiles: true, addImportExclusion: false },
      });
      logger.info(`[Whisparr v3] Removed scene ${existing.title}`);
    } catch (e) {
      if (e?.response?.status === 404) {
        logger.info('[Whisparr v3] Scene already removed from Whisparr', {
          foreignId,
        });
        return;
      }
      throw e;
    }
  };

  public clearCache = ({
    foreignId,
    externalId,
  }: {
    foreignId?: string | null;
    externalId?: number | null;
  }) => {
    if (foreignId) {
      this.removeCache('/movie/lookup', { term: `stash:${foreignId}` });
    }
    if (externalId) {
      this.removeCache(`/movie/${externalId}`);
    }
  };
}

export default WhisparrV3API;
