import { test } from 'node:test';
import assert from 'node:assert';
import {
  canPlayCard,
  canDubon,
  handPlaySum,
  lockDrawCount,
  effectiveField,
  nextSeat,
  legalPlays,
} from '../js/core/rules.js';

const card = (suit, rank) => ({ suit, rank, id: suit * 13 + rank });

test('canPlayCard: スート一致', () => {
  const field = { rank: 5, suit: 1 };
  assert.ok(canPlayCard(card(1, 7), field, null)); // ハート
  assert.ok(!canPlayCard(card(0, 7), field, null)); // スペードの7は出せない
});

test('canPlayCard: 数字一致', () => {
  const field = { rank: 5, suit: 1 };
  assert.ok(canPlayCard(card(0, 5), field, null)); // どのスートの5でも
  assert.ok(!canPlayCard(card(0, 6), field, null));
});

test('canPlayCard: 8はワイルド（ロックがなければ場札1/2の上でも出せる）', () => {
  assert.ok(canPlayCard(card(0, 8), { rank: 5, suit: 1 }, null));
  assert.ok(canPlayCard(card(0, 8), { rank: 1, suit: 1 }, null)); // 場札1・ロックなし
  assert.ok(canPlayCard(card(0, 8), { rank: 2, suit: 1 }, null)); // 場札2・ロックなし
});

test('canPlayCard: 8の後のスートは指定スートに従う', () => {
  const field = { rank: 8, suit: 2 }; // ダイヤ指定
  assert.ok(canPlayCard(card(2, 3), field, null)); // 指定スート
  assert.ok(!canPlayCard(card(0, 3), field, null)); // 非指定
  assert.ok(canPlayCard(card(0, 8), field, null)); // 8は再度出せる
});

test('canPlayCard: ロック中はロック数字のみ', () => {
  const field = { rank: 1, suit: 1 };
  const lock = { rank: 1, count: 1 };
  assert.ok(canPlayCard(card(0, 1), field, lock));
  assert.ok(!canPlayCard(card(0, 5), field, lock));
  assert.ok(!canPlayCard(card(0, 8), field, lock)); // ロック下で8は不可
});

test('legalPlays: 手札から合法手を抽出', () => {
  const hand = [card(1, 7), card(0, 5), card(0, 9)];
  const field = { rank: 5, suit: 1 };
  const plays = legalPlays(hand, field, null);
  // ハート7（スート一致）とスペード5（数字一致）が合法。スペード9は非合法。
  assert.strictEqual(plays.length, 2);
});

test('legalPlays: 手札1枚なら合法手でも出せない', () => {
  const hand = [card(1, 7)]; // ハート7: 場札ハート5なら通常は合法
  const field = { rank: 5, suit: 1 };
  assert.strictEqual(legalPlays(hand, field, null).length, 0);
});

test('canDubon: 合計が場札に一致', () => {
  assert.ok(canDubon([card(0, 3), card(0, 4)], 7)); // 3+4=7
  assert.ok(!canDubon([card(0, 3), card(0, 5)], 7)); // 8≠7
});

test('canDubon: 場札エースは1または15', () => {
  assert.ok(canDubon([card(0, 7), card(0, 8)], 1)); // 7+8=15
  assert.ok(canDubon([card(0, 1)], 1)); // 合計1
  assert.ok(!canDubon([card(0, 7), card(0, 9)], 1)); // 16は不可
});

test('canDubon: 手札のエースは常に1', () => {
  assert.ok(canDubon([card(0, 1), card(0, 6)], 7)); // 1+6=7（エースを15と見ない）
  assert.ok(!canDubon([card(0, 1), card(0, 6)], 16)); // 1+6=7ではなく16ではない
});

test('canDubon: 空手札は不可', () => {
  assert.ok(!canDubon([], 7));
});

test('handPlaySum: エースは1', () => {
  assert.strictEqual(handPlaySum([card(0, 1), card(0, 13)]), 14); // 1+13
});

test('lockDrawCount: 1は加算・2は倍々', () => {
  assert.strictEqual(lockDrawCount({ rank: 1, count: 1 }), 1);
  assert.strictEqual(lockDrawCount({ rank: 1, count: 2 }), 2);
  assert.strictEqual(lockDrawCount({ rank: 1, count: 3 }), 3);
  assert.strictEqual(lockDrawCount({ rank: 2, count: 1 }), 2);
  assert.strictEqual(lockDrawCount({ rank: 2, count: 2 }), 4);
  assert.strictEqual(lockDrawCount({ rank: 2, count: 3 }), 8);
  assert.strictEqual(lockDrawCount(null), 1);
});

test('nextSeat: 向きを追跡', () => {
  assert.strictEqual(nextSeat(0, 1, 4), 1);
  assert.strictEqual(nextSeat(3, 1, 4), 0);
  assert.strictEqual(nextSeat(0, -1, 4), 3);
  assert.strictEqual(nextSeat(1, -1, 4), 0);
});

test('effectiveField: 8は指定スート', () => {
  const field = [card(0, 8)];
  assert.strictEqual(effectiveField(field, 2).suit, 2); // ダイヤ指定
  assert.strictEqual(effectiveField(field, null).suit, 0); // 既定は8自身
  assert.strictEqual(effectiveField([], null), null);
});

test('effectiveField: 8は複数スート指定', () => {
  const field = [card(0, 8)];
  const fi = effectiveField(field, [2, 3]);
  assert.deepStrictEqual(fi.suits, [2, 3]);
  assert.strictEqual(fi.suit, 2); // 代表スート（先頭）
  assert.deepStrictEqual(effectiveField(field, [1]).suits, [1]);
  assert.deepStrictEqual(effectiveField(field, null).suits, [0]); // 既定は8自身
});

test('canPlayCard: 指定スート（複数）の所属判定', () => {
  const field = { rank: 8, suits: [2, 3] }; // クラブとスペード指定
  assert.ok(canPlayCard(card(2, 3), field, null)); // クラブ
  assert.ok(canPlayCard(card(3, 5), field, null)); // スペード
  assert.ok(!canPlayCard(card(0, 3), field, null)); // 非指定（スペード）
  assert.ok(!canPlayCard(card(1, 9), field, null)); // 非指定（ハート）で数字も不一致
  assert.ok(canPlayCard(card(0, 8), field, null)); // 8は再度出せる
});

test('canPlayCard: 全スート指定（開始札の8）ならどの札でも出せる', () => {
  const field = { rank: 8, suits: [0, 1, 2, 3] };
  assert.ok(canPlayCard(card(0, 3), field, null));
  assert.ok(canPlayCard(card(1, 4), field, null));
  assert.ok(canPlayCard(card(2, 5), field, null));
  assert.ok(canPlayCard(card(3, 13), field, null));
});