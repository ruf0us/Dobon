// 静香（慎重型）: 計算屋／防御型。
// - 可能なら常にドボン・ドボン返しする。
// - 特殊カード（特に1/2のロックや8）は避け、通常カードを優先する。
// - 安全な札（相手がドボンしやすい場札番号を作らない）を優先し、慎重に引く。
// - 大きい札を早期に捨てて点数リスクを減らす。

import { makePlayAction, isSpecial } from './aiBase.js';

export function createShizuka(rng) {
  return {
    name: '静香',
    params: { dubonTakeRate: 1.0, riskTolerance: '低', randomness: '低', useSpecialCards: '低' },

    wantsDubon() {
      return true;
    },
    wantsGaeshi() {
      return true;
    },

    decideAction(game, seat) {
      const plays = game.legalPlays(seat);
      if (plays.length === 0) return { type: 'draw' };

      // 慎重: 通常カード（1/2/3/8/9 以外）を優先する
      const normals = plays.filter((c) => !isSpecial(c.rank));
      let chosen;
      if (normals.length > 0) {
        // 通常カードの中では大きい札を捨てていく（点数リスク低減）
        chosen = normals.reduce((a, b) => (b.rank > a.rank ? b : a));
      } else {
        // 特殊カードしか無いとき: 影響の少ない順（9 > 3 > 8 > 1 > 2）を選ぶ
        const order = { 9: 0, 3: 1, 8: 2, 1: 3, 2: 4 };
        chosen = plays.reduce((a, b) => (order[b.rank] < order[a.rank] ? b : a));
      }
      return makePlayAction(game, seat, chosen, rng, 0.1);
    },
  };
}