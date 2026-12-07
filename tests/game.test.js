// 「最後の札は出せない」ルールと「ドボンウィンドウ」ルールの回帰テスト
// （2026-12-05 ユーザー報告のバグ: 手札1枚で「引く」が無効化されていた件と、
// 「いつでもドボン」解釈の誤り。ドボンは場札出し直後のウィンドウ中のみ可能。）
import { test } from 'node:test';
import assert from 'node:assert';
import { Game } from '../js/core/game.js';
import { createRng } from '../js/util/rng.js';

const card = (suit, rank) => ({ suit, rank, id: suit * 13 + rank });

/** 最小限の手番状態: 場札=ハート5、席0の手番、ロックなし */
function makeTurnGame(hand0) {
  const game = new Game({ rng: createRng(42), numPlayers: 4, dealer: 0 });
  game.field = [card(1, 5)];
  game.fieldOwner = 1;
  game.players[0].hand = hand0;
  game.currentSeat = 0;
  game.phase = 'turn';
  return game;
}

test('手札1枚: 合法手でも legalPlays は空', () => {
  const game = makeTurnGame([card(1, 7)]); // ハート7: 通常ならスート一致で合法
  assert.deepStrictEqual(game.legalPlays(0), []);
});

test('手札1枚: 合法手があっても引ける', () => {
  const game = makeTurnGame([card(1, 7)]);
  assert.ok(game.canDraw(0));
});

test('手札1枚: 出すとエラー（コア側でも遮断）', () => {
  const game = makeTurnGame([card(1, 7)]);
  assert.throws(() => game.play(0, card(1, 7)), /無効なカードです/);
});

test('手札1枚: 引きが成功して手札2枚になる', () => {
  const game = makeTurnGame([card(1, 7)]);
  game.deck = [card(2, 9)];
  game.draw(0);
  assert.strictEqual(game.players[0].hand.length, 2);
  assert.strictEqual(game.currentSeat, 1);
});

test('出し切って1枚になった後: 最後の札は合法手でも出せず、引ける', () => {
  const game = makeTurnGame([card(1, 7), card(1, 4)]); // どちらもハート5に合法
  game.play(0, card(1, 7));
  game.currentSeat = 0; // 述語検証のために手番を戻す
  assert.strictEqual(game.players[0].hand.length, 1);
  assert.deepStrictEqual(game.legalPlays(0), []); // ハート4は出せるが1枚では出せない
  assert.ok(game.canDraw(0));
  assert.throws(() => game.play(0, card(1, 4)), /無効なカードです/);
});

test('手札2枚以上: 通常の出札動作は変わらない', () => {
  const game = makeTurnGame([card(1, 7), card(0, 5)]);
  assert.strictEqual(game.legalPlays(0).length, 2); // ハート7（スート）＋スペード5（数字）
  game.play(0, card(0, 5));
  assert.strictEqual(game.players[0].hand.length, 1);
});

test('ルール変更: 出せるカードがあっても引ける（出す義務はない）', () => {
  const game = makeTurnGame([card(1, 7), card(0, 5)]);
  assert.strictEqual(game.legalPlays(0).length, 2);
  assert.ok(game.canDraw(0)); // canDraw は legalPlays を見ない
  game.deck = [card(2, 9)];
  game.draw(0);
  assert.strictEqual(game.players[0].hand.length, 3); // 2枚＋引いた1枚
  assert.strictEqual(game.currentSeat, 1); // 手番は進む
});

// ---- ドボンウィンドウの回帰テスト ----
// ドボンは「場札が出された直後から、次の人がアクション（出す／引く）を起こす
// まで」のウィンドウ中のみ可能。その場札を出した人以外は誰でもドボンできる。
// ウィンドウが閉じた後は、合計が場札と一致してもドボンできない。

/** 席0が5を出した直後の状態（ウィンドウ開）。席1合計5・席2合計4・席3合計5 */
function makeWindowGame() {
  const game = new Game({ rng: createRng(7), numPlayers: 4, dealer: 0 });
  game.startGame();
  // 制御可能な状態へリセット（開始札の影響を無効化）
  game.players[0].hand = [card(0, 5), card(1, 5)]; // 5を出すと残り1枚（合計5）
  game.players[1].hand = [card(0, 2), card(0, 3)]; // 合計5
  game.players[2].hand = [card(0, 4)];             // 合計4
  game.players[3].hand = [card(1, 5)];             // 合計5（ドボン可否は合計のみ）
  game.field = [card(1, 5)]; // ハート5（席0のスペード5を出せるように）
  game.fieldOwner = 1;
  game.dubonWindowOpen = false;
  game.designatedSuits = null;
  game.lock = null;
  game.direction = 1;
  game.phase = 'turn';
  game.currentSeat = 0;
  game.play(0, card(0, 5)); // 場札が5になる → ウィンドウ開・fieldOwner=0・手番は席1
  return game;
}

