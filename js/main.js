// エントリーポイント: 画面管理・ゲームコントローラ・UI 描画。

import { Game } from './core/game.js';
import { createRng } from './util/rng.js';
import {
  NUM_PLAYERS,
  HAND_SIZE,
  getTargetScore,
  setTargetScore,
  TARGET_SCORE_MIN,
  TARGET_SCORE_MAX,
  TARGET_SCORE_STEP,
  DUBON_WINDOW_MS,
  SUITS,
  cardLabel,
} from './core/config.js';
import { evaluateMatchEnd } from './core/scoring.js';
import { createMatchStats, recordGameResult, rateText } from './core/matchstats.js';
import { lockDrawCount, nextSeat, canDubon as handCanDubon } from './core/rules.js';
import { createAtsu } from './ai/aiAtsu.js';
import { createShizuka } from './ai/aiShizuka.js';
import { createPom } from './ai/aiPom.js';
import { createCardElement, createFaceDownCard, cardHtml, rankLabel, cardImageSrc, preloadCardImage } from './ui/cards.js';
import { pickLine } from './ui/dialogue.js';
import {
  initSound,
  setSoundEnabled,
  isSoundEnabled,
  unlockAudio,
  sfxPlay,
  sfxDeal,
  sfxDraw,
  sfxDubonCall,
  sfxGaeshiCall,
  sfxAccent,
} from './audio.js';

// AI アイデンティティ: 席割り当てはマッチごとにランダム。アバター（PNG 画像）・名前・セリフ・声（音声ファイル）はアイデンティティに紐づく。
const HUMAN_AVATAR = 'images/user.png';
const AI_IDENTITIES = [
  { key: 'atsu', name: 'アツ', avatar: 'images/atsu.png', create: createAtsu },
  { key: 'shizuka', name: '静香', avatar: 'images/shizuka.png', create: createShizuka },
  { key: 'pom', name: 'ポム', avatar: 'images/pom.png', create: createPom },
];

/** シート→アバター画像の HTML（シート0は人間、1〜3はマッチのAI席割り当てに従う）。表示サイズは CSS の .avatar-img で指定 */
function avatarForSeat(seat) {
  const src = seat === 0 ? HUMAN_AVATAR : AI_IDENTITIES[controller.aiIdentityBySeat[seat]].avatar;
  return `<img class="avatar-img" src="${src}" alt="">`;
}

/** シート→AI 音声ファイルのキー（atsu/shizuka/pom。人間は null） */
function voiceKeyForSeat(seat) {
  if (seat === 0 || !controller) return null;
  const ident = AI_IDENTITIES[controller.aiIdentityBySeat[seat]];
  return ident ? ident.key : null;
}

const dom = {};
// AI思考時間のプリセット（ms・[min, max]）: 設定画面の「AI思考時間」ラジオボタンで使用
const AI_DELAY_PRESETS = {
  short: [800, 2000],   // 短い
  medium: [1200, 2500], // やや長い
  long: [1800, 3000],   // 長い
};
const settings = {
  dubonWindowMs: DUBON_WINDOW_MS,
  aiDelayKey: 'short',
};

// ゴール点数の永続化（localStorage。サウンド設定と同じ做法）
const TARGET_SCORE_KEY = 'dobon.targetScore';
function loadTargetScoreSetting() {
  try {
    const v = parseInt(localStorage.getItem(TARGET_SCORE_KEY), 10);
    if (!Number.isNaN(v)) setTargetScore(v);
  } catch {
    /* localStorage 不可でも既定値（10000点）を使う */
  }
}
function saveTargetScore(v) {
  try {
    localStorage.setItem(TARGET_SCORE_KEY, String(v));
  } catch {
    /* 無視 */
  }
}

// AI思考時間の永続化（localStorage。ゴール点数と同じ做法）
const AI_DELAY_KEY = 'dobon.aiDelay';
function loadAiDelaySetting() {
  try {
    const v = localStorage.getItem(AI_DELAY_KEY);
    if (v != null && AI_DELAY_PRESETS[v]) settings.aiDelayKey = v;
  } catch {
    /* localStorage 不可でも既定値（短い）を使う */
  }
}
function saveAiDelaySetting(key) {
  try {
    localStorage.setItem(AI_DELAY_KEY, key);
  } catch {
    /* 無視 */
  }
}

// ---------- カード画像のプリロード ----------
// 初表示時の白フラッシュ防止用に起動時へ読み込む。fetch→Blob URL としてメモリ保持する
// （js/ui/cards.js の cardImageBlobs）。HTTP キャッシュ失効（GitHub Pages は max-age=600）
// 後も再検証往復待ちの CSS→PNG ちらつきが出ないようにするため。
// モバイル（max-width:640px、css/style.css と同じ閾値）では絵札（J/Q/K）12枚のみ、
// デスクトップでは全52枚。モバイル→デスクトップへの切替（画面回転等）でも数値札を補完読み込みする。
const preloadedCardSrcs = new Set();
const mobileCardQuery = window.matchMedia('(max-width: 640px)');
function preloadCardImages() {
  const ranks = mobileCardQuery.matches
    ? [11, 12, 13]
    : Array.from({ length: 13 }, (_, i) => i + 1);
  for (let suit = 0; suit < SUITS.length; suit++) {
    for (const rank of ranks) {
      const src = cardImageSrc(suit, rank);
      if (preloadedCardSrcs.has(src)) continue;
      preloadedCardSrcs.add(src);
      preloadCardImage(src); // メモリへ Blob URL として保持（失敗時は無視・従来どおりURL描画にフォールバック）
    }
  }
}
mobileCardQuery.addEventListener('change', (e) => {
  if (!e.matches) preloadCardImages(); // デスクトップ側へ切替わったら数値札も追加で読み込む
});

let controller = null;
let dealView = null; // 配牌アニメーション中の表示状態（非配牌時は null）

// ---------- DOM 参照 ----------

function cacheDom() {
  dom.screenTitle = document.getElementById('screen-title');
  dom.screenTable = document.getElementById('screen-table');
  dom.overlay = document.getElementById('overlay');
  dom.overlayContent = document.getElementById('overlay-content');
  dom.toast = document.getElementById('toast');
  dom.seats = [
    document.getElementById('seat-0'),
    document.getElementById('seat-1'),
    document.getElementById('seat-2'),
    document.getElementById('seat-3'),
  ];
  dom.statusLine = document.getElementById('status-line');
  dom.centerArea = document.getElementById('center-area');
  dom.bottomCenter = document.getElementById('bottom-center');
  dom.fieldTop = document.getElementById('field-top');
  dom.fieldHistory = document.getElementById('field-history');
  dom.deckPile = document.getElementById('deck-pile');
  dom.deckCount = document.getElementById('deck-count');
  dom.indicatorArea = document.getElementById('indicator-area');
  dom.directionIndicator = document.getElementById('direction-indicator');
  dom.targetScore = document.getElementById('target-score');
  dom.logPanel = document.getElementById('log-panel');
  dom.btnDubon = document.getElementById('btn-dubon');
  dom.btnDraw = document.getElementById('btn-draw');
}

