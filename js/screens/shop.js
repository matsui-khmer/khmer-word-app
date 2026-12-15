// ショップ（ガチャ）・コレクション画面

let shopCurrentTab = "shop";

function initShopScreen() {
  document.querySelectorAll("#shop-tabs .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      shopCurrentTab = chip.dataset.tab;
      document
        .querySelectorAll("#shop-tabs .filter-chip")
        .forEach((c) => c.classList.toggle("active", c === chip));
      renderShopTabs();
    });
  });

  document.getElementById("gacha-pull-single-btn").addEventListener("click", () => pullGacha("single"));
  document.getElementById("gacha-pull-ten-btn").addEventListener("click", () => pullGacha("ten"));

  // 演出の途中で「戻る」を押したら、演出だけを閉じる（showGachaStage が履歴を1つ足している）
  window.addEventListener("popstate", () => {
    if (_gachaStage) closeGachaStage(true);
  });
  // 戻るで画面ごと移ったとき（履歴が足せなかった場合）も、舞台を残さない
  window.addEventListener("hashchange", () => {
    if (_gachaStage) closeGachaStage(true);
  });
}

// 引く→保存→下の結果欄を描く→演出。保存を先にするので、演出を飛ばしても閉じても引いた物は消えない
function pullGacha(kind) {
  const beforeCounts = Object.assign({}, App.user.itemCounts);
  const items = kind === "ten" ? gamGachaPullTen(App.user) : [gamGachaPullSingle(App.user)].filter(Boolean);
  if (!items || !items.length) return;
  saveUserState(App.user);
  renderShopScreen();
  renderGachaResult(items, beforeCounts);
  showGachaStage(items, beforeCounts, kind);
}

// ---------- ガチャの演出（v1.27.0） ----------
// カプセルが落ちてきて3回ゆれ、開くと中身が出る。カプセルの色は「引いた中でいちばん良いもの」の色
// （コモン=緑・レア=青・エピック=虹）。どこを押しても途中を飛ばせる。動きを減らす設定の端末では、すぐ結果を出す。
const GACHA_RARITY_ORDER = { common: 0, rare: 1, epic: 2 };
const GACHA_HEADLINE = { common: "ゲット！", rare: "レア！", epic: "エピック！！" };
let _gachaStage = null;
let _gachaTimers = [];
let _gachaReturnFocus = null;   // 閉じたらフォーカスを戻す先（押したガチャのボタン）

function _gachaEsc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

// 引く前に持っていなかった物の、最初の1個だけに NEW を付ける（10連で同じ物が3個出ても NEW は1つ）
function gachaNewFlags(items, beforeCounts) {
  const seen = {};
  return items.map((it) => {
    const first = !beforeCounts[it.id] && !seen[it.id];
    seen[it.id] = true;
    return first;
  });
}

function gachaBestRarity(items) {
  return items.reduce((best, it) => (GACHA_RARITY_ORDER[it.rarity] > GACHA_RARITY_ORDER[best] ? it.rarity : best), "common");
}

function _gachaReducedMotion() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// 音でつまずいても演出は止めない（v1.27.1。iPhone で演出が出ないと言われたときの備え）
function _gachaSound(fn, arg) {
  try { if (typeof fn === "function") fn(arg); } catch (e) {}
}

