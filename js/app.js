// アプリ全体の状態管理・画面ルーティング・初期化

// アプリ経由の友だち追加のリンク。中継ページを通して経路を数える（?src=app）。
//
// 【2026-10-29、lin.ee から中継ページへ切り替えた】
// もとは "https://lin.ee/Uh19DGi"（「WEBアプリ」名義の専用リンク）だったが、
// **松井さんがカンボジアから開けなかった。**
//
// 原因は2026-09-07に分かっていたもの:
// カンボジアの回線（固定・モバイルとも）で lin.ee のAレコードが誤ったIPを返し、
// TCP 443 に到達できない（`line/index.html` の ROUTES 上のコメント）。
// そのとき**他のリンクは全部 line.me 直リンクへ切り替えたのに、
// このアプリだけ取り残されていた。**
// 中継ページは line.me/R/ti/p/@122xtnfp へ転送するので、カンボジアからも開く。
//
// lin.ee を複数作っていたのは、LINE側の「追加経路」で数えるためだったが、
// **20件未満の経路は非表示になる仕様で使えないと2026-09-05に確定**しており、
// いまは中継ページの ?src= で数えている。lin.ee を分ける意味はもう無い。
const LINE_ADD_FRIEND_URL = "https://matsui-khmer.github.io/khmer-word-app/line/?src=app";

const App = {
  words: KHMER_WORDS,
  progress: null,
  user: null,
  session: null,
  lastResult: null,
};

const SCREEN_RENDERERS = {
  home: renderHomeScreen,
  quiz: null, // startQuizSession()内で描画するためここでは何もしない
  result: renderResultScreen,
  wordlist: renderWordlistScreen,
  grammar: renderGrammarScreen,
  phrases: renderPhrasesScreen,
  achievements: renderAchievementsScreen,
  shop: renderShopScreen,
  settings: renderSettingsScreen,
};

function navigateTo(screenName) {
  window.location.hash = "#" + screenName;
}

let _shownScreenName = null;

function showScreen(screenName) {
  if (!document.getElementById("screen-" + screenName)) screenName = "home";
  // 学習中でないのに学習の画面へ来たら（結果画面からの「戻る」など）、ホームへ。
  // 学習の画面は startQuizSession() でしか描かれないので、終わった問題が押せない見た目で残っていた
  if (screenName === "quiz" && !App.session) {
    screenName = "home";
    history.replaceState(null, "", "#home");
  }
  // 新しい版が入っていてホームへ移るなら、ホームを描く前に読み直す（画面の一言を出してから消さない）
  if (appUpdateReloadIfSafe(screenName)) return;
  _shownScreenName = screenName;

  document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  document.getElementById("screen-" + screenName).classList.add("active");

  document.querySelectorAll(".bottom-nav a").forEach((a) => {
    a.classList.toggle("active", a.dataset.screen === screenName);
  });

  const renderer = SCREEN_RENDERERS[screenName];
  if (renderer) renderer();

  tutorialOnScreenShown();
  maybeShowScreenHint(screenName);
}

// スマホの「戻る」などでアドレスの # が変わったとき（v1.25.0〜）。
// 画面のリンクで学習を抜けるときは initQuizLeaveGuard が確認を出すが、「戻る」では確認なしで抜けていた
function onHashChange() {
  const next = currentScreenNameFromHash();
  if (_shownScreenName === "quiz" && next !== "quiz" && App.session) {
    if (!confirm("学習を中断しますがよろしいですか？")) {
      // 学習の画面に戻す。履歴を足すと、Android の Chrome は「操作なしで足された履歴」として
      // 次の「戻る」で飛ばすことがあるので、進むで戻す。進めなかったときだけ # を書き換える
      history.forward();
      setTimeout(() => {
        if (App.session && currentScreenNameFromHash() !== "quiz") window.location.hash = "#quiz";
      }, 400);
      return;
    }
    if (App.session.index > 0) {
      recordSessionTime(App.session);
      saveUserState(App.user);
    }
    App.session = null;
  }
  showScreen(next);
}

function currentScreenNameFromHash() {
  const hash = window.location.hash.replace("#", "");
  return hash || "home";
}