test('ドボンウィンドウ: 場札出し直後は非持ち主がドボンできる', () => {
  const game = makeWindowGame();
  assert.strictEqual(game.fieldOwner, 0);
  assert.ok(game.dubonWindowOpen);
  assert.ok(game.canDubon(1)); // 合計5＝場札5
  assert.ok(game.canDubon(3)); // 合計5（スートが違っても可）
  assert.ok(!game.canDubon(2)); // 合計4
});

test('ドボンウィンドウ: 場札を出した人は自分の合計が一致してもドボンできない', () => {
  const game = makeWindowGame();
  assert.strictEqual(game.players[0].hand.length, 1); // 残り1枚・合計5
  assert.ok(!game.canDubon(0)); // 持ち主は除外
});

test('ドボンウィンドウ: 引くと閉じ、引いた後に合計が一致してもドボンできない', () => {
  const game = makeWindowGame();
  game.players[1].hand = [card(0, 2)]; // 合計2（場札5に不一致）
  game.deck = [card(0, 3)];            // 引くと {2,3}＝合計5 で一致する
  assert.ok(!game.canDubon(1));        // 現時点では不一致
  game.draw(1);                        // アクション → ウィンドウが閉じる
  assert.strictEqual(game.dubonWindowOpen, false);
  assert.strictEqual(game.players[1].hand.length, 2);
  assert.ok(!game.canDubon(1)); // 合計が一致してもウィンドウは閉じており不可（ユーザー報告のシナリオ）
});

test('ドボンウィンドウ: 閉じた後の callDubon は例外', () => {
  const game = makeWindowGame();
  game.players[1].hand = [card(0, 2)];
  game.deck = [card(0, 3)];
  game.draw(1); // 合計5になるが、ウィンドウはすでに閉じている
  assert.throws(() => game.callDubon(1), /ドボンできません/);
});

test('ドボンウィンドウ: 新しい場札を出すと再びウィンドウが開く', () => {
  const game = makeWindowGame();
  game.players[1].hand = [card(0, 2)];
  game.deck = [card(0, 3)];
  game.draw(1); // 席1の合計5になるが、ウィンドウは閉じる → ドボン不可
  assert.ok(!game.canDubon(1));
  // 席2が5を出す → 新しいウィンドウ。席1（合計5）と席3（合計5）がドボン可能に
  game.players[2].hand = [card(2, 5), card(3, 9)]; // 2枚（最後の札ルールの回避）
  game.currentSeat = 2;
  game.play(2, card(2, 5));
  assert.ok(game.dubonWindowOpen);
  assert.strictEqual(game.fieldOwner, 2);
  assert.ok(game.canDubon(1)); // 席1はウィンドウ中に不一致（引いて一致）→ 見送り扱いにならない → ドボン可能
  assert.ok(!game.canDubon(3)); // 席3は5でドボンできたのに叫ばなかった → 見送り → 同じ数字の再出札では不可
  assert.ok(!game.canDubon(2)); // 持ち主は除外
});

test('ドボンウィンドウ: 開始札にはウィンドウを開かない', () => {
  const game = new Game({ rng: createRng(3), numPlayers: 4, dealer: 0 });
  game.startGame();
  assert.strictEqual(game.dubonWindowOpen, false);
  assert.strictEqual(game.field.length, 1); // 開始札は場にある
});

// ---- 8の複数スート指定＆開始札の8 ----

test('8を出す: 指定なしなら8自身のスートが既定', () => {
  const game = makeTurnGame([card(1, 8), card(1, 4)]); // 場札ハート5
  game.play(0, card(1, 8)); // 8を無指定で出す
  assert.deepStrictEqual(game.designatedSuits, [1]); // 既定は8自身のスート（ハート）
  game.currentSeat = 1;
  game.players[1].hand = [card(0, 3), card(1, 4), card(2, 5)];
  const plays = game.legalPlays(1);
  assert.strictEqual(plays.length, 1); // ハート4のみ（指定スート）
});

