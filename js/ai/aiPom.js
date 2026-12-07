// ポム（陽気型）: 直感／ラッキー。
// - 貪欲なヒューリスティック（同スートの連続・大きい札を捨てる）＋ランダム。
// - 時に「不注意」でドボンを見落とし、勝てるドボンを取らない（小さな確率で）。
// - ドボン返しもしばしば見落とす。

import { makePlayAction } from './aiBase.js';

export function createPom(rng) {
  return {
    name: 'ポム',
    params: { dubonTakeRate: 0.75, riskTolerance: '中', randomness: '高', useSpecialCards: '中' },

    wantsDubon() {
      return rng.chance(0.75); // 時に不注意で見落とし
    },
    wantsGaeshi() {
      return rng.chance(0.8);
    },

    decideAction(game, seat) {
      const plays = game.legalPlays(seat);
      if (plays.length === 0) return { type: 'draw' };

      // 陽気: 高 randomness。半分の確率でランダムに出す
      if (rng.chance(0.5)) {
        return makePlayAction(game, seat, rng.pick(plays), rng, 0.5);
      }

      // 貪欲: 同スートの連続と大きい札を優先
      const fieldInfo = game.fieldInfo();
      let best = plays[0];
      let bestScore = -Infinity;
      for (const card of plays) {
        let score = card.rank * 0.5;
        if (fieldInfo && card.suit === fieldInfo.suit) score += 1;
        if (score > bestScore) {
          bestScore = score;
          best = card;
        }
      }
      return makePlayAction(game, seat, best, rng, 0.5);
    },
  };
}