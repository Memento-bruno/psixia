import fc from 'fast-check';
import { expect, it } from 'vitest';
import { sha256Hex } from '../src/sha256';

const webcrypto = async (b: Uint8Array) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)).toString('hex');

it('SHA-256 síncrono bate com o WebCrypto', async () => {
  expect(sha256Hex(new Uint8Array())).toBe(
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  await fc.assert(
    fc.asyncProperty(fc.uint8Array({ maxLength: 300 }), async (b) => {
      expect(sha256Hex(b)).toBe(await webcrypto(b));
    }),
  );
});
