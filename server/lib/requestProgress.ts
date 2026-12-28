import type { WhisparrV3Movie } from '@server/api/servarr/whisparr-v3';
import WhisparrV3API from '@server/api/servarr/whisparr-v3';
import { getSettings } from '@server/lib/settings';

export type RequestProgress =
  | 'downloaded'
  | 'downloading'
  | 'notsearched'
  | 'nodownload'
  | 'unmonitored';

export const progressOf = (
  movie: Pick<WhisparrV3Movie, 'hasFile' | 'monitored' | 'lastSearchTime'>,
  queued: boolean
): RequestProgress => {
  if (movie.hasFile) return 'downloaded';
  if (queued) return 'downloading';
  if (!movie.monitored) return 'unmonitored';
  return movie.lastSearchTime ? 'nodownload' : 'notsearched';
};

export const whisparrV3 = (): WhisparrV3API | undefined => {
  const { whisparr } = getSettings();
  if (!whisparr.enabled || whisparr.apiVersion !== 'v3') return undefined;
  return new WhisparrV3API({
    apiKey: whisparr.apiKey,
    url: WhisparrV3API.buildUrl(whisparr, '/api/v3'),
  });
};
