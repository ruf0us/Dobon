// カードの DOM 描画（画像は使わず CSS で描画するため、著作権フリー）。

import { SUITS } from '../core/config.js';

const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function rankLabel(rank) {
  return RANK_LABELS[rank];
}

export function isRedSuit(suit) {
  return suit === 1 || suit === 2; // ハート・ダイヤ
}

export function isSpecialRank(rank) {
  return rank === 1 || rank === 2 || rank === 3 || rank === 8 || rank === 9;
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
  if (isSpecialRank(card.rank)) el.classList.add('special');

  const label = RANK_LABELS[card.rank];
  const suitChar = SUITS[card.suit];
  el.setAttribute('aria-label', `${label}${suitChar}`);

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
  const red = isRedSuit(card.suit);
  const cls = 'card ' + (red ? 'red' : 'black') + (isSpecialRank(card.rank) ? ' special' : '');
  const corner = (pos) =>
    `<div class="card-corner ${pos}"><span class="rank">${label}</span><span class="suit">${suitChar}</span></div>`;
  return `<div class="${cls}">${corner('tl')}<div class="card-pip">${suitChar}</div>${corner('br')}</div>`;
}