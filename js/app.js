// app.js — Steuerung der Oberfläche und der Entsperr-/Tresor-Logik.
import { encryptObject, decryptObject, generatePassword } from "./crypto.js";
import * as store from "./storage.js";
import * as face from "./face.js";

// ----------------------------- DOM-Helfer -----------------------------
const $ = (id) => document.getElementById(id);
const views = ["home", "create", "unlock", "vault"];

function show(view) {
  views.forEach((v) => $(`view-${v}`).classList.toggle("hidden", v !== view));
  $("lockBtn").classList.toggle("hidden", view !== "vault");
}

function toast(msg, ms = 2000) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), ms);
}

// In-Memory-Sitzung (wird beim Sperren gelöscht, nichts davon wird gespeichert)
const session = {
  accountId: null,
  pin: null,
  vault: null, // { face: number[]|null, entries: [] }
};

// ----------------------------- Account-Übersicht -----------------------------
function renderHome() {
  const list = $("accountList");
  const accounts = store.loadAll();
  list.innerHTML = "";
  if (accounts.length === 0) {
    list.innerHTML = `<p class="muted">Noch keine Accounts. Lege deinen ersten an.</p>`;
  }
  accounts.forEach((acc) => {
    const card = document.createElement("button");
    card.className = "account-card";
    card.type = "button";
    card.innerHTML = `
      <span class="acc-avatar">${acc.hasFace ? "🙂" : "👤"}</span>
      <span class="acc-info">
        <span class="acc-name"></span>
        <span class="acc-meta">${acc.hasFace ? "PIN + Gesicht" : "PIN"}</span>
      </span>
      <span class="acc-go">→</span>`;
    card.querySelector(".acc-name").textContent = acc.name;
    card.addEventListener("click", () => openUnlock(acc.id));
    list.appendChild(card);
  });
  show("home");
}

// ----------------------------- Account anlegen -----------------------------
let enrolledDescriptor = null;

function openCreate() {
  enrolledDescriptor = null;
  $("createName").value = "";
  $("createPin").value = "";
  $("createPin2").value = "";
  $("enableFace").checked = false;
  $("enrollFaceArea").classList.add("hidden");
  $("enrollStatus").textContent = "";
  $("createError").textContent = "";
  show("create");
}

async function onToggleEnrollFace() {
  const on = $("enableFace").checked;
  $("enrollFaceArea").classList.toggle("hidden", !on);
  if (on) {
    try {
      $("enrollStatus").textContent = "Lade Modelle…";
      await face.loadModels();
      await face.startCamera($("enrollVideo"));
      $("enrollStatus").textContent = "Kamera bereit — nimm dein Gesicht auf.";
    } catch (e) {
      $("enrollStatus").textContent = "Kamera/Modelle nicht verfügbar: " + e.message;
      $("enableFace").checked = false;
      $("enrollFaceArea").classList.add("hidden");
    }
  } else {
    face.stopCamera();
    enrolledDescriptor = null;
  }
}

async function onCaptureFace() {
  $("enrollStatus").textContent = "Erkenne Gesicht…";
  try {
    const d = await face.captureDescriptor($("enrollVideo"));
    if (!d) {
      $("enrollStatus").textContent = "Kein Gesicht erkannt — bitte erneut versuchen.";
      return;
    }
    enrolledDescriptor = d;
    $("enrollStatus").textContent = "✓ Gesicht gespeichert.";
  } catch (e) {
    $("enrollStatus").textContent = "Fehler: " + e.message;
  }
}

async function onCreateSave() {
  const name = $("createName").value.trim();
  const pin = $("createPin").value;
  const pin2 = $("createPin2").value;
  const err = $("createError");
  err.textContent = "";

  if (!name) return (err.textContent = "Bitte einen Account-Namen eingeben.");
  if (pin.length < 6) return (err.textContent = "PIN/Passwort muss mindestens 6 Zeichen haben.");
  if (pin !== pin2) return (err.textContent = "Die PINs stimmen nicht überein.");
  if ($("enableFace").checked && !enrolledDescriptor)
    return (err.textContent = "Bitte nimm dein Gesicht auf oder deaktiviere die Gesichtserkennung.");

  const vault = { face: enrolledDescriptor, entries: [] };
  const pkg = await encryptObject(pin, vault);
  store.upsertAccount({
    id: store.newId(),
    name,
    hasFace: !!enrolledDescriptor,
    createdAt: Date.now(),
    pkg,
  });
  face.stopCamera();
  toast("Account erstellt.");
  renderHome();
}

