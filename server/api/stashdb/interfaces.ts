// Raw StashDB (https://stashdb.org/graphql) response shapes — only the
// fields the v3 fallback lookup needs (schema introspected live 2026-10).

export interface StashDbStudio {
  id: string;
  name: string;
}

export interface StashDbScene {
  id: string;
  title: string | null;
  release_date: string | null;
  studio: StashDbStudio | null;
  images?: { url: string }[];
}

export interface StashDbStudio {
  id: string;
  name: string;
  images?: { url: string }[];
  urls?: { url: string }[];
}

export interface StashDbPerformer extends StashDbStudio {
  birth_date?: string | null;
  country?: string | null;
  height?: number | null;
  career_start_year?: number | null;
}
