import { toProfile } from '@server/lib/stashDbProfile';
import assert from 'node:assert/strict';
import { it } from 'node:test';

it('keeps known facts and only web links', () => {
  const profile = toProfile({
    id: '1',
    name: 'X',
    height: 155,
    country: null,
    urls: [{ url: 'javascript:alert(1)' }, { url: 'https://www.a.com/x' }],
  } as Parameters<typeof toProfile>[0]);
  assert.deepEqual(profile.facts, ['155 cm']);
  assert.deepEqual(profile.links, [
    { name: 'a.com', url: 'https://www.a.com/x' },
  ]);
  assert.equal(profile.image, undefined);
});
