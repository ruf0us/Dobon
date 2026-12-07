// ルール設定（変更しやすいように一箇所に集約）。

export const NUM_PLAYERS = 4;
export const HAND_SIZE = 5;          // 配り枚数: 5枚固定
export const TARGET_SCORE = 10000;   // この点数に達したらマッチ終了（最低点が優勝）

// スート定義（0=スペード, 1=ハート, 2=ダイヤ, 3=クラブ）
export const SUITS = ['♠', '♥', '♦', '♣'];
export const SUIT_NAMES = ['スペード', 'ハート', 'ダイヤ', 'クラブ'];

// ドボン返し有効時間（ミリ秒）
export const DUBON_WINDOW_MS = 3000;

// AI の行動遅延（ミリ秒）
export const AI_DELAY_MIN = 800;
export const AI_DELAY_MAX = 2000;

// 遊び値（数字）: 出しの一致・ドボン合計に使う。A=1, 2〜10は数字どおり, J=11, Q=12, K=13。
export function playValue(rank) {
  return rank; // 1..13
}

// 点数値（精算用）: A=15, 2〜10は数字どおり, J/Q/K=10。
export function pointValue(rank) {
  if (rank === 1) return 15;
  if (rank >= 11) return 10; // J, Q, K
  return rank;
}

// カードの表示名（例: "A♠", "10♥", "K♦"）
const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export function cardLabel(card) {
  return `${RANK_LABELS[card.rank]}${SUITS[card.suit]}`;
}