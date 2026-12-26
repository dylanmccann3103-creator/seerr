import assert from 'node:assert/strict';
import { it } from 'node:test';
// @ts-expect-error node's runner needs the extension
import { addTagUse, topCombos } from './tagHistory.ts';

const t = (id: number) => ({ id, name: `tag${id}` });

it('keeps 10 recent tags and ranks combinations by use', () => {
  let h = { recent: [], combos: [] } as Parameters<typeof addTagUse>[0];
  for (let i = 1; i <= 12; i++) h = addTagUse(h, [t(i)], i);
  assert.equal(h.recent.length, 10);
  assert.equal(h.recent[0].id, 12);
  assert.equal(h.combos.length, 0);

  h = addTagUse(h, [t(1), t(2)], 20);
  h = addTagUse(h, [t(2), t(1)], 21);
  h = addTagUse(h, [t(3), t(4)], 22);
  assert.equal(topCombos(h)[0].count, 2);
  assert.equal(topCombos(h).length, 2);
});
