// サウンドエフェクトモジュール（ハイブリッド方式）。
// - 札を出す・配る・引く音: Web Audio API による合成音（アセットファイル不要）
// - 「ドボン！」「返し！」コール: ブラウザ内蔵音声合成（TTS）＋合成の決め音
//
// すべての音はこのモジュールのマスタースイッチを通る。OFF のときは完全無音
// （AudioContext を生成せず、TTS も呼ばない）。
// 効果音なしに戻し方: Mキー／ヘッダーの🔊ボタン／設定画面のトグル
// （localStorage に永続化）。コードから完全撤去する場合は、このファイルと
// main.js の import・sfx 呼び出しを外すだけ。

const STORAGE_KEY = 'dobon.soundEnabled';

let enabled = true; // マスタースイッチ（初回はON）
let ctx = null; // AudioContext（遅延生成・ユーザー操作でアンロック）
let noiseBuf = null; // ホワイトノイズバッファ（共用）
let lastCardSfxAt = 0; // 札の音の間引き用タイムスタンプ
let jaVoiceCache = []; // 解決済み ja-JP 音声一覧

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
  if (!enabled) stopSpeech();
}

/** ユーザー操作（スタートクリック等）で呼ぶ: AudioContext をアンロックし TTS 音声を用意する */
export function unlockAudio() {
  if (!enabled) return;
  ensureCtx();
  warmVoices();
}

// ----- 合成SE -----

/** 札を出す音（中） */
export function sfxPlay() {
  cardSfx(0.5, 1.0);
}

/** 配牌の音（小） */
export function sfxDeal() {
  cardSfx(0.22, 1.15);
}

/** 引く音: アタックの遅い「サッ」という音（山札から札をめくる感じ） */
export function sfxDraw() {
  swishSfx(0.32);
}

/** ドボン宣言音: 決め音＋TTS「ドボン！」（AI の宣言用）。voiceHint: {voice, pitch} */
export function sfxDubonCall(voiceHint) {
  if (!enabled) return;
  sfxAccent();
  speakJa('ドボン！', voiceHint);
}

/** 返し宣言音: 決め音＋TTS「がえし！」（AI の宣言用）。voiceHint: {voice, pitch}
 *  漢字の「返し」はエンジンにより「かえし」と読まれるため、ひらがなで濁音発音を強制する */
export function sfxGaeshiCall(voiceHint) {
  if (!enabled) return;
  sfxAccent();
  speakJa('がえし！', voiceHint);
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
function cardSfx(vol, pitch) {
  if (!enabled) return;
  const now = performance.now();
  if (now - lastCardSfxAt < 45) return;
  lastCardSfxAt = now;
  ensureCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const dur = 0.09;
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
    const dur = 0.22; // 全体の長さ
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(2200 + Math.random() * 800, t);
    bp.frequency.exponentialRampToValueAtTime(700, t + dur); // 下へスイープして動きを出す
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

// ----- TTS（ブラウザ内蔵音声合成） -----

/** ja-JP 音声を解決する（非同期読み込み対応） */
function warmVoices() {
  if (!('speechSynthesis' in window)) return;
  try {
    const pick = () => {
      jaVoiceCache = window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang && v.lang.toLowerCase().startsWith('ja'));
    };
    pick();
    if (jaVoiceCache.length === 0) {
      window.speechSynthesis.addEventListener('voiceschanged', pick, { once: true });
    }
  } catch {
    /* 無視 */
  }
}

/** 声の好み別に音声を選ぶ: 'male' は男性声（Ichiro 等）、見つからなければ null。
 *  それ以外は最初の ja 音声（女性） */
function pickVoiceFor(pref) {
  if (jaVoiceCache.length === 0) return null;
  if (pref === 'male') {
    return jaVoiceCache.find((v) => /ichiro|keita|masaru|male/i.test(v.name)) || null;
  }
  return jaVoiceCache[0];
}

/** 日本語で話させる。前発話はキャンセルして重複を防ぐ。
 *  voiceHint: {voice, pitch}。'male' で男性声が無い場合はピッチを下げて近似（高低差は保つ） */
function speakJa(text, voiceHint) {
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    const pref = voiceHint ? voiceHint.voice : null;
    const voice = pickVoiceFor(pref);
    if (voice) u.voice = voice;
    const base = voiceHint && voiceHint.pitch != null ? voiceHint.pitch : 1.05;
    u.pitch = pref === 'male' && !voice ? Math.max(0.35, base * 0.55) : base;
    u.rate = 1.15;
    u.volume = 1;
    window.speechSynthesis.speak(u);
  } catch {
    /* 無視 */
  }
}

function stopSpeech() {
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch {
    /* 無視 */
  }
}