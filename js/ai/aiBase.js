// AI 共通基盤。合法手の列挙・手札分析・8のスート指定などの汎用処理。

import { playValue } from '../core/config.js';

/** 手札を分析する */
export function analyzeHand(hand) {
  let sum = 0;
  let twos = 0;
  let eights = 0;
  let aces = 0;
  let maxRank = 0;
  for (const c of hand) {
    sum += playValue(c.rank);
    if (c.rank === 2) twos++;
    if (c.rank === 8) eights++;
    if (c.rank === 1) aces++;
    if (c.rank > maxRank) maxRank = c.rank;
  }
  return { sum, twos, eights, aces, maxRank, count: hand.length };
}

/** 特殊カードか（1・2・3・8・9） */
export function isSpecial(rank) {
  return rank === 1 || rank === 2 || rank === 3 || rank === 8 || rank === 9;
}

/**
 * 8を出すときの指定スートを選ぶ（最も多いスート。randomness の確率でランダム）。
 * @returns {number} 0..3
 */
export function chooseDesignatedSuit(game, seat, rng, randomness = 0) {
  const hand = game.players[seat].hand;
  const counts = [0, 0, 0, 0];
  for (const c of hand) counts[c.suit]++;
  if (rng && randomness > 0 && rng.chance(randomness)) {
    return rng.int(4);
  }
  let best = 0;
  for (let s = 1; s < 4; s++) if (counts[s] > counts[best]) best = s;
  return best;
}

/** 「出す」アクションを作る（8なら指定スートも付ける） */
export function makePlayAction(game, seat, card, rng, suitRandomness = 0.2) {
  const action = { type: 'play', card };
  if (card.rank === 8) {
    action.designatedSuit = chooseDesignatedSuit(game, seat, rng, suitRandomness);
  }
  return action;
}

/**
 * ランダム型のAI（テスト／第4-seat 用）。
 * 個性として最小構成。ドボンは半分の確率で取る。
 */
export function createRandomAi(rng) {
  return {
    name: 'ランダム',
    params: { dubonTakeRate: 0.5, riskTolerance: '中', randomness: '高', useSpecialCards: '中' },
    wantsDubon() {
      return rng.chance(0.5);
    },
    wantsGaeshi() {
      return rng.chance(0.5);
    },
    decideAction(game, seat) {
      const plays = game.legalPlays(seat);
      if (plays.length === 0) return { type: 'draw' };
      return makePlayAction(game, seat, rng.pick(plays), rng, 0.5);
    },
  };
}