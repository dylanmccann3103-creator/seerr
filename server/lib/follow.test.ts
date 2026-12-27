import type { WhisparrV3Movie } from '@server/api/servarr/whisparr-v3';
import { exactMatch, oldSceneIds, scenesOf } from '@server/lib/follow';
import assert from 'node:assert/strict';
import { it } from 'node:test';

const scene = (id: number, over: Partial<WhisparrV3Movie> = {}) =>
  ({
    id,
    monitored: true,
    hasFile: false,
    releaseDate: '2020-01-01T00:00:00Z',
    performerForeignIds: ['p'],
    studioForeignId: 's',
    ...over,
  }) as WhisparrV3Movie;

it('unmonitors only old, missing, unrequested scenes', () => {
  const scenes = [
    scene(1),
    scene(2, { hasFile: true }),
    scene(3), // requested on its own
    scene(4, { releaseDate: '2030-01-01T00:00:00Z' }),
    scene(5, { releaseDate: undefined }),
    scene(6, { monitored: false }),
  ];
  assert.deepEqual(oldSceneIds(scenes, new Set([3]), '2026-12-26'), [1, 5]);
});

it('selects scenes by performer or studio', () => {
  const scenes = [scene(1), scene(2, { performerForeignIds: ['x'] })];
  assert.equal(scenesOf(scenes, 'performer', 'p').length, 1);
  assert.equal(scenesOf(scenes, 'studio', 's').length, 2);
});

it('never guesses between namesakes', () => {
  const a = { foreignId: 'a', fullName: 'Lily', tpdbId: '1' };
  const b = { foreignId: 'b', fullName: 'Lily', tpdbId: '2' };
  const found = [a, b] as Parameters<typeof exactMatch>[0];
  assert.equal(exactMatch(found, { name: 'lily' }), undefined);
  assert.equal(
    exactMatch(found, { name: 'lily', tpdbId: '2' })?.foreignId,
    'b'
  );
});
