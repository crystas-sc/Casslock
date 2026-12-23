export type Credential = {
  id: string;
  title: string;
  loginId: string;
  password: string;
  tags: string[];
  description: string;
  createdAt: number;
  updatedAt: number;
};

export type VaultFile = {
  id: string;
  name: string;
  credentials: Credential[];
  createdAt: number;
  updatedAt: number;
};

export type ArgonParams = {
  memorySize: number;
  iterations: number;
  parallelism: number;
};

export type Envelope = {
  format: "cpassd";
  version: 1 | 2;
  id: string;
  payload: string;
  payloadNonce: string;
  wrappedFEK: string;
  wrapNonce: string;
  salt: string;
  argon: ArgonParams;
  createdAt: number;
  updatedAt: number;
};

export type StoredFile = {
  id: string;
  name?: string;
  envelope: Envelope;
};

export type WebAuthnSecretKind = "pin" | "padding";

export type WebAuthnCredentialSetting = {
  id: "webauthn-credential-pin" | "webauthn-credential-padding" | "webauthn-credential-settings";
  credentialId: string;
  publicKeySpki?: string;
  publicKeyAlg?: number;
  signCount?: number;
  prfSupported: true;
  createdAt: number;
};

export type WebAuthnSecretSetting = {
  id: "webauthn-default-pin" | "webauthn-default-padding";
  kind: WebAuthnSecretKind;
  credentialId: string;
  mode: "prf";
  prfSalt: string;
  ciphertext: string;
  nonce: string;
  updatedAt: number;
};

export type AppPreferenceSetting = {
  id: "preferences";
  lockSeconds: number;
};

export type VaultSetting =
  | WebAuthnCredentialSetting
  | WebAuthnSecretSetting
  | AppPreferenceSetting;
