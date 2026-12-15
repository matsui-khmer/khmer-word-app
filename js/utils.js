// 日付・配列操作の共通ヘルパー（DOM非依存）

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysISO(isoDate, days) {
  const d = new Date(isoDate + "T00:00:00");
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// isoDate2 - isoDate1 の日数差（isoDate2が未来なら正の値）
function diffDaysISO(isoDate1, isoDate2) {
  const d1 = new Date(isoDate1 + "T00:00:00");
  const d2 = new Date(isoDate2 + "T00:00:00");
  return Math.round((d2 - d1) / 86400000);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sample(arr, n) {
  return shuffle(arr).slice(0, n);
}

function formatStudyMinutes(totalMinutes) {
  const m = Math.floor(totalMinutes || 0);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}時間${m % 60}分` : `${m % 60}分`;
}

// カタカナ読み＋（あれば）発音記号(IPA)をまとめて表示するためのHTML断片を作る
function readingWithIpaHtml(word) {
  if (!word.reading) return "";
  const ipaHtml = word.ipa ? ` <span class="ipa-tag">[${word.ipa}]</span>` : "";
  return `${word.reading}${ipaHtml}`;
}

// 画面の下に短いお知らせを出す（v1.25.0〜。発音を読み込めなかったときなど）
let _appToastTimer = null;
function showToast(message, durationMs) {
  let el = document.getElementById("app-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "app-toast";
    el.className = "app-toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("active");
  clearTimeout(_appToastTimer);
  _appToastTimer = setTimeout(() => el.classList.remove("active"), durationMs || 3500);
}

// 発音ボタンの絵（v1.26.0〜。それまでは 🔊 の絵文字で、端末ごとに見た目が違った）
const AUDIO_ICON_SVG =
  '<svg class="audio-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