function initSettingsScreen() {
  document.getElementById("setting-show-reading").addEventListener("change", (e) => {
    App.user.settings.showReading = e.target.checked;
    saveUserState(App.user);
  });
  document.getElementById("setting-enable-jp-to-km").addEventListener("change", (e) => {
    App.user.settings.enableJpToKm = e.target.checked;
    saveUserState(App.user);
  });
  document.getElementById("setting-sound-enabled").addEventListener("change", (e) => {
    App.user.settings.soundEnabled = e.target.checked;
    saveUserState(App.user);
  });
  document.querySelectorAll('input[name="quiz-scope"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      if (!e.target.checked) return;
      App.user.settings.quizScope = e.target.value;
      saveUserState(App.user);
    });
  });
  document.querySelectorAll('input[name="advance-on-wrong"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      if (!e.target.checked) return;
      App.user.settings.advanceOnWrong = e.target.value;
      saveUserState(App.user);
    });
  });
  document.querySelectorAll('input[name="session-size"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      if (!e.target.checked) return;
      App.user.settings.sessionSize = Number(e.target.value);
      saveUserState(App.user);
    });
  });
  document.querySelectorAll('input[name="daily-goal"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      if (!e.target.checked) return;
      App.user.settings.dailyGoal = Number(e.target.value);
      saveUserState(App.user);
    });
  });
  document.getElementById("setting-reset-btn").addEventListener("click", async () => {
    if (!confirm(
      "この学習者の記録をすべてリセットします。\n\n" +
      "リセットする前の記録は、この端末に1回分だけ残り、設定の「記録の引き継ぎ」にある「元に戻す」で戻せます。よろしいですか？"
    )) return;
    // v1.25.0〜: リセットの前に、元に戻す用の記録を残す（それまでは元に戻せなかった）
    const undoSaved = await backupSaveUndo("リセット");
    if (!undoSaved && !confirm("この端末の空きが足りず、元に戻す用の記録を残せませんでした。それでもリセットしますか？")) return;
    resetAllData();
    App.progress = loadProgress();
    App.user = loadUserState();
    navigateTo("home");
  });

  initBackupCard();
  initFeedbackForm();
}

function renderSettingsScreen() {
  document.getElementById("setting-show-reading").checked = App.user.settings.showReading;
  document.getElementById("setting-enable-jp-to-km").checked = App.user.settings.enableJpToKm;
  document.getElementById("setting-sound-enabled").checked = App.user.settings.soundEnabled;
  document.getElementById("setting-scope-all").checked = App.user.settings.quizScope === "all";
  document.getElementById("setting-scope-core70").checked = App.user.settings.quizScope === "core70";
  document.getElementById("setting-advance-auto").checked = App.user.settings.advanceOnWrong !== "tap";
  document.getElementById("setting-advance-tap").checked = App.user.settings.advanceOnWrong === "tap";

  document.querySelectorAll('input[name="session-size"]').forEach((radio) => {
    radio.checked = Number(radio.value) === App.user.settings.sessionSize;
  });
  document.querySelectorAll('input[name="daily-goal"]').forEach((radio) => {
    radio.checked = Number(radio.value) === App.user.settings.dailyGoal;
  });

  document.getElementById("setting-version-info").textContent = `バージョン ${APP_VERSION}（${APP_VERSION_DATE}）`;
  renderBackupCard();
}

function shareApp(e) {
  const btn = e.currentTarget;
  const text = "クメール語の単語を無料で覚えられるアプリです📚 一緒に勉強しませんか？";
  const shareUrl = location.origin + location.pathname;

  if (navigator.share) {
    navigator.share({ text, url: shareUrl }).catch(() => {});
    return;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    const original = btn.textContent;
    navigator.clipboard.writeText(`${text}\n${shareUrl}`)
      .then(() => { btn.textContent = "コピーしました！"; })
      .catch(() => { btn.textContent = "コピーできませんでした"; })
      .finally(() => { setTimeout(() => { btn.textContent = original; }, 2000); });
  }
}

