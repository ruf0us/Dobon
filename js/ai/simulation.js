// シミュレーションランナー: AI 同士の対戦を画面なしで自動実行する。
// テスト・バランス調整用。UI/AI 非依存の Game を policy 配列で駆動する。

import { Game } from '../core/game.js';
import { createRng } from '../util/rng.js';
import { evaluateMatchEnd } from '../core/scoring.js';
import { getTargetScore } from '../core/config.js';

/**
 * 1ゲームを完了まで進める。
 * @param {import('../core/game.js').Game} game
 * @param {Array<object|null>} ais 各席の AI コントローラ（null は簡易フォールバック）
 * @returns {object|null} ゲーム結果
 */
export function runGame(game, ais) {
  game.startGame();
  let guard = 0;
  const MAX_ITER = 6000; // ランナー側のセーフティ

  while (game.phase !== 'gameOver') {
    if (++guard > MAX_ITER) {
      game.endByExhaustion();
      break;
    }

    if (game.phase === 'dubon') {
      // ドボン返しウィンドウ: 場札の持ち主が返せるか判定
      const fo = game.fieldOwner;
      if (fo != null && game.canGaeshi(fo)) {
        const ai = ais[fo];
        if (!ai || !ai.wantsGaeshi || ai.wantsGaeshi(game, fo)) {
          game.callGaeshi(fo);
        }
      }
      game.resolveDubon();
      continue;
    }

    if (game.phase === 'turn') {
      // ドボン機会を全席でチェック（同時を含む）
      const dubboners = [];
      for (let s = 0; s < game.numPlayers; s++) {
        if (!game.canDubon(s)) continue;
        const ai = ais[s];
        if (ai && ai.wantsDubon && !ai.wantsDubon(game, s)) continue;
        dubboners.push(s);
      }
      if (dubboners.length > 0) {
        for (const s of dubboners) game.callDubon(s);
        continue; // phase -> 'dubon'
      }

      // 手番のプレイヤーが行動する
      const seat = game.currentSeat;
      const ai = ais[seat];
      const action = ai && ai.decideAction ? ai.decideAction(game, seat) : fallbackAction(game, seat);
      if (action.type === 'play') {
        game.play(seat, action.card, action.designatedSuit);
      } else {
        game.draw(seat);
      }
    }
  }

  return game.result;
}

/** AI が無い席の簡易動作: 出せるなら先頭を出し、無ければ引く */
function fallbackAction(game, seat) {
  const plays = game.legalPlays(seat);
  if (plays.length === 0) return { type: 'draw' };
  return { type: 'play', card: plays[0] };
}

/**
 * マッチ（複数ゲーム）を実行し、統計を返す。
 * @param {object} opts { seed, numGames, aiFactory }
 * @returns {{ scores:number[], stats:object, matchEnded:boolean }}
 */
export function runMatch(opts = {}) {
  const { seed = 1, numGames = 50, aiFactory } = opts;
  const rng = createRng(seed);

  const scores = [0, 0, 0, 0];
  let dealer = rng.int(4);
  const stats = {
    games: 0,
    dubon: 0,
    gaeshi: 0,
    exhaustion: 0,
    gameWins: [0, 0, 0, 0],
    turnTotal: 0,
  };

  let matchEnded = false;

  while (stats.games < numGames && !matchEnded) {
    const game = new Game({
      rng,
      numPlayers: 4,
      humanSeat: null,
      dealer,
      startingScores: scores.slice(),
    });
    const ais = aiFactory(rng);
    const result = runGame(game, ais);

    for (const p of game.players) scores[p.seat] = p.score;
    stats.games++;
    stats.turnTotal += game.turnCount;
    if (result.reason === 'dubon') {
      if (result.hasGaeshi) stats.gaeshi++;
      else stats.dubon++;
      if (result.winners && result.winners.length) stats.gameWins[result.winners[0]]++;
    } else {
      stats.exhaustion++;
    }

    // 次ゲームの親は勝者
    if (result.winners && result.winners.length) {
      dealer = result.winners[0];
    }

    // マッチ終了判定
    const end = evaluateMatchEnd(
      game.players.map((p) => ({ seat: p.seat, score: p.score })),
      getTargetScore(),
    );
    if (end.ended) matchEnded = true;
  }

  return { scores, stats, matchEnded };
}