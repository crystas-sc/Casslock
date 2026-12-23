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

function parseDerInteger(buf: Uint8Array, offset: number): { value: Uint8Array; next: number } | null {
  if (offset + 2 > buf.length || buf[offset] !== 0x02) return null;
  const len = buf[offset + 1];
  // Reject indefinite/long lengths and out-of-bounds integers
  if (len === 0 || (len & 0x80) !== 0 || offset + 2 + len > buf.length) return null;
  const raw = buf.slice(offset + 2, offset + 2 + len);
  // Reject negative integers or non-canonical leading zero bytes
  if ((raw[0] & 0x80) !== 0) return null;
  if (raw.length > 1 && raw[0] === 0 && (raw[1] & 0x80) === 0) return null;
  const trimmed = raw[0] === 0 && raw.length > 1 ? raw.slice(1) : raw;
  return { value: trimmed, next: offset + 2 + len };
}

function derToRawEcdsaSignature(der: Uint8Array): Uint8Array | null {
  // Strict ASN.1 DER sequence parsing for P-256 r||s (C-06)
  if (der.length < 8 || der[0] !== 0x30) return null;
  const seqLen = der[1];
  if ((seqLen & 0x80) !== 0 || seqLen + 2 !== der.length) return null;

  const rPart = parseDerInteger(der, 2);
  if (!rPart || rPart.value.length > 32) return null;
  const sPart = parseDerInteger(der, rPart.next);
  if (!sPart || sPart.value.length > 32) return null;
  // Reject trailing bytes
  if (sPart.next !== der.length) return null;

  const out = new Uint8Array(64);
  out.set(rPart.value, 32 - rPart.value.length);
  out.set(sPart.value, 64 - sPart.value.length);
  return out;
}

function unb64Url(str: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) {
    throw new Error("Invalid base64url challenge.");
  }
  const padded = str.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(str.length / 4) * 4, "=");
  return unb64(padded);
}

function validateCredentialMetadata(credSetting: WebAuthnCredentialSetting): void {
  if (!credSetting || typeof credSetting.credentialId !== "string" || !credSetting.credentialId) {
    throw new Error("Invalid WebAuthn credential metadata.");
  }
  if (!credSetting.publicKeySpki || typeof credSetting.publicKeyAlg !== "number") {
    throw new Error("Missing WebAuthn public key. Please re-register Settings WebAuthn.");
  }
  if (credSetting.publicKeyAlg !== -7 && credSetting.publicKeyAlg !== -257) {
    throw new Error(`Unsupported WebAuthn signature algorithm (${credSetting.publicKeyAlg}).`);
  }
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
    rp: { name: "Casslock Vault", id: rpId },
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

  // Some authenticators omit prf.enabled during create() even when PRF eval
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

async function assertValidWebAuthnResponse(
  assertion: PublicKeyCredential,
  expectedCredId: Uint8Array,
  challenge: Uint8Array,
  rpId: string,
  credSetting?: WebAuthnCredentialSetting
): Promise<{ signCount: number }> {
  // Verify returned rawId matches the registered credential ID (C-06)
  if (!bytesEqual(new Uint8Array(assertion.rawId), expectedCredId)) {
    throw new Error("WebAuthn credential ID mismatch.");
  }

  const resp = assertion.response as AuthenticatorAssertionResponse;
  const clientDataBytes = new Uint8Array(resp.clientDataJSON);
  const clientData = JSON.parse(dec.decode(clientDataBytes)) as {
    type?: string;
    challenge?: string;
    origin?: string;
    crossOrigin?: boolean;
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
  if (clientData.crossOrigin === true) {
    throw new Error("Cross-origin WebAuthn assertions are not permitted.");
  }

  const authData = new Uint8Array(resp.authenticatorData);
  // Minimum authenticatorData length: 32 (rpIdHash) + 1 (flags) + 4 (signCount)
  if (authData.length < 37) {
    throw new Error("Invalid authenticatorData length.");
  }
  const flags = authData[32];
  // Check User Present (bit 0) and User Verified (bit 2) flags
  if ((flags & 0x05) !== 0x05) {
    throw new Error("WebAuthn user verification flag missing.");
  }
  const hasAttestedData = (flags & 0x40) !== 0;
  const hasExtensions = (flags & 0x80) !== 0;
  if (hasAttestedData) {
    throw new Error("Unexpected attested credential data in assertion.");
  }
  if (!hasExtensions && authData.length !== 37) {
    throw new Error("Unexpected trailing bytes in authenticatorData.");
  }
  if (hasExtensions) {
    // If ED flag is set, extension data must be present and start with a CBOR map (major type 5)
    if (authData.length <= 37 || (authData[37] & 0xe0) !== 0xa0) {
      throw new Error("Invalid extension data in authenticatorData.");
    }
  }

  const signCount = new DataView(authData.buffer, authData.byteOffset + 33, 4).getUint32(0, false);

  const expectedRpIdHash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode(rpId))
  );
  if (!bytesEqual(authData.slice(0, 32), expectedRpIdHash)) {
    throw new Error("WebAuthn rpId hash mismatch.");
  }

  if (credSetting?.publicKeySpki && typeof credSetting.publicKeyAlg === "number") {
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

  return { signCount };
}

export async function verifyWebAuthnAssertion(
  credSetting: WebAuthnCredentialSetting
): Promise<{ signCount: number }> {
  if (!isWebAuthnSupported()) {
    throw new Error("WebAuthn is not supported in this browser.");
  }
  validateCredentialMetadata(credSetting);

  const rpId = window.location.hostname || "localhost";
  const challenge = random(32);
  const expectedCredId = unb64(credSetting.credentialId);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId,
      allowCredentials: [{ id: expectedCredId, type: "public-key" }],
      userVerification: "required",
      timeout: 60000,
      extensions: { prf: { eval: { first: random(32) } } } as AuthenticationExtensionsClientInputs
    }
  })) as PublicKeyCredential | null;

  if (!assertion) throw new Error("WebAuthn verification was cancelled.");

  const result = await assertValidWebAuthnResponse(
    assertion,
    expectedCredId,
    challenge,
    rpId,
    credSetting
  );

  const ext = assertion.getClientExtensionResults() as PrfExtensionResults;
  const prfBuffer = ext?.prf?.results?.first;
  if (!prfBuffer || prfBuffer.byteLength < 32) {
    throw new Error(
      "WebAuthn PRF output was not returned. Only PRF-capable devices are supported."
    );
  }
  new Uint8Array(prfBuffer).fill(0);

  return result;
}

