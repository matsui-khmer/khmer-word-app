// 実際の画面を操作しながら進めるチュートリアル（学習者ごとに最初の1回だけ）
// advance: "manual"（ボタンで進める）/ "click"（対象を実際にタップすると進む）/ "answer"（実際に問題に回答すると進む。
// 画面が次のステップの画面に自然に切り替わったタイミングで進む）

let _tutorialSavedSessionSize = null;

const TUTORIAL_STEPS = [
  {
    screen: "home",
    selectors: [".level-hero"],
    text: "クメール語単語帳へようこそ！毎日少しずつ単語を覚えていきましょう。",
    advance: "manual",
  },
  {
    screen: "home",
    selectors: ["#home-start-btn"],
    text: "ここを押して、実際に学習をはじめてみましょう！",
    advance: "click",
    onEnter: () => {
      // チュートリアル用に、このセッションだけ10問で終わるようにする
      _tutorialSavedSessionSize = App.user.settings.sessionSize;
      App.user.settings.sessionSize = 10;
    },
  },
  {
    screen: "quiz",
    selectors: ["#quiz-card", "#quiz-answer-area"],
    text: "問題が出ました。実際に10問解いてみましょう！",
    advance: "answer",
    requiredCount: 10,
    onEnter: () => {
      if (_tutorialSavedSessionSize != null) {
        App.user.settings.sessionSize = _tutorialSavedSessionSize;
        _tutorialSavedSessionSize = null;
      }
    },
  },
  // v1.25.0〜: チュートリアルはここ（10問と結果）までにした。
  // それまではこのあとショップ→ガチャ→コレクション→図鑑→実績→設定と13画面続いていた。
  // ほかの画面は、初めて開いたときに一言だけ出す（js/guide.js の SCREEN_HINTS）
  {
    screen: "result",
    selectors: [".result-hero", "#result-word-log"],
    text: "おつかれさまでした！獲得したXP・ゴールドと、今回出てきた単語の一覧（○正解・×不正解）が確認できます。ほかの画面は、はじめて開いたときに使い方を一言お知らせします。",
    advance: "manual",
    finalText: "はじめる",
  },
];

let tutorialStepIndex = -1; // -1: 非アクティブ
let tutorialClickTarget = null;
let tutorialClickHandler = null;
let tutorialAnswerCount = 0;
let tutorialResizeObserver = null;

function initTutorial() {
  document.getElementById("tutorial-skip-btn").addEventListener("click", closeTutorial);
  document.getElementById("tutorial-next-btn").addEventListener("click", advanceTutorialStep);
  window.addEventListener("resize", () => {
    if (tutorialStepIndex >= 0) positionTutorialSpotlight();
  });
}

// ユーザーが一度もチュートリアルを見ていなければ表示する（学習者ごとに判定）
function maybeShowTutorial() {
  if (App.user.hasSeenTutorial) return;
  const start = () => {
    // 短いチュートリアルで始めた学習者には、各画面を初めて開いたときに一言出す（js/guide.js）
    App.user.screenHintsEnabled = true;
    saveUserState(App.user);
    enterTutorialStep(0);
  };
  // まだ1語も学習していなければ、先に2つだけ聞く（どこから覚えるか・1日の量）
  if (shouldShowFirstSetup()) showFirstSetup(start);
  else start();
}

// 画面遷移後にも呼ばれる。現在のステップが今の画面向けでなければ、そのステップの画面になるまで待つ
// （次のステップの画面と一致する場合は、実際の操作の結果として自然に進んだとみなして進める）
function tutorialOnScreenShown() {
  if (tutorialStepIndex < 0) return;
  renderTutorialStep();
}

function enterTutorialStep(index) {
  tutorialStepIndex = index;
  const step = TUTORIAL_STEPS[tutorialStepIndex];
  if (!step) {
    closeTutorial();
    return;
  }
  if (step.advance === "answer") tutorialAnswerCount = 0;
  if (step.onEnter) step.onEnter();
  // 最後の段（結果画面）に入ったら、その時点で見終えたことにする。
  // 結果画面の「ホームへ戻る」やスマホの「戻る」が「はじめる」より先に押されると、
  // 見ていない扱いのまま残り、次に開いたときに「ようこそ」からやり直しになっていた（v1.25.0 のレビューで指摘）
  if (tutorialStepIndex === TUTORIAL_STEPS.length - 1) {
    App.user.hasSeenTutorial = true;
    saveUserState(App.user);
  }
  renderTutorialStep();
}

// 「」で囲まれた語が行の途中で分割されないようにし、文の区切り（。！）ごとに改行して読みやすくする
function formatTutorialText(text) {
  const withNowrap = text.replace(/「[^」]+」/g, (m) => `<span class="tutorial-nowrap">${m}</span>`);
  return withNowrap.replace(/([。！])(?!$)/g, "$1<br>");
}