function showGachaStage(items, beforeCounts, kind) {
  const best = gachaBestRarity(items);
  const wasOpen = !!_gachaStage;
  if (wasOpen) {
    _gachaTimers.forEach(clearTimeout);
    _gachaTimers = [];
    _gachaStage.remove();
  }
  if (!wasOpen) _gachaReturnFocus = document.getElementById(kind === "ten" ? "gacha-pull-ten-btn" : "gacha-pull-single-btn");
  const stage = document.createElement("div");
  stage.className = "gacha-stage r-" + best;
  stage.tabIndex = -1;
  stage.setAttribute("role", "dialog");
  stage.setAttribute("aria-modal", "true");
  stage.setAttribute("aria-label", "ガチャの結果");
  const newFlags = gachaNewFlags(items, beforeCounts);
  const isNew = (it, i) => newFlags[i || 0];
  const tile = (it, i) => `
    <div class="gs-tile rarity-${it.rarity}" style="--i:${i}">
      ${isNew(it, i) ? '<span class="gs-new">NEW</span>' : ""}
      <div class="gs-icon">${it.icon}</div>
      <div class="gs-name">${_gachaEsc(it.name)}</div>
    </div>`;
  const body =
    items.length === 1
      ? `<div class="gs-card">
           ${isNew(items[0]) ? '<span class="gs-new">NEW</span>' : ""}
           <div class="gs-icon">${items[0].icon}</div>
           <div class="gs-name">${_gachaEsc(items[0].name)}</div>
           <div class="gs-rarity">${ITEM_RARITY_LABEL[items[0].rarity]}</div>
           <div class="gs-desc">${_gachaEsc(items[0].desc || "")}</div>
         </div>`
      : `<div class="gs-grid">${items.map(tile).join("")}</div>`;
  const sparks = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const r = 110 + (i % 3) * 40;
    return `<span class="gs-spark" style="--dx:${Math.round(Math.cos(a) * r)}px;--dy:${Math.round(Math.sin(a) * r)}px"></span>`;
  }).join("");
  stage.innerHTML = `
    <div class="gs-rays"></div>
    ${sparks}
    <div class="gs-capsule" aria-hidden="true"><div class="gs-half gs-top"></div><div class="gs-half gs-bottom"></div></div>
    <div class="gs-hint">タップでスキップ</div>
    <div class="gs-reveal">
      <div class="gs-headline">${GACHA_HEADLINE[best]}</div>
      ${body}
      <div class="gs-gold" id="gs-gold"></div>
      <div class="gs-actions">
        <button class="secondary-button" id="gs-close-btn">閉じる</button>
        <button class="cta-button" id="gs-again-btn"></button>
      </div>
    </div>
    <div class="gs-flash"></div>
    <div class="gs-sr" aria-live="polite"></div>`;
  document.body.appendChild(stage);
  _gachaStage = stage;
  // 演出のあいだ、下の画面は押せない・Tab で出られないようにする（Enter の押しっぱなしで引き直さない）
  Array.from(document.body.children).forEach((el) => {
    if (el !== stage && !el.hasAttribute("data-gacha-inert") && !el.inert) {
      el.inert = true;
      el.setAttribute("data-gacha-inert", "");
    }
  });
  stage.focus({ preventScroll: true });
  // Android の「戻る」で演出だけを閉じるために、履歴を1つ足す（押した直後なので「操作あり」の履歴になる）
  if (!wasOpen) {
    try {
      history.pushState({ gachaStage: true }, "", window.location.hash || "#shop");
    } catch (e) {}
  }

  const cost = kind === "ten" ? GACHA_TEN_COST : GACHA_SINGLE_COST;
  const gold = App.user.gold || 0;
  stage.querySelector("#gs-gold").textContent = `のこり ${gold} 🪙`;
  const again = stage.querySelector("#gs-again-btn");
  again.textContent = kind === "ten" ? `もう一度10連（${GACHA_TEN_COST} 🪙）` : `もう1回（${GACHA_SINGLE_COST} 🪙）`;
  if (gold < cost) again.remove();
  else again.addEventListener("click", (e) => { e.stopPropagation(); pullGacha(kind); });
  stage.querySelector("#gs-close-btn").addEventListener("click", (e) => { e.stopPropagation(); closeGachaStage(false); });

  const open = () => {
    if (!_gachaStage || _gachaStage !== stage || stage.classList.contains("is-open")) return;
    _gachaTimers.forEach(clearTimeout);
    _gachaTimers = [];
    stage.classList.remove("is-shaking");
    stage.classList.add("is-open");
    _gachaSound(soundPlayGachaOpen, best);
    stage.querySelector(".gs-sr").textContent =
      GACHA_HEADLINE[best] + " " + items.map((it) => it.name + "（" + ITEM_RARITY_LABEL[it.rarity] + "）").join("、");
    // ボタンは現れてから押せるようにする（飛ばすつもりの連打が、見えない「もう1回」に当たらないように）
    const ready = () => {
      if (_gachaStage !== stage) return;
      stage.classList.add("gs-ready");
      const closeBtn = stage.querySelector("#gs-close-btn");
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    };
    _gachaTimers.push(setTimeout(ready, _gachaReducedMotion() ? 500 : 800));
  };
  // 途中のどこを押しても、すぐ開く
  stage.addEventListener("click", () => { if (!stage.classList.contains("is-open")) open(); });

  // ★ v1.27.1: 動きを減らす設定（iPhone の「視差効果を減らす」など）でも、演出は飛ばさない。
  //   同じ順に進め、揺れ・回転・飛び散りの代わりに「光る・ふわっと出る」にする（CSS の prefers-reduced-motion 側）。
  //   v1.27.0 はこの設定のとき結果だけをすぐ出していたので、「iPhone では演出が出ない」に見えた。
  _gachaTimers.push(setTimeout(() => {
    stage.classList.add("is-shaking");
    [0, 360, 720].forEach((t) => _gachaTimers.push(setTimeout(() => _gachaSound(soundPlayGachaShake), t)));
  }, 550));
  _gachaTimers.push(setTimeout(open, 550 + 1080 + 120));
}

