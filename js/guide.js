// 案内まわり（2026-12-15 v1.25.0 で追加）
// 1. 最初の2つの質問（どこから覚えるか・1日の量）。答えで出題範囲・1回の問題数・1日の目標が決まる
// 2. 画面ごとの一言（チュートリアルを短くした代わりに、その画面を初めて開いたときに1回だけ出す）
// 3. 節目の LINE の声かけ（7日続いた・超重要70が定着した など。1回ずつ）

// ---------- 1. 最初の2つの質問 ----------

const SETUP_PACE_OPTIONS = {
  light: { sessionSize: 10, dailyGoal: 10 },
  normal: { sessionSize: 20, dailyGoal: 20 },
  hard: { sessionSize: 30, dailyGoal: 30 },
};

// 学習を一度も始めていない学習者だけに出す
function shouldShowFirstSetup() {
  return !App.user.hasSeenTutorial && Object.keys(App.progress || {}).length === 0;
}

function showFirstSetup(onDone) {
  const overlay = document.getElementById("setup-overlay");
  const startBtn = document.getElementById("setup-start-btn");
  const skipBtn = document.getElementById("setup-skip-btn");

  const restoreBtn = document.getElementById("setup-restore-btn");
  const detach = () => {
    overlay.classList.remove("active");
    startBtn.removeEventListener("click", onStart);
    skipBtn.removeEventListener("click", onSkip);
    restoreBtn.removeEventListener("click", onRestore);
  };
  const close = () => {
    detach();
    onDone();
  };
  // 機種を変えた人は、質問とチュートリアルを飛ばして設定の「コードを読み込む」へ。
  // 読み込まずに閉じた場合は、次に開いたときにまた質問が出る（まだ1語も学習していないので）
  const onRestore = () => {
    detach();
    navigateTo("settings");
    setTimeout(() => {
      const area = document.getElementById("backup-import-area");
      area.hidden = false;
      document.getElementById("settings-backup-card").scrollIntoView({ block: "start" });
      document.getElementById("backup-import-input").focus();
    }, 50);
  };
  const onStart = () => {
    const scope = (document.querySelector('input[name="setup-scope"]:checked') || {}).value || "core70";
    const paceKey = (document.querySelector('input[name="setup-pace"]:checked') || {}).value || "normal";
    const pace = SETUP_PACE_OPTIONS[paceKey] || SETUP_PACE_OPTIONS.normal;
    App.user.settings.quizScope = scope === "all" ? "all" : "core70";
    App.user.settings.sessionSize = pace.sessionSize;
    App.user.settings.dailyGoal = pace.dailyGoal;
    saveUserState(App.user);
    close();
  };
  const onSkip = () => close(); // 既定値（全258語・1回20問・1日20問）のまま

  startBtn.addEventListener("click", onStart);
  skipBtn.addEventListener("click", onSkip);
  restoreBtn.addEventListener("click", onRestore);
  overlay.classList.add("active");
}

// ---------- 2. 画面ごとの一言 ----------

const SCREEN_HINTS = {
  wordlist: "単語図鑑です。下のボタンで「苦手」「定着」など、覚え具合ごとに絞り込めます。スピーカーの印を押すと発音が聞けます。",
  grammar: "文法の説明です。項目を開くと、4択クイズと並び替えクイズに挑戦できます。",
  phrases: "場面ごとに使える実用フレーズです。",
  achievements: "レベル・バッジ・称号を、下のタブで切り替えて見られます。",
  shop: "正解するとゴールドが貯まり、ここでガチャを引けます。引いたアイテムは「コレクション」で見られます。",
  settings: "出題範囲・1回の問題数・1日の目標はここで変えられます。機種を変えるときは「記録の引き継ぎ」を使ってください。",
};

