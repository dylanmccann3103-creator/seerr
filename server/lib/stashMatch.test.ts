import type { StashDbScene } from '@server/api/stashdb/interfaces';
import { pickScene, rankScenes } from '@server/lib/stashMatch';
import assert from 'node:assert/strict';
import { it } from 'node:test';

const scene = (id: string, title: string, studio: string, date: string) =>
  ({
    id,
    title,
    release_date: date,
    studio: { id: studio, name: studio },
  }) as StashDbScene;
const wanted = {
  title: 'Faye Truth or Dare',
  studio: 'Wank It Now',
  date: '2014-03-28',
};

it('matches despite spacing and a shorter title', () => {
  const hit = scene('a', 'Truth or Dare?', 'WankItNow', '2014-03-28');
  assert.equal(pickScene(wanted, [hit])?.id, 'a');
});

it('refuses another studio, another date or two equal candidates', () => {
  const other = scene('b', wanted.title, 'Elsewhere', wanted.date);
  const later = scene('c', wanted.title, wanted.studio, '2015-01-01');
  const twins = ['d', 'e'].map((id) =>
    scene(id, wanted.title, wanted.studio, wanted.date)
  );
  assert.equal(pickScene(wanted, [other, later]), undefined);
  assert.equal(pickScene(wanted, twins), undefined);
  assert.equal(rankScenes(wanted, [other, later, ...twins])[0].id, 'd');
});
