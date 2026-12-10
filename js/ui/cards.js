// カードの DOM 描画（表カード A〜K はすべて images/ の画像を表示。カード裏は CSS 描画）。

import { SUITS } from '../core/config.js';

const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function rankLabel(rank) {
  return RANK_LABELS[rank];
}

export function isRedSuit(suit) {
  return suit === 1 || suit === 2; // ハート・ダイヤ
}

// SUITS のindex順（0♠ 1♥ 2♦ 3♣）→ カード画像のファイル名接頭辞
const SUIT_FILES = ['spades', 'hearts', 'diamonds', 'clubs'];
/** 表カードの画像パスを返す（A=1 … 10、11=J→j, 12=Q→q, 13=K→k）。 */
function cardSrc(card) {
  const suffix = card.rank >= 11 ? ['j', 'q', 'k'][card.rank - 11] : String(card.rank);
  return `images/${SUIT_FILES[card.suit]}_${suffix}.png`;
}

/**
 * カードの DOM 要素を作る。
 * @param {{suit:number, rank:number}} card
 * @param {{faceDown?:boolean, large?:boolean}} opts
 * @returns {HTMLElement}
 */
export function createCardElement(card, opts = {}) {
  const el = document.createElement('div');
  el.className = 'card';

  if (opts.faceDown) {
    el.classList.add('face-down');
    el.setAttribute('aria-label', '伏せカード');
    return el;
  }

  const red = isRedSuit(card.suit);
  el.classList.add(red ? 'red' : 'black');
  if (opts.large) el.classList.add('large');

  const label = RANK_LABELS[card.rank];
  const suitChar = SUITS[card.suit];
  el.setAttribute('aria-label', `${label}${suitChar}`);

  // 表カードはすべて画像で表示（カード裏は上記どおりCSS）
  const img = document.createElement('img');
  img.className = 'card-face';
  img.src = cardSrc(card);
  img.alt = `${label}${suitChar}`;
  img.draggable = false;
  el.appendChild(img);
  return el;
}

/** 伏せカード（AI の手札枚数表現などに使用） */
export function createFaceDownCard() {
  return createCardElement(null, { faceDown: true });
}

/** ミニカードの HTML 文字列（結果表示など、文字列組み立て用に使用） */
export function cardHtml(card) {
  const label = RANK_LABELS[card.rank];
  const suitChar = SUITS[card.suit];
  return `<div class="card"><img class="card-face" src="${cardSrc(card)}" alt="${label}${suitChar}" draggable="false"></div>`;
}