// ----------------------------- Entsperren -----------------------------
function openUnlock(accountId) {
  const acc = store.getAccount(accountId);
  if (!acc) return renderHome();
  session.accountId = accountId;
  $("unlockTitle").textContent = "Entsperren: " + acc.name;
  $("unlockPin").value = "";
  $("unlockError").textContent = "";
  $("unlockStatus").textContent = "";
  $("unlockFaceArea").classList.add("hidden");
  show("unlock");
  setTimeout(() => $("unlockPin").focus(), 50);
}

async function onUnlock() {
  const acc = store.getAccount(session.accountId);
  if (!acc) return renderHome();
  const pin = $("unlockPin").value;
  const err = $("unlockError");
  const status = $("unlockStatus");
  err.textContent = "";

  let vault;
  try {
    vault = await decryptObject(pin, acc.pkg);
  } catch {
    err.textContent = "Falsche PIN.";
    return;
  }

  // Zweiter Faktor: Gesicht (nur wenn beim Anlegen hinterlegt)
  if (vault.face) {
    try {
      status.textContent = "Lade Modelle…";
      await face.loadModels();
      $("unlockFaceArea").classList.remove("hidden");
      await face.startCamera($("unlockVideo"));
      status.textContent = "Gesicht wird geprüft…";
      const ok = await verifyFaceWithRetries(vault.face);
      face.stopCamera();
      $("unlockFaceArea").classList.add("hidden");
      if (!ok) {
        status.textContent = "";
        err.textContent = "Gesicht stimmt nicht überein. Zugriff verweigert.";
        return;
      }
    } catch (e) {
      face.stopCamera();
      $("unlockFaceArea").classList.add("hidden");
      status.textContent = "";
      err.textContent = "Gesichtsprüfung fehlgeschlagen: " + e.message;
      return;
    }
  }

  session.pin = pin;
  session.vault = vault;
  status.textContent = "";
  openVault();
}

