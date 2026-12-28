import { readTagFile } from '@server/api/tpdb';
import { progressOf } from '@server/lib/requestProgress';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';

it('names the state of a request', () => {
  const movie = { hasFile: false, monitored: true };
  assert.equal(progressOf({ ...movie, hasFile: true }, true), 'downloaded');
  assert.equal(progressOf(movie, true), 'downloading');
  assert.equal(progressOf(movie, false), 'notsearched');
  assert.equal(
    progressOf({ ...movie, lastSearchTime: '2026-01-01' }, false),
    'nodownload'
  );
  assert.equal(
    progressOf({ ...movie, monitored: false }, false),
    'unmonitored'
  );
});

it('ignores a missing or broken tag file', () => {
  const file = join(tmpdir(), `tags-${process.pid}.json`);
  assert.equal(readTagFile(file), undefined);
  writeFileSync(file, '[{"id":1');
  assert.equal(readTagFile(file), undefined);
  writeFileSync(file, '[{"id":1,"name":"a"}]');
  assert.equal(readTagFile(file)?.fresh, true);
});
