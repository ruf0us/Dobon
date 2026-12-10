// 点数精算（純粋関数）。

import { pointValue, getTargetScore } from './config.js';

/** 手札の点数値合計（A=15、2〜10は数字どおり、J/Q/K=10） */
export function handPointSum(hand) {
  return hand.reduce((s, c) => s + pointValue(c.rank), 0);
}

/** 手札中の特徴ランクの枚数 */
export function countRank(hand, rank) {
  return hand.reduce((n, c) => n + (c.rank === rank ? 1 : 0), 0);
}

/** 2/8 倍率 ＝ 2^(手札中の2の枚数＋8の枚数) */
export function twoEightMultiplier(hand) {
  return Math.pow(2, countRank(hand, 2) + countRank(hand, 8));
}

/**
 * 加点を計算する。
 * 加点 ＝ 手札点数合計 × 2^(2と8の枚数) × 10^(同時ドボン人数) ×（ドボン返しがあれば10）
 * @param {Array} hand 敗者の手札
 * @param {{simultaneousDubons?:number, hasGaeshi?:boolean}} opts
 */
export function computePenalty(hand, { simultaneousDubons = 1, hasGaeshi = false } = {}) {
  const base = handPointSum(hand);
  const m28 = twoEightMultiplier(hand);
  const mSim = Math.pow(10, Math.max(1, simultaneousDubons));
  const mGaeshi = hasGaeshi ? 10 : 1;
  return base * m28 * mSim * mGaeshi;
}

/**
 * ドボンに関係しなかった人の加点: 手札点数合計 × 2^(2と8の枚数)。
 * （例: A, 3, 8, K → (15+3+8+10)×2 = 72点）
 * @param {Array} hand
 */
export function computeIdlePenalty(hand) {
  return handPointSum(hand) * twoEightMultiplier(hand);
}

/**
 * マッチ終了判定。誰かの点数が targetScore 以上なら終了。
 * 最低点数の人が優勝（同点は同時優勝）。
 * @param {Array<{seat:number, score:number}>} players
 * @returns {{ended:boolean, winners?:number[], min?:number}}
 */
export function evaluateMatchEnd(players, targetScore = getTargetScore()) {
  const reached = players.some((p) => p.score >= targetScore);
  if (!reached) return { ended: false };
  const min = Math.min(...players.map((p) => p.score));
  const winners = players.filter((p) => p.score === min).map((p) => p.seat);
  return { ended: true, winners, min };
}