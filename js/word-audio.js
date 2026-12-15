// 単語の発音音声（audio/配下の各単語IDに対応するmp3ファイル）の再生

// gTTSが子音クラスター・母音を正しく読み上げられなかった単語は、
// クメール語講師本人による録音音声に差し替え済み（2026-07-20時点で全件解消）
const AUDIO_UNAVAILABLE_WORD_IDS = new Set([]);

function hasWordAudio(wordId) {
  return !AUDIO_UNAVAILABLE_WORD_IDS.has(wordId);
}

let _wordAudioEl = null;

function playWordAudio(wordId) {
  if (_wordAudioEl) {
    _wordAudioEl.pause();
  }
  const el = new Audio(`audio/${wordId}.mp3`);
  _wordAudioEl = el;
  // v1.25.0〜: 鳴らなかったときに黙らない。それまでは失敗を捨てていて、押しても無反応に見えた
  el.play().catch((err) => {
    const name = err && err.name;
    // 次の音声に切り替えて止めた（AbortError）／押す前の自動再生をブラウザが止めた（NotAllowedError）は、知らせない
    if (name === "AbortError" || name === "NotAllowedError") return;
    if (_wordAudioEl !== el) return;
    showToast(
      navigator.onLine === false
        ? "電波がないため、発音を再生できませんでした。つながる所でもう一度押してください。"
        : "発音を読み込めませんでした。もう一度押してください。"
    );
  });
}