// チュートリアルを短くした版（v1.25.0〜）で始めた学習者だけに出す。
// それより前からの学習者は長いチュートリアルで各画面を見ているので、出さない
function maybeShowScreenHint(screenName) {
  const user = App.user;
  if (!user || !user.screenHintsEnabled || !user.hasSeenTutorial) return;
  if (typeof tutorialStepIndex !== "undefined" && tutorialStepIndex >= 0) return;
  const text = SCREEN_HINTS[screenName];
  if (!text) return;
  user.seenScreenHints = user.seenScreenHints || {};
  if (user.seenScreenHints[screenName]) return;
  user.seenScreenHints[screenName] = true;
  saveUserState(user);

  const section = document.getElementById("screen-" + screenName);
  if (!section) return;
  const old = section.querySelector(".screen-hint");
  if (old) old.remove();

  const el = document.createElement("div");
  el.className = "screen-hint";
  el.setAttribute("role", "note");
  el.innerHTML = '<span class="screen-hint-text"></span><button type="button" class="screen-hint-close">わかった</button>';
  el.querySelector(".screen-hint-text").textContent = text;
  el.querySelector(".screen-hint-close").addEventListener("click", () => el.remove());

  const title = section.querySelector(".screen-title");
  if (title) title.after(el);
  else section.prepend(el);
}

// ---------- 3. 節目の LINE の声かけ ----------

// 中継ページの経路キーを分けて、固定のボタン（src=app）と別に数える
const LINE_MILESTONE_URL = "https://matsui-khmer.github.io/khmer-word-app/line/?src=app_m";

// 上にあるものほど優先。1回の結果画面に出すのは1つだけ
const LINE_MILESTONES = [
  {
    id: "core70_settled",
    title: "超重要70語が、すべて「定着」以上になりました！",
    test: (user, progress, words) =>
      words.filter((w) => w.isCore70).every((w) => srsComprehensionRank(progress[w.id]) >= 4),
  },
  { id: "streak_30", title: "30日続けて学習しました！", test: (user) => (user.streakDays || 0) >= 30 },
  { id: "streak_7", title: "7日続けて学習しました！", test: (user) => (user.streakDays || 0) >= 7 },
  { id: "days_10", title: "学習した日が10日になりました！", test: (user) => (user.totalStudyDays || 0) >= 10 },
];

const LINE_MILESTONE_TEXT =
  "単語が身についてきたら、次は話す練習です。発音を直接聞いてほしい方、会話の練習をしてみたい方は、公式LINEからお気軽にご相談ください。";

// 当てはまる節目のうち、まだ出していない最も上のものを返す。
// 同時に当てはまっている下の節目も「出した」ことにする（30日の次の回に7日が出る、を防ぐ）
function pickLineMilestone(user, progress, words) {
  // v1.25.0 より前から使っている人は、更新した時点ですでに当てはまっている節目を「出した」ことにして黙る。
  // そうしないと、累計120日の人に「学習した日が10日になりました！」と出てしまう。これから届く節目は出す
  if (user.lineMilestonesShown === undefined && !user.screenHintsEnabled) {
    user.lineMilestonesShown = LINE_MILESTONES.filter((m) => m.test(user, progress, words)).map((m) => m.id);
    return null;
  }
  const shown = new Set(user.lineMilestonesShown || []);
  const hits = LINE_MILESTONES.filter((m) => !shown.has(m.id) && m.test(user, progress, words));
  if (hits.length === 0) return null;
  user.lineMilestonesShown = Array.from(shown).concat(hits.map((m) => m.id));
  return { id: hits[0].id, title: hits[0].title };
}

function renderLineMilestone(containerEl, milestone) {
  if (!milestone) {
    containerEl.innerHTML = "";
    return;
  }
  containerEl.innerHTML = `
    <div class="card line-cta milestone-cta">
      <div class="milestone-title"></div>
      <div class="line-cta-text"></div>
      <a class="line-cta-link" target="_blank" rel="noopener">
        <img src="images/line-add-friend.png" alt="友だち追加" width="116" height="36" border="0">
      </a>
    </div>`;
  containerEl.querySelector(".milestone-title").textContent = "🎉 " + milestone.title;
  containerEl.querySelector(".line-cta-text").textContent = LINE_MILESTONE_TEXT;
  containerEl.querySelector(".line-cta-link").href = LINE_MILESTONE_URL;
}
