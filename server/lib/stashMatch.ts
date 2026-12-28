import type { StashDbScene } from '@server/api/stashdb/interfaces';

// "Amateur Boxxx" and "AmateurBoxxx" are the same studio.
export const squash = (value?: string | null): string =>
  (value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const words = (value?: string | null): Set<string> =>
  new Set((value ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

// Share of the shorter title's words that the other title also has.
const overlap = (a?: string | null, b?: string | null): number => {
  const x = words(a);
  const y = words(b);
  const shared = [...x].filter((word) => y.has(word)).length;
  return shared / (Math.min(x.size, y.size) || 1);
};

export interface WantedScene {
  title: string;
  date?: string;
  studio?: string;
}

// Picks automatically only when studio and date agree and one title stands out.
// Anything less is left to the user: a wrong download is worse than none.
export const pickScene = (
  wanted: WantedScene,
  candidates: StashDbScene[]
): StashDbScene | undefined => {
  const studio = squash(wanted.studio);
  if (!studio || !wanted.date) return undefined;
  const same = candidates.filter(
    (c) => c.release_date === wanted.date && squash(c.studio?.name) === studio
  );
  const exact = same.filter((c) => squash(c.title) === squash(wanted.title));
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const close = same.filter((c) => overlap(wanted.title, c.title) >= 0.6);
  return close.length === 1 ? close[0] : undefined;
};

// Best guesses first, for the list the user picks from.
export const rankScenes = (
  wanted: WantedScene,
  candidates: StashDbScene[]
): StashDbScene[] => {
  const score = (c: StashDbScene) =>
    (c.release_date === wanted.date ? 2 : 0) +
    (squash(c.studio?.name) === squash(wanted.studio) ? 2 : 0) +
    overlap(wanted.title, c.title);
  return [...new Map(candidates.map((c) => [c.id, c])).values()]
    .sort((a, b) => score(b) - score(a))
    .slice(0, 8);
};
