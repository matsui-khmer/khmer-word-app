// ホーム画面

// Google Play 版への案内（v1.28.0〜。2026-12-17 松井さん「Web版に『Google Play で入れる』のボタンは準備しておいてください」）。
// 出すのは Android のブラウザで開いている人だけ。ストア版（TWA）とホーム画面に追加したアプリは display-mode が standalone、
// ストア版の最初のページは referrer が android-app:// なので、どちらも出さない。× で閉じたら次からも出さない。
// referrer の utm_source は Play Console の「獲得レポート」で、ここから入れた人を数えるため
const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.matsuikhmer.khmerword&referrer=utm_source%3Dweb_app%26utm_medium%3Dhome_card";
const PLAY_CARD_DISMISSED_KEY = "kw_v1_play_card_dismissed";

function homeShouldShowPlayCard(env) {
  const ua = env.userAgent || "";
  if (!/Android/i.test(ua)) return false;
  if (env.standalone) return false;
  if (String(env.referrer || "").indexOf("android-app://") === 0) return false;
  if (env.dismissed) return false;
  return true;
}

function homePlayCardEnv() {
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(PLAY_CARD_DISMISSED_KEY) === "1";
  } catch (e) {
    dismissed = false;
  }
  return {
    userAgent: navigator.userAgent,
    standalone: !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches),
    referrer: document.referrer,
    dismissed,
  };
}

function renderHomePlayCard() {
  const card = document.getElementById("home-play-card");
  if (!card) return;
  card.hidden = !homeShouldShowPlayCard(homePlayCardEnv());
}

function initHomeScreen() {
  const playLink = document.getElementById("home-play-link");
  if (playLink) playLink.href = PLAY_STORE_URL;
  const playClose = document.getElementById("home-play-close");
  if (playClose) {
    playClose.addEventListener("click", () => {
      try {
        localStorage.setItem(PLAY_CARD_DISMISSED_KEY, "1");
      } catch (e) {
        // 保存できない端末では、この表示のあいだだけ消す
      }
      document.getElementById("home-play-card").hidden = true;
    });
  }
  document.getElementById("home-start-btn").addEventListener("click", () => {
    soundPlayAdventureStart();
    startQuizSession();
    navigateTo("quiz");
  });
}

// 出題範囲の中で、指定の日までに復習の日が来ている単語の数（v1.25.0〜）。
// それまでは「今日の復習」に srsBuildSession の長さを出していたが、
// srsBuildSession は復習が尽きても理解度の低い単語で枠を埋めるので、いつも「1回の出題数」と同じ数になっていた
function homeCountDueWords(dateISO) {
  const scope = App.user.settings.quizScope;
  const scopeIds = new Set(
    (scope === "core70" ? App.words.filter((w) => w.isCore70) : App.words).map((w) => w.id)
  );
  return Object.keys(App.progress).filter(
    (id) => scopeIds.has(id) && App.progress[id].dueDate <= dateISO
  ).length;
}

// 今日の一語（v1.26.0〜）。出題範囲の単語から、日付で1つ決める（同じ日は同じ語）。押すと発音が鳴る
function homePickWordOfTheDay(dateISO) {
  const scope = App.user.settings.quizScope;
  const pool = scope === "core70" ? App.words.filter((w) => w.isCore70) : App.words;
  if (pool.length === 0) return null;
  const dayNumber = Math.floor(Date.parse(dateISO + "T00:00:00Z") / 86400000);
  return pool[((dayNumber % pool.length) + pool.length) % pool.length];
}

function renderHomeWordOfTheDay(dateISO) {
  const tile = document.getElementById("home-word-tile");
  const word = homePickWordOfTheDay(dateISO);
  if (!word) {
    tile.hidden = true;
    return;
  }
  tile.hidden = false;
  document.getElementById("home-word-khmer").textContent = word.khmer;
  document.getElementById("home-word-meaning").textContent = word.meaning;
  document.getElementById("home-word-reading").textContent = App.user.settings.showReading ? word.reading || "" : "";
  // .khmer-tap-audio が付いていると、押したときに app.js が data-audio の発音を鳴らす
  tile.classList.toggle("khmer-tap-audio", hasWordAudio(word.id));
  if (hasWordAudio(word.id)) {
    tile.dataset.audio = word.id;
    tile.setAttribute("aria-label", `今日の一語「${word.meaning}」。押すと発音が聞けます`);
  } else {
    delete tile.dataset.audio;
    tile.setAttribute("aria-label", `今日の一語「${word.meaning}」`);
  }
}

