import type { WhisparrV3Movie } from '@server/api/servarr/whisparr-v3';
import WhisparrV3API from '@server/api/servarr/whisparr-v3';
import { getSettings } from '@server/lib/settings';

export type RequestProgress =
  | 'downloaded'
  | 'downloading'
  | 'notsearched'
  | 'nodownload'
  | 'unmonitored'
  | 'missing';

export const progressOf = (
  movie: Pick<WhisparrV3Movie, 'hasFile' | 'monitored' | 'lastSearchTime'>,
  queued: boolean
): RequestProgress => {
  if (movie.hasFile) return 'downloaded';
  if (queued) return 'downloading';
  if (!movie.monitored) return 'unmonitored';
  return movie.lastSearchTime ? 'nodownload' : 'notsearched';
};

// null = Whisparr has no scene with this id (deleted, or an id left over from
// Whisparr v2). Any other error is passed on.
export const findScene = async (
  whisparr: Pick<WhisparrV3API, 'getSceneById'>,
  movieId: number
): Promise<WhisparrV3Movie | null> => {
  try {
    return await whisparr.getSceneById(movieId);
  } catch (e) {
    if ((e.cause ?? e).response?.status === 404) return null;
    throw e;
  }
};

export const whisparrV3 = (): WhisparrV3API | undefined => {
  const { whisparr } = getSettings();
  if (!whisparr.enabled || whisparr.apiVersion !== 'v3') return undefined;
  return new WhisparrV3API({
    apiKey: whisparr.apiKey,
    url: WhisparrV3API.buildUrl(whisparr, '/api/v3'),
  });
};
