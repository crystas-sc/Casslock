# Casslock

Offline-first, browser-local encrypted credential vault built with React, TypeScript, Vite, Dexie, Web Crypto, Argon2id, and WebAuthn PRF.

## Run locally

```bash
npm install
npm run dev
```

Open the local Vite URL. Use HTTPS or localhost for browser cryptography and WebAuthn capabilities.

## Build

```bash
npm run build
npm run preview
```

## Current implementation

- **Multi-credential encrypted files**: A single portable `.json` envelope (`version: 1`) holds multiple credentials.
- **File encryption**: Each file is encrypted with an independent random AES-256-GCM FEK wrapped by an Argon2id-derived KEK from a 4-digit PIN, password padding (minimum 20 characters), and a random salt.
- **WebAuthn PRF-only defaults**: Default 4-digit PIN and default password padding are stored separately in IndexedDB encrypted via WebAuthn PRF (`HKDF-SHA-256` + `AES-256-GCM`), with no non-PRF fallback.
- **WebAuthn-gated Settings**: Opening Settings requires a WebAuthn assertion verified against the stored `publicKeySpki`, `rpIdHash`, `challenge`, `origin`, UP/UV flags, and PRF output.
- **No login/logout**: Opens directly to the mobile workspace (`Vault`, `New file`, `Settings`). An opened file can only navigate to **Edit credential** or **Add credential**; navigating elsewhere or hiding the tab locks the file and clears in-memory secrets.
- **Mobile-first UI**: Single-column mobile screens with masked PIN/password/padding inputs and inline partial scratch-to-reveal passwords (auto-covers after 10 seconds).
- **Security hardening**: Strict CSP meta tag (`'wasm-unsafe-eval'` for Argon2id WASM), unbiased rejection-sampled password/padding generators, and validated Argon2id parameters on decrypt.

---

## Flow 1: File Encryption & Decryption (Portable)

Exported `.json` files do **not** depend on WebAuthn or `prfSalt`. On any other device, you only need the **`.json` file + 4-digit PIN + password padding**.

```mermaid
flowchart TD
    A["VaultFile JSON (id, name, credentials[])"] -- "plaintext" --> C
    B["Random 32B FEK"] -- "encryption key" --> C["AES-256-GCM Encrypt (AAD: CPassD|1|id)"]
    B -- "plaintext key to wrap" --> G
    D["4-digit PIN + Password padding (min 20 chars)"] -- "password input" --> E["Argon2id KDF + random 16B salt"]
    E -- "derives 32B key" --> F["KEK (AES-256-GCM)"]
    E -. "salt, argon" .-> H
    F -- "wrapping key" --> G["AES-256-GCM Wrap (AAD: CPassD-FEK|1|id)"]
    C -- "payload, payloadNonce" --> H["Envelope JSON: format, version, id, createdAt, updatedAt"]
    G -- "wrappedFEK, wrapNonce" --> H
```

1. **Create / update a file**:
   - Generates a random 32-byte File Encryption Key (`FEK`) and encrypts the full `VaultFile` JSON (`id`, `name`, `credentials[]`, timestamps) using AES-256-GCM with `AAD = "CPassD|1|<fileId>"`.
   - Derives a Key Encryption Key (`KEK`) via Argon2id (`memorySize: 65536`, `iterations: 3`, `parallelism: 1`) from the 4-digit PIN, password padding, and a random 16-byte `salt`.
   - Wraps the `FEK` with the `KEK` using AES-256-GCM (`AAD = "CPassD-FEK|1|<fileId>"`) and stores the resulting `Envelope` in IndexedDB (`db.files`).
2. **Open / decrypt a file**:
   - Choose a saved local file or an external `.json` file on the **Vault** screen.
   - Supply the 4-digit PIN and password padding (manually or via the **WebAuthn PIN** / **WebAuthn Padding** buttons).
   - Validates `envelope.argon` within safe bounds, re-derives the `KEK`, unwraps the `FEK`, and decrypts the `VaultFile` payload.

---

## Flow 2: WebAuthn PRF (Settings Gate & Default PIN / Padding)

WebAuthn is strictly **PRF-only** (no insecure fallback key). The authenticator creates and keeps the private key and internal PRF secret; IndexedDB only stores the public `credentialId`, public key (`publicKeySpki`), `prfSalt`, and AES-256-GCM ciphertext.

```mermaid
flowchart TD
    subgraph SettingsGate["Settings Access Gate"]
        S1["Tap Settings"] --> S2["navigator.credentials.get (UP+UV, challenge, prf.eval)"]
        S2 --> S3["Require 32-byte PRF output"]
        S3 --> S4["Verify origin, challenge, rpIdHash & ES256/RS256 signature"]
        S4 --> S5["Open Settings"]
    end

    subgraph DefaultSecrets["Separate Default PIN & Padding (PRF-Encrypted)"]
        D1["PIN or Padding + random 32-byte prfSalt"] --> D2["navigator.credentials.get (prf.eval.first = prfSalt)"]
        D2 --> D3["Authenticator returns deterministic 32-byte PRF output"]
        D3 --> D4["HKDF-SHA-256 -> AES-256-GCM key"]
        D4 --> D5["Encrypt/Decrypt secret in IndexedDB (db.settings)"]
    end
```

1. **Settings access gate (`webauthn-credential-settings`)**:
   - First visit registers a passkey (`navigator.credentials.create`) and stores `credentialId`, `publicKeySpki`, and `publicKeyAlg` (`-7` ES256 or `-257` RS256).
   - Each visit calls `navigator.credentials.get` with a fresh random `challenge` and `prf.eval`, verifies PRF output is returned, checks `type`, `challenge`, `origin`, `rpIdHash`, UP/UV flags, and verifies the cryptographic signature with Web Crypto.
2. **Default PIN (`webauthn-default-pin`) & default password padding (`webauthn-default-padding`)**:
   - Stored independently, each with its own WebAuthn credential (`webauthn-credential-pin` / `webauthn-credential-padding`).
   - On save, generates a random 32-byte `prfSalt`, requests `prf.results.first` from the authenticator, derives an AES-256-GCM key via HKDF-SHA-256 (`info = "CPassD-WebAuthn-PRF-v1"`), and encrypts the value (`AAD = "CPassD-WebAuthn-Secret|1|<settingId>|<credentialId>"`).
   - On retrieve (**Vault**, **New file**, or **Settings**), passes the saved `prfSalt` back to the authenticator to reproduce the exact same PRF output and decrypt the secret. Any device that does not return a 32-byte PRF output is rejected.
   - `prfSalt` alone **cannot** decrypt saved defaults on another system without the same authenticator's internal secret.

---

## Important security notes

This is an initial implementation, not a professionally audited password manager. Clipboard clearing, history flows, hardened service-worker caching, and full multi-device passkey management are not yet implemented. Do not use it to protect high-value production credentials until reviewed and independently security-tested.

The scratch card is a visual privacy layer against shoulder-surfing; while scratching, the password is present in the DOM beneath the canvas. Browser JavaScript cannot guarantee physical memory zeroization of immutable strings or prevent OS screenshots and screen recording.

**Password padding is a secret.** Keep a secure backup of both your PIN and password padding—the 4-digit PIN alone is not strong enough against offline guessing.
