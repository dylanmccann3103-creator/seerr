import StashDb from '@server/api/stashdb';
import type {
  StashDbPerformer,
  StashDbStudio,
} from '@server/api/stashdb/interfaces';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';

// What StashDB knows and TPDB often leaves empty.
export interface StashDbProfile {
  image?: string;
  facts: string[];
  links: { name: string; url: string }[];
}

// The URLs are user-contributed: only web links may reach an href or src.
const isWeb = (url?: string): url is string =>
  !!url && /^https?:\/\//i.test(url);

export const toProfile = (
  entry: StashDbPerformer | StashDbStudio
): StashDbProfile => {
  const p = entry as StashDbPerformer;
  return {
    image: entry.images?.map((i) => i.url).find(isWeb),
    facts: [
      p.birth_date && `Born ${p.birth_date}`,
      p.country && `Country ${p.country}`,
      p.height && `${p.height} cm`,
      p.career_start_year && `Active since ${p.career_start_year}`,
    ].filter((f): f is string => !!f),
    links: (entry.urls ?? [])
      .map((u) => u.url)
      .filter(isWeb)
      .slice(0, 8)
      .map((url) => ({
        name: url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0],
        url,
      })),
  };
};

// Extra information only: any failure leaves the page as it was.
export const stashDbProfile = async (
  kind: 'performer' | 'studio',
  name: string
): Promise<StashDbProfile | undefined> => {
  if (!getSettings().whisparr.stashDbApiKey) return undefined;
  try {
    const entry = await new StashDb().findByExactName(kind, name);
    return entry && toProfile(entry);
  } catch (e) {
    logger.debug('StashDB profile lookup failed', {
      label: 'StashDB',
      name,
      errorMessage: e.message,
    });
    return undefined;
  }
};