function renderTutorialStep() {
  const step = TUTORIAL_STEPS[tutorialStepIndex];
  const overlay = document.getElementById("tutorial-overlay");

  if (!step) {
    closeTutorial();
    return;
  }
  if (currentScreenNameFromHash() !== step.screen) {
    const nextStep = TUTORIAL_STEPS[tutorialStepIndex + 1];
    if (nextStep && nextStep.screen === currentScreenNameFromHash()) {
      enterTutorialStep(tutorialStepIndex + 1);
      return;
    }
    // 最後の段で別の画面へ移ったら、そこで終える（残すと画面ごとの一言が出ないまま）
    if (tutorialStepIndex === TUTORIAL_STEPS.length - 1) {
      closeTutorial();
      return;
    }
    overlay.classList.remove("active");
    return;
  }
  const targets = step.selectors.map((sel) => document.querySelector(sel)).filter(Boolean);
  if (targets.length === 0) {
    overlay.classList.remove("active");
    return;
  }

  overlay.classList.add("active");
  const progressSuffix =
    step.advance === "answer" && step.requiredCount ? `（${tutorialAnswerCount}/${step.requiredCount}問）` : "";
  document.getElementById("tutorial-body").innerHTML = formatTutorialText(step.text + progressSuffix);

  const nextBtn = document.getElementById("tutorial-next-btn");
  nextBtn.style.display = step.advance === "manual" ? "" : "none";
  nextBtn.textContent = step.finalText || "次へ";

  positionTutorialSpotlight();

  if (tutorialResizeObserver) tutorialResizeObserver.disconnect();
  tutorialResizeObserver = new ResizeObserver(() => positionTutorialSpotlight());
  targets.forEach((el) => tutorialResizeObserver.observe(el));

  if (tutorialClickTarget && tutorialClickHandler) {
    tutorialClickTarget.removeEventListener("click", tutorialClickHandler);
  }
  if (step.advance === "click") {
    // クリックによる画面遷移が、下のtutorialOnScreenShown経由の自動進行と二重に進めてしまわないよう、
    // クリック時点のステップ番号を覚えておき、まだ同じステップのままの時だけ進める
    const capturedIndex = tutorialStepIndex;
    tutorialClickTarget = targets[0];
    tutorialClickHandler = () => {
      setTimeout(() => {
        if (tutorialStepIndex === capturedIndex) advanceTutorialStep();
      }, 100);
    };
    tutorialClickTarget.addEventListener("click", tutorialClickHandler, { once: true });
  } else {
    tutorialClickTarget = null;
    tutorialClickHandler = null;
  }
}

// quiz.jsから、実際に1単語分の正誤判定が行われたタイミングで呼ばれる（マッチングは単語ごとに複数回）
// 進捗の表示だけ更新する。次のステップへ進むのは、セッションが終わり画面が自然に切り替わったタイミング
function tutorialNotifyAnswered() {
  const step = TUTORIAL_STEPS[tutorialStepIndex];
  if (!step || step.advance !== "answer") return;
  if (!document.getElementById("tutorial-overlay").classList.contains("active")) return;
  tutorialAnswerCount++;
  renderTutorialStep();
}

function advanceTutorialStep() {
  enterTutorialStep(tutorialStepIndex + 1);
}

function positionTutorialSpotlight() {
  const step = TUTORIAL_STEPS[tutorialStepIndex];
  if (!step) return;
  const targets = step.selectors.map((sel) => document.querySelector(sel)).filter(Boolean);
  if (targets.length === 0) return;

  const rects = targets.map((el) => el.getBoundingClientRect());
  const pad = 6;
  const top = Math.min(...rects.map((r) => r.top)) - pad;
  const left = Math.min(...rects.map((r) => r.left)) - pad;
  const right = Math.max(...rects.map((r) => r.right)) + pad;
  const bottom = Math.max(...rects.map((r) => r.bottom)) + pad;

  const spot = document.getElementById("tutorial-spotlight");
  spot.style.top = top + "px";
  spot.style.left = left + "px";
  spot.style.width = right - left + "px";
  spot.style.height = bottom - top + "px";

  const tooltip = document.getElementById("tutorial-tooltip");

  // スポットライトが画面の大部分を占めるほど大きい場合、上下どちらに寄せても窮屈になるため、
  // 画面中央に表示する
  if (bottom - top > window.innerHeight * 0.6) {
    tooltip.style.top = "50%";
    tooltip.style.bottom = "auto";
    tooltip.style.transform = "translateY(-50%)";
    return;
  }
  tooltip.style.transform = "none";

  // 対象がビューポートより大きい場合でも、ツールチップは画面内に収まるよう上下端でクランプする
  const clampedTop = Math.max(top, 0);
  const clampedBottom = Math.min(bottom, window.innerHeight);
  const spaceBelow = window.innerHeight - clampedBottom;
  const spaceAbove = clampedTop;
  if (spaceBelow >= spaceAbove) {
    tooltip.style.top = clampedBottom + 14 + "px";
    tooltip.style.bottom = "auto";
  } else {
    tooltip.style.bottom = window.innerHeight - clampedTop + 14 + "px";
    tooltip.style.top = "auto";
  }
}

function closeTutorial() {
  tutorialStepIndex = -1;
  // 2段目（10問だけにする段）でスキップされたら、本人が選んだ1回の問題数に戻す
  if (_tutorialSavedSessionSize != null) {
    App.user.settings.sessionSize = _tutorialSavedSessionSize;
    _tutorialSavedSessionSize = null;
  }
  if (tutorialResizeObserver) tutorialResizeObserver.disconnect();
  tutorialResizeObserver = null;
  if (tutorialClickTarget && tutorialClickHandler) {
    tutorialClickTarget.removeEventListener("click", tutorialClickHandler);
  }
  tutorialClickTarget = null;
  tutorialClickHandler = null;
  document.getElementById("tutorial-overlay").classList.remove("active");
  App.user.hasSeenTutorial = true;
  saveUserState(App.user);
  showTutorialCompleteBanner();
}

// チュートリアル終了を分かりやすくするため、完了バナーを一時的に表示する
function showTutorialCompleteBanner() {
  const el = document.getElementById("tutorial-complete-banner");
  el.classList.add("active");
  soundPlayBadge();
  setTimeout(() => el.classList.remove("active"), 2200);
}
