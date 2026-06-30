// storage.js — Persistenz im localStorage des Browsers.
// Gespeichert wird ausschließlich der verschlüsselte Tresor pro Account sowie
// nicht-geheime Metadaten (Account-Name, ob ein Gesicht hinterlegt ist).
// Der Klartext der Passwörter wird NIEMALS gespeichert.

const STORAGE_KEY = "secure-vault::accounts::v1";

function loadAll() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAll(accounts) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
}

function getAccount(id) {
  return loadAll().find((a) => a.id === id) || null;
}

function upsertAccount(account) {
  const accounts = loadAll();
  const idx = accounts.findIndex((a) => a.id === account.id);
  if (idx >= 0) accounts[idx] = account;
  else accounts.push(account);
  saveAll(accounts);
}

function deleteAccount(id) {
  saveAll(loadAll().filter((a) => a.id !== id));
}

function newId() {
  return "acc_" + crypto.randomUUID();
}

export { loadAll, saveAll, getAccount, upsertAccount, deleteAccount, newId };