test('8を出す: 複数スートを指定できる', () => {
  const game = makeTurnGame([card(0, 8), card(1, 4)]); // スペードの8を出す
  game.play(0, card(0, 8), [0, 2]); // スペードとクラブを指定
  assert.deepStrictEqual(game.designatedSuits, [0, 2]);
  game.currentSeat = 1;
  game.players[1].hand = [card(0, 3), card(1, 4), card(2, 5), card(3, 6)];
  const plays = game.legalPlays(1);
  // スペード3（スート0）とクラブ5（スート2）が合法。ハート4とダイヤ6は非合法
  assert.strictEqual(plays.length, 2);
  assert.ok(plays.some((c) => c.suit === 0));
  assert.ok(plays.some((c) => c.suit === 2));
});

test('開始札の8: 全スート指定で親はどの札でも出せる', () => {
  // 開始札が8になるシードを探す
  let tested = false;
  for (let seed = 1; seed <= 300; seed++) {
    const game = new Game({ rng: createRng(seed), numPlayers: 4, dealer: 0 });
    game.startGame();
    if (game.field[0].rank !== 8) continue;
    tested = true;
    assert.deepStrictEqual(game.designatedSuits, [0, 1, 2, 3]);
    game.players[game.dealer].hand = [card(0, 3), card(1, 4), card(2, 5)];
    assert.strictEqual(game.legalPlays(game.dealer).length, 3); // どの札でも出せる
    break;
  }
  assert.ok(tested, '開始札が8のシードが見つからなかった');
});

// ---- 非関与プレイヤーの加点（2026-12-06 ルール変更） ----
// ドボン精算では、ドボンに関係しなかった人（ドボンした人でも場札の持ち主でもない人）も
// 手札合計 × 2^(2と8の枚数) が加点される。勝者・敗者の加点は従来どおり。

test('resolveDubon: ドボン非関与の人は手札合計が加点される', () => {
  const game = makeWindowGame();
  // 席1がドボン → winners=[1]、losers=[0]（場札持ち）、席2/3は非関与
  game.callDubon(1);
  const result = game.resolveDubon();
  assert.strictEqual(game.players[1].score, 0);   // 勝者: 加点なし
  assert.strictEqual(game.players[0].score, 50);  // 敗者: 5×10（従来どおり）
  assert.strictEqual(game.players[2].score, 4);   // 非関与: 4♠ → 4×1
  assert.strictEqual(game.players[3].score, 5);   // 非関与: 5♥ → 5×1
  assert.deepStrictEqual(result.idle, [2, 3]);
});

test('resolveDubon: 同時ドボンでも非関与（席2のみ）に加点される', () => {
  const game = makeWindowGame();
  game.callDubon(1);
  game.callDubon(3); // 席3も合計5で同時ドボン
  const result = game.resolveDubon();
  assert.deepStrictEqual(result.winners, [1, 3]);
  assert.deepStrictEqual(result.idle, [2]);
  assert.strictEqual(game.players[0].score, 500); // 敗者: 5×100
  assert.strictEqual(game.players[2].score, 4);   // 非関与: 4×1
});

// ---- ドボンの見送り例外（2026-12-06 ルール変更） ----
// 場札が出されたときドボン可能だったのにしなかった人は、その場札の数字が変わるまで
// ドボンできない。同じ数字の札が続けて出られても不可。記録はウィンドウを閉じる
// 次のアクション（出し／引き）時点で行い、場札の数字が変われば解除される。
// 場札の持ち主（チャンスがない）と、ウィンドウ中に合計が一致しなかった人は記録されない。

test('見送り: 引きでウィンドウを閉じると、ドボン可能だった席が見送り記録される', () => {
  const game = makeWindowGame(); // 場札5♠・ウィンドウ開・owner=0。席1合計5・席2合計4・席3合計5
  game.deck = [card(2, 3)]; // 席1は3♦を引く
  game.players[2].hand = [card(0, 4), card(1, 5)]; // 席2: 合計9（不一致）
  game.draw(1); // 席1のアクションでウィンドウ閉じ → 場札5に対して見送り記録
  assert.strictEqual(game.passedDubonRank[1], 5); // 席1: ドボン可能だった（合計5）が叫ばず引いた
  assert.strictEqual(game.passedDubonRank[3], 5); // 席3: 合計5だがウィンドウ中に叫ばなかった
  assert.strictEqual(game.passedDubonRank[0], null); // 席0: 場札の持ち主はチャンスがない
  assert.strictEqual(game.passedDubonRank[2], null); // 席2: 合計4で不一致
});

