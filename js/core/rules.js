// 純粋なルール関数（DOMなし・node --test でテスト可能）。

import { playValue } from './config.js';

/**
 * 実効的な場札情報を返す。
 * 場札の一番上が 8 のときは指定スート（1つまたは複数）、それ以外は場札自身のスート。
 * @param {Array} field 場札の積み上げ（末尾が一番上）
 * @param {number|number[]|null} designatedSuits 8 で指定されたスート（単数または配列）
 * @returns {{rank:number, suit:number, suits:number[], card:object}|null}
 */
export function effectiveField(field, designatedSuits) {
  if (!field || field.length === 0) return null;
  const top = field[field.length - 1];
  let suits;
  if (top.rank === 8 && designatedSuits != null) {
    const list = Array.isArray(designatedSuits) ? designatedSuits : [designatedSuits];
    suits = list.length > 0 ? list.slice() : [top.suit];
  } else {
    suits = [top.suit];
  }
  return { rank: top.rank, suit: suits[0], suits, card: top };
}

/**
 * カードを出せるか。
 * @param {object} card
 * @param {object|null} fieldInfo effectiveField の結果
 * @param {null|{rank:1|2,count:number}} lock 1/2 ロック状態
 */
export function canPlayCard(card, fieldInfo, lock) {
  if (!fieldInfo) return true; // 場札なし（通常の手番では起こらない）
  // 1/2 ロック中: ロックされた数字だけ出せる（8 も含まない）
  if (lock) {
    return card.rank === lock.rank;
  }
  // 8 はワイルド: どの場札にも出せる（ロックがなければ A/2 の上でも出せる）。
  // 1/2 ロック中は上の分岐でロック数字のみが許可され、8 はここに来ない（＝出せない）。
  if (card.rank === 8) {
    return true;
  }
  // スートまたは数字的一致（指定スートは複数の場合あり）
  if (Array.isArray(fieldInfo.suits)) {
    return fieldInfo.suits.includes(card.suit) || card.rank === fieldInfo.rank;
  }
  return card.suit === fieldInfo.suit || card.rank === fieldInfo.rank;
}

/** 手札から合法手（出せるカード）を返す。手札が1枚のときは出せない。 */
export function legalPlays(hand, fieldInfo, lock) {
  if (hand.length <= 1) return []; // 最後の札は出せない（代わり引く）
  return hand.filter((card) => canPlayCard(card, fieldInfo, lock));
}

/** 手札の遊び値合計（エースは常に 1） */
export function handPlaySum(hand) {
  return hand.reduce((s, c) => s + playValue(c.rank), 0);
}

/**
 * ドボンが可能か。場札の数字 ＝ 手札のすべての数字の合計。
 * 場札がエース（1）のときは 1 とも 15 とも見なせる。
 */
export function canDubon(hand, fieldRank) {
  if (!hand || hand.length === 0) return false;
  const sum = handPlaySum(hand);
  if (sum === fieldRank) return true;
  if (fieldRank === 1 && sum === 15) return true; // 場札エースを 15 と見る
  return false;
}

/**
 * 1/2 ロック下有での引き枚数。
 * 1: 連鎖した枚数（加算 1,2,3…）。2: 倍々（2^count = 2,4,8…）。
 */
export function lockDrawCount(lock) {
  if (!lock) return 1;
  return lock.rank === 1 ? lock.count : Math.pow(2, lock.count);
}

/** 現在の向きの次の席を返す */
export function nextSeat(seat, direction, numPlayers) {
  return (seat + direction + numPlayers * 2) % numPlayers;
}