// Mehrere Versuche über ein paar Sekunden, damit sich die Kamera scharfstellen kann.
async function verifyFaceWithRetries(stored, attempts = 12) {
  for (let i = 0; i < attempts; i++) {
    const live = await face.captureDescriptor($("unlockVideo"));
    if (live && face.isMatch(stored, live)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

// ----------------------------- Tresor -----------------------------
function openVault() {
  const acc = store.getAccount(session.accountId);
  $("vaultTitle").textContent = "Tresor: " + acc.name;
  $("search").value = "";
  renderEntries();
  show("vault");
}

function renderEntries() {
  const list = $("entryList");
  const q = $("search").value.trim().toLowerCase();
  list.innerHTML = "";
  const entries = (session.vault.entries || [])
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title))
    .filter(
      (e) =>
        !q ||
        e.title.toLowerCase().includes(q) ||
        (e.username || "").toLowerCase().includes(q) ||
        (e.url || "").toLowerCase().includes(q)
    );

  if (entries.length === 0) {
    list.innerHTML = `<p class="muted">Keine Einträge${q ? " gefunden" : " — füge deinen ersten hinzu"}.</p>`;
    return;
  }

  entries.forEach((e) => {
    const row = document.createElement("div");
    row.className = "entry";
    row.innerHTML = `
      <div class="entry-main">
        <div class="entry-title"></div>
        <div class="entry-sub"></div>
      </div>
      <div class="entry-actions">
        <button class="btn small" data-act="copyUser">User</button>
        <button class="btn small" data-act="copyPass">Passwort</button>
        <button class="btn small ghost" data-act="edit">Bearbeiten</button>
      </div>`;
    row.querySelector(".entry-title").textContent = e.title;
    row.querySelector(".entry-sub").textContent = e.username || e.url || "";
    row.querySelector('[data-act="copyUser"]').addEventListener("click", () => copyText(e.username, "Benutzername"));
    row.querySelector('[data-act="copyPass"]').addEventListener("click", () => copyText(e.password, "Passwort"));
    row.querySelector('[data-act="edit"]').addEventListener("click", () => openEntryDialog(e.id));
    list.appendChild(row);
  });
}

async function copyText(text, label) {
  if (!text) return toast(`${label} ist leer.`);
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} kopiert.`);
  } catch {
    toast("Kopieren nicht möglich.");
  }
}

async function persistVault() {
  const acc = store.getAccount(session.accountId);
  const pkg = await encryptObject(session.pin, session.vault);
  acc.pkg = pkg;
  acc.hasFace = !!session.vault.face;
  store.upsertAccount(acc);
}

// ----------------------------- Eintrag-Dialog -----------------------------
function openEntryDialog(entryId) {
  const dialog = $("entryDialog");
  const existing = entryId ? session.vault.entries.find((e) => e.id === entryId) : null;
  $("entryDialogTitle").textContent = existing ? "Eintrag bearbeiten" : "Neuer Eintrag";
  $("entryId").value = existing ? existing.id : "";
  $("entryTitle").value = existing ? existing.title : "";
  $("entryUsername").value = existing ? existing.username || "" : "";
  $("entryPassword").value = existing ? existing.password || "" : "";
  $("entryUrl").value = existing ? existing.url || "" : "";
  $("entryNotes").value = existing ? existing.notes || "" : "";
  $("entryDeleteBtn").classList.toggle("hidden", !existing);
  dialog.showModal();
}

function onEntrySave(ev) {
  ev.preventDefault();
  const id = $("entryId").value;
  const data = {
    title: $("entryTitle").value.trim(),
    username: $("entryUsername").value.trim(),
    password: $("entryPassword").value,
    url: $("entryUrl").value.trim(),
    notes: $("entryNotes").value,
    updatedAt: Date.now(),
  };
  if (!data.title) return;

  if (id) {
    const e = session.vault.entries.find((x) => x.id === id);
    Object.assign(e, data);
  } else {
    session.vault.entries.push({ id: "ent_" + crypto.randomUUID(), ...data });
  }
  persistVault().then(() => {
    $("entryDialog").close();
    renderEntries();
    toast("Gespeichert.");
  });
}

function onEntryDelete() {
  const id = $("entryId").value;
  if (!id) return;
  session.vault.entries = session.vault.entries.filter((e) => e.id !== id);
  persistVault().then(() => {
    $("entryDialog").close();
    renderEntries();
    toast("Eintrag gelöscht.");
  });
}

// ----------------------------- Sperren / Sonstiges -----------------------------
function lock() {
  face.stopCamera();
  session.accountId = null;
  session.pin = null;
  session.vault = null;
  renderHome();
}

function onDeleteAccount() {
  const acc = store.getAccount(session.accountId);
  if (!acc) return;
  if (!confirm(`Account "${acc.name}" und alle Einträge unwiderruflich löschen?`)) return;
  store.deleteAccount(session.accountId);
  lock();
  toast("Account gelöscht.");
}

// ----------------------------- Verdrahtung -----------------------------
function wire() {
  $("newAccountBtn").addEventListener("click", openCreate);
  $("createCancelBtn").addEventListener("click", () => {
    face.stopCamera();
    renderHome();
  });
  $("createSaveBtn").addEventListener("click", onCreateSave);
  $("enableFace").addEventListener("change", onToggleEnrollFace);
  $("captureFaceBtn").addEventListener("click", onCaptureFace);

  $("unlockCancelBtn").addEventListener("click", () => {
    face.stopCamera();
    renderHome();
  });
  $("unlockBtn2").addEventListener("click", onUnlock);
  $("unlockPin").addEventListener("keydown", (e) => {
    if (e.key === "Enter") onUnlock();
  });

  $("lockBtn").addEventListener("click", lock);
  $("addEntryBtn").addEventListener("click", () => openEntryDialog(null));
  $("search").addEventListener("input", renderEntries);
  $("deleteAccountBtn").addEventListener("click", onDeleteAccount);

  $("entryForm").addEventListener("submit", onEntrySave);
  $("entryCancelBtn").addEventListener("click", () => $("entryDialog").close());
  $("entryDeleteBtn").addEventListener("click", onEntryDelete);
  $("genPwBtn").addEventListener("click", () => {
    $("entryPassword").value = generatePassword(20);
  });

  // Beim Verlassen/Schließen aus Sicherheitsgründen sperren.
  window.addEventListener("beforeunload", () => face.stopCamera());
}

wire();
renderHome();
