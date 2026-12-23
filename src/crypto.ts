import { argon2id } from "hash-wasm";
import type { ArgonParams, Credential, Envelope, VaultFile } from "./types";

const enc = new TextEncoder();
const dec = new TextDecoder();
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

const b64 = (v: Uint8Array): string => {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < v.length; i += chunkSize) {
    const chunk = v.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
};

const unb64 = (v: string): Uint8Array => {
  if (typeof v !== "string" || v.length === 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) {
    throw new Error("Invalid base64 value.");
  }
  return Uint8Array.from(atob(v), c => c.charCodeAt(0));
};

const DEFAULT_ARGON: ArgonParams = {
  memorySize: 65536,
  iterations: 3,
  parallelism: 1
};

const MAX_PAYLOAD_BYTES = 1_500_000;
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const WRAPPED_FEK_BYTES = 48; // 32-byte FEK + 16-byte AES-GCM tag
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
};

export function validateArgonParams(params: unknown): ArgonParams {
  if (!params || typeof params !== "object") {
    throw new Error("Missing Argon2id parameters in file.");
  }
  const { memorySize, iterations, parallelism } = params as ArgonParams;
  if (
    !Number.isInteger(memorySize) ||
    memorySize < 19456 ||
    memorySize > 65536 ||
    !Number.isInteger(iterations) ||
    iterations < 2 ||
    iterations > 4 ||
    !Number.isInteger(parallelism) ||
    parallelism < 1 ||
    parallelism > 2 ||
    memorySize * iterations > 262144
  ) {
    throw new Error("Invalid or unsupported Argon2id parameters in file.");
  }
  return { memorySize, iterations, parallelism };
}

function isValidTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 8.64e15;
}

export function validateEnvelope(value: unknown): Envelope {
  if (!value || typeof value !== "object") {
    throw new Error("Unsupported Casslock file format.");
  }
  const env = value as Envelope;
  if (env.format !== "cpassd" || (env.version !== 1 && env.version !== 2)) {
    throw new Error("Unsupported Casslock file format.");
  }
  if (typeof env.id !== "string" || !ID_PATTERN.test(env.id)) {
    throw new Error("Invalid file identifier.");
  }
  if (
    typeof env.payload !== "string" ||
    typeof env.payloadNonce !== "string" ||
    typeof env.wrappedFEK !== "string" ||
    typeof env.wrapNonce !== "string" ||
    typeof env.salt !== "string"
  ) {
    throw new Error("Encrypted envelope is missing required fields.");
  }

  const salt = unb64(env.salt);
  const payloadNonce = unb64(env.payloadNonce);
  const wrapNonce = unb64(env.wrapNonce);
  const wrappedFEK = unb64(env.wrappedFEK);
  const payload = unb64(env.payload);

  if (salt.length !== SALT_BYTES) throw new Error("Invalid salt length in file.");
  if (payloadNonce.length !== NONCE_BYTES) throw new Error("Invalid payload nonce length.");
  if (wrapNonce.length !== NONCE_BYTES) throw new Error("Invalid wrap nonce length.");
  if (wrappedFEK.length !== WRAPPED_FEK_BYTES) throw new Error("Invalid wrapped key length.");
  if (payload.length < 16 || payload.length > MAX_PAYLOAD_BYTES) {
    throw new Error("Encrypted payload size is out of bounds.");
  }

  const argon = validateArgonParams(env.argon);

  if (!isValidTimestamp(env.createdAt) || !isValidTimestamp(env.updatedAt)) {
    throw new Error("Invalid timestamps in encrypted file.");
  }
  if (env.updatedAt < env.createdAt) {
    throw new Error("Encrypted file updatedAt precedes createdAt.");
  }

  return {
    format: env.format,
    version: env.version,
    id: env.id,
    payload: env.payload,
    payloadNonce: env.payloadNonce,
    wrappedFEK: env.wrappedFEK,
    wrapNonce: env.wrapNonce,
    salt: env.salt,
    argon,
    createdAt: env.createdAt,
    updatedAt: env.updatedAt
  };
}

async function deriveKek(
  pin: string,
  passwordPadding: string,
  salt: Uint8Array,
  argonParams: ArgonParams = DEFAULT_ARGON
): Promise<CryptoKey> {
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN must contain exactly four digits.");
  if (passwordPadding.trim().length < 20) {
    throw new Error("Password padding must be at least 20 characters.");
  }
  const safeParams = validateArgonParams(argonParams);
  const material = concat(
    enc.encode("CPassD-v1\\0PIN:"),
    enc.encode(pin),
    enc.encode("\\0RECOVERY:"),
    enc.encode(passwordPadding.normalize("NFC"))
  );
  const raw = (await argon2id({
    password: material,
    salt,
    parallelism: safeParams.parallelism,
    iterations: safeParams.iterations,
    memorySize: safeParams.memorySize,
    hashLength: 32,
    outputType: "binary"
  })) as Uint8Array;
  material.fill(0);
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  raw.fill(0);
  return key;
}

async function aesEncrypt(key: CryptoKey, data: Uint8Array, aad: Uint8Array) {
  const nonce = random(NONCE_BYTES);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
    key,
    data
  );
  return { ciphertext: new Uint8Array(ciphertext), nonce };
}

