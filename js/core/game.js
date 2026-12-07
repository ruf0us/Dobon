// ゲーム状態機械（1ゲーム = 配布からドボン／ドボン返し、または山札切れまで）。
// UI/AI 非依存。アクション駆動で、状態変化をイベントとして発火する。

import { createRng } from '../util/rng.js';
import { createEmitter } from '../util/events.js';
import { shuffledDeck } from './deck.js';
import { NUM_PLAYERS, HAND_SIZE } from './config.js';
import * as R from './rules.js';
import { computePenalty, computeIdlePenalty } from './scoring.js';

const MAX_TURNS = 1000; // 無限ループ防止のセーフティ（通常は到達しない）

const DEFAULT_NAMES = ['あなた', 'アツ', '静香', 'ポム'];

/** 8の指定スートを正規化する: null/空→defaultSuit、数値→[n]、配列→重複・不正値（0〜3以外）を除去 */
function normalizeSuits(value, defaultSuit) {
  let list = value;
  if (list == null) list = [defaultSuit];
  else if (!Array.isArray(list)) list = [list];
  list = [...new Set(list.filter((s) => Number.isInteger(s) && s >= 0 && s <= 3))];
  return list.length > 0 ? list : [defaultSuit];
}

export class Game {
  /**
   * @param {object} opts
   * @param {object} opts.rng シード付き乱数
   * @param {number} opts.numPlayers
   * @param {number|null} opts.humanSeat 人間の席（なしなら null）
   * @param {number} opts.dealer 親の席
   * @param {string[]} opts.names
   * @param {number[]} opts.startingScores 各プレイヤーの初期点数
   */
  constructor(opts = {}) {
    this.rng = opts.rng || createRng();
    this.emitter = createEmitter();
    this.numPlayers = opts.numPlayers || NUM_PLAYERS;
    this.humanSeat = opts.humanSeat != null ? opts.humanSeat : null;
    this.dealer = opts.dealer != null ? opts.dealer : 0;

    this.players = [];
    for (let i = 0; i < this.numPlayers; i++) {
      this.players.push({
        seat: i,
        name: (opts.names && opts.names[i]) || DEFAULT_NAMES[i] || `P${i}`,
        isHuman: i === this.humanSeat,
        personality: opts.personalities ? opts.personalities[i] : null,
        hand: [],
        score: (opts.startingScores && opts.startingScores[i]) || 0,
        lastPenalty: 0,
      });
    }

    this.deck = [];
    this.field = [];
    this.fieldOwner = null;
    this.dubonWindowOpen = false; // ドボンウィンドウ: 場札が出された直後のみ開く
    this.passedDubonRank = new Array(this.numPlayers).fill(null); // ドボン見送り: 見送った場札の数字（null=なし）
    this.designatedSuits = null; // 8 で指定されたスート群（number[]。null=指定なし）
    this.direction = 1; // 1=時計回り, -1=反時計回り
    this.lock = null; // null | { rank: 1|2, count }
    this.currentSeat = this.dealer;
    this.phase = 'idle'; // idle | turn | dubon | gameOver
    this.turnCount = 0;
    this.pendingDubons = [];
    this.gaeshiSeat = null;
    this.result = null;
  }

  // ---------- 参照 ----------

  fieldInfo() {
    return R.effectiveField(this.field, this.designatedSuits);
  }

  legalPlays(seat) {
    return R.legalPlays(this.players[seat].hand, this.fieldInfo(), this.lock);
  }

  /** その席が引けるか（手番でのみ。ロック中 or 出せるカードがないとき） */
  canDraw(seat) {
    if (this.phase !== 'turn' || seat !== this.currentSeat) return false;
    if (this.lock) return true; // ロック下では任意の引きも可
    return this.legalPlays(seat).length === 0;
  }

