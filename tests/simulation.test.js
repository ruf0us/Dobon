import { test } from 'node:test';
import assert from 'node:assert';
import { Game } from '../js/core/game.js';
import { createRng } from '../js/util/rng.js';
import { createDeck } from '../js/core/deck.js';
import { createAtsu } from '../js/ai/aiAtsu.js';
import { createShizuka } from '../js/ai/aiShizuka.js';
import { createPom } from '../js/ai/aiPom.js';
import { createRandomAi } from '../js/ai/aiBase.js';
import { runGame } from '../js/ai/simulation.js';

const TOTAL_CARDS = createDeck().length;

function makeAIs(rng) {
  return [createAtsu(rng), createShizuka(rng), createPom(rng), createRandomAi(rng)];
}

test('シミュレーション: 1000ゲームで不変条件違反なし・終了保証', () => {
  const N = 1000;
  let dubonEnds = 0;
  let gaeshiEnds = 0;
  let exhaustionEnds = 0;

  for (let seed = 1; seed <= N; seed++) {
    const rng = createRng(seed * 7919);
    const dealer = rng.int(4);
    const game = new Game({
      rng,
      numPlayers: 4,
      humanSeat: null,
      dealer,
      startingScores: [0, 0, 0, 0],
    });
    const ais = makeAIs(rng);
    const result = runGame(game, ais);

    // 不変条件1: 総札数保存（山札＋場＋全手札 = 52）
    let count = game.deck.length + game.field.length;
    for (const p of game.players) count += p.hand.length;
    assert.strictEqual(count, TOTAL_CARDS, `seed ${seed}: 総札数が ${TOTAL_CARDS} であるべき`);

    // 不変条件2: ゲームは終了しており結果がある
    assert.strictEqual(game.phase, 'gameOver', `seed ${seed}: ゲームが終了しない`);
    assert.ok(result, `seed ${seed}: 結果が無い`);

    // 不変条件3: ドボン終了では敗者が1人以上おり、席が有効
    // （場札持ちの手札が0枚のときペナルティ0になり得るため、点数>0は要求しない）
    if (result.reason === 'dubon') {
      if (result.hasGaeshi) gaeshiEnds++;
      else dubonEnds++;
      assert.ok(result.losers.length > 0, `seed ${seed}: 敗者が0人`);
      for (const seat of result.losers) {
        assert.ok(seat >= 0 && seat < game.numPlayers, `seed ${seed}: 無効な敗者席 ${seat}`);
      }
    } else {
      exhaustionEnds++;
    }

    // 不変条件4: 点数は負にならない
    for (const p of game.players) {
      assert.ok(p.score >= 0, `seed ${seed}: 負の点数`);
    }
  }

  assert.strictEqual(dubonEnds + gaeshiEnds + exhaustionEnds, N);
});