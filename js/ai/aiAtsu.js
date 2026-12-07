// アツ（攻撃型）: 挑発／ドボンハンター。
// - 可能なら常にドボン・ドボン返しする。
// - 特殊カード（9で方向操作・3でスキップ・1/2で強制ドロー・8でスート指定）を積極に使う。
// - 大きい札を序盤に捨てる。時に囮の札としてランダムに出す。

import { makePlayAction } from './aiBase.js';

export function createAtsu(rng) {
  return {
    name: 'アツ',
    params: { dubonTakeRate: 1.0, riskTolerance: '高', randomness: '低', useSpecialCards: '高' },

    wantsDubon() {
      return true; // 常にドボン
    },
    wantsGaeshi() {
      return true; // 常にドボン返し
    },

    decideAction(game, seat) {
      const plays = game.legalPlays(seat);
      if (plays.length === 0) return { type: 'draw' };

      // 時に囮の札としてランダムに出す（randomness は低め）
      if (rng.chance(0.1)) {
        return makePlayAction(game, seat, rng.pick(plays), rng, 0.2);
      }

      // 攻撃的: 特殊カードを優先し、次に大きい札（捨てて点数リスクを減らす）
      let best = plays[0];
      let bestScore = -Infinity;
      for (const card of plays) {
        let score = 0;
        if (card.rank === 9) score += 6; // 方向操作
        else if (card.rank === 3) score += 5; // スキップ
        else if (card.rank === 2) score += 4; // 強制ドロー（倍率も狙う）
        else if (card.rank === 1) score += 3; // 強制ドロー
        else if (card.rank === 8) score += 2; // スート指定
        score += card.rank * 0.5; // 大きい札を優先
        if (score > bestScore) {
          bestScore = score;
          best = card;
        }
      }
      return makePlayAction(game, seat, best, rng, 0.2);
    },
  };
}