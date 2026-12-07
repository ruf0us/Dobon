// 乱数ユーティリティ（rng.js）のテスト
import { test } from 'node:test';
import assert from 'node:assert';
import { createRng } from '../js/util/rng.js';

test('rng.shuffle: 置換を返す（要素集合は不変・元配列は変更されない）', () => {
  const src = [0, 1, 2, 3];
  const out = createRng(7).shuffle(src);
  assert.deepStrictEqual(src, [0, 1, 2, 3]);
  assert.deepStrictEqual([...out].sort((a, b) => a - b), [0, 1, 2, 3]);
});

test('rng.shuffle: 同一シードなら同一結果（再現可能）', () => {
  assert.deepStrictEqual(createRng(7).shuffle([0, 1, 2]), createRng(7).shuffle([0, 1, 2]));
});

test('rng.shuffle: 席割り当てとして3!=6通りの並べが現れる（200試行）', () => {
  const rng = createRng(123);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    seen.add(rng.shuffle([0, 1, 2]).join(','));
  }
  assert.strictEqual(seen.size, 6);
});