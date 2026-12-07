// マッチ統計（matchstats.js）の導出ロジックのテスト
import { test } from 'node:test';
import assert from 'node:assert';
import { createMatchStats, recordGameResult, rateText } from '../js/core/matchstats.js';

test('recordGameResult: ドボン勝利 — 勝側が勝利・場札の持ち主が敗北', () => {
  const stats = createMatchStats(4);
  recordGameResult(stats, { reason: 'dubon', winners: [1], losers: [0], hasGaeshi: false });
  assert.strictEqual(stats.games, 1);
  assert.deepStrictEqual(stats.wins, [0, 1, 0, 0]);
  assert.deepStrictEqual(stats.losses, [1, 0, 0, 0]);
  assert.deepStrictEqual(stats.gaeshis, [0, 0, 0, 0]);
});

test('recordGameResult: ドボン返し — 返しした側（場札の持ち主）が勝利＋返し計上、ドボン宣言者は敗北', () => {
  const stats = createMatchStats(4);
  // 同時ドボン×2（席0・席3）を席2が返しで制した結果
  recordGameResult(stats, { reason: 'dubon', winners: [2], losers: [0, 3], hasGaeshi: true });
  assert.deepStrictEqual(stats.wins, [0, 0, 1, 0]);
  assert.deepStrictEqual(stats.losses, [1, 0, 0, 1]);
  assert.deepStrictEqual(stats.gaeshis, [0, 0, 1, 0]);
});

test('recordGameResult: 同時ドボン成功 — 勝者全員が勝利計上', () => {
  const stats = createMatchStats(4);
  recordGameResult(stats, { reason: 'dubon', winners: [1, 2], losers: [0], hasGaeshi: false });
  assert.deepStrictEqual(stats.wins, [0, 1, 1, 0]);
  assert.deepStrictEqual(stats.losses, [1, 0, 0, 0]);
  assert.deepStrictEqual(stats.gaeshis, [0, 0, 0, 0]);
});

test('recordGameResult: 山札切れは総ゲーム数のみ加算（勝敗は計上しない）', () => {
  const stats = createMatchStats(4);
  // 山札切れは手札最多枚数の人が losers に入るが、勝敗としては計上しない
  recordGameResult(stats, { reason: 'exhaustion', winners: [], losers: [1, 3], hasGaeshi: false });
  assert.strictEqual(stats.games, 1);
  assert.deepStrictEqual(stats.wins, [0, 0, 0, 0]);
  assert.deepStrictEqual(stats.losses, [0, 0, 0, 0]);
  assert.deepStrictEqual(stats.gaeshis, [0, 0, 0, 0]);
});

test('recordGameResult: 複数ゲームの積み上げ（返し含む）', () => {
  const stats = createMatchStats(4);
  recordGameResult(stats, { reason: 'dubon', winners: [0], losers: [2], hasGaeshi: false });
  recordGameResult(stats, { reason: 'dubon', winners: [1], losers: [0, 3], hasGaeshi: true });
  recordGameResult(stats, { reason: 'exhaustion', winners: [], losers: [0], hasGaeshi: false });
  assert.strictEqual(stats.games, 3);
  assert.deepStrictEqual(stats.wins, [1, 1, 0, 0]);
  assert.deepStrictEqual(stats.losses, [1, 0, 1, 1]);
  assert.deepStrictEqual(stats.gaeshis, [0, 1, 0, 0]);
});

test('rateText: 整数パーセント表記と0ゲームの表記', () => {
  assert.strictEqual(rateText(5, 20), '25%');
  assert.strictEqual(rateText(2, 20), '10%');
  assert.strictEqual(rateText(1, 3), '33%');
  assert.strictEqual(rateText(2, 3), '67%');
  assert.strictEqual(rateText(0, 12), '0%');
  assert.strictEqual(rateText(0, 0), '—');
});