  /** その席がドボンできるか（場札が出された直後のウィンドウ中のみ。場札の持ち主はドボンできない） */
  canDubon(seat) {
    if (this.phase === 'gameOver') return false;
    if (!this.dubonWindowOpen) return false; // ウィンドウは場札が出された直後のみ開く
    if (seat === this.fieldOwner) return false;
    const fi = this.fieldInfo();
    if (!fi) return false;
    if (this.passedDubonRank[seat] === fi.rank) return false; // この数字を見送り済み: 数字が変わるまでドボン不可
    return R.canDubon(this.players[seat].hand, fi.rank);
  }

  /** その席が「ドボン見送り」状態か（場札の数字が変わるまでドボンできない） */
  isDubonMuted(seat) {
    const fi = this.fieldInfo();
    if (!fi) return false;
    return this.passedDubonRank[seat] === fi.rank;
  }

  /** その席（場札の持ち主）がドボン返しできるか */
  canGaeshi(seat) {
    if (this.phase !== 'dubon') return false;
    if (seat !== this.fieldOwner) return false;
    if (this.gaeshiSeat != null) return false;
    const fi = this.fieldInfo();
    if (!fi) return false;
    return R.canDubon(this.players[seat].hand, fi.rank);
  }

  // ---------- ゲーム開始 ----------

  startGame() {
    this.deck = shuffledDeck(this.rng);
    for (const p of this.players) {
      p.hand = [];
      p.lastPenalty = 0;
    }
    // 5枚ずつ配る
    for (let n = 0; n < HAND_SIZE; n++) {
      for (const p of this.players) {
        p.hand.push(this.deck.pop());
      }
    }
    // 開始札（山札の一番上を自動的に場へ）
    this.field = [this.deck.pop()];
    this.fieldOwner = this.dealer; // 開始札の「持ち主」は親（簡略化）
    this.dubonWindowOpen = false; // 開始札にはウィンドウを開かない（誰かが「出した」ものではない）
    this.passedDubonRank = new Array(this.numPlayers).fill(null); // 見送り記録をリセット
    this.designatedSuits = null;
    this.direction = 1;
    this.lock = null;
    this.pendingDubons = [];
    this.gaeshiSeat = null;
    this.turnCount = 0;
    this.result = null;

    this.emitter.emit('deal', {
      players: this.players.map((p) => ({ seat: p.seat, hand: p.hand.slice() })),
    });
    this.emitter.emit('startCard', { card: this.field[0], dealer: this.dealer });

    // 開始札の効果は通常の手番と同じく発動する
    const startCard = this.field[0];
    this.currentSeat = this.dealer;
    let skipDealer = false;
    if (startCard.rank === 1) {
      this.lock = { rank: 1, count: 1 };
      this.emitter.emit('lock', { lock: this.lock });
    } else if (startCard.rank === 2) {
      this.lock = { rank: 2, count: 1 };
      this.emitter.emit('lock', { lock: this.lock });
    } else if (startCard.rank === 9) {
      this.direction = -1;
      this.emitter.emit('direction', { direction: this.direction });
    } else if (startCard.rank === 3) {
      skipDealer = true;
    } else if (startCard.rank === 8) {
      // 開始札の8: 全スートを指定 → 親はどの札でも出せる
      this.designatedSuits = [0, 1, 2, 3];
      this.emitter.emit('suit', { seat: null, suits: this.designatedSuits });
    }
    if (skipDealer) {
      this.currentSeat = R.nextSeat(this.dealer, this.direction, this.numPlayers);
      this.emitter.emit('skip', { seat: this.dealer });
    }

    this.phase = 'turn';
    this.emitter.emit('turn', { seat: this.currentSeat });
    return this;
  }

  // ---------- アクション ----------

