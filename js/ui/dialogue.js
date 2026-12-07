// AI セリフ集（個性の表現）。イベントごとに表示をランダムに選ぶ。

export const DIALOGUES = {
  アツ: {
    play: ['これで行く！', '食らえ！', '油断するなよ！', 'ここが分岐点だ！'],
    special: {
      9: ['方向を曲げる！', 'ひっくり返す！'],
      3: ['スキップ！', '離れろ！'],
      1: ['引き続けろ！', 'お仕置きだ！'],
      2: ['倍の苦痛だ！', '二段階のダメージだ！'],
      8: ['俺のスートでいく！', 'スートは俺が定める！'],
    },
    dubon: ['ドボン！ 捕まえた！', '待ってなかったか！'],
    gaeshi: ['甘いだ！ ドボン返し！', 'その気は読んだ！'],
    draw: ['引くか…', 'ははは、出せない'],
    win: ['はっ！ 勝った！', '読んだ通りだ！'],
    lose: ['くっそ…', '次は逃さない'],
  },
  静香: {
    play: ['これ。', 'ここで。', '計算の通り。'],
    special: {
      9: ['方向を…反転。', '戻します。'],
      3: ['スキップ。', 'お休みです。'],
      1: ['引いて。', '強制です。'],
      2: ['倍です。', '指数関数的に。'],
      8: ['このスを指定。', 'スートを固定します。'],
    },
    dubon: ['ドボン。数字が一致しました。', '数えていました。'],
    gaeshi: ['ドボン返し。計算どおり。', '予想通りでした。'],
    draw: ['引きます。', '必要です。'],
    win: ['計算どおりです。', '驚きはなし。'],
    lose: ['…私のミス。', '運の問題です。'],
  },
  ポム: {
    play: ['いっけー！', 'これね♪', 'よーい、ドン！'],
    special: {
      9: ['くるくる～♪', 'びゅーん！'],
      3: ['バイバーイ！', 'ふー、スキップ！'],
      1: ['ぎゅーって引く～', 'もっともっと！'],
      2: ['ばいばいダメージ！', 'うーん、倍々！'],
      8: ['色を選ぼー～', 'このスート！'],
    },
    dubon: ['ドボン〜☆', 'みっけた！'],
    gaeshi: ['えーっ？ ドボン返しだよ！', 'ふふー、勝てないよ～'],
    draw: ['引く～', 'あー、出られない'],
    win: ['やったー！ 勝った！', 'ラッキー！'],
    lose: ['えーっ！？', 'こんどは負けないよ～'],
  },
};

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * セリフを選ぶ。
 * @param {string} aiName アツ/静香/ポム
 * @param {string} event play/special/dubon/gaeshi/draw/win/lose
 * @param {number|null} rank special のときカードの rank
 */
export function pickLine(aiName, event, rank = null) {
  const pool = DIALOGUES[aiName];
  if (!pool) return null;
  if (event === 'special' && rank != null && pool.special && pool.special[rank]) {
    return pick(pool.special[rank]);
  }
  if (pool[event]) return pick(pool[event]);
  return null;
}