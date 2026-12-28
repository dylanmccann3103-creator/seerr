import ExternalAPI from '@server/api/externalapi';
import type {
  StashDbPerformer,
  StashDbScene,
  StashDbStudio,
} from '@server/api/stashdb/interfaces';
import cacheManager from '@server/lib/cache';
import { getSettings } from '@server/lib/settings';
import type { WantedScene } from '@server/lib/stashMatch';
import { squash } from '@server/lib/stashMatch';

interface GraphQlResponse<T> {
  data?: T;
  errors?: { message: string }[];
}

// StashDB (https://stashdb.org) is the scene database Whisparr v3 keys its
// library on. Auth is a plain `ApiKey` header — verified live 2026-10: an
// unauthenticated `searchScenes`/`queryScenes` call comes back with a GraphQL
// error `"not authorized"` rather than a 401, so errors must be read out of
// the body, not the status code.
class StashDb extends ExternalAPI {
  constructor() {
    const apiKey = getSettings().whisparr.stashDbApiKey || '';

    super(
      'https://stashdb.org/graphql',
      {},
      {
        headers: { ApiKey: apiKey },
        nodeCache: cacheManager.getCache('stashdb').data,
      }
    );
  }

  private async graphql<T>(
    query: string,
    variables: Record<string, unknown>
  ): Promise<T> {
    const response = await this.post<GraphQlResponse<T>>(
      '',
      { query, variables },
      undefined,
      21600
    );

    if (response.errors?.length) {
      throw new Error(
        `StashDB GraphQL error: ${response.errors.map((e) => e.message).join('; ')}`
      );
    }
    if (!response.data) {
      throw new Error('StashDB returned no data');
    }
    return response.data;
  }

  // Only an unambiguous name counts: the wrong face is worse than none.
  public async findByExactName(
    kind: 'performer' | 'studio',
    name: string
  ): Promise<StashDbPerformer | StashDbStudio | undefined> {
    const search = kind === 'performer' ? 'searchPerformer' : 'searchStudio';
    const fields =
      kind === 'performer'
        ? 'id name birth_date country height career_start_year images { url } urls { url }'
        : 'id name images { url } urls { url }';
    const data = await this.graphql<
      Record<string, (StashDbPerformer | StashDbStudio)[]>
    >(
      `query($term: String!) { ${search}(term: $term, limit: 10) { ${fields} } }`,
      {
        term: name,
      }
    );
    const same = data[search].filter(
      (hit) => hit.name.toLowerCase() === name.toLowerCase()
    );
    return same.length === 1 ? same[0] : undefined;
  }

  // Everything that could be this TPDB scene: the studio's releases of that
  // day, plus StashDB's own text search on the title.
  public async findSceneCandidates({
    studio,
    date,
    title,
  }: WantedScene): Promise<StashDbScene[]> {
    const fields = 'id title release_date studio { id name } images { url }';
    const found: StashDbScene[] = [];

    if (studio && date) {
      // StashDB often writes a studio without the spaces TPDB uses.
      const terms = [...new Set([studio, studio.replace(/\s+/g, '')])];
      const ids = new Set<string>();
      for (const term of terms) {
        const { searchStudio } = await this.graphql<{
          searchStudio: { id: string; name: string }[];
        }>(
          `query($term: String!) { searchStudio(term: $term, limit: 10) { id name } }`,
          { term }
        );
        searchStudio
          .filter((hit) => squash(hit.name) === squash(studio))
          .forEach((hit) => ids.add(hit.id));
      }
      if (ids.size) {
        const { queryScenes } = await this.graphql<{
          queryScenes: { scenes: StashDbScene[] };
        }>(
          `query($input: SceneQueryInput!) { queryScenes(input: $input) { scenes { ${fields} } } }`,
          {
            input: {
              studios: { value: [...ids], modifier: 'INCLUDES' },
              date: { value: date, modifier: 'EQUALS' },
              page: 1,
              per_page: 25,
              sort: 'TITLE',
              direction: 'ASC',
            },
          }
        );
        found.push(...queryScenes.scenes);
      }
    }

    const { searchScene } = await this.graphql<{
      searchScene: StashDbScene[];
    }>(
      `query($term: String!) { searchScene(term: $term, limit: 15) { ${fields} } }`,
      { term: title }
    );
    return [
      ...new Map([...found, ...searchScene].map((c) => [c.id, c])).values(),
    ];
  }
}

export default StashDb;