  play(seat, card, designatedSuits = null) {
    if (this.phase !== 'turn') throw new Error('手番フェーズではありません');
    if (seat !== this.currentSeat) throw new Error('そのプレイヤーの手番ではありません');
    const legal = this.legalPlays(seat);
    if (!legal.some((c) => c.id === card.id)) throw new Error('無効なカードです');

    // 直前の場札のウィンドウで見送った人: ドボン可能だった席を現在の場札の数字で記録
    if (this.dubonWindowOpen && this.field.length > 0) this.recordPassedDubon();

    const hand = this.players[seat].hand;
    const idx = hand.findIndex((c) => c.id === card.id);
    hand.splice(idx, 1);
    this.field.push(card);
    this.fieldOwner = seat;
    this.dubonWindowOpen = true; // ドボン可能ウィンドウを開く

    // 場札の数字が変わったら、見送り記録は解除される
    for (let s = 0; s < this.numPlayers; s++) {
      if (this.passedDubonRank[s] != null && this.passedDubonRank[s] !== card.rank) {
        this.passedDubonRank[s] = null;
      }
    }

    const effects = { rank: card.rank };
    this.designatedSuits = null; // 8 を出したときだけ設定

    let skipNext = false;
    if (card.rank === 8) {
      this.designatedSuits = normalizeSuits(designatedSuits, card.suit);
      effects.designatedSuits = this.designatedSuits;
      this.emitter.emit('suit', { seat, suits: this.designatedSuits });
    } else if (card.rank === 9) {
      this.direction *= -1;
      effects.direction = this.direction;
      this.emitter.emit('direction', { direction: this.direction });
    } else if (card.rank === 3) {
      skipNext = true;
    } else if (card.rank === 1 || card.rank === 2) {
      if (this.lock && this.lock.rank === card.rank) {
        this.lock = { rank: card.rank, count: this.lock.count + 1 };
      } else {
        this.lock = { rank: card.rank, count: 1 };
      }
      effects.lock = { ...this.lock };
      this.emitter.emit('lock', { lock: this.lock });
    }

    this.emitter.emit('play', { seat, card, effects });

    let next = R.nextSeat(seat, this.direction, this.numPlayers);
    if (skipNext) {
      this.emitter.emit('skip', { seat: next });
      next = R.nextSeat(next, this.direction, this.numPlayers);
    }
    this.currentSeat = next;
    this.turnCount++;

    this.checkTurnLimits();
    if (this.phase === 'turn') this.emitter.emit('turn', { seat: this.currentSeat });
    return this;
  }

  draw(seat) {
    if (this.phase !== 'turn') throw new Error('手番フェーズではありません');
    if (seat !== this.currentSeat) throw new Error('そのプレイヤーの手番ではありません');

    if (this.dubonWindowOpen) this.recordPassedDubon(); // 引きでウィンドウが閉じる前に見送りを記録
    this.dubonWindowOpen = false; // アクションでウィンドウを閉じる（引いた後はドボン不可）
    const hadLock = !!this.lock;
    const count = hadLock ? R.lockDrawCount(this.lock) : 1;
    const reason = hadLock ? 'lock' : 'normal';

    const drawn = this.drawCards(seat, count);
    if (drawn.length === 0) {
      // 引けない → ゲーム終了（手札最多枚数の人が敗者）
      this.endByExhaustion();
      return this;
    }
    if (hadLock) {
      this.lock = null;
      this.emitter.emit('lock', { lock: null });
    }
    this.emitter.emit('draw', { seat, count: drawn.length, reason });

    this.currentSeat = R.nextSeat(seat, this.direction, this.numPlayers);
    this.turnCount++;
    this.checkTurnLimits();
    if (this.phase === 'turn') this.emitter.emit('turn', { seat: this.currentSeat });
    return this;
  }