function initApp() {
  App.progress = loadProgress();
  App.user = loadUserState();

  document.querySelectorAll("[data-line-cta]").forEach((el) => { el.href = LINE_ADD_FRIEND_URL; });
  document.querySelectorAll(".app-share-btn").forEach((btn) => btn.addEventListener("click", shareApp));

  initHomeScreen();
  initQuizLeaveGuard();
  initResultScreen();
  initWordlistScreen();
  initGrammarScreen();
  initAchievementsScreen();
  initShopScreen();
  initSettingsScreen();
  initProfileSwitcher();
  initTutorial();

  window.addEventListener("hashchange", onHashChange);
  showScreen(currentScreenNameFromHash());
  maybeShowTutorial();

  // ボタン全般のクリック音（正誤専用音を鳴らす選択肢・フラッシュカードボタンは除外）
  document.addEventListener("click", (e) => {
    const audioBtn = e.target.closest(".audio-btn, .khmer-tap-audio");
    if (audioBtn) {
      playWordAudio(audioBtn.dataset.audio);
      return; // 発音再生時はクリック音を鳴らさない
    }
    const target = e.target.closest("button, .bottom-nav a, .filter-chip");
    if (!target) return;
    if (target.closest(".choice-grid") || target.closest(".flashcard-actions") || target.closest(".matching-board")) return;
    if (target.id === "home-start-btn") return; // 専用の出発SEを別途鳴らすため、通常のクリック音は鳴らさない
    soundPlayClick();
  });

  if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    initAppUpdate();
    navigator.serviceWorker.register("service-worker.js").then((reg) => {
      // 開いたままのアプリに戻ってきたときも、新しい版がないか見に行く
      // （iPhone のホーム画面に置いたアプリは、完全に閉じないかぎり開き直されない）
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    }).catch(() => {});
  }
  // 版を切り替えて読み直した直後なら、ひとこと知らせる
  try {
    if (sessionStorage.getItem("kw_updated_to")) {
      sessionStorage.removeItem("kw_updated_to");
      showToast("アプリを新しい版（v" + APP_VERSION + "）にしました");
    }
  } catch (e) {}
}

// ---------- 新しい版への切り替え（v1.27.1） ----------
// 新しい版は裏で入るが、画面が使うのは読み直したあと。開きっぱなしの端末は古いまま動き続け、
// 「iPhone ではガチャの演出が出ない」の一因になりえた。新しい版が入ったら、ホーム画面で読み直す。
// ★ 読み直すのは**ホーム画面にいるとき（またはホームへ移るとき）だけ**。ほかの画面には、メモリにしかない状態がある
//   （文法クイズのXP・ゴールド、ご意見の書きかけ、引き継ぎコード、図鑑の絞り込みなど。2026-12-15 レビュー）。
//   学習中かどうかは # ではなく App.session で見る（「戻る」→中断しない、のとき # は一瞬ホームになるため）。
let _appUpdatePending = false;

// 今の画面（またはこれから出す画面 screenName）で、読み直してよいか
function appUpdateIsSafeNow(screenName) {
  const screen = screenName || _shownScreenName || currentScreenNameFromHash();
  if (screen !== "home") return false;
  if (App.session) return false;
  if (typeof _gachaStage !== "undefined" && _gachaStage) return false;
  if (document.querySelector(".modal-overlay.active, .tutorial-overlay.active")) return false;
  const focused = document.activeElement;
  if (focused && focused.matches && focused.matches("input, textarea, select, [contenteditable]")) return false;
  return true;
}

// 読み直したら true（呼んだ側はその先の描画をしない）
function appUpdateReloadIfSafe(screenName) {
  if (!_appUpdatePending || !appUpdateIsSafeNow(screenName)) return false;
  _appUpdatePending = false;
  try { sessionStorage.setItem("kw_updated_to", "1"); } catch (e) {}
  location.reload();
  return true;
}

function initAppUpdate() {
  // 初めて入れたとき（もともと古い版が無い）は読み直さない。そのあとの更新からは読み直す
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) { hadController = true; return; }
    _appUpdatePending = true;
    appUpdateReloadIfSafe();
  });
  // アプリに戻ってきたとき（ホームにいれば）。ホームへ移るときは showScreen が見る
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") appUpdateReloadIfSafe();
  });
}

document.addEventListener("DOMContentLoaded", initApp);
