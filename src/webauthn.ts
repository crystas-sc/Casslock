import { b64, unb64 } from "./crypto";
import type {
  WebAuthnCredentialSetting,
  WebAuthnSecretKind,
  WebAuthnSecretSetting
} from "./types";

const enc = new TextEncoder();
const dec = new TextDecoder();
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

type PrfExtensionResults = AuthenticationExtensionsClientOutputs & {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
};

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function derToRawEcdsaSignature(der: Uint8Array): Uint8Array | null {
  // WebAuthn ES256 returns ASN.1 DER; Web Crypto expects raw 64-byte r||s.
  if (der.length === 64) return der;
  if (der.length < 8 || der[0] !== 0x30) return null;
  let offset = 2;
  if (der[1] & 0x80) {
    offset = 2 + (der[1] & 0x7f);
  }
  if (der[offset] !== 0x02) return null;
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  let r = der.slice(rStart, rStart + rLen);
  offset = rStart + rLen;
  if (der[offset] !== 0x02) return null;
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  let s = der.slice(sStart, sStart + sLen);

  if (r.length > 32 && r[0] === 0) r = r.slice(1);
  if (s.length > 32 && s[0] === 0) s = s.slice(1);
  if (r.length > 32 || s.length > 32) return null;

  const out = new Uint8Array(64);
  out.set(r, 32 - r.length);
  out.set(s, 64 - s.length);
  return out;
}

function unb64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(str.length / 4) * 4, "=");
  return unb64(padded);
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials !== "undefined"
  );
}

export async function registerWebAuthnCredential(
  kind: WebAuthnSecretKind | "settings"
): Promise<{
  credentialId: string;
  publicKeySpki?: string;
  publicKeyAlg?: number;
  prfSupported: true;
}> {
  if (!isWebAuthnSupported()) {
    throw new Error("WebAuthn is not supported in this browser.");
  }
  const rpId = window.location.hostname || "localhost";
  const label =
    kind === "pin"
      ? "Casslock Default PIN"
      : kind === "padding"
      ? "Casslock Default Padding"
      : "Casslock Settings";
  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: random(32),
    rp: { name: "Casslock", id: rpId },
    user: {
      id: random(16),
      name: `casslock-${kind}`,
      displayName: label
    },
    pubKeyCredParams: [
      { type: "public-key", alg: -7 },
      { type: "public-key", alg: -257 }
    ],
    authenticatorSelection: {
      userVerification: "required",
      residentKey: "preferred"
    },
    timeout: 60000,
    extensions: { prf: {} } as AuthenticationExtensionsClientInputs
  };

  const created = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!created) throw new Error("WebAuthn registration was cancelled.");

  // Note: Some authenticators omit prf.enabled during create() even when PRF eval
  // succeeds on get(). Real PRF support is strictly enforced on every get() call.
  const response = created.response as AuthenticatorAttestationResponse;
  let publicKeySpki: string | undefined;
  let publicKeyAlg: number | undefined;
  if (typeof response.getPublicKey === "function") {
    const spki = response.getPublicKey();
    if (spki) publicKeySpki = b64(new Uint8Array(spki));
  }
  if (typeof response.getPublicKeyAlgorithm === "function") {
    publicKeyAlg = response.getPublicKeyAlgorithm();
  }

  return {
    credentialId: b64(new Uint8Array(created.rawId)),
    publicKeySpki,
    publicKeyAlg,
    prfSupported: true
  };
}