async function aesDecrypt(key: CryptoKey, ciphertext: Uint8Array, nonce: Uint8Array, aad: Uint8Array) {
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
      key,
      ciphertext
    )
  );
}

function isValidCredential(value: unknown): value is Credential {
  if (!value || typeof value !== "object") return false;
  const c = value as Credential;
  return (
    typeof c.id === "string" &&
    ID_PATTERN.test(c.id) &&
    typeof c.title === "string" &&
    c.title.length <= 200 &&
    typeof c.loginId === "string" &&
    c.loginId.length <= 500 &&
    typeof c.password === "string" &&
    c.password.length <= 2000 &&
    Array.isArray(c.tags) &&
    c.tags.length <= 50 &&
    c.tags.every(t => typeof t === "string" && t.length <= 64) &&
    typeof c.description === "string" &&
    c.description.length <= 5000 &&
    isValidTimestamp(c.createdAt) &&
    isValidTimestamp(c.updatedAt) &&
    c.updatedAt >= c.createdAt
  );
}

function randomFromAlphabet(alphabet: string, length: number): string {
  const len = alphabet.length;
  const limit = Math.floor(256 / len) * len;
  let out = "";
  while (out.length < length) {
    const bytes = random(Math.max(length - out.length, 16));
    for (let i = 0; i < bytes.length && out.length < length; i++) {
      const b = bytes[i];
      if (b < limit) {
        out += alphabet[b % len];
      }
    }
    bytes.fill(0);
  }
  return out;
}

export async function encryptVaultFile(
  file: VaultFile,
  pin: string,
  passwordPadding: string
): Promise<Envelope> {
  if (!ID_PATTERN.test(file.id)) {
    throw new Error("Invalid file identifier.");
  }
  const id = file.id;
  const salt = random(SALT_BYTES);
  const aad = enc.encode(`CPassD|2|${id}`);
  const fekRaw = random(32);
  const fek = await crypto.subtle.importKey("raw", fekRaw, "AES-GCM", false, ["encrypt", "decrypt"]);
  const plainBytes = enc.encode(JSON.stringify(file));
  const payload = await aesEncrypt(fek, plainBytes, aad);
  plainBytes.fill(0);
  const kek = await deriveKek(pin, passwordPadding, salt, DEFAULT_ARGON);
  const wrapped = await aesEncrypt(kek, fekRaw, enc.encode(`CPassD-FEK|2|${id}`));
  fekRaw.fill(0);
  return {
    format: "cpassd",
    version: 2,
    id,
    payload: b64(payload.ciphertext),
    payloadNonce: b64(payload.nonce),
    wrappedFEK: b64(wrapped.ciphertext),
    wrapNonce: b64(wrapped.nonce),
    salt: b64(salt),
    argon: { ...DEFAULT_ARGON },
    createdAt: file.createdAt,
    updatedAt: file.updatedAt
  };
}

export async function decryptVaultFile(
  envelopeInput: Envelope,
  pin: string,
  passwordPadding: string
): Promise<VaultFile> {
  const envelope = validateEnvelope(envelopeInput);
  const id = envelope.id;
  const ver = envelope.version;
  const kek = await deriveKek(pin, passwordPadding, unb64(envelope.salt), envelope.argon);
  const fekRaw = await aesDecrypt(
    kek,
    unb64(envelope.wrappedFEK),
    unb64(envelope.wrapNonce),
    enc.encode(`CPassD-FEK|${ver}|${id}`)
  );
  const fek = await crypto.subtle.importKey("raw", fekRaw, "AES-GCM", false, ["decrypt"]);
  fekRaw.fill(0);
  const plain = await aesDecrypt(
    fek,
    unb64(envelope.payload),
    unb64(envelope.payloadNonce),
    enc.encode(`CPassD|${ver}|${id}`)
  );
  try {
    const parsed = JSON.parse(dec.decode(plain)) as unknown;
    if (ver === 1) {
      if (!isValidCredential(parsed) || parsed.id !== id) {
        throw new Error("Credential data is invalid.");
      }
      if (parsed.createdAt !== envelope.createdAt || parsed.updatedAt !== envelope.updatedAt) {
        throw new Error("Credential metadata mismatch.");
      }
      return {
        id: parsed.id,
        name: parsed.title,
        credentials: [parsed],
        createdAt: parsed.createdAt,
        updatedAt: parsed.updatedAt
      };
    }
    const file = parsed as VaultFile;
    if (
      !file ||
      file.id !== id ||
      typeof file.name !== "string" ||
      file.name.length > 200 ||
      !isValidTimestamp(file.createdAt) ||
      !isValidTimestamp(file.updatedAt) ||
      file.updatedAt < file.createdAt ||
      file.createdAt !== envelope.createdAt ||
      file.updatedAt !== envelope.updatedAt ||
      !Array.isArray(file.credentials) ||
      !file.credentials.every(isValidCredential)
    ) {
      throw new Error("File data is invalid.");
    }
    return file;
  } finally {
    plain.fill(0);
  }
}

export function makePasswordPadding() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_";
  return randomFromAlphabet(alphabet, 32);
}

export function makePassword(length = 20) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*_-+=";
  return randomFromAlphabet(alphabet, length);
}

export { b64, unb64 };