function renderHomeScreen() {
  const user = App.user;
  const today = todayISO();
  const sessionCount = srsBuildSession(App.progress, App.words, today, {
    scope: user.settings.quizScope,
    sessionMax: user.settings.sessionSize,
  }).length;
  const dueToday = homeCountDueWords(today);

  document.getElementById("home-profile-name").textContent = getCurrentProfile().name;

  document.getElementById("home-streak").textContent = user.streakDays;
  document.getElementById("home-level").textContent = user.level;
  document.getElementById("home-due-count").textContent = dueToday;
  document.getElementById("home-xp").textContent = user.xp;
  document.getElementById("home-rank-title").textContent = gamGetRankTitle(user.level);
  document.getElementById("home-total-days").textContent = user.totalStudyDays || 0;
  document.getElementById("home-total-time").textContent = formatStudyMinutes(user.totalStudyMinutes);

  document.getElementById("home-gold").textContent = (user.gold || 0).toLocaleString("ja-JP");
  // 緑の帯の飾りは、クメール文字の最初の子音（ក）。手で打たずに単語データから取る
  const firstWord = App.words.find((w) => w.id === "w001");
  document.getElementById("home-hero-mark").textContent = firstWord ? Array.from(firstWord.khmer)[0] : "";

  const dp = user.dailyProgress && user.dailyProgress.date === today ? user.dailyProgress.count : 0;
  const goal = user.settings.dailyGoal;
  const goalReached = dp >= goal;
  document.getElementById("home-goal-label").textContent = `${dp} / ${goal}問`;
  document.getElementById("home-goal-rest").textContent = goalReached ? "。目標達成！" : `。あと${goal - dp}問！`;
  document.getElementById("home-goal-count").textContent = dp;
  // 目標の輪（円周 2π×31 ≒ 194.8）
  const ringLength = 2 * Math.PI * 31;
  const ratio = Math.min(1, goal > 0 ? dp / goal : 0);
  document.getElementById("home-goal-ring").style.strokeDasharray = `${(ringLength * ratio).toFixed(1)} ${ringLength.toFixed(1)}`;

  renderHomeWordOfTheDay(today);
  renderHomePlayCard();

  const nextLevelXp = gamXpForNextLevel(user.level);
  const startBtn = document.getElementById("home-start-btn");
  const xpBar = document.getElementById("home-xp-bar");
  const xpNextLabel = document.getElementById("home-xp-next");

  if (nextLevelXp == null) {
    xpBar.style.width = "100%";
    xpNextLabel.textContent = "最大レベルです！";
  } else {
    const prevLevelXp = LEVEL_TABLE[user.level - 1] || 0;
    const progressRatio = (user.xp - prevLevelXp) / (nextLevelXp - prevLevelXp);
    xpBar.style.width = Math.max(0, Math.min(100, progressRatio * 100)) + "%";
    xpNextLabel.textContent = `次のレベルまで あと${nextLevelXp - user.xp}`;
  }

  // 今日の目標を達成したあとの表示（v1.25.0〜）。それまでは達成しても画面が何も変わらなかった
  const doneNote = document.getElementById("home-done-note");
  if (goalReached) {
    const dueTomorrow = homeCountDueWords(addDaysISO(today, 1));
    doneNote.hidden = false;
    doneNote.innerHTML = "";
    const title = document.createElement("div");
    title.className = "home-done-title";
    title.textContent = "🎉 今日の目標を達成しました！";
    const sub = document.createElement("div");
    sub.className = "home-done-sub";
    sub.textContent = dueTomorrow > 0
      ? `明日までに復習する単語は ${dueTomorrow}語 です。続けたい方は、もう1セットどうぞ。`
      : "続けたい方は、もう1セットどうぞ。覚えきれていない単語ほど多めに出ます。";
    doneNote.append(title, sub);
  } else {
    doneNote.hidden = true;
    doneNote.innerHTML = "";
  }

  if (sessionCount === 0) {
    startBtn.textContent = "出題できる単語がありません（設定の出題範囲を確かめてください）";
    startBtn.disabled = true;
  } else if (goalReached) {
    startBtn.textContent = `もう1セット続ける（${sessionCount}問）`;
    startBtn.disabled = false;
  } else {
    startBtn.textContent = `今日の学習をはじめる（${sessionCount}問）`;
    startBtn.disabled = false;
  }
}
