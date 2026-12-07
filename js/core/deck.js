// デッキの生成・シャッフル。
// カードは { suit: 0..3, rank: 1..13, id } のオブジェクト。id は 52 枚で一意。

import { createRng } from '../util/rng.js';

/** 標準52枚（ジョーカーなし）のデッキを生成 */
export function createDeck() {
  const deck = [];
  for (let suit = 0; suit < 4; suit++) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push({ suit, rank, id: suit * 13 + rank });
    }
  }
  return deck;
}

/** rng でシャッフルした新しいデッキを返す */
export function shuffledDeck(rng = createRng()) {
  const deck = createDeck();
  return rng.shuffle(deck);
}

/** 2つのデッキを連結しないまま、山札から n 枚引き出す（{ drawn, rest }） */
export function drawFrom(deck, n) {
  const drawn = deck.slice(0, n);
  const rest = deck.slice(n);
  return { drawn, rest };
}