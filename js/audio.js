// サウンドエフェクトモジュール（ハイブリッド方式）。
// - 札を出す・配る・引く音: Web Audio API による合成音（アセットファイル不要）
// - 「ドボン！」「返し！」コール: 事前生成の音声ファイル（samples/*.mp3）＋合成の決め音
//
// すべての音はこのモジュールのマスタースイッチを通る。OFF のときは完全無音
// （AudioContext を生成せず、音声ファイルも再生しない）。
// 効果音なしに戻し方: Mキー／ヘッダーの🔊ボタン／設定画面のトグル
// （localStorage に永続化）。コードから完全撤去する場合は、このファイルと
// main.js の import・sfx 呼び出しを外すだけ。

const STORAGE_KEY = 'dobon.soundEnabled';

let enabled = true; // マスタースイッチ（初回はON）
let ctx = null; // AudioContext（遅延生成・ユーザー操作でアンロック）
let noiseBuf = null; // ホワイトノイズバッファ（共用）
let lastCardSfxAt = 0; // 札の音の間引き用タイムスタンプ
let voiceBuffers = {}; // デコード済み AI 音声の AudioBuffer（キー: 'atsu_dobon' 等）
let activeVoices = []; // 再生中の音声 BufferSource（マスタースイッチ OFF で停止）

/** マスタースイッチの状態を読み込む（起動時1回） */
export function initSound() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v != null) enabled = v === '1';
  } catch {
    /* localStorage 不可でも無音設定は既定どおり */
  }
  return enabled;
}

/** サウンドが有効か */
export function isSoundEnabled() {
  return enabled;
}

/** マスタースイッチを設定（localStorage に永続化） */
export function setSoundEnabled(on) {
  enabled = !!on;
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    /* 無視 */
  }
  if (!enabled) stopVoices();
}

/** ユーザー操作（スタートクリック等）で呼ぶ: AudioContext をアンロックし音声ファイルを読み込む */
export function unlockAudio() {
  if (!enabled) return;
  ensureCtx();
  preloadVoices();
}

// ----- 合成SE -----

/** 札を出す音（中）: 周波数を少し低く、ディケイを少し長く */
export function sfxPlay() {
  cardSfx(0.5, 0.8, 0.12);
}

/** 配牌の音（小） */
export function sfxDeal() {
  cardSfx(0.22, 1.15);
}

/** 引く音: アタックの遅い「サッ」という音（山札から札をめくる感じ） */
export function sfxDraw() {
  swishSfx(0.32);
}

/** ドボン宣言音: 決め音＋AI 音声ファイル「ドボン！」（AI の宣言用）。
 *  keys: identity キー、またはキーの配列（同時ドボン: 決め音1回＋複数声を重ね、各々のゲインは声数で割りクリップを防止） */
export function sfxDubonCall(keys) {
  if (!enabled) return;
  sfxAccent();
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  const vol = list.length > 0 ? 1 / list.length : 1;
  for (const key of list) playVoice(key, 'dobon', vol);
}

/** 返し宣言音: 決め音＋AI 音声ファイル「ドボン返し！」（AI の宣言用）。key: atsu/shizuka/pom */
export function sfxGaeshiCall(key) {
  if (!enabled) return;
  sfxAccent();
  playVoice(key, 'gaeshi');
}

/** 決め音のみ（低音のドスン＋クラック）。人間の宣言など、声が不要な場面用 */
export function sfxAccent() {
  if (!enabled) return;
  ensureCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // 低いドスン: サイン波の周波数を 160Hz→55Hz へ下げる
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
    // クラック: 短いハイパスノイズ
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.28, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    src.connect(hp);
    hp.connect(g2);
    g2.connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.1);
  } catch {
    /* 音声エラーは無視 */
  }
}

/** 札の音: バンドパス・フィルターを掛けたノイズバースト（紙が擦れる音）。45ms 未満の間隔は間引く */
function cardSfx(vol, pitch, dur = 0.09) {
  if (!enabled) return;
  const now = performance.now();
  if (now - lastCardSfxAt < 45) return;
  lastCardSfxAt = now;
  ensureCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (1600 + Math.random() * 500) * pitch;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  } catch {
    /* 音声エラーは無視 */
  }
}

/** 滑る音: フィルターを下へスイープするバンドパスノイズ。線形の遅いアタックと長めの減衰で「サッ」感を出す */
function swishSfx(vol) {
  if (!enabled) return;
  const now = performance.now();
  if (now - lastCardSfxAt < 45) return;
  lastCardSfxAt = now;
  ensureCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const atk = 0.055; // アタック時間（出し・配牌の「パー」よりゆっくり）
    const dur = 0.18; // 全体の長さ（少し短く）
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(1800 + Math.random() * 800, t);
    bp.frequency.exponentialRampToValueAtTime(560, t + dur); // 下へスイープして動きを出す
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk); // 遅いアタック
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur); // なめらかな減衰
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  } catch {
    /* 音声エラーは無視 */
  }
}

function ensureCtx() {
  if (!ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    } catch {
      ctx = null;
    }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function getNoiseBuffer() {
  if (!noiseBuf) {
    const len = Math.floor(ctx.sampleRate * 0.5);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

// ----- AI 音声（音声ファイル再生） -----

const VOICE_KEYS = ['atsu', 'shizuka', 'pom']; // AI identity キー（samples/ のファイル名接頭辞）
const VOICE_TYPES = ['dobon', 'gaeshi']; // 宣言種別

/** 音声ファイル（samples/*.mp3）を事前読み込み＋デコードする。unlockAudio（ユーザー操作内）から呼ぶ。
 *  読み込み／デコードに失敗しても決め音（sfxAccent）が代替となりゲームは通常どおり進行する */
function preloadVoices() {
  if (!ctx) return;
  for (const k of VOICE_KEYS) {
    for (const t of VOICE_TYPES) {
      const id = `${k}_${t}`;
      if (voiceBuffers[id]) continue;
      fetch(`samples/${id}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((ab) => ctx.decodeAudioData(ab))
        .then((buf) => {
          voiceBuffers[id] = buf;
        })
        .catch(() => {
          /* 無視（決め音のみで代替） */
        });
    }
  }
}

/** AI 音声ファイルを再生する。key: identity キー（atsu/shizuka/pom）、type: 'dobon' | 'gaeshi'、
 *  vol: 音量（既定 1）。複数声を重ねるときは声数で割ってクリップ防止 */
function playVoice(key, type, vol = 1) {
  if (!enabled || !key || !ctx) return;
  const buf = voiceBuffers[`${key}_${type}`];
  if (!buf) return; // 未読込または失敗 → 決め音のみで代替
  try {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(ctx.destination);
    src.start();
    activeVoices.push(src);
    src.onended = () => {
      activeVoices = activeVoices.filter((s) => s !== src);
    };
  } catch {
    /* 音声エラーは無視 */
  }
}

/** 再生中の音声をすべて停止する（マスタースイッチ OFF 時） */
function stopVoices() {
  for (const src of activeVoices) {
    try {
      src.stop();
    } catch {
      /* 無視 */
    }
  }
  activeVoices = [];
}