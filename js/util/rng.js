// シード付き乱数（mulberry32）。再現可能なシミュレーション／テスト用。
// 同一シードなら同一の乱数列を生成する。

export function createRng(seed = Date.now() >>> 0) {
  let a = seed >>> 0;

  function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    /** [0,1) の浮動小数点数 */
    next,
    /** [0, n) の整数 */
    int(n) {
      return Math.floor(next() * n);
    },
    /** 確率 p で true */
    chance(p) {
      return next() < p;
    },
    /** 配列からランダムに1要素 */
    pick(arr) {
      return arr[Math.floor(next() * arr.length)];
    },
    /** Fisher–Yates。元の配列は変更せずコピーを返す */
    shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}