// ホーム画面

function initHomeScreen() {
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

  const dp = user.dailyProgress && user.dailyProgress.date === today ? user.dailyProgress.count : 0;
  const goal = user.settings.dailyGoal;
  const goalReached = dp >= goal;
  document.getElementById("home-goal-label").textContent = goalReached
    ? `${dp} / ${goal}問（達成！）`
    : `${dp} / ${goal}問（残り${goal - dp}問）`;
  document.getElementById("home-goal-bar").style.width = Math.min(100, (dp / goal) * 100) + "%";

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
