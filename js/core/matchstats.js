// マッチ統計（マッチ終了画面のまとめ表示用）。
// 1ゲームごとの結果から、勝利・敗北・ドボン返しの回数を積み上げる。

/** 空のマッチ統計オブジェクトを作る */
export function createMatchStats(numPlayers) {
  const zeros = () => new Array(numPlayers).fill(0);
  return { games: 0, wins: zeros(), losses: zeros(), gaeshis: zeros() };
}

/**
 * 1ゲーム分の結果を統計に積み上げる。
 * - games: 総ゲーム数（山札切れ終了も含める）
 * - wins: 勝利数（ドボンまたはドボン返しで勝った数。山札切れ終了は計上しない）
 * - losses: 敗北数（ドボンまたはドボン返しで負けた数。山札切れ終了は計上しない）
 * - gaeshis: ドボン返しの回数（成功数。返し成立時は winners=返しした側）
 * @param {object} stats createMatchStats の返り値
 * @param {object|null} result ゲームの結果（reason/winners/losers/hasGaeshi）
 */
export function recordGameResult(stats, result) {
  stats.games++;
  if (!result || result.reason !== 'dubon') return stats;
  // winners/losers はそのまま勝側・敗側（返し成立時は winners=返しした側（場札の持ち主））
  for (const s of result.winners) stats.wins[s]++;
  for (const s of result.losers) stats.losses[s]++;
  if (result.hasGaeshi && result.winners.length) stats.gaeshis[result.winners[0]]++;
  return stats;
}

/** 率のパーセント表記（整数）。ゲーム数0のときは "—"。 */
export function rateText(count, games) {
  if (!games) return '—';
  return `${Math.round((count / games) * 100)}%`;
}