# Deep Dive: WebAuthn PRF & Security Hardening in Casslock

Casslock is an offline-first, browser-local encrypted password vault built with React, TypeScript, Vite, Dexie (IndexedDB), Web Crypto, Argon2id, and WebAuthn PRF. This article explains **how WebAuthn works in Casslock** in detail, followed by the **security vulnerabilities identified during external review** and **how each one was fixed**.

---

## Part 1: How WebAuthn Works in Casslock

Most web apps use WebAuthn only to *log in* against a backend server. Because Casslock has **no backend server**, it uses WebAuthn for two local-only jobs:

1. **Gating access to Settings** (verifying that the enrolled authenticator signed a fresh challenge).
2. **Encrypting and decrypting local convenience defaults** — your default 4-digit **PIN** and default **password padding** — using the WebAuthn **PRF (Pseudo-Random Function)** extension.

### Who Creates and Stores the Keys?

Your **authenticator** (Windows Hello / TPM, Apple Touch ID / Secure Enclave, Android biometrics, or a hardware security key like a YubiKey) creates the public/private key pair and keeps the **private key** inside its protected hardware or OS keystore.

Casslock **never** sees the private key. Instead, IndexedDB (`db.settings`) stores only public metadata and encrypted ciphertexts:

| Value stored in IndexedDB | Secret? | Purpose |
| --- | --- | --- |
| `credentialId` | No (public handle) | Passed in `allowCredentials` so the browser knows which passkey to ask the authenticator for. |
| `publicKeySpki` & `publicKeyAlg` | No (public key) | Returned by `response.getPublicKey()` during registration. Used by Web Crypto (`crypto.subtle.verify`) to verify that the authenticator signed the challenge (`-7` ES256 or `-257` RS256). |
| `signCount` | No (counter) | Monotonic signature counter returned in `authenticatorData` (bytes 33–36). Helps detect cloned hardware keys when non-zero. |
| `prfSalt` | No (random salt) | Random 32-byte input passed to the authenticator's PRF extension to deterministically reproduce the same secret key. |
| `ciphertext` & `nonce` | Encrypted | AES-256-GCM encrypted default PIN or default password padding. |

> **Note:** `credentialId` is the lookup handle (like a locker number), while `publicKeySpki` is the signature checker. Neither can sign challenges or decrypt your secrets.

### Why PRF Changes Everything

Standard WebAuthn assertions only *sign* a challenge — signatures change every time, so they cannot be used as an encryption key.

The **WebAuthn PRF extension (`prf`)** solves this:

1. Casslock passes a random 32-byte `prfSalt` inside `extensions: { prf: { eval: { first: prfSalt } } }`.
2. After biometric/PIN user verification (`userVerification: "required"`), the authenticator combines its **internal hardware secret** (which never leaves the device) with `prfSalt`.
3. It returns a deterministic 32-byte output (`prf.results.first`).
4. Casslock feeds those 32 bytes into **HKDF-SHA-256** (`info = "CPassD-WebAuthn-PRF-v1"`) to derive a non-extractable **AES-256-GCM** key (`deriveWebAuthnAesKey()` in `src/webauthn.ts`).
5. The raw PRF byte buffer is immediately zeroed in a `finally` block.

Because some authenticators omit `prf.enabled: true` during `navigator.credentials.create()` even when they *do* evaluate PRF on `get()`, Casslock enforces PRF strictly on every `navigator.credentials.get()` call — if a 32-byte `prf.results.first` output is missing, the operation fails closed with no fallback.

### Two Separate Encryption Layers (Portability)

```mermaid
flowchart TD
    subgraph FileLayer["Portable File Encryption (.json, version 1)"]
        F1["4-digit PIN + Password padding"] -- "password input" --> F2["Argon2id (64 MiB, t=3, p=1) + 16B salt"]
        F2 -- "derives 32B key" --> F3["KEK (AES-256-GCM)"]
        F2 -. "salt, argon" .-> F7
        F0["VaultFile JSON (name + credentials[])"] -- "plaintext" --> F5
        F4["Random 32B FEK"] -- "encryption key" --> F5["AES-256-GCM Encrypt (AAD: CPassD|1|id)"]
        F4 -- "plaintext key to wrap" --> F6
        F3 -- "wrapping key" --> F6["AES-256-GCM Wrap (AAD: CPassD-FEK|1|id)"]
        F5 -- "payload, payloadNonce" --> F7["Envelope JSON: format, version, id, createdAt, updatedAt"]
        F6 -- "wrappedFEK, wrapNonce" --> F7
    end

    subgraph LocalLayer["Local Convenience Layer (WebAuthn PRF)"]
        W1["Random 32B prfSalt"] --> W2["Authenticator PRF eval (UV required)"]
        W2 --> W3["32B PRF output -> HKDF-SHA-256"]
        W3 --> W4["AES-256-GCM key"]
        W4 --> W5["Encrypt/Decrypt Default PIN & Padding in IndexedDB"]
    end
```