export async function verifyWebAuthnAssertion(
  credSetting: WebAuthnCredentialSetting
): Promise<void> {
  if (!isWebAuthnSupported()) {
    throw new Error("WebAuthn is not supported in this browser.");
  }
  const rpId = window.location.hostname || "localhost";
  const challenge = random(32);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId,
      allowCredentials: [{ id: unb64(credSetting.credentialId), type: "public-key" }],
      userVerification: "required",
      timeout: 60000,
      extensions: { prf: { eval: { first: random(32) } } } as AuthenticationExtensionsClientInputs
    }
  })) as PublicKeyCredential | null;

  if (!assertion) throw new Error("WebAuthn verification was cancelled.");

  const ext = assertion.getClientExtensionResults() as PrfExtensionResults;
  const prfBuffer = ext?.prf?.results?.first;
  if (!prfBuffer || prfBuffer.byteLength < 32) {
    throw new Error(
      "WebAuthn PRF output was not returned. Only PRF-capable devices are supported."
    );
  }
  new Uint8Array(prfBuffer).fill(0);

  if (!credSetting.publicKeySpki || typeof credSetting.publicKeyAlg !== "number") {
    throw new Error("Missing WebAuthn public key. Please re-register Settings WebAuthn.");
  }

  const resp = assertion.response as AuthenticatorAssertionResponse;
  const clientDataBytes = new Uint8Array(resp.clientDataJSON);
  const clientData = JSON.parse(dec.decode(clientDataBytes)) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };

  if (clientData.type !== "webauthn.get") {
    throw new Error("Invalid WebAuthn assertion type.");
  }
  if (!clientData.challenge || !bytesEqual(unb64Url(clientData.challenge), challenge)) {
    throw new Error("WebAuthn challenge mismatch.");
  }
  if (clientData.origin !== window.location.origin) {
    throw new Error("WebAuthn origin mismatch.");
  }

  const authData = new Uint8Array(resp.authenticatorData);
  // Check User Present (bit 0) and User Verified (bit 2) flags
  if (authData.length < 37 || (authData[32] & 0x05) !== 0x05) {
    throw new Error("WebAuthn user verification flag missing.");
  }

  const expectedRpIdHash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode(rpId))
  );
  if (!bytesEqual(authData.slice(0, 32), expectedRpIdHash)) {
    throw new Error("WebAuthn rpId hash mismatch.");
  }

  const clientDataHash = new Uint8Array(await crypto.subtle.digest("SHA-256", clientDataBytes));
  const signedData = new Uint8Array(authData.length + clientDataHash.length);
  signedData.set(authData, 0);
  signedData.set(clientDataHash, authData.length);

  const spki = unb64(credSetting.publicKeySpki);
  const sigBytes = new Uint8Array(resp.signature);

  if (credSetting.publicKeyAlg === -7) {
    const key = await crypto.subtle.importKey(
      "spki",
      spki,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const rawSig = derToRawEcdsaSignature(sigBytes);
    if (!rawSig) throw new Error("Invalid ECDSA signature format.");
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      rawSig,
      signedData
    );
    if (!ok) throw new Error("WebAuthn signature verification failed.");
  } else if (credSetting.publicKeyAlg === -257) {
    const key = await crypto.subtle.importKey(
      "spki",
      spki,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sigBytes, signedData);
    if (!ok) throw new Error("WebAuthn signature verification failed.");
  } else {
    throw new Error(`Unsupported WebAuthn signature algorithm (${credSetting.publicKeyAlg}).`);
  }
}

async function deriveWebAuthnAesKey(
  credentialId: string,
  prfSaltB64: string
): Promise<CryptoKey> {
  if (!isWebAuthnSupported()) {
    throw new Error("WebAuthn is not supported in this browser.");
  }
  const rpId = window.location.hostname || "localhost";
  const prfSalt = unb64(prfSaltB64);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      rpId,
      allowCredentials: [{ id: unb64(credentialId), type: "public-key" }],
      userVerification: "required",
      timeout: 60000,
      extensions: {
        prf: { eval: { first: prfSalt } }
      } as AuthenticationExtensionsClientInputs
    }
  })) as PublicKeyCredential | null;

  if (!assertion) throw new Error("WebAuthn verification was cancelled.");

  const ext = assertion.getClientExtensionResults() as PrfExtensionResults;
  const prfBuffer = ext?.prf?.results?.first;

  if (!prfBuffer || prfBuffer.byteLength < 32) {
    throw new Error(
      "WebAuthn PRF output was not returned. Only devices with PRF support are allowed."
    );
  }

  const prfBytes = new Uint8Array(prfBuffer);
  try {
    const baseKey = await crypto.subtle.importKey("raw", prfBytes, "HKDF", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: prfSalt,
        info: enc.encode("CPassD-WebAuthn-PRF-v1")
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  } finally {
    prfBytes.fill(0);
  }
}

export async function encryptSecretWithWebAuthn(
  kind: WebAuthnSecretKind,
  value: string,
  credentialId: string
): Promise<WebAuthnSecretSetting> {
  if (kind === "pin" && !/^\d{4}$/.test(value)) {
    throw new Error("Default PIN must be exactly four digits.");
  }
  if (kind === "padding" && value.trim().length < 20) {
    throw new Error("Password padding must be at least 20 characters.");
  }

  const settingId = kind === "pin" ? "webauthn-default-pin" : "webauthn-default-padding";
  const prfSalt = b64(random(32));
  const key = await deriveWebAuthnAesKey(credentialId, prfSalt);
  const nonce = random(12);
  const aad = enc.encode(`CPassD-WebAuthn-Secret|1|${settingId}|${credentialId}`);
  const plaintext = enc.encode(value);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
    key,
    plaintext
  );
  plaintext.fill(0);

  return {
    id: settingId,
    kind,
    credentialId,
    mode: "prf",
    prfSalt,
    ciphertext: b64(new Uint8Array(ciphertext)),
    nonce: b64(nonce),
    updatedAt: Date.now()
  };
}

export async function decryptSecretWithWebAuthn(
  setting: WebAuthnSecretSetting
): Promise<string> {
  if (setting.mode !== "prf") {
    throw new Error(
      "Legacy non-PRF WebAuthn entry is no longer supported. Clear and re-save it using a PRF-capable device."
    );
  }
  const key = await deriveWebAuthnAesKey(setting.credentialId, setting.prfSalt);
  const aad = enc.encode(`CPassD-WebAuthn-Secret|1|${setting.id}|${setting.credentialId}`);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: unb64(setting.nonce),
        additionalData: aad,
        tagLength: 128
      },
      key,
      unb64(setting.ciphertext)
    )
  );
  try {
    return dec.decode(plain);
  } finally {
    plain.fill(0);
  }
}