// ---------- ログ・トースト・ステータス ----------

function addLog(text, important = false) {
  const line = document.createElement('div');
  line.className = 'log-line' + (important ? ' important' : '');
  line.textContent = text;
  dom.logPanel.appendChild(line);
  dom.logPanel.scrollTop = dom.logPanel.scrollHeight;
}

function clearLog() {
  dom.logPanel.innerHTML = '';
}

let toastTimer = null;
function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.add('hidden'), 1800);
}

function setStatus(text) {
  dom.statusLine.textContent = text;
}

// ---------- 描画 ----------

function renderAll(game) {
  dom.targetScore.textContent = String(getTargetScore());
  renderSeats(game);
  renderHand(game);
  renderField(game);
  renderDeck(game);
  renderDirection(game);
  renderIndicators(game);
  renderControls(game);
  updateActiveSeats(game);
  keepCenterOffSeat();
}

/** 山札（中央下）が下端の情報パネルに重ならないよう、必要な分だけ中央列を上へ逃がす。
 *  画面が短い環境（Safari のツールバー表示中など）でも重なりを防ぐ保険。
 *  十分な高さがあるときは何もしない（transform を外すだけ）。 */
function keepCenterOffSeat() {
  const center = dom.centerArea;
  if (!center) return;
  center.style.removeProperty('transform');
  if (!dom.screenTable || dom.screenTable.classList.contains('hidden')) return;
  // PC はページスクロール前提なので、固定レイアウトのモバイルだけで補正する
  if (!window.matchMedia('(max-width: 640px)').matches) return;
  const seat0 = dom.seats[0];
  if (!seat0) return;
  const overlap = dom.bottomCenter.getBoundingClientRect().bottom - seat0.getBoundingClientRect().top;
  if (overlap > -4) center.style.transform = `translateY(${-Math.ceil(overlap + 4)}px)`; // 4px の余白を確保
}

const FAN_CAP = 6; // ファンに表示する伏せカードの上限枚数（狭い画面ではCSSでさらに減らし、超過分は枚数表記で示す）

function renderSeats(game) {
  for (let s = 1; s < game.numPlayers; s++) {
    const p = game.players[s];
    const panel = document.createElement('div');
    panel.className = 'seat-panel';
    panel.innerHTML =
      `<div class="seat-avatar">${avatarForSeat(s)}</div>` +
      `<div class="seat-name">${p.name}${game.dealer === s ? '<span class="dealer-mark">親</span>' : ''}</div>` +
      `<div class="seat-score">${p.score} 点</div>`;

    // 手札数: パネルの外（下）に、伏せカードを少しずらして重ねたファン＋枚数を並べる
    const handOut = document.createElement('div');
    handOut.className = 'seat-hand-out';
    const fan = document.createElement('div');
    fan.className = 'seat-hand-fan';
    fan.setAttribute('aria-hidden', 'true');
    const shownCount = dealView ? dealView.counts[s] : p.hand.length;
    const shown = Math.min(shownCount, FAN_CAP);
    for (let i = 0; i < shown; i++) {
      fan.appendChild(createFaceDownCard());
    }
    handOut.appendChild(fan);
    const count = document.createElement('div');
    count.className = 'seat-count';
    count.textContent = `${shownCount}枚`;
    handOut.appendChild(count);

    dom.seats[s].innerHTML = '';
    dom.seats[s].appendChild(panel);
    dom.seats[s].appendChild(handOut);
  }
}

