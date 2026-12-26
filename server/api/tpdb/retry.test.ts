import { retryRateLimited } from '@server/api/tpdb';
import assert from 'node:assert/strict';
import { it } from 'node:test';

it('retries a 429 and gives up on other errors', async () => {
  let calls = 0;
  const result = await retryRateLimited(async () => {
    if (++calls < 3) throw { response: { status: 429 } };
    return 'ok';
  }, 0);
  assert.equal(result, 'ok');

  await assert.rejects(
    retryRateLimited(async () => {
      throw new Error('boom');
    }, 0),
    /boom/
  );
});