  drawCards(seat, count) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
      if (this.deck.length === 0) {
        if (!this.reshuffleField()) break;
      }
      drawn.push(this.deck.pop());
    }
    this.players[seat].hand.push(...drawn);
    return drawn;
  }

  /** 場札の一番上を残して残りをシャッフル。引けるなら true。 */
  reshuffleField() {
    if (this.field.length <= 1) return false;
    const top = this.field.pop();
    this.deck = this.rng.shuffle(this.field);
    this.field = [top];
    this.emitter.emit('reshuffle', { count: this.deck.length });
    return true;
  }

  /** 「ドボンの見送り」記録: ウィンドウ中にドボン可能だったのに叫ばなかった席を、現在の場札の数字で記録する */
  recordPassedDubon() {
    if (this.field.length === 0) return;
    const rank = this.field[this.field.length - 1].rank;
    for (let s = 0; s < this.numPlayers; s++) {
      if (s === this.fieldOwner) continue; // 持ち主はドボンできない（チャンスがない）
      if (this.passedDubonRank[s] === rank) continue; // 記録済み
      if (R.canDubon(this.players[s].hand, rank)) this.passedDubonRank[s] = rank;
    }
  }

  callDubon(seat) {
    if (this.phase === 'gameOver') throw new Error('ゲームはすでに終了しています');
    if (!this.canDubon(seat)) throw new Error('ドボンできません');
    if (!this.pendingDubons.includes(seat)) this.pendingDubons.push(seat);
    this.emitter.emit('dubon', { seat, seats: this.pendingDubons.slice() });
    this.phase = 'dubon';
    return this;
  }

  callGaeshi(seat) {
    if (this.phase !== 'dubon') throw new Error('ドボンフェーズではありません');
    if (!this.canGaeshi(seat)) throw new Error('ドボン返しできません');
    this.gaeshiSeat = seat;
    this.emitter.emit('gaeshi', { seat });
    return this;
  }

  /** ドボンの解決（ウィンドウ終了後に controller が呼ぶ） */
  resolveDubon() {
    const dubboners = this.pendingDubons.slice();
    const fieldOwner = this.fieldOwner;
    const hasGaeshi = this.gaeshiSeat != null;
    const simultaneousDubons = dubboners.length;

    let winners, losers;
    if (hasGaeshi) {
      // 場札の持ち主が返しで勝ち。ドボンした人たちが負け。
      winners = [fieldOwner];
      losers = dubboners;
    } else {
      // ドボンした人たちが勝ち。場札の持ち主が負け。
      winners = dubboners;
      losers = [fieldOwner];
    }

    this.applySettlement(losers, { simultaneousDubons, hasGaeshi });
    // ドボンに関係しなかった人（ドボンした人でも場札の持ち主でもない人）も手札合計を加点する
    const involved = new Set([...dubboners, fieldOwner]);
    for (const p of this.players) {
      if (involved.has(p.seat)) continue;
      const penalty = computeIdlePenalty(p.hand);
      p.score += penalty;
      p.lastPenalty = penalty;
    }
    this.phase = 'gameOver';
    this.result = {
      reason: 'dubon',
      winners,
      losers,
      idle: this.players.filter((p) => !involved.has(p.seat)).map((p) => p.seat),
      simultaneousDubons,
      hasGaeshi,
      hands: this.players.map((p) => ({ seat: p.seat, hand: p.hand.slice() })),
    };
    this.emitter.emit('gameOver', { result: this.result });
    return this.result;
  }

  applySettlement(losers, { simultaneousDubons, hasGaeshi }) {
    for (const seat of losers) {
      const p = this.players[seat];
      const penalty = computePenalty(p.hand, { simultaneousDubons, hasGaeshi });
      p.score += penalty;
      p.lastPenalty = penalty;
    }
  }

  /** 山札切れ／手番上限による終了。手札最多枚数の人が敗者（ドボンされた扱い）。 */
  endByExhaustion() {
    let maxCount = -1;
    for (const p of this.players) maxCount = Math.max(maxCount, p.hand.length);
    const losers = this.players.filter((p) => p.hand.length === maxCount).map((p) => p.seat);
    this.applySettlement(losers, { simultaneousDubons: 1, hasGaeshi: false });
    this.phase = 'gameOver';
    this.result = {
      reason: 'exhaustion',
      winners: [],
      losers,
      simultaneousDubons: 1,
      hasGaeshi: false,
      hands: this.players.map((p) => ({ seat: p.seat, hand: p.hand.slice() })),
    };
    this.emitter.emit('gameOver', { result: this.result });
    return this.result;
  }

  checkTurnLimits() {
    if (this.turnCount >= MAX_TURNS && this.phase !== 'gameOver') {
      this.endByExhaustion();
    }
  }
}