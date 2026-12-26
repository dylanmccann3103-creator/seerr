export type Tag = { id: number; name: string };
export type Combo = { tags: Tag[]; count: number; used: number };
export type TagHistory = { recent: Tag[]; combos: Combo[] };

const key = (tags: Tag[]) =>
  tags
    .map((t) => t.id)
    .sort((a, b) => a - b)
    .join(',');

export const addTagUse = (
  history: TagHistory,
  tags: Tag[],
  now = Date.now()
): TagHistory => {
  if (tags.length === 0) return history;

  const ids = new Set(tags.map((t) => t.id));
  const recent = [...tags, ...history.recent.filter((t) => !ids.has(t.id))];
  let combos = history.combos;

  if (tags.length > 1) {
    const old = combos.find((c) => key(c.tags) === key(tags));
    combos = [
      { tags, count: (old?.count ?? 0) + 1, used: now },
      ...combos.filter((c) => c !== old),
    ];
  }

  return { recent: recent.slice(0, 10), combos: combos.slice(0, 100) };
};

export const topCombos = ({ combos }: TagHistory): Combo[] =>
  [...combos].sort((a, b) => b.count - a.count || b.used - a.used).slice(0, 10);