- **Exported `.json` files do NOT depend on WebAuthn, `prfSalt`, or `signCount`.** To open a file on another computer, you only need the **`.json` file + 4-digit PIN + password padding**.
- **WebAuthn PRF defaults** only protect the local shortcut saved in this browser's IndexedDB.

---

## Part 2: Every Algorithm & Parameter Explained

Casslock combines several standard cryptographic primitives. Here is what each one does and why its specific parameters were chosen.

### 1. AES-256-GCM (Authenticated Encryption)
- **What it is:** Symmetric encryption that provides **both confidentiality** (nobody can read the plaintext) and **integrity/authenticity** (any 1-bit modification to the ciphertext, nonce, or associated data causes decryption to fail).
- **256-bit key (32 bytes):** Used for both the random File Encryption Key (`FEK`) and the derived Key Encryption Key (`KEK`) / WebAuthn key. Provides 256-bit symmetric security.
- **12-byte (96-bit) random nonce (`iv`):** Standard optimal size for GCM. Ensures encrypting the same plaintext twice produces completely different ciphertexts. Reusing a nonce with the same key breaks GCM, so a fresh random nonce is generated on every encrypt.
- **16-byte (128-bit) authentication tag (`tagLength: 128`):** The strongest GCM tag length; makes forged ciphertexts practically impossible.
- **AAD (Additional Authenticated Data):** Unencrypted context bound to the ciphertext (`CPassD|1|<id>`, `CPassD-FEK|1|<id>`, `CPassD-WebAuthn-Secret|1|<settingId>|<credentialId>`). Even though AAD isn't secret, AES-GCM verifies it during decryption — stopping someone from swapping a ciphertext from one file or setting into another.

### 2. Envelope Encryption (`FEK` + `KEK`)
- **FEK (File Encryption Key):** Random 32-byte key that encrypts the `VaultFile` JSON directly.
- **KEK (Key Encryption Key):** Key derived from your PIN + password padding via Argon2id that encrypts ("wraps") the `FEK`.
- **Why split them?** Separating the key that encrypts the data from the key derived from your secret is standard vault design: you can change the wrapping secret (PIN/padding) in the future without re-encrypting the entire payload, and each file has its own independent 32-byte random data key.