function closeGachaStage(fromHistory) {
  if (!_gachaStage) return;
  _gachaTimers.forEach(clearTimeout);
  _gachaTimers = [];
  _gachaStage.remove();
  _gachaStage = null;
  document.querySelectorAll("[data-gacha-inert]").forEach((el) => {
    el.inert = false;
    el.removeAttribute("data-gacha-inert");
  });
  if (_gachaReturnFocus && document.body.contains(_gachaReturnFocus)) _gachaReturnFocus.focus({ preventScroll: true });
  _gachaReturnFocus = null;
  // 閉じるボタンで閉じたときは、足した履歴を戻しておく（次の「戻る」が空振りしないように）
  if (!fromHistory && history.state && history.state.gachaStage) history.back();
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && _gachaStage) closeGachaStage(false);
});

function renderShopTabs() {
  ["shop", "collection"].forEach((tab) => {
    document.getElementById("shop-tab-" + tab).style.display = tab === shopCurrentTab ? "" : "none";
  });
}

function renderGachaResult(items, beforeCounts) {
  const resultEl = document.getElementById("gacha-result");
  const newFlags = gachaNewFlags(items, beforeCounts);
  resultEl.innerHTML = `
    <div class="gacha-result-grid">
      ${items
        .map((item, i) => {
          const isNew = newFlags[i];
          return `
            <div class="gacha-result-tile rarity-${item.rarity}">
              ${isNew ? '<div class="gacha-new-badge">NEW</div>' : ""}
              <div class="icon">${item.icon}</div>
              <div class="name">${item.name}</div>
              <div class="rarity-label">${ITEM_RARITY_LABEL[item.rarity]}</div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderShopScreen() {
  const user = App.user;
  const gold = user.gold || 0;
  const itemCounts = user.itemCounts || {};

  document.getElementById("shop-gold-balance").textContent = `${gold} 🪙`;

  document.getElementById("gacha-pull-single-btn").disabled = gold < GACHA_SINGLE_COST;
  document.getElementById("gacha-pull-ten-btn").disabled = gold < GACHA_TEN_COST;

  document.getElementById("gacha-rate-table").innerHTML = ["common", "rare", "epic"]
    .map((rarity) => {
      const items = ITEM_DEFINITIONS.filter((i) => i.rarity === rarity);
      const perItemRate = gamItemDropRatePercent(items[0]);
      const totalRate = perItemRate * items.length;
      return `
        <div class="gacha-rate-row">
          <div class="gacha-rate-header">
            <span class="shop-item-rarity rarity-${rarity}">${ITEM_RARITY_LABEL[rarity]}</span>
            <span class="gacha-rate-percent">1つあたり${perItemRate.toFixed(1)}%（合計${totalRate.toFixed(1)}%）</span>
          </div>
          <div class="gacha-rate-names">${items.map((i) => i.name).join("、")}</div>
        </div>
      `;
    })
    .join("");

  const ownedCount = Object.keys(itemCounts).filter((id) => itemCounts[id] > 0).length;
  document.getElementById("shop-collection-summary").innerHTML =
    `<div class="collection-summary">コレクション ${ownedCount} / ${ITEM_DEFINITIONS.length}</div>`;

  document.getElementById("shop-collection-grid").innerHTML = ITEM_DEFINITIONS.map((item) => {
    const count = itemCounts[item.id] || 0;
    const owned = count > 0;
    return `
      <div class="badge-tile dq-window item-tile ${owned ? "" : "locked"}">
        <div class="icon">${owned ? item.icon : "？"}</div>
        <div class="name">${owned ? item.name : "？？？"}</div>
        ${owned ? `<div class="item-count">×${count}</div>` : ""}
        ${owned ? `<div class="item-desc">${item.desc}</div>` : ""}
      </div>
    `;
  }).join("");

  renderShopTabs();
}