test('見送り: 同じ数字の札が再度出されても、見送りした人はドボンできない', () => {
  const game = makeWindowGame();
  game.deck = [card(2, 3)];
  game.players[2].hand = [card(0, 4), card(2, 5)]; // 席2は5♦を出せる
  game.draw(1); // 5に対して見送り記録（席1・席3）
  game.play(2, card(2, 5)); // 席2が5♦を再出札 → 同じ数字(5)の新しい場札・ウィンドウ再開
  assert.ok(game.dubonWindowOpen);
  assert.strictEqual(game.field[game.field.length - 1].rank, 5);
  assert.ok(!game.canDubon(1)); // 5を見送り済み → 不可
  assert.ok(!game.canDubon(3)); // 5を見送り済み → 不可
  assert.ok(game.canDubon(0));  // 席0（持ち主だったため記録なし・残り5♥の合計5）→ 可能
  assert.ok(!game.canDubon(2)); // 新たな場札の持ち主
});

test('見送り: 場札の数字が変わると見送り記録は解除され、再びドボンできる', () => {
  const game = makeWindowGame();
  game.deck = [card(2, 3)];
  game.players[2].hand = [card(0, 4), card(0, 9)]; // 席2は4♠（スート一致）を出せる
  game.draw(1); // 5に対して見送り記録（席1・席3）
  game.play(2, card(0, 4)); // 4♠ → 場札の数字が5→4に変化 → 記録解除
  assert.strictEqual(game.field[game.field.length - 1].rank, 4);
  assert.strictEqual(game.passedDubonRank[1], null);
  assert.strictEqual(game.passedDubonRank[3], null);
  assert.ok(!game.isDubonMuted(1));
  game.players[1].hand = [card(1, 4)]; // 席1の合計を4に（ミュート解除の検証のみ）
  assert.ok(game.canDubon(1)); // 数字が変わったので再びドボン可能
});

test('見送り: 数字が変わって再び同じ数字になっても、見送り制限は解除されている', () => {
  const game = new Game({ rng: createRng(7), numPlayers: 4, dealer: 0 });
  game.startGame();
  // 制御可能な状態へリセット（開始札の影響を無効化）
  game.field = [card(1, 9)]; // 場札の下敷き: 9♥
  game.dubonWindowOpen = false;
  game.designatedSuits = null;
  game.lock = null;
  game.direction = 1;
  game.phase = 'turn';
  game.currentSeat = 0;
  game.players[0].hand = [card(1, 7), card(0, 3)]; // 席0: 7♥, 3♠
  game.players[1].hand = [card(1, 4), card(0, 1), card(2, 1), card(3, 1)]; // 席1: 4♥+A×3＝合計7（ドボン可能）
  game.players[2].hand = [card(0, 4), card(2, 4)]; // 席2: 4♠, 4♦
  game.players[3].hand = [card(0, 7), card(3, 4)]; // 席3: 7♠, 4♣
  game.currentSeat = 0;
  game.play(0, card(1, 7)); // 席0が7♥を出す → ウィンドウ開
  // 席1（合計7）はドボン叫ばずに4♥を出す → 見送り記録されるが数字変化(7→4)で即解除
  game.play(1, card(1, 4));
  assert.strictEqual(game.passedDubonRank[1], null);
  // 席2が4♠、席3が7♠ → 場札の数字が7に戻る（スートの連鎖: 7♥→4♥→4♠→7♠）
  game.play(2, card(0, 4));
  game.play(3, card(0, 7));
  assert.strictEqual(game.field[game.field.length - 1].rank, 7);
  game.players[1].hand = [card(1, 7)]; // 席1の合計を7に（ミュート解除の検証のみ）
  assert.ok(!game.isDubonMuted(1)); // 数字が変わった時点で見送り制限は解除済み
  assert.ok(game.canDubon(1)); // 同じ数字(7)が戻って来てもドボン可能
});

test('見送り: 同じ数字が続けて出られた場合、既に出た札に対してドボン可能だった人は記録される', () => {
  const game = makeWindowGame(); // 場札5♠・ウィンドウ開・owner=0。席1は合計14（ドボン不可）、席3合計5
  game.players[1].hand = [card(2, 5), card(0, 9)]; // 席1: 5♦+9♠（合計14）
  game.play(1, card(2, 5)); // 席1が5♦を出す（数字一致）→ 席3（合計5・叫ばず）が見送り記録され、新しい場札も5なので維持
  assert.strictEqual(game.passedDubonRank[3], 5); // 席3: 5♠に対してドボン可能だったのに叫ばなかった
  assert.strictEqual(game.passedDubonRank[1], null); // 席1: 合計14でドボンできず → 記録されない
  assert.ok(game.dubonWindowOpen);
  assert.ok(!game.canDubon(3)); // 同じ数字(5)が続けて出られた → 席3はドボン不可
  assert.ok(game.canDubon(0));  // 席0（前の場札の持ち主・記録なし・合計5）→ 可能
  assert.ok(!game.canDubon(1)); // 席1は新たな場札の持ち主
});