### 3. Argon2id (Password-Based Key Derivation Function)
- **What it is:** The winning algorithm of the Password Hashing Competition, designed to be **memory-hard** (resisting GPU/ASIC brute-force attacks) and hybrid (combining Argon2i's side-channel resistance with Argon2d's GPU resistance).
- **`memorySize`:** RAM required per guess (in KiB).
  - *Encrypt default:* `65536` (**64 MiB**).
  - *Import floor:* `19456` (**19 MiB**, aligned with OWASP's minimum).
  - *Import cap:* `65536` (**64 MiB**, prevents malicious `.json` files from exhausting tab memory).
- **`iterations` (`t`):** Number of passes over that memory.
  - *Encrypt default:* `3`.
  - *Import bounds:* `2` – `4` (OWASP minimum `2`, capped at `4`).
- **`parallelism` (`p`):** Number of parallel lanes/threads.
  - *Encrypt default:* `1`.
  - *Import bounds:* `1` – `2`.
- **Work budget (`memorySize * iterations <= 262144`):** Prevents a crafted file from combining high memory and high iterations to freeze the browser.
- **`salt` (16 random bytes / 128 bits):** Stored inside the envelope. Ensures two files with the exact same PIN and password padding derive completely different `KEK`s and defeats precomputed rainbow tables.
- **`hashLength` (32 bytes / 256 bits):** Outputs a 256-bit key directly usable by AES-256-GCM.
- **Unicode NFC normalization (`passwordPadding.normalize("NFC")`):** Ensures visually identical Unicode characters typed on different OSes (e.g., macOS NFD vs Windows NFC) produce the exact same bytes.

### 4. HKDF-SHA-256 (Key Derivation for WebAuthn PRF)
- **What it is:** HMAC-based Extract-and-Expand Key Derivation Function built on SHA-256.
- **Why use it after PRF?** Hardware PRF outputs are uniform, high-entropy secrets, and passing them through HKDF (`salt = prfSalt`, `info = "CPassD-WebAuthn-PRF-v1"`) provides proper **domain separation** so the resulting AES-256-GCM key is strictly tied to Casslock's WebAuthn secret storage.

### 5. WebAuthn Signature Algorithms & Flags
- **ES256 (`publicKeyAlg: -7`):** ECDSA over the NIST P-256 curve with SHA-256. Compact and fast; authenticators return signatures in **ASN.1 DER** format, which Casslock strictly parses and converts to the 64-byte raw `r || s` format Web Crypto expects.
- **RS256 (`publicKeyAlg: -257`):** RSASSA-PKCS1-v1_5 with SHA-256 (fallback for authenticators that prefer RSA over ECDSA).
- **`challenge` (32 random bytes):** One-time random value generated on every verification so an old recorded response cannot be replayed.
- **`rpIdHash` (`SHA-256(rpId)`):** First 32 bytes of `authenticatorData`. Confirms the authenticator bound the assertion to this exact domain.
- **`flags` byte (`authenticatorData[32]`):**
  - `0x01` (**UP — User Present**): Confirms a human interacted with the authenticator (touch/click).
  - `0x04` (**UV — User Verified**): Confirms biometric/PIN verification succeeded (not just a simple button tap).
  - `0x40` (**AT — Attested Credential Data**): Should only appear during registration, never during normal assertions.
  - `0x80` (**ED — Extension Data**): Signals that CBOR-encoded extension data follows the counter.
- **`signCount` (4-byte big-endian uint32):** Signature counter incremented by hardware authenticators to help detect cloned keys.

### 6. Unbiased Random Generation (CSPRNG + Rejection Sampling)
- Uses `crypto.getRandomValues()` (operating-system cryptographically secure RNG, never `Math.random()`).
- **Rejection sampling:** Discards random bytes `>= Math.floor(256 / alphabet.length) * alphabet.length` before taking `b % alphabet.length`, guaranteeing every character in the password/padding alphabet has the exact same probability.
- **Generated padding entropy:** 32 characters from a 58-character alphabet gives $32 \times \log_2(58) \approx 187$ bits of entropy — far stronger than the 4-digit PIN alone (~13.3 bits).

### 7. Are These Algorithms Quantum-Safe?

**Short answer:** Your **encrypted vault files are quantum-safe** against "harvest now, decrypt later" attacks. Only the **WebAuthn signature algorithm** (used to verify the Settings gate) relies on classical public-key math that a large future quantum computer could break.

| Algorithm | Role in Casslock | Quantum Status | Effective Quantum Security |
| --- | --- | --- | --- |
| **AES-256-GCM** | Encrypts vault files, FEK, and local defaults | **Quantum-safe** | Grover's algorithm halves symmetric key strength ($256 \rightarrow 128$ bits) — still unbreakable. |
| **Argon2id** | Derives KEK from PIN + password padding | **Quantum-safe** (with random padding) | Memory-hard + Grover's quadratic limit. With 32-char random padding (~187 bits), still ~93 bits of brute-force resistance + high RAM cost. |
| **HKDF-SHA-256 / SHA-256** | Key derivation & hashing | **Quantum-safe** | ~128-bit preimage resistance under Grover's algorithm. |
| **WebAuthn PRF** | Derives local AES key from authenticator secret | **Quantum-safe** | Uses symmetric PRF computation inside the authenticator, not public-key encryption. |
| **ECDSA P-256 (`-7`) / RSA (`-257`)** | WebAuthn assertion **signatures** (Settings gate) | **Not quantum-safe** | Vulnerable to **Shor's algorithm** on a future cryptographically relevant quantum computer (CRQC). |

**Why this distinction matters:**
- **Exported `.json` files** never use RSA or ECDSA. Someone who steals your exported `.json` file today cannot decrypt it with a future quantum computer (as long as your password padding is random and kept secret).
- **The 4-digit PIN alone is not even classically safe** (~13.3 bits, or ~6.6 bits against Grover's). Security always depends on pairing it with high-entropy **password padding**.
- **WebAuthn signatures** will become post-quantum once browsers and authenticators standardize and ship PQ signature algorithms (such as ML-DSA).

---

## Part 3: Security Vulnerabilities Detected & How They Were Fixed

External source-code audits flagged concrete vulnerabilities in DOM exposure, secret lifecycle management, WebAuthn validation, input validation, and deployment headers. Below is each finding and the patch applied.

### Summary Table

| ID | Issue | Severity | Status |
| --- | --- | --- | --- |
| **C-01** | Plaintext password rendered in DOM under scratch canvas | Critical | Fixed |
| **C-02** | Sensitive React state survived vault locking | High | Fixed |
| **C-03** | Clipboard was never actually cleared | High | Fixed |
| **C-04** | First-time WebAuthn registration granted Settings access immediately | High | Fixed |
| **C-05** | Imported `.json` envelope validation was incomplete | High | Fixed |
| **C-06** | WebAuthn assertion verification gaps (`rawId`, DER, `rpIdHash`, extensions, `signCount`) | Medium | Fixed |
| **C-07** | Async reveal & WebAuthn prompts could race with locking / background tab | Medium | Fixed |
| **C-08 / H-02** | Plaintext passwords retained in long-lived React state & memory | High / Medium | Fixed |
| **M-01** | Imported files could request excessive Argon2id resources | Medium | Fixed |
| **M-02** | Production HTTP security headers (`frame-ancestors 'none'`) | Medium | Fixed |
| **Additional** | Non-PRF fallback, PIN-only padding save, silent `OperationError`, native dialogs, RNG bias | High–Low | Fixed |

---

### Detailed Remediation Breakdown

#### C-01: Plaintext Password in DOM (`src/ScratchRevealPassword.tsx`)
- **Problem:** Previously, the plaintext password was rendered inside a `<div>` beneath the scratch `<canvas>`.
- **Why it was problematic:** The canvas was purely cosmetic — the full secret already existed as readable text nodes in the DOM tree. Any browser extension, DOM scraper, automated script, or person glancing at DevTools could extract every password instantly without scratching a single pixel.
- **Fix:** Removed the `password` prop and replaced the text `<div>` with a **second `<canvas>` (`secretCanvasRef`)** positioned beneath the scratchable foil canvas (`foilCanvasRef`). The password is only fetched on demand and drawn onto the canvas pixels, never inserted into the DOM, and both canvases are cleared on cover, lock, and unmount.

#### C-02: Sensitive React State Surviving Lock (`src/App.tsx`)
- **Problem:** `lockOpenedFiles()` cleared `files` and `fileSecrets`, but left form fields (`title`, `loginId`, `password`, `tags`, `description`, `formPin`, `formPadding`, `defaultPin`, `defaultPadding`, `settingsPinDraft`, `settingsPaddingDraft`) populated in React state.
- **Why it was problematic:** Locking gave a false sense of security. A user who locked or navigated away after editing/creating a credential could leave the exact password, PIN, and padding sitting in React state — accessible in memory, React DevTools, or accidentally re-displayed when revisiting a form.
- **Fix:** Consolidated clearing into `lockOpenedFiles()`, which wipes **all** credential, PIN, padding, form, and Settings draft state and increments `lockVersion` / `lockVersionRef`.

#### C-03: Clipboard Never Cleared (`src/App.tsx`)
- **Problem:** `copy()` only cleared `activeSecret.current` and displayed a best-effort notice without ever writing back to the clipboard.
- **Why it was problematic:** Copied passwords stayed indefinitely in the OS clipboard — where any other app on the phone/PC, clipboard history manager, or accidental paste could expose them long after the user finished logging in.
- **Fix:** Added a **10-second** timer (`clipboardTimerRef`) that attempts `navigator.clipboard.writeText("")` (best-effort, subject to browser permissions) and cancels the timer on unmount.

#### C-04: WebAuthn Settings First-Use Bootstrap (`src/App.tsx`)
- **Problem:** When no Settings credential existed, `openSettingsWithWebAuthn()` silently registered a new passkey and immediately opened Settings — treating registration as authentication.
- **Why it was problematic:** On a shared device or uninitialized browser profile, anyone who tapped Settings first could silently register *their own* authenticator and take ownership of Settings without ever proving they were the legitimate vault owner.
- **Fix:** First-time enrollment now displays an **explicit in-app confirmation modal** (`askConfirm()`). Confirming enrolls the authenticator and returns without opening Settings; subsequent access requires a verified WebAuthn assertion.

#### C-05: Incomplete Imported Envelope Validation (`src/crypto.ts`, `src/App.tsx`)
- **Problem:** `handleChooseFile()` only checked top-level field types, deferring length/structure checks until decryption.
- **Why it was problematic:** Untrusted `.json` files are an external attack surface. Accepting malformed base64, oversized payloads, invalid IDs, tampered timestamps, or wrong nonce/salt/key lengths before processing increases the risk of crashes, memory spikes, subtle logic bugs, or metadata spoofing.
- **Fix:** Centralized strict `validateEnvelope()` (used by both `handleChooseFile()` and `decryptVaultFile()`):
  - Enforces `format === "cpassd"` and `version === 1`.
  - Validates exact decoded lengths (`salt`: 16 B, nonces: 12 B, `wrappedFEK`: 48 B) and payload size bounds (16 B – 1.5 MB).
  - Validates base64 format, ID pattern (`/^[A-Za-z0-9_-]{1,128}$/`), timestamps (`updatedAt >= createdAt`), and metadata consistency between the envelope and decrypted payload.
  - Uses chunked `b64()` encoding to avoid call-stack overflow on large buffers.

#### C-06: WebAuthn Assertion Verification Gaps (`src/webauthn.ts`, `src/App.tsx`)
- **Problem:** Assertion verification was missing `rawId` matching, strict DER parsing, `rpIdHash` validation, `crossOrigin` checks, `hasExtensions` validation, monotonic `signCount` checking, and was not shared with `deriveWebAuthnAesKey()`.
- **Why it was problematic:** Partial verification can accept unexpected assertions — for example, a response from the wrong credential ID, a cross-origin frame, a non-canonical/malformed DER signature, a downgraded authenticator that skipped user verification, or a cloned hardware key whose signature counter regressed.
- **Fix:** Extracted a single shared **`assertValidWebAuthnResponse()`** helper used by `verifyWebAuthnAssertion()`, `encryptSecretWithWebAuthn()`, and `decryptSecretWithWebAuthn()`. It verifies:
  - `assertion.rawId` equals the registered `credentialId` (constant-time `bytesEqual`).
  - `clientData.type === "webauthn.get"`, `challenge` match, `origin === window.location.origin`, and `crossOrigin !== true`.
  - `authenticatorData` length, `UP` + `UV` flags (`0x05`), no unexpected attested credential data (`0x40`), no trailing bytes when `!hasExtensions`, and a valid CBOR map start byte (`major type 5`) when `hasExtensions` is set.
  - `rpIdHash` equals `SHA-256(rpId)`.
  - Strict ASN.1 DER sequence/integer parsing (`parseDerInteger()` / `derToRawEcdsaSignature()`) and Web Crypto `ECDSA P-256` / `RSASSA-PKCS1-v1_5` signature verification.
  - Monotonic `signCount` tracking and persistence in `db.settings` (allowing `0` for synced passkeys that don't maintain a counter).

#### C-07 & Background-Dialog Race (`src/ScratchRevealPassword.tsx`, `src/App.tsx`)
- **Problem:** An async password reveal or WebAuthn prompt could resolve *after* locking or after the tab went to the background, restoring secrets into view.
- **Why it was problematic:** Because cryptography and WebAuthn prompts are asynchronous (`await`), a lock event can fire *while* an operation is in flight. Without a generation/cancellation check, the late `.then()` / resume after `await` silently re-populates the secret onto a locked screen or background tab.
- **Fix:**
  - `ScratchRevealPassword` tracks `revealGenRef`, `lockVersionRef`, and `mountedRef`, cancelling any reveal that completes after cover, lock, or unmount.
  - `App.tsx` checks `lockVersionRef.current !== startLockVersion || document.visibilityState === "hidden"` after async awaits and rechecks `document.visibilityState === "hidden"` in every WebAuthn `finally` block.

#### C-08 / H-02: Plaintext Secrets in Long-Lived React State (`src/App.tsx`)
- **Problem:** Decrypted passwords for every credential in an opened file were stored in React `files` state for the entire session.
- **Why it was problematic:** Even if the user only wanted to look up *one* password, *every* password in that file sat decrypted in JavaScript heap memory and React component state for the whole time the file stayed open — maximizing the exposure window for memory dumps, DevTools inspection, or same-origin script compromise.
- **Fix:** Added `stripFilePasswords()`, which stores `password: ""` in React `files` state (keeping only display metadata like title, login ID, tags, and description). Added `readFullFileFromDb()` and `decryptCredentialPassword()` so individual passwords are only decrypted on demand for scratch-reveal, copy, or edit.

#### M-01: Excessive Argon2id Import Limits (`src/crypto.ts`)
- **Problem:** `validateArgonParams()` accepted imported files requesting up to 256 MiB / 10 iterations / 4 lanes (and previously allowed down to 16 MiB, below OWASP's 19 MiB minimum).
- **Why it was problematic:** Even a tiny 1 KB `.json` file can declare huge Argon2id parameters, tricking the browser into allocating hundreds of megabytes of RAM and freezing/crashing the tab (denial-of-service). Conversely, allowing values below OWASP's 19 MiB floor permits downgraded, weaker files to be imported silently.
- **Fix:** Tightened accepted import bounds to:
  - `memorySize`: `19456` – `65536` KiB (19 MiB OWASP floor – 64 MiB default)
  - `iterations`: `2` – `4`
  - `parallelism`: `1` – `2`
  - Total work budget: `memorySize * iterations <= 262144`

#### M-02: Production HTTP Security Headers (`public/_headers`, `vercel.json`, `vite.config.ts`)
- **Problem:** `frame-ancestors 'none'` cannot be enforced inside an HTML `<meta>` CSP tag.
- **Why it was problematic:** Without HTTP clickjacking headers (`frame-ancestors 'none'` and `X-Frame-Options: DENY`), a malicious website could embed Casslock inside an invisible `<iframe>` and trick the user into clicking buttons (such as deleting files or revealing passwords).
- **Fix:** Configured full HTTP response headers (`Content-Security-Policy` with `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`) in `public/_headers` (Cloudflare Pages / Netlify), `vercel.json` (Vercel), and `vite.config.ts` (dev/preview).

#### Additional Hardening
- **Removed non-PRF WebAuthn fallback & PIN-only padding save:** The old fallback derived an AES key from `SHA-256(rpId | credentialId | prfSalt)` — all **public** values stored in IndexedDB — allowing offline decryption without WebAuthn. Similarly, encrypting 20+ char padding under only a 4-digit PIN (10,000 guesses) allowed trivial offline brute-force. Both were removed completely; leftover `default-password-padding` rows in IndexedDB are automatically deleted on startup.
- **Unbiased random generation:** Modulo indexing (`b % alphabet.length`) slightly favors earlier characters because `256` isn't evenly divisible by the alphabet length (58 or 66). Replaced with rejection sampling in `randomFromAlphabet()` and zeroed RNG scratch buffers.
- **Clear decryption errors:** Web Crypto throws `OperationError` with an **empty** `message`, which previously rendered no error banner at all. Explicitly handled `OperationError` so failed decryptions always notify the user.
- **In-app dialogs & auto-timers:** Replaced native `confirm()` calls with a styled in-app `alertdialog` modal; notifications auto-dismiss in 5 s, scratch reveal auto-covers in 10 s, and clipboard clear runs at 10 s.
- **Disclosure policy:** Added `SECURITY.md` with private reporting instructions.

---

## Honest Browser Limitations

Even with these fixes, browser-based password vaults carry inherent platform limits:

- JavaScript strings are immutable; clearing React state drops references for garbage collection, but browsers cannot guarantee physical RAM zeroization.
- The scratch `<canvas>` protects against casual shoulder-surfing and naive DOM inspection, **not** against malicious JavaScript or extensions executing in the same origin.
- Clipboard auto-clearing is best-effort and can fail if the tab loses permission or focus.
- OS screenshots and screen recording cannot be blocked by a web app.