async function deriveWebAuthnAesKey(
  credentialId: string,
  prfSaltB64: string,
  credSetting?: WebAuthnCredentialSetting
): Promise<{ key: CryptoKey; signCount: number }> {
  if (!isWebAuthnSupported()) {
    throw new Error("WebAuthn is not supported in this browser.");
  }
  const rpId = window.location.hostname || "localhost";
  const challenge = random(32);
  const prfSalt = unb64(prfSaltB64);
  const expectedCredId = unb64(credentialId);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId,
      allowCredentials: [{ id: expectedCredId, type: "public-key" }],
      userVerification: "required",
      timeout: 60000,
      extensions: {
        prf: { eval: { first: prfSalt } }
      } as AuthenticationExtensionsClientInputs
    }
  })) as PublicKeyCredential | null;

  if (!assertion) throw new Error("WebAuthn verification was cancelled.");

  const { signCount } = await assertValidWebAuthnResponse(
    assertion,
    expectedCredId,
    challenge,
    rpId,
    credSetting
  );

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
    const key = await crypto.subtle.deriveKey(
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
    return { key, signCount };
  } finally {
    prfBytes.fill(0);
  }
}

export async function encryptSecretWithWebAuthn(
  kind: WebAuthnSecretKind,
  value: string,
  credentialId: string,
  credSetting?: WebAuthnCredentialSetting
): Promise<{ secret: WebAuthnSecretSetting; signCount: number }> {
  if (kind === "pin" && !/^\d{4}$/.test(value)) {
    throw new Error("Default PIN must be exactly four digits.");
  }
  if (kind === "padding" && value.trim().length < 20) {
    throw new Error("Password padding must be at least 20 characters.");
  }

  const settingId = kind === "pin" ? "webauthn-default-pin" : "webauthn-default-padding";
  const prfSalt = b64(random(32));
  const { key, signCount } = await deriveWebAuthnAesKey(credentialId, prfSalt, credSetting);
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
    secret: {
      id: settingId,
      kind,
      credentialId,
      mode: "prf",
      prfSalt,
      ciphertext: b64(new Uint8Array(ciphertext)),
      nonce: b64(nonce),
      updatedAt: Date.now()
    },
    signCount
  };
}

export async function decryptSecretWithWebAuthn(
  setting: WebAuthnSecretSetting,
  credSetting?: WebAuthnCredentialSetting
): Promise<{ value: string; signCount: number }> {
  if (setting.mode !== "prf") {
    throw new Error(
      "Legacy non-PRF WebAuthn entry is no longer supported. Clear and re-save it using a PRF-capable device."
    );
  }
  const { key, signCount } = await deriveWebAuthnAesKey(
    setting.credentialId,
    setting.prfSalt,
    credSetting
  );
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
    return { value: dec.decode(plain), signCount };
  } finally {
    plain.fill(0);
  }
}
