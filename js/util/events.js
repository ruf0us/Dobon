// 小さなイベントエミッタ。game.js が状態変化を通知し、ui/ai が購読する。

export function createEmitter() {
  const handlers = new Map();

  return {
    /** type: イベント名。解除関数を返す */
    on(type, fn) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(fn);
      return () => {
        const set = handlers.get(type);
        if (set) set.delete(fn);
      };
    },
    emit(type, payload) {
      const set = handlers.get(type);
      if (set) {
        for (const fn of [...set]) fn(payload);
      }
    },
    clear() {
      handlers.clear();
    },
  };
}

// 主なイベント名（documentation 用）:
// 'deal'        … 配布終了
// 'startCard'   … 開始札が場に出た
// 'turn'        … 手番開始 { seat }
// 'play'        … カードを出した { seat, card, effects }
// 'draw'        … 引いた { seat, count, reason }
// 'lock'        … 1/2 ロック状態の変化 { lock }
// 'direction'   … 向きが反転した { direction }
// 'skip'        … スキップされた { seat }
// 'suit'        … 8 でスートを指定した { seat, suit }
// 'dubon'       … ドボンがコールされた { seats }
// 'gaeshi'      … ドボン返しされた { seat }
// 'gameOver'    … ゲーム終了 { result }
// 'matchOver'   … マッチ終了 { winners }