// カードの DOM 描画。表カードは CSS 描画＋画像の両方を用意し、
// デスクトップでは画像、モバイル（max-width:640px）では数値カード（1〜10）のみ CSS 描画に切り替える（css/style.css 参照）。カード裏は CSS 描画。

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
/** カード画像のパスを返す（suit: SUITS のindex, rank: 1〜13。A=1…10、11=J→j, 12=Q→q, 13=K→k）。 */
export function cardImageSrc(suit, rank) {
  const suffix = rank >= 11 ? ['j', 'q', 'k'][rank - 11] : String(rank);
  return `images/${SUIT_FILES[suit]}_${suffix}.png`;
}
function cardSrc(card) {
  return cardImageSrc(card.suit, card.rank);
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

  // 数値カード（1〜10）はモバイルで CSS 描画に切り替えるための目印
  if (card.rank <= 10) el.classList.add('num');

  const tl = document.createElement('div');
  tl.className = 'card-corner tl';
  tl.innerHTML = `<span class="rank">${label}</span><span class="suit">${suitChar}</span>`;

  const pip = document.createElement('div');
  pip.className = 'card-pip';
  pip.textContent = suitChar;

  const br = document.createElement('div');
  br.className = 'card-corner br';
  br.innerHTML = `<span class="rank">${label}</span><span class="suit">${suitChar}</span>`;

  el.appendChild(tl);
  el.appendChild(pip);
  el.appendChild(br);

  // 画像レイヤー: デスクトップでは CSS 描画を覆って表示。モバイルでは
  // 数値カード（.num）の画像だけ CSS で非表示になり、上の CSS 描画が見える。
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
  // red/black クラスは CSS 描画の文字色に必要（モバイルの数値カード表示にも使用）
  const red = isRedSuit(card.suit);
  const cls = 'card' + (red ? ' red' : ' black') + (card.rank <= 10 ? ' num' : '');
  const corner = (pos) =>
    `<div class="card-corner ${pos}"><span class="rank">${label}</span><span class="suit">${suitChar}</span></div>`;
  return (
    `<div class="${cls}">` +
    `${corner('tl')}<div class="card-pip">${suitChar}</div>${corner('br')}` +
    `<img class="card-face" src="${cardSrc(card)}" alt="${label}${suitChar}" draggable="false">` +
    `</div>`
  );
}