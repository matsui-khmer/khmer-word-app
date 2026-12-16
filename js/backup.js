// 記録の引き継ぎ（2026-12-15 v1.25.0 で追加）
//
// 学習の記録はこの端末のブラウザ（localStorage）にしか無い。機種変更やアプリの入れ直しで消えるので、
// 「引き継ぎコード」（今の学習者の記録をまとめた文字列）を書き出して、別の端末で読み込めるようにする。
//
// コードの形: "KW1z." + base64(gzip(JSON))。gzip できない古いブラウザでは "KW1." + base64(JSON)。
// JSON の中身: { v: 1, app: "khmer-word-app", exportedAt, profileName, progress, user }
//
// 読み込み・リセットの前には、置き換える前の記録を「元に戻す」用にこの端末へ1回分だけ残す
// （BACKUP_UNDO_KEY_PREFIX + 学習者ID）。元に戻したら消す。

const BACKUP_CODE_PREFIX_PLAIN = "KW1.";
const BACKUP_CODE_PREFIX_GZIP = "KW1z.";
const BACKUP_UNDO_KEY_PREFIX = "kw_v1_undo_";
// 「元に戻す」を押したときに残す、押す前の記録の印（もう一度押すと取り消せる）
const BACKUP_UNDO_REASON_SWAP = "元に戻す";

function backupBytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function backupBase64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function backupStreamThrough(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function backupSnapshotOfCurrentProfile() {
  return {
    v: 1,
    app: "khmer-word-app",
    exportedAt: new Date().toISOString(),
    profileName: getCurrentProfile().name,
    progress: loadProgress(),
    user: loadUserState(),
  };
}

async function backupEncode(snapshot) {
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  if (typeof CompressionStream === "function") {
    try {
      const gz = await backupStreamThrough(bytes, new CompressionStream("gzip"));
      return BACKUP_CODE_PREFIX_GZIP + backupBytesToBase64(gz);
    } catch (e) {
      // 圧縮できなければ、圧縮なしで書き出す
    }
  }
  return BACKUP_CODE_PREFIX_PLAIN + backupBytesToBase64(bytes);
}

// 画面にそのまま出してよい文のエラー
function backupUserError(message) {
  const e = new Error(message);
  e.isUserMessage = true;
  return e;
}

const BACKUP_MSG_BROKEN = "コードが途中で切れているか、形が違います。最後まで貼りつけたか確かめてください。";

// 読めないコードは backupUserError を投げる
async function backupDecode(code) {
  const text = String(code || "").replace(/\s+/g, "");
  let bytes;
  try {
    if (text.startsWith(BACKUP_CODE_PREFIX_GZIP)) {
      if (typeof DecompressionStream !== "function") {
        throw backupUserError("このブラウザではこのコードを読み込めません。スマホのOSとブラウザを最新の版に更新してから、もう一度お試しください。");
      }
      const gz = backupBase64ToBytes(text.slice(BACKUP_CODE_PREFIX_GZIP.length));
      bytes = await backupStreamThrough(gz, new DecompressionStream("gzip"));
    } else if (text.startsWith(BACKUP_CODE_PREFIX_PLAIN)) {
      bytes = backupBase64ToBytes(text.slice(BACKUP_CODE_PREFIX_PLAIN.length));
    } else {
      throw backupUserError("引き継ぎコードではないようです。「KW1」で始まるコードを、最後まで貼りつけてください。");
    }
  } catch (e) {
    if (e && e.isUserMessage) throw e;
    throw backupUserError(BACKUP_MSG_BROKEN);
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    throw backupUserError(BACKUP_MSG_BROKEN);
  }
  if (!data || data.app !== "khmer-word-app" || typeof data.progress !== "object" || typeof data.user !== "object" ||
      data.progress === null || data.user === null || Array.isArray(data.progress)) {
    throw backupUserError("このアプリの引き継ぎコードではありません。");
  }
  return data;
}

function backupApplySnapshot(snapshot) {
  saveProgress(snapshot.progress || {});
  saveUserState(snapshot.user || {});
  App.progress = loadProgress();
  App.user = loadUserState(); // 足りない項目は既定値で補われる
}

// ---------- 元に戻す（1回分） ----------

function backupUndoKey() {
  return BACKUP_UNDO_KEY_PREFIX + getCurrentProfileId();
}

// まだ何も無い学習者か（単語の記録が0語で、経験値・ゴールド・コレクション・文法の記録も無い）。
// v1.27.2〜: 前は単語の記録だけで見ていたので、文法だけ学んだ人（経験値・ゴールド・ガチャの品あり）が
// リセットすると「元に戻す」が残らなかった（確認文では「戻せます」と言っていた）。
function backupProfileIsEmpty() {
  if (Object.keys(App.progress || {}).length > 0) return false;
  const u = App.user || {};
  return !(u.xp > 0) && !(u.gold > 0) &&
    Object.keys(u.itemCounts || {}).length === 0 &&
    Object.keys(u.grammarProgress || {}).length === 0;
}

// 何も無い状態は残さない（リセットのあとに読み込むと、リセット前の記録を空の記録で上書きしてしまうため）。
// 残さなかったときも true を返す（「戻せない」という警告は出さない。消えて困る記録がないので）
async function backupSaveUndo(reason) {
  if (backupProfileIsEmpty()) return true;
  const code = await backupEncode(backupSnapshotOfCurrentProfile());
  try {
    localStorage.setItem(backupUndoKey(), JSON.stringify({ code, reason, savedAt: new Date().toISOString() }));
    return true;
  } catch (e) {
    return false; // 容量が足りないなど。呼び出し側で「戻せない」と伝える
  }
}

function backupLoadUndo() {
  try {
    const raw = localStorage.getItem(backupUndoKey());
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function backupFormatDateTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ---------- 設定画面のカード ----------

function initBackupCard() {
  const exportBtn = document.getElementById("backup-export-btn");
  const codeArea = document.getElementById("backup-code");
  const copyBtn = document.getElementById("backup-copy-btn");
  const importToggle = document.getElementById("backup-import-toggle");
  const importArea = document.getElementById("backup-import-area");
  const importInput = document.getElementById("backup-import-input");
  const importBtn = document.getElementById("backup-import-btn");
  const undoBtn = document.getElementById("backup-undo-btn");
  const status = document.getElementById("backup-status");

  exportBtn.addEventListener("click", async () => {
    exportBtn.disabled = true;
    try {
      codeArea.value = await backupEncode(backupSnapshotOfCurrentProfile());
      codeArea.hidden = false;
      copyBtn.hidden = false;
      status.textContent = "コードができました。「コピーする」を押して、LINEの自分あてのメモなどに保存してください。";
    } catch (e) {
      status.textContent = "コードを作れませんでした。もう一度押してください。";
    } finally {
      exportBtn.disabled = false;
    }
  });

  copyBtn.addEventListener("click", () => {
    const done = () => { status.textContent = "コピーしました。消えない場所に貼って保存してください。"; };
    const fallback = () => {
      codeArea.focus();
      codeArea.select();
      status.textContent = "コピーできなかったので、コードを選んだ状態にしました。長押しでコピーしてください。";
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(codeArea.value).then(done, fallback);
    } else {
      fallback();
    }
  });

  importToggle.addEventListener("click", () => {
    importArea.hidden = !importArea.hidden;
    if (!importArea.hidden) importInput.focus();
  });

  importBtn.addEventListener("click", async () => {
    importBtn.disabled = true;
    try {
      const data = await backupDecode(importInput.value);
      const wordCount = Object.keys(data.progress).length;
      const level = (data.user && data.user.level) || 1;
      const when = backupFormatDateTime(data.exportedAt);
      const current = getCurrentProfile().name;
      const ok = confirm(
        `いまの学習者「${current}」の記録を、コードの記録で置き換えます。\n\n` +
        `コードの中身: 「${data.profileName || "学習者"}」 学習した単語 ${wordCount}語・レベル${level}` +
        (when ? `（${when} に作成）` : "") +
        `\n\n置き換える前の記録は、この端末に1回分だけ残り、「元に戻す」で戻せます。よろしいですか？`
      );
      if (!ok) return;
      const undoSaved = await backupSaveUndo("読み込み");
      backupApplySnapshot(data);
      importInput.value = "";
      importArea.hidden = true;
      renderSettingsScreen(); // 設定のスイッチ・選択肢も読み込んだ記録に合わせる（引き継ぎ欄もここで作り直す）
      status.textContent = undoSaved
        ? "読み込みました。置き換える前の記録は「元に戻す」で戻せます。"
        : "読み込みました（この端末の空きが足りず、置き換える前の記録は残せませんでした）。";
      showToast("記録を読み込みました");
    } catch (e) {
      status.textContent = e && e.isUserMessage ? e.message : "読み込めませんでした。もう一度お試しください。";
    } finally {
      importBtn.disabled = false;
    }
  });

  undoBtn.addEventListener("click", async () => {
    const undo = backupLoadUndo();
    if (!undo) {
      renderBackupCard();
      return;
    }
    const when = backupFormatDateTime(undo.savedAt);
    const question = undo.reason === BACKUP_UNDO_REASON_SWAP
      ? `${when} の「元に戻す」を取り消して、その前の記録に戻します。よろしいですか？`
      : `${when} の${undo.reason}の前の記録に戻します。いまの記録は、このあと出る「元に戻す」で呼び戻せます。よろしいですか？`;
    if (!confirm(question)) return;
    try {
      const data = await backupDecode(undo.code);
      // いまの記録と入れ替える（間違えて押しても、もう一度押せば戻る）
      const swap = !backupProfileIsEmpty()
        ? { code: await backupEncode(backupSnapshotOfCurrentProfile()), reason: BACKUP_UNDO_REASON_SWAP, savedAt: new Date().toISOString() }
        : null;
      backupApplySnapshot(data);
      try {
        if (swap) localStorage.setItem(backupUndoKey(), JSON.stringify(swap));
        else localStorage.removeItem(backupUndoKey());
      } catch (e) {
        localStorage.removeItem(backupUndoKey());
      }
      renderSettingsScreen();
      status.textContent = "元に戻しました。";
      showToast("元に戻しました");
    } catch (e) {
      status.textContent = "元に戻せませんでした。";
    }
  });
}

// 設定画面を開くたびに呼ぶ（renderSettingsScreen から）。
// 前に作ったコードは画面から消す。残すと、その後の学習が入っていない古いコードや、
// 学習者を切り替える前の人のコードを「コピーする」で渡してしまう（v1.25.0 のレビューで指摘）
function renderBackupCard() {
  const codeArea = document.getElementById("backup-code");
  codeArea.value = "";
  codeArea.hidden = true;
  document.getElementById("backup-copy-btn").hidden = true;
  document.getElementById("backup-status").textContent = "";

  const undoBtn = document.getElementById("backup-undo-btn");
  const undo = backupLoadUndo();
  if (undo) {
    undoBtn.hidden = false;
    const when = backupFormatDateTime(undo.savedAt);
    undoBtn.textContent = undo.reason === BACKUP_UNDO_REASON_SWAP
      ? `${when} の「元に戻す」を取り消す`
      : `${when} の${undo.reason}を元に戻す`;
  } else {
    undoBtn.hidden = true;
  }
}
