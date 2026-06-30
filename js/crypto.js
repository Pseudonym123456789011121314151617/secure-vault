// crypto.js — Client-seitige Verschlüsselung mit der Web Crypto API.
// Alle Daten werden mit AES-256-GCM verschlüsselt. Der Schlüssel wird über
// PBKDF2 (SHA-256) aus der PIN/dem Master-Passwort des Accounts abgeleitet.
// Es verlässt KEIN Klartext und KEIN Schlüssel jemals das Gerät.

const PBKDF2_ITERATIONS = 250000;
const KEY_LENGTH = 256; // bits
const SALT_BYTES = 16;
const IV_BYTES = 12;

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64(bytes) {
  let binary = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary);
}

function fromBase64(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

async function deriveKey(pin, saltBytes) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: KEY_LENGTH },
    false,
    ["encrypt", "decrypt"]
  );
}

// Verschlüsselt ein beliebiges JS-Objekt. Gibt ein speicherbares Paket zurück.
async function encryptObject(pin, obj) {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(pin, salt);
  const plaintext = enc.encode(JSON.stringify(obj));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintext
  );
  return {
    v: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    iterations: PBKDF2_ITERATIONS,
    ciphertext: toBase64(ciphertext),
  };
}

// Entschlüsselt ein Paket. Wirft einen Fehler bei falscher PIN (GCM-Auth schlägt fehl).
async function decryptObject(pin, pkg) {
  const salt = fromBase64(pkg.salt);
  const iv = fromBase64(pkg.iv);
  const key = await deriveKey(pin, salt);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    fromBase64(pkg.ciphertext)
  );
  return JSON.parse(dec.decode(plaintext));
}

// Generator für starke Zufallspasswörter.
function generatePassword(length = 20, opts = {}) {
  const sets = {
    lower: "abcdefghijklmnopqrstuvwxyz",
    upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    digits: "0123456789",
    symbols: "!@#$%^&*()-_=+[]{};:,.?",
  };
  let pool = "";
  if (opts.lower !== false) pool += sets.lower;
  if (opts.upper !== false) pool += sets.upper;
  if (opts.digits !== false) pool += sets.digits;
  if (opts.symbols !== false) pool += sets.symbols;
  if (!pool) pool = sets.lower + sets.upper + sets.digits;
  const out = [];
  const rnd = randomBytes(length);
  for (let i = 0; i < length; i++) out.push(pool[rnd[i] % pool.length]);
  return out.join("");
}

export {
  encryptObject,
  decryptObject,
  generatePassword,
  toBase64,
  fromBase64,
  randomBytes,
};
