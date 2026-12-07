import { test } from 'node:test';
import assert from 'node:assert';
import {
  handPointSum,
  twoEightMultiplier,
  computePenalty,
  computeIdlePenalty,
  evaluateMatchEnd,
} from '../js/core/scoring.js';

const card = (suit, rank) => ({ suit, rank, id: suit * 13 + rank });

test('handPointSum: A=15・J/Q/K=10', () => {
  assert.strictEqual(handPointSum([card(0, 1)]), 15);
  assert.strictEqual(handPointSum([card(0, 11), card(0, 12), card(0, 13)]), 30);
  assert.strictEqual(handPointSum([card(0, 2), card(0, 8), card(0, 13)]), 2 + 8 + 10);
});

test('twoEightMultiplier: 2^(2の枚数+8の枚数)', () => {
  assert.strictEqual(twoEightMultiplier([card(0, 5)]), 1);
  assert.strictEqual(twoEightMultiplier([card(0, 2)]), 2);
  assert.strictEqual(twoEightMultiplier([card(0, 2), card(0, 8)]), 4);
  assert.strictEqual(twoEightMultiplier([card(0, 2), card(0, 2), card(0, 8)]), 8);
});

test('computePenalty: 通常の単独ドボン（例: {2,8,K}→20点×4×10=800）', () => {
  const hand = [card(0, 2), card(0, 8), card(0, 13)];
  assert.strictEqual(
    computePenalty(hand, { simultaneousDubons: 1, hasGaeshi: false }),
    20 * 4 * 10,
  );
});

test('computePenalty: 2人の 同時 ドボン（×100）', () => {
  const hand = [card(0, 5)];
  assert.strictEqual(
    computePenalty(hand, { simultaneousDubons: 2, hasGaeshi: false }),
    5 * 1 * 100,
  );
});

test('computePenalty: ドボン返し ×10', () => {
  const hand = [card(0, 5)];
  assert.strictEqual(
    computePenalty(hand, { simultaneousDubons: 1, hasGaeshi: true }),
    5 * 1 * 10 * 10,
  );
});

test('computePenalty: ダブルドボン返し ×1000', () => {
  const hand = [card(0, 5)];
  assert.strictEqual(
    computePenalty(hand, { simultaneousDubons: 2, hasGaeshi: true }),
    5 * 1 * 100 * 10,
  );
});

test('computePenalty: トリプルドボン返し ×10000', () => {
  const hand = [card(0, 5)];
  assert.strictEqual(
    computePenalty(hand, { simultaneousDubons: 3, hasGaeshi: true }),
    5 * 1 * 1000 * 10,
  );
});

test('computeIdlePenalty: 非関与＝手札合計×2^(2と8の枚数)（例: A,3,8,K → 72）', () => {
  const hand = [card(0, 1), card(0, 3), card(0, 8), card(0, 13)];
  assert.strictEqual(computeIdlePenalty(hand), (15 + 3 + 8 + 10) * 2);
});

test('computeIdlePenalty: 2と8がなければ合計そのまま', () => {
  const hand = [card(0, 5), card(1, 9), card(2, 12)];
  assert.strictEqual(computeIdlePenalty(hand), 5 + 9 + 10);
});

test('evaluateMatchEnd: 1万点到達で終了・最低点優勝', () => {
  const players = [
    { seat: 0, score: 12000 },
    { seat: 1, score: 300 },
    { seat: 2, score: 500 },
  ];
  const r = evaluateMatchEnd(players, 10000);
  assert.ok(r.ended);
  assert.deepStrictEqual(r.winners, [1]);
});

test('evaluateMatchEnd: 最低点同点は同時優勝', () => {
  const players = [
    { seat: 0, score: 12000 },
    { seat: 1, score: 300 },
    { seat: 2, score: 300 },
  ];
  const r = evaluateMatchEnd(players, 10000);
  assert.ok(r.ended);
  assert.deepStrictEqual(r.winners.slice().sort((a, b) => a - b), [1, 2]);
});

test('evaluateMatchEnd: 1万点未満は終了しない', () => {
  const players = [
    { seat: 0, score: 5000 },
    { seat: 1, score: 300 },
  ];
  const r = evaluateMatchEnd(players, 10000);
  assert.ok(!r.ended);
});