/** 指定シートのパネル付近に派手な吹き出し（「ドボン！」／「返し！」）を表示（約0.6秒で自動除去） */
function showCallBubble(seat, text = 'ドボン！', variant = '') {
  const panel = dom.seats[seat];
  if (!panel) return;
  const rect = panel.getBoundingClientRect();
  const below = rect.top < 140; // 画面上部のパネルでは下側に配置
  const el = document.createElement('div');
  el.className = `dubon-bubble ${variant} ${below ? 'below' : 'above'}`;
  el.textContent = text;
  el.style.left = `${rect.left + rect.width / 2}px`;
  el.style.top = below ? `${rect.bottom + 6}px` : `${rect.top - 6}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 700);
}

/** カードを fromRect から toRect へ飛ばして見せる（配牌アニメーション用） */
function flyCard(fromRect, toRect, el, durMs) {
  el.classList.add('card-fly');
  el.style.transition = `translate ${durMs}ms ease-in-out`;
  const fx = fromRect.left + fromRect.width / 2;
  const fy = fromRect.top + fromRect.height / 2;
  el.style.left = `${fx}px`;
  el.style.top = `${fy}px`;
  document.body.appendChild(el);
  const tx = toRect.left + toRect.width / 2 - fx;
  const ty = toRect.top + toRect.height / 2 - fy;
  requestAnimationFrame(() => {
    el.style.translate = `${tx}px ${ty}px`;
  });
  setTimeout(() => el.remove(), durMs + 40);
}

function renderHand(game) {
  const seatEl = dom.seats[0];
  const human = game.players[0];
  const isTurn = !dealView && game.phase === 'turn' && game.currentSeat === 0;
  const legalIds = new Set(isTurn ? game.legalPlays(0).map((c) => c.id) : []);

  seatEl.innerHTML = '';
  const panel = document.createElement('div');
  panel.className = 'seat-panel';
  panel.innerHTML =
    `<div class="seat-avatar">${avatarForSeat(0)}</div>` +
    `<div class="seat-name">あなた${game.dealer === 0 ? '<span class="dealer-mark">親</span>' : ''}</div>` +
    `<div class="seat-score">${human.score} 点</div>`;
  seatEl.appendChild(panel);

  const handEl = document.createElement('div');
  handEl.className = 'hand';
  const shownHand = dealView ? human.hand.slice(0, dealView.humanShown) : human.hand;
  shownHand.forEach((card) => {
    const el = createCardElement(card);
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    if (isTurn && legalIds.has(card.id)) {
      el.classList.add('legal');
      el.addEventListener('click', () => controller.humanPlayCard(card));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          controller.humanPlayCard(card);
        }
      });
    } else {
      el.classList.add('dimmed');
    }
    handEl.appendChild(el);
  });
  seatEl.appendChild(handEl);
  fitHandOverlap();
}

/** 手札の重なりを枚数に応じて自動調整（モバイル）: 全カードがコンテナ幅に収まる
 *  間隔（--hand-step）を計算して設定する。余裕があれば重なりゼロ（間隔＝札幅）で
 *  配置し、とても大きな手でも最低10px確保して画面内に収める。CSS 側は calc で参照する。 */
function fitHandOverlap() {
  const seatEl = dom.seats[0];
  const handEl = seatEl && seatEl.querySelector('.hand');
  if (!handEl) return;
  handEl.style.removeProperty('--hand-step');
  const n = handEl.children.length;
  if (n < 2) return;
  const cardW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-w')) || 46;
  const avail = (seatEl && seatEl.clientWidth) || handEl.clientWidth; /* 親（グリッドで引き伸ばされる席箱）の幅を測る: 手札箱は重なりで縮むため自己測定だとループする */
  if (avail <= 0) return;
  const step = Math.max(10, Math.min((avail - cardW) / (n - 1), cardW));
  handEl.style.setProperty('--hand-step', step + 'px');
}

window.addEventListener('resize', fitHandOverlap);
window.addEventListener('resize', keepCenterOffSeat);

function renderField(game) {
  dom.fieldTop.innerHTML = '';
  dom.fieldHistory.innerHTML = '';
  if (dealView && dealView.fieldHidden) return; // 配牌中: 開始札をめくるまで場は空
  if (game.field.length === 0) return;
  const top = game.field[game.field.length - 1];
  dom.fieldTop.appendChild(createCardElement(top, { large: true }));

  // 履歴: 古い札→新しい札の順に左から並べ、古い札ほど薄く表示する。
  const history = game.field.slice(0, -1).slice(-6);
  const n = history.length;
  history.forEach((card, i) => {
    const el = createCardElement(card);
    el.style.opacity = String(0.4 + (0.5 * (i + 1)) / n);
    dom.fieldHistory.appendChild(el);
  });
}

function renderDeck(game) {
  dom.deckPile.innerHTML = '';
  const stack = Math.min(3, Math.max(1, Math.ceil(game.deck.length / 12)));
  for (let i = 0; i < stack; i++) {
    const el = createFaceDownCard();
    el.style.transform = `translate(${i * 2}px, ${-i * 2}px)`;
    dom.deckPile.appendChild(el);
  }
  const dealt = dealView
    ? dealView.counts[0] + dealView.counts[1] + dealView.counts[2] + dealView.counts[3]
    : 0;
  const inDeckExtra = dealView ? HAND_SIZE * NUM_PLAYERS - dealt + (dealView.fieldHidden ? 1 : 0) : 0;
  dom.deckCount.textContent = `山札 ${game.deck.length + inDeckExtra}`;
}

function renderDirection(game) {
  dom.directionIndicator.textContent = game.direction === 1 ? '↻ 時計回り' : '↺ 反時計回り';
}

function renderIndicators(game) {
  dom.indicatorArea.innerHTML = '';
  if (game.lock) {
    const el = document.createElement('div');
    el.className = 'indicator lock';
    const rankLabel = game.lock.rank === 1 ? 'A' : '2';
    el.textContent = `ロック: ${rankLabel} のみ / 引き ${lockDrawCount(game.lock)} 枚`;
    dom.indicatorArea.appendChild(el);
  }
  if (game.designatedSuits != null && game.designatedSuits.length > 0) {
    const el = document.createElement('div');
    el.className = 'indicator suit';
    el.textContent = `指定スート: ${game.designatedSuits.map((s) => SUITS[s]).join('')}`;
    dom.indicatorArea.appendChild(el);
  }
  // ドボンの見送り: 場札の数字が変わるまでドボンできない
  const hs = game.humanSeat;
  const fi = hs != null ? game.fieldInfo() : null;
  if (hs != null && fi && game.isDubonMuted(hs) && handCanDubon(game.players[hs].hand, fi.rank)) {
    const el = document.createElement('div');
    el.className = 'indicator pass';
    el.textContent = `見送り中: ${rankLabel(fi.rank)} はドボン不可（数字が変わるまで）`;
    dom.indicatorArea.appendChild(el);
  }
}

function renderControls(game) {
  if (dealView) {
    dom.btnDubon.classList.remove('ready');
    dom.btnDubon.disabled = true;
    dom.btnDraw.disabled = true;
    return;
  }
  // 返しボタンモード: ボタンの見た目とクリックは Controller の返しフローが管理（ここでは上書きしない）
  if (controller && controller.gaeshiMode) {
    dom.btnDraw.disabled = true;
    return;
  }
  const canDubon = game.phase === 'turn' && game.canDubon(0);
  dom.btnDubon.classList.toggle('ready', canDubon);
  dom.btnDubon.disabled = !canDubon;

  const canDraw = game.phase === 'turn' && game.currentSeat === 0 && game.canDraw(0);
  dom.btnDraw.disabled = !canDraw;
}

function updateActiveSeats(game) {
  for (let s = 0; s < game.numPlayers; s++) {
    const isActive = !dealView && game.phase === 'turn' && game.currentSeat === s;
    dom.seats[s].classList.toggle('active', isActive);
  }
}

// ---------- オーバーレイ ----------

function showOverlay(html) {
  dom.overlayContent.innerHTML = html;
  dom.overlay.classList.remove('hidden');
}

function hideOverlay() {
  dom.overlay.classList.add('hidden');
  dom.overlayContent.innerHTML = '';
}

function showGameOverOverlay(game, result, nextLabel, onNext) {
  const reasonText =
    result.reason === 'dubon' ? (result.hasGaeshi ? 'ドボン返し！' : 'ドボン！') : '山札切れ';

  let rows = '';
  for (const p of game.players) {
    const isWinner = result.winners.includes(p.seat);
    const isLoser = result.losers.includes(p.seat);
    const isIdle = Array.isArray(result.idle) && result.idle.includes(p.seat);
    const handData = result.hands.find((h) => h.seat === p.seat);
    const handHtml = handData.hand.map((c) => cardHtml(c)).join('');
    const penalty = isLoser || isIdle ? `+${p.lastPenalty}` : '—';
    const tag = isWinner
      ? '<span class="winner-tag">勝ち</span>'
      : isLoser
        ? '<span class="penalty">負け</span>'
        : '';
    rows +=
      `<tr>` +
      `<td>${avatarForSeat(p.seat)} ${p.name} ${tag}</td>` +
      `<td><div class="hand-cards">${handHtml}</div></td>` +
      `<td class="${isLoser || isIdle ? 'penalty' : ''}">${penalty}</td>` +
      `<td>${p.score}</td>` +
      `</tr>`;
  }

  const simTag = result.simultaneousDubons > 1 ? `（同時ドボン ×${result.simultaneousDubons}）` : '';

  showOverlay(
    `<h2>ゲーム終了 — ${reasonText}${simTag}</h2>` +
      `<table class="result-table">` +
      `<thead><tr><th>プレイヤー</th><th>手札</th><th>ペナルティ</th><th>合計点</th></tr></thead>` +
      `<tbody>${rows}</tbody>` +
      `</table>` +
      `<div class="overlay-actions"><button class="btn btn-primary" id="btn-next">${nextLabel}</button></div>`,
  );
  document.getElementById('btn-next').addEventListener('click', () => {
    hideOverlay();
    onNext();
  });
}

function showMatchOverOverlay(game, end, stats, onRestart) {
  const names = game.players.map((p) => p.name);
  const winnerNames = end.winners.map((s) => names[s]).join('、');
  const sorted = game.players
    .map((p) => ({ seat: p.seat, score: p.score }))
    .sort((a, b) => a.score - b.score);

  let rows = '';
  sorted.forEach((r, i) => {
    const isChamp = end.winners.includes(r.seat);
    rows +=
      `<tr>` +
      `<td>${i + 1}</td>` +
      `<td>${avatarForSeat(r.seat)} ${names[r.seat]}</td>` +
      `<td>${r.score}</td>` +
      `<td>${isChamp ? '<span class="winner-tag">優勝</span>' : ''}</td>` +
      `</tr>`;
  });

  // マッチ統計: 総ゲーム数・勝利数/率・敗北数/率（率は括弧書き）・返し回数
  let statRows = '';
  for (const p of game.players) {
    const s = p.seat;
    statRows +=
      `<tr>` +
      `<td>${avatarForSeat(s)} ${names[s]}</td>` +
      `<td>${stats.wins[s]} (${rateText(stats.wins[s], stats.games)})</td>` +
      `<td>${stats.losses[s]} (${rateText(stats.losses[s], stats.games)})</td>` +
      `<td>${stats.gaeshis[s]}</td>` +
      `</tr>`;
  }

  const tieNote = end.winners.length > 1 ? '（同点 — 同時優勝）' : '';
  showOverlay(
    `<h2>マッチ終了</h2>` +
      `<p>優勝: <strong>${winnerNames}</strong>${tieNote}</p>` +
      `<table class="result-table">` +
      `<thead><tr><th>順位</th><th>プレイヤー</th><th>点数</th><th></th></tr></thead>` +
      `<tbody>${rows}</tbody>` +
      `</table>` +
      `<h3 class="stats-title">マッチ統計（全 ${stats.games} ゲーム）</h3>` +
      `<table class="result-table stats-table">` +
      `<thead><tr><th>プレイヤー</th><th>勝利</th><th>敗北</th><th>返し</th></tr></thead>` +
      `<tbody>${statRows}</tbody>` +
      `</table>` +
      `<p class="stats-note">勝利＝ドボンまたはドボン返しで勝った数。敗北＝ドボンまたはドボン返しで負けた数。返し＝ドボン返しの成功数（勝利に含む）。</p>` +
      `<div class="overlay-actions">` +
      `<button class="btn" id="btn-back-menu">メニューに戻る</button>` +
      `<button class="btn btn-primary" id="btn-restart">もう一度</button>` +
      `</div>`,
  );
  document.getElementById('btn-back-menu').addEventListener('click', () => {
    hideOverlay();
    backToMenu();
  });
  document.getElementById('btn-restart').addEventListener('click', () => {
    hideOverlay();
    onRestart();
  });
}

/** マッチ終了ダイアログからタイトル画面へ戻る（コントローラとタイマーを破棄） */
function backToMenu() {
  if (controller) {
    controller.clearTimers();
    controller = null;
  }
  showScreen('title');
}

function showRulesOverlay() {
  showOverlay(
    `<h2>ルール</h2>` +
      `<div class="rules-section"><h3>目的</h3>` +
      `<p>「ドボン」（またはドボン返し）を最初に宣言した人がそのゲームの勝ちです。誰かが ${getTargetScore()} 点に達するとマッチ終了で、<strong>最低点</strong>が優勝します（同点は同時優勝）。</p></div>` +
      `<div class="rules-section"><h3>遊び方</h3><ul>` +
      `<li>各プレイヤーに5枚配り、山札の一番上を開始札として場に出します。</li>` +
      `<li>手番では、場札と同じ<strong>スートまたは数字</strong>のカードを出すか、<strong>引く</strong>。出せるカードがあっても<strong>引けます</strong>（出す義務はありません）。</li>` +
      `<li><strong>ドボン</strong>: 場札の数字が、自分の手札全カードの数字の合計に一致したら「ドボン！」と宣言。手札を公開して勝ち、場札の持ち主が負け。</li>` +
      `<li><strong>ドボン返し</strong>: ドボンされた場札の持ち主も合計が一致なら反撃して勝ち！</li>` +
      `<li><strong>ドボンの見送り</strong>: 場札が出されたときドボンできたのにしなかった人、その場札の数字が変わるまでドボンできません。同じ数字の札が続けて出られても不可です。</li>` +
      `</ul></div>` +
      `<div class="rules-section"><h3>特殊カード</h3><ul class="special-list">` +
      `<li><strong>A（1）</strong>: 次は A だけ出せる。出せなければ引く（連鎖で 1,2,3…枚）。</li>` +
      `<li><strong>2</strong>: 次は 2 だけ出せる。引く際は倍々（2,4,8…枚）。</li>` +
      `<li><strong>3</strong>: 次のプレイヤーをスキップ。</li>` +
      `<li><strong>8</strong>: ワイルド。どの場にも出せる（A/2 のロックが掛かっている間だけ出せない）。次のスートを自由に指定（複数選択可）。</li>` +
      `<li><strong>9</strong>: 手番の向きを反転。</li>` +
      `</ul></div>` +
      `<div class="rules-section"><h3>点数</h3>` +
      `<p>敗者のペナルティ ＝ 手札の点数合計 × 2^(2と8の枚数) × 10^(同時ドボン数) ×（ドボン返しなら10）。ドボンに関係しなかった人も手札合計 × 2^(2と8の枚数) を加点（例: A,3,8,K → (15+3+8+10)×2 = 72点）。点数値: A=15、2〜10は数字どおり、J/Q/K=10。</p></div>` +
      `<div class="overlay-actions"><button class="btn btn-primary" id="btn-rules-close">閉じる</button></div>`,
  );
  document.getElementById('btn-rules-close').addEventListener('click', hideOverlay);
}

function showSettingsOverlay() {
  const sec = Math.round(settings.dubonWindowMs / 1000);
  showOverlay(
    `<h2>設定</h2>` +
      `<div class="setting-row">` +
      `<label>ドボン返し有効時間: <span id="set-window-label">${sec}</span> 秒</label>` +
      `<input type="range" id="set-window" min="1" max="10" step="1" value="${sec}">` +
      `</div>` +
      `<div class="setting-row">` +
      `<label>ゴール点数: <span id="set-goal-label">${getTargetScore()}</span> 点</label>` +
      `<input type="range" id="set-goal" min="${TARGET_SCORE_MIN}" max="${TARGET_SCORE_MAX}" step="${TARGET_SCORE_STEP}" value="${getTargetScore()}">` +
      `</div>` +
      `<div class="setting-row">` +
      `<label>AI思考時間</label>` +
      `<span class="setting-radios">` +
      `<label><input type="radio" name="set-ai-delay" value="short" ${settings.aiDelayKey === 'short' ? 'checked' : ''}> 短い</label>` +
      `<label><input type="radio" name="set-ai-delay" value="medium" ${settings.aiDelayKey === 'medium' ? 'checked' : ''}> やや長い</label>` +
      `<label><input type="radio" name="set-ai-delay" value="long" ${settings.aiDelayKey === 'long' ? 'checked' : ''}> 長い</label>` +
      `</span>` +
      `</div>` +
      `<div class="setting-row">` +
      `<label>サウンドエフェクト</label>` +
      `<label><input type="checkbox" id="set-sound" ${isSoundEnabled() ? 'checked' : ''}> 有効</label>` +
      `</div>` +
      `<p class="setting-note">OFF にすると効果音なしに戻ります。Mキー／ヘッダーの🔊ボタンでも即切替できます。</p>` +
      `<div class="overlay-actions"><button class="btn btn-primary" id="btn-settings-close">閉じる</button></div>`,
  );
  const slider = document.getElementById('set-window');
  slider.addEventListener('input', () => {
    settings.dubonWindowMs = parseInt(slider.value, 10) * 1000;
    document.getElementById('set-window-label').textContent = slider.value;
  });
  const goalSlider = document.getElementById('set-goal');
  goalSlider.addEventListener('input', () => {
    const v = setTargetScore(parseInt(goalSlider.value, 10));
    saveTargetScore(v);
    goalSlider.value = String(v);
    document.getElementById('set-goal-label').textContent = String(v);
    dom.targetScore.textContent = String(v); // ヘッダーの表示も即更新
  });
  for (const radio of document.querySelectorAll('input[name="set-ai-delay"]')) {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        settings.aiDelayKey = radio.value;
        saveAiDelaySetting(radio.value); // localStorage に永続化
      }
    });
  }
  const soundCb = document.getElementById('set-sound');
  soundCb.addEventListener('change', () => {
    setSoundEnabled(soundCb.checked);
    if (soundCb.checked) unlockAudio();
    updateSoundButton();
  });
  document.getElementById('btn-settings-close').addEventListener('click', hideOverlay);
}

// ---------- ゲームコントローラ ----------

class Controller {
  constructor(rng) {
    this.rng = rng;
    this.scores = [0, 0, 0, 0];
    this.matchStats = createMatchStats(NUM_PLAYERS); // マッチ統計（マッチ終了画面のまとめ用）
    this.shuffleAiSeats(); // AI の席順をランダム化
    this.dealer = rng.int(NUM_PLAYERS);
    this.gameNumber = 0;
    this.game = null;
    this.ais = null;
    this.timers = [];
    this.inputEnabled = false;
    this.pendingEight = null;
    this.gaeshiTimer = null;
    this.gaeshiMode = false;   // 「ドボン返し!」ボタンモード（返しダイアログの代替）
    this.gaeshiResolve = null; // 現在のウィンドウの返し確定関数
    this.dubonEvalPending = false; // AI ドボン評価ディレイの待ち状態か
    this.pendingDubonEval = null;  // 評価ディレイ対象の AI シート
  }

  /** AI の席順をランダム化（人間はシート0固定。マッチ開始・再マッチ時に呼ぶ） */
  shuffleAiSeats() {
    this.aiIdentityBySeat = [null, ...this.rng.shuffle([0, 1, 2])];
  }

  /** シートごとのプレイヤー名（AI名は席割り当てに従う） */
  playerNames() {
    return ['あなた', ...this.aiIdentityBySeat.slice(1).map((id) => AI_IDENTITIES[id].name)];
  }

  createAIs() {
    const ais = [null];
    for (let s = 1; s < NUM_PLAYERS; s++) {
      ais[s] = AI_IDENTITIES[this.aiIdentityBySeat[s]].create(this.rng);
    }
    return ais;
  }

  startGame() {
    this.gameNumber++;
    this.clearTimers();
    this.dubonEvalPending = false;
    this.pendingDubonEval = null;
    this.game = new Game({
      rng: this.rng,
      numPlayers: NUM_PLAYERS,
      humanSeat: 0,
      dealer: this.dealer,
      startingScores: this.scores.slice(),
      names: this.playerNames(), // AI名は席割り当てに従う
    });
    this.ais = this.createAIs();
    clearLog();
    addLog(`--- ゲーム ${this.gameNumber} 開始（親: ${this.game.players[this.dealer].name}）---`, true);
    this.game.startGame();
    if (this.game.field[0].rank === 8) {
      addLog('開始札が 8 でした：全スート指定。親はどの札でも出せます', true);
    }
    this.runDealAnimation(() => this.afterStateChange());
  }

  /** 配牌アニメーション: 親の左から各プレイヤーへ1枚ずつ配り、最後に開始札をめくる */
  runDealAnimation(onDone) {
    const game = this.game;
    dealView = { counts: [0, 0, 0, 0], humanShown: 0, fieldHidden: true };
    this.inputEnabled = false;
    setStatus('カードを配っています…');
    renderAll(game);

    // 親の左（手番の向き）から順に、1枚×HAND_SIZEラウンド
    const order = [];
    let s = nextSeat(game.dealer, game.direction, game.numPlayers);
    for (let i = 0; i < HAND_SIZE; i++) {
      order.push(s);
      s = nextSeat(s, game.direction, game.numPlayers);
    }
    const STEP_MS = 140; // 1枚あたりの間隔（人間の目に見える速度）
    const FLY_MS = 300;  // 1枚の移動時間

    const step = (i) => {
      if (i >= order.length) {
        this.addTimer(setTimeout(() => this.flipOpeningCard(onDone), 260));
        return;
      }
      const seat = order[i];
      const card = game.players[seat].hand[dealView.counts[seat]];
      const isHuman = seat === game.humanSeat;
      const flyEl = isHuman ? createCardElement(card) : createFaceDownCard();
      sfxDeal();
      flyCard(
        dom.deckPile.getBoundingClientRect(),
        dom.seats[seat].getBoundingClientRect(),
        flyEl,
        FLY_MS,
      );
      this.addTimer(
        setTimeout(() => {
          dealView.counts[seat]++;
          if (isHuman) dealView.humanShown++;
          renderAll(game);
        }, FLY_MS - 30),
      );
      this.addTimer(setTimeout(() => step(i + 1), STEP_MS));
    };
    this.addTimer(setTimeout(() => step(0), 350));
  }

  /** 開始札を山札から場へめくってから、ゲームを開始する */
  flipOpeningCard(onDone) {
    const game = this.game;
    const fieldArea = dom.fieldTop.parentElement;
    flyCard(
      dom.deckPile.getBoundingClientRect(),
      fieldArea.getBoundingClientRect(),
      createFaceDownCard(),
      320,
    );
    this.addTimer(
      setTimeout(() => {
        dealView.fieldHidden = false;
        renderAll(game); // 開始札が場に出る
        const topEl = dom.fieldTop.firstElementChild;
        if (topEl) topEl.classList.add('flip-in');
        this.addTimer(
          setTimeout(() => {
            dealView = null;
            onDone();
          }, 480),
        );
      }, 340),
    );
  }

  afterStateChange() {
    const game = this.game;
    this.clearTimers();
    renderAll(game);

    if (game.phase === 'gameOver') {
      this.handleGameOver();
      return;
    }
    if (game.phase === 'dubon') {
      this.showDubonCallThenWindow();
      return;
    }

    // AI のドボン判定: ディレイを挟んでから進め、人間も同時にドボンできるようにする
    const dubboners = this.collectAiDubboners();
    if (dubboners.length > 0) {
      this.inputEnabled = false; // 評価ディレイ中は出し／引きを遮断（ドボンボタンは使えるまま）
      dom.btnDraw.disabled = true;
      const seat = game.currentSeat;
      if (game.canDubon(game.humanSeat)) {
        setStatus('ドボン可能！');
      } else if (seat === game.humanSeat) {
        setStatus('あなたの手番です');
      } else {
        setStatus(`${game.players[seat].name} が考え中…`);
      }
      this.dubonEvalPending = true;
      this.pendingDubonEval = dubboners; // 評価対象を確保（発動時の再抽選による揺れ・無限ループを防ぐ）
      // 人間が出した場札へのドボンでは固定500msで反応し、それ以外は通常の手番と同じランディレイ
      const delay = game.fieldOwner === game.humanSeat ? 500 : this.randomDelay();
      this.addTimer(setTimeout(() => this.aiDubonThenProceed(), delay));
      return;
    }

    const seat = game.currentSeat;
    if (seat === game.humanSeat) {
      this.inputEnabled = true;
      setStatus('あなたの手番です');
    } else {
      this.inputEnabled = false;
      setStatus(`${game.players[seat].name} が考え中…`);
      const delay = this.randomDelay();
      this.addTimer(setTimeout(() => this.aiAct(seat), delay));
    }
  }

  collectAiDubboners() {
    const game = this.game;
    const result = [];
    for (let s = 0; s < game.numPlayers; s++) {
      if (s === game.humanSeat) continue;
      if (!game.canDubon(s)) continue;
      const ai = this.ais[s];
      if (ai && ai.wantsDubon && !ai.wantsDubon(game, s)) continue;
      result.push(s);
    }
    return result;
  }

  /** 評価ディレイ経過後: AI のドボン判定（人間が既にドボンしていれば同時ドボンとして合流）し、フローを続行 */
  aiDubonThenProceed() {
    this.dubonEvalPending = false;
    const candidates = this.pendingDubonEval || [];
    this.pendingDubonEval = null;
    const game = this.game;
    if (game.phase === 'gameOver') return;
    if (game.phase === 'turn' || game.phase === 'dubon') {
      for (const s of candidates) {
        if (!game.canDubon(s)) continue; // 発動時点の合法性再検査
        game.callDubon(s);
        const line = pickLine(this.ais[s].name, 'dubon');
        addLog(`${game.players[s].name} がドボン！${line ? `「${line}」` : ''}`, true);
      }
    }
    this.afterStateChange();
  }

  aiAct(seat) {
    const game = this.game;
    if (game.phase !== 'turn' || game.currentSeat !== seat) return;
    const ai = this.ais[seat];
    let action;
    try {
      action = ai.decideAction(game, seat);
    } catch (e) {
      action = { type: 'draw' };
    }
    try {
      if (action.type === 'play') {
        game.play(seat, action.card, action.designatedSuit);
        onPlayEvent(this, seat, action.card);
      } else {
        game.draw(seat);
        sfxDraw();
        const line = pickLine(ai.name, 'draw');
        addLog(`${game.players[seat].name} が引いた${line ? `「${line}」` : ''}`);
      }
    } catch (e) {
      addLog(`エラー: ${e.message}`);
    }
    this.afterStateChange();
  }

  // ----- 人間の操作 -----

  humanPlayCard(card) {
    if (!this.inputEnabled) return;
    const game = this.game;
    if (game.phase !== 'turn' || game.currentSeat !== game.humanSeat) return;
    if (game.players[game.humanSeat].hand.length <= 1) {
      showToast('最後の1枚は出せません。山札を引いてください。');
      return;
    }
    // 合法性プリチェック（game.play の検証と同一基準）。
    // 薄暗いカードを番号キーで選んだ場合も、ピッカーを開かずにここで弾く。
    const legal = game.legalPlays(game.humanSeat);
    if (!legal.some((c) => c.id === card.id)) {
      if (card.rank === 8 && game.lock) {
        showToast('A / 2 のロックが掛かっている間は 8 を出せません');
      } else {
        showToast('そのカードは出せません');
      }
      return;
    }
    if (card.rank === 8) {
      this.pendingEight = card;
      this.showSuitPicker();
      return;
    }
    this.doHumanPlay(card, null);
  }

  doHumanPlay(card, designatedSuits) {
    const game = this.game;
    try {
      game.play(game.humanSeat, card, designatedSuits);
      this.inputEnabled = false;
      onPlayEvent(this, game.humanSeat, card);
      this.afterStateChange();
    } catch (e) {
      showToast(e.message);
    }
  }

  humanDraw() {
    if (!this.inputEnabled) return;
    const game = this.game;
    const seat = game.humanSeat;
    if (!game.canDraw(seat)) {
      showToast('今は引けません');
      return;
    }
    try {
      game.draw(seat);
      sfxDraw();
      this.inputEnabled = false;
      addLog('あなたが引いた');
      this.afterStateChange();
    } catch (e) {
      showToast(e.message);
    }
  }

  humanDubon() {
    const game = this.game;
    if (!game || game.phase !== 'turn') return;
    const seat = game.humanSeat;
    if (!game.canDubon(seat)) return;
    try {
      game.callDubon(seat);
      this.inputEnabled = false;
      addLog('あなたがドボン！', true);
      if (this.dubonEvalPending) {
        // AI ドボン評価ディレイ中: 評価完了まで待つ（AI も同時ドボンできる）
        renderAll(game);
      } else {
        this.afterStateChange();
      }
    } catch (e) {
      showToast(e.message);
    }
  }

  showSuitPicker() {
    const card = this.pendingEight;
    const selected = new Set(); // 最初は未選択（最低1つ選ぶまで確定できない）
    const buttons = SUITS.map(
      (s, i) =>
        `<button class="btn suit-btn ${i === 1 || i === 2 ? 'red' : ''}" data-suit="${i}">${s}</button>`,
    ).join('');
    showOverlay(
      `<h2>スートを指定</h2><p>8 を出しました。次のプレイヤーが従うスートを選んでください（複数選択可・最低1つ）。</p>` +
        `<div class="suit-picker">${buttons}</div>` +
        `<div class="overlay-actions">` +
        `<button class="btn" id="btn-suit-cancel">キャンセル</button>` +
        `<button class="btn" id="btn-suit-ok" disabled>指定して出す</button>` +
        `</div>`,
    );
    const okBtn = document.getElementById('btn-suit-ok');
    document.querySelectorAll('.suit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const suit = parseInt(btn.dataset.suit, 10);
        if (selected.has(suit)) {
          selected.delete(suit);
          btn.classList.remove('selected');
        } else {
          selected.add(suit);
          btn.classList.add('selected');
        }
        okBtn.disabled = selected.size === 0; // 最低1つのスートが選ばれていない間は非活性
      });
    });
    okBtn.addEventListener('click', () => {
      if (selected.size === 0) return; // 二重の安全策（ボタンは既に disabled のはず）
      hideOverlay();
      const suits = [...selected];
      this.pendingEight = null;
      if (card) this.doHumanPlay(card, suits);
    });
    document.getElementById('btn-suit-cancel').addEventListener('click', () => {
      hideOverlay();
      this.pendingEight = null;
    });
  }

  /** 「ドボン！」吹き出しを0.5秒表示してから、ドボンウィンドウ（返しプロンプト／解決）へ進む */
  showDubonCallThenWindow() {
    const game = this.game;
    this.inputEnabled = false;
    setStatus('ドボン！');
    const callers = Array.isArray(game.pendingDubons) ? game.pendingDubons : [];
    for (const s of callers) showCallBubble(s);
    // AI の宣言は音声ファイル＋決め音（AIごとの声）、人間の宣言は決め音のみ（吹き出し/ログがフィードバック）
    // 同時ドボン: AI 全呼び出し人の声を重ねる（BufferSource は各自独立・同時再生可）、決め音は1回
    const aiCallers = callers.filter((s) => s !== game.humanSeat);
    sfxDubonCall(aiCallers.map(voiceKeyForSeat));
    this.addTimer(setTimeout(() => this.runDubonWindow(), 500));
  }

  // ----- ドボンウィンドウ -----

  runDubonWindow() {
    const game = this.game;
    const fo = game.fieldOwner;

    if (fo === game.humanSeat && game.canGaeshi(fo)) {
      this.startGaeshiButton();
      return;
    }

    let accepted = false;
    if (fo != null && fo !== game.humanSeat && game.canGaeshi(fo)) {
      const ai = this.ais[fo];
      accepted = ai && ai.wantsGaeshi ? ai.wantsGaeshi(game, fo) : false;
    }
    if (accepted) {
      try {
        game.callGaeshi(fo);
        const line = pickLine(this.ais[fo].name, 'gaeshi');
        addLog(`${game.players[fo].name} がドボン返し！${line ? `「${line}」` : ''}`, true);
        showCallBubble(fo, '返し！', 'gaeshi');
        sfxGaeshiCall(voiceKeyForSeat(fo));
        setStatus('返し！');
      } catch (e) {
        /* 無視 */
      }
    } else if (fo === game.humanSeat) {
      addLog('あなたはドボン返しできません', true);
    }
    this.addTimer(
      setTimeout(() => {
        game.resolveDubon();
        this.afterStateChange();
      }, 1400),
    );
  }

  /** ドボン返し可能: 「ドボン!」ボタンを赤い「ドボン返し!」にする（返しダイアログの代替）。
   *  dubonWindowMs（既定3秒・設定可）間だけ有効。残秒をボタン文言に表示し、
   *  クリック（またはDキー）＝返し、タイムアウト＝負け扱いで「ドボン!」に戻って精算へ進む */
  startGaeshiButton() {
    const game = this.game;
    const totalSec = Math.max(1, Math.round(settings.dubonWindowMs / 1000));
    let remaining = totalSec;
    let resolved = false;
    const btn = dom.btnDubon;

    const resolve = (gaeshi) => {
      if (resolved) return;
      resolved = true;
      clearInterval(this.gaeshiTimer);
      this.gaeshiTimer = null;
      this.gaeshiMode = false;
      this.gaeshiResolve = null;
      btn.classList.remove('gaeshi');
      btn.textContent = 'ドボン!';
      const fo = game.humanSeat;
      const proceed = () => {
        game.resolveDubon();
        this.afterStateChange();
      };
      if (gaeshi) {
        try {
          game.callGaeshi(fo);
          addLog('あなたがドボン返し！', true);
          showCallBubble(fo, '返し！', 'gaeshi');
          sfxAccent();
          setStatus('返し！');
        } catch (e) {
          /* 無視 */
        }
        this.addTimer(setTimeout(proceed, 500));
      } else {
        proceed();
      }
    };
    this.gaeshiResolve = resolve;

    this.gaeshiMode = true;
    btn.classList.remove('ready');
    btn.classList.add('gaeshi');
    btn.disabled = false;
    btn.textContent = `ドボン返し！${remaining}`;
    this.gaeshiTimer = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        resolve(false);
        return;
      }
      btn.textContent = `ドボン返し！${remaining}`;
    }, 1000);
  }

  // ----- ゲーム終了・マッチ -----

  handleGameOver() {
    const game = this.game;
    const result = game.result;
    for (const p of game.players) this.scores[p.seat] = p.score;
    recordGameResult(this.matchStats, result); // マッチ統計を積み上げ（総ゲーム数・勝利・敗北）

    const end = evaluateMatchEnd(
      game.players.map((p) => ({ seat: p.seat, score: p.score })),
      getTargetScore(),
    );
    const nextLabel = end.ended ? 'マッチ結果へ' : '次のゲームへ';
    showGameOverOverlay(game, result, nextLabel, () => {
      if (end.ended) {
        showMatchOverOverlay(game, end, this.matchStats, () => this.restartMatch());
      } else {
        if (result.winners && result.winners.length) this.dealer = result.winners[0];
        this.startGame();
      }
    });
  }

  restartMatch() {
    this.scores = [0, 0, 0, 0];
    this.matchStats = createMatchStats(NUM_PLAYERS);
    this.shuffleAiSeats();
    this.gameNumber = 0;
    this.dealer = this.rng.int(NUM_PLAYERS);
    this.startGame();
  }

  addTimer(t) {
    this.timers.push(t);
  }

  clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    if (this.gaeshiTimer) {
      clearInterval(this.gaeshiTimer);
      this.gaeshiTimer = null;
    }
    if (this.gaeshiMode) {
      this.gaeshiMode = false;
      this.gaeshiResolve = null;
      dom.btnDubon.classList.remove('gaeshi');
      dom.btnDubon.textContent = 'ドボン!';
    }
  }

  randomDelay() {
    const [min, max] = AI_DELAY_PRESETS[settings.aiDelayKey];
    return min + Math.random() * (max - min);
  }
}

// ---------- 行動ログ（セリフ含む） ----------

function onPlayEvent(ctrl, seat, card) {
  sfxPlay(); // 札を出す音
  const game = ctrl.game;
  const p = game.players[seat];
  let msg = `${p.name} が ${cardLabel(card)} を出した`;

  const ai = ctrl.ais[seat];
  if (ai) {
    const isSpecial =
      card.rank === 1 || card.rank === 2 || card.rank === 3 || card.rank === 8 || card.rank === 9;
    const line = isSpecial ? pickLine(ai.name, 'special', card.rank) : pickLine(ai.name, 'play');
    if (line) msg += `「${line}」`;
  }
  if (card.rank === 9) msg += '（向き反転）';
  if (card.rank === 3) msg += '（次をスキップ）';
  if (card.rank === 1 || card.rank === 2) msg += `（ロック: ${card.rank === 1 ? 'A' : '2'} のみ）`;
  if (card.rank === 8 && game.designatedSuits != null && game.designatedSuits.length > 0) {
    msg += `（指定スート: ${game.designatedSuits.map((s) => SUITS[s]).join('')}）`;
  }

  const important = card.rank === 1 || card.rank === 2 || card.rank === 9;
  addLog(msg, important);
}

// ---------- 画面遷移・初期化 ----------

function showScreen(name) {
  dom.screenTitle.classList.toggle('hidden', name !== 'title');
  dom.screenTable.classList.toggle('hidden', name !== 'table');
}

/** サウンドの即切替（Mキー／ヘッダーの🔊ボタン）。localStorage に永続化。 */
function toggleSound() {
  const on = !isSoundEnabled();
  setSoundEnabled(on);
  if (on) unlockAudio();
  updateSoundButton();
  const cb = document.getElementById('set-sound');
  if (cb) cb.checked = on;
  showToast(on ? 'サウンド: 有効' : 'サウンド: 効果音なし');
}

/** ヘッダーのサウンドボタンアイコンを更新 */
function updateSoundButton() {
  const btn = document.getElementById('btn-sound');
  if (btn) btn.textContent = isSoundEnabled() ? '🔊' : '🔇';
}

function startMatch() {
  unlockAudio(); // ユーザー操作で AudioContext をアンロックし AI 音声をプリロード
  syncAppHeight(); // 画面遷移直前にも実表示域の高さへ合わせる（起動直後の値ズレ対策）
  showScreen('table');
  const rng = createRng();
  controller = new Controller(rng);
  controller.startGame();
}

/** PWA（ホーム画面起動）で「下端のセーフエリアが可視域の外」にあるかを判定し、
 *  #controls の env(safe-area-inset-bottom) パディング（二重取り）を外す。
 *  visualViewport がホームインジケーター領域を除外している場合、パディングは不要で、
 *  外した分だけレイアウトが下がり、ボタン下の余白が減り、場札とAI手札の重なりも緩和される。
 *  可視域が画面下端まで届いている場合（差が小さい）は何もしない。 */
function syncBottomReclaim() {
  const root = document.documentElement;
  root.classList.remove('reclaim-bottom');
  if (!window.matchMedia('(max-width: 640px)').matches) return;
  const standalone =
    window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (!standalone) return;
  const vv = window.visualViewport;
  const visibleBottom = vv ? vv.height + vv.offsetTop : window.innerHeight;
  const screenH = window.screen && window.screen.height ? window.screen.height : 0;
  if (screenH && screenH - visibleBottom >= 20) root.classList.add('reclaim-bottom');
}

/** #app の高さを実表示ビューポートに固定（iOS Safari / PWA の viewport-fit=cover 対策）。
 *  モバイルでは html/body が画面フル高さになり文書がスクロール可能になるため、Safari の
 *  ツールバー表示/非表示や配牌後の再描画で下端の「ドボン!/引く」がはみ出したりずれることが
 *  ある。visualViewport.height（px）で実ピクセル高を固定し、アプリが表示域内に収まるようにする。
 *  PWA（ホーム画面起動）では innerHeight / documentElement.clientHeight / 100vh が
 *  画面下の未描画帯（ステータスバーぶん）まで含む大きい値を返すことがあり、それを使うと
 *  ボタンが緑の帯に隠れる。そのため innerHeight は使わず、可視域そのものを示す
 *  visualViewport.height だけを使う。
 *  PC（>640px）ではインライン高さを外し、従来どおり CSS のページスクロールに任せる。 */
function syncAppHeight() {
  const app = document.getElementById('app');
  if (app) {
    if (!window.matchMedia('(max-width: 640px)').matches) {
      app.style.removeProperty('height');
    } else {
      const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      if (h > 0) app.style.height = `${Math.round(h)}px`;
    }
  }
  syncBottomReclaim();
  keepCenterOffSeat();
}

function init() {
  cacheDom();
  syncAppHeight();
  // 起動直後はビューポート確定前の値を掴むことがあるため、確定後に数回再同期する
  requestAnimationFrame(() => {
    syncAppHeight();
    requestAnimationFrame(syncAppHeight);
  });
  setTimeout(syncAppHeight, 400);
  window.addEventListener('resize', syncAppHeight);
  window.addEventListener('orientationchange', () => {
    syncAppHeight();
    requestAnimationFrame(syncAppHeight);
  });
  window.addEventListener('load', syncAppHeight);
  window.addEventListener('pageshow', syncAppHeight);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncAppHeight();
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncAppHeight);
    window.visualViewport.addEventListener('scroll', syncAppHeight);
  }
  initSound(); // サウンドマスタースイッチを読み込む（localStorage）
  loadTargetScoreSetting(); // ゴール点数を読み込む（localStorage）
  loadAiDelaySetting(); // AI思考時間を読み込む（localStorage）
  preloadCardImages(); // カード画像をプリロード（初表示の白フラッシュ防止）
  dom.targetScore.textContent = String(getTargetScore());
  document.getElementById('btn-sound').addEventListener('click', toggleSound);
  updateSoundButton();
  document.getElementById('btn-start').addEventListener('click', startMatch);
  document.getElementById('btn-rules').addEventListener('click', showRulesOverlay);
  document.getElementById('btn-settings').addEventListener('click', showSettingsOverlay);
  document.getElementById('btn-rules-table').addEventListener('click', showRulesOverlay);
  dom.btnDubon.addEventListener('click', () => {
    if (!controller) return;
    // 返しボタンモード: クリック＝返し。それ以外は通常のドボン宣言
    if (controller.gaeshiMode && controller.gaeshiResolve) controller.gaeshiResolve(true);
    else controller.humanDubon();
  });
  dom.btnDraw.addEventListener('click', () => controller && controller.humanDraw());

  document.addEventListener('keydown', (e) => {
    if (e.key === 'm' || e.key === 'M') {
      toggleSound(); // サウンドの即切替
      return;
    }
    if (!controller || !controller.game) return;
    if (e.key === 'd' || e.key === 'D') {
      // 返しボタンモードでは D キーも返しとして機能
      if (controller.gaeshiMode && controller.gaeshiResolve) controller.gaeshiResolve(true);
      else controller.humanDubon();
      return;
    }
    const num = parseInt(e.key, 10);
    if (!isNaN(num) && num >= 1) {
      const game = controller.game;
      const hand = game.players[0].hand;
      const idx = num - 1;
      if (idx < hand.length) controller.humanPlayCard(hand[idx]);
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}