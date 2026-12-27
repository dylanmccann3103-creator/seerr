import type {
  FollowKind,
  WhisparrV3Followable,
  WhisparrV3Movie,
} from '@server/api/servarr/whisparr-v3';

// Rough average of this library's downloads, only used for the disk warning.
export const BYTES_PER_SCENE = 2.8e9;

export const scenesOf = (
  scenes: WhisparrV3Movie[],
  kind: FollowKind,
  foreignId: string
): WhisparrV3Movie[] =>
  scenes.filter((s) =>
    kind === 'studio'
      ? s.studioForeignId === foreignId
      : s.performerForeignIds?.includes(foreignId)
  );

// "New only": Whisparr monitors the whole back catalogue when you follow
// someone, so everything already released and not on disk is switched off,
// except scenes somebody requested on its own.
export const oldSceneIds = (
  scenes: WhisparrV3Movie[],
  requested: Set<number>,
  today: string
): number[] =>
  scenes
    .filter(
      (s) =>
        s.monitored &&
        !s.hasFile &&
        !!s.id &&
        !requested.has(s.id) &&
        // no date = unknown age, treat as old rather than download it
        (s.releaseDate?.slice(0, 10) ?? '') < today
    )
    .map((s) => s.id as number);

// Only an unambiguous hit is picked for the user; otherwise they choose.
export const exactMatch = (
  candidates: WhisparrV3Followable[],
  { name, tpdbId }: { name: string; tpdbId?: string }
): WhisparrV3Followable | undefined => {
  const linked = candidates.find((c) => !!tpdbId && c.tpdbId === tpdbId);
  if (linked) return linked;
  const same = candidates.filter(
    (c) => (c.fullName ?? c.title)?.toLowerCase() === name.toLowerCase()
  );
  return same.length === 1 ? same[0] : undefined;
};
