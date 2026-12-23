import { argon2id } from "hash-wasm";
import type { ArgonParams, Credential, Envelope, VaultFile } from "./types";

const enc = new TextEncoder();
const dec = new TextDecoder();
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (v: Uint8Array) => btoa(String.fromCharCode(...v));
const unb64 = (v: string) => Uint8Array.from(atob(v), c => c.charCodeAt(0));

const DEFAULT_ARGON: ArgonParams = {
  memorySize: 65536,
  iterations: 3,
  parallelism: 1
};

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
};

function validateArgonParams(params?: ArgonParams): ArgonParams {
  if (!params) return DEFAULT_ARGON;
  const { memorySize, iterations, parallelism } = params;
  if (
    !Number.isInteger(memorySize) ||
    memorySize < 16384 ||
    memorySize > 262144 ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 10 ||
    !Number.isInteger(parallelism) ||
    parallelism < 1 ||
    parallelism > 4
  ) {
    throw new Error("Invalid or unsupported Argon2id parameters in file.");
  }
  return { memorySize, iterations, parallelism };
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
  const nonce = random(12);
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
    typeof c.title === "string" &&
    typeof c.loginId === "string" &&
    typeof c.password === "string" &&
    Array.isArray(c.tags) &&
    typeof c.description === "string"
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
  }
  return out;
}

export async function encryptVaultFile(
  file: VaultFile,
  pin: string,
  passwordPadding: string
): Promise<Envelope> {
  const id = file.id;
  const salt = random(16);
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
  envelope: Envelope,
  pin: string,
  passwordPadding: string
): Promise<VaultFile> {
  if (envelope.format !== "cpassd" || (envelope.version !== 1 && envelope.version !== 2)) {
    throw new Error("Unsupported encrypted package.");
  }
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
