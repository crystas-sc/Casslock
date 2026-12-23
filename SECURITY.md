# Security Policy

## Supported Versions

Casslock is currently under active initial development. Security fixes are applied to the latest commit on the default branch.

| Version | Supported |
| ------- | --------- |
| `main` (latest) | :white_check_mark: |
| Older snapshots | :x: |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report them privately by emailing:

- **Email:** `christus.t@outlook.com`

If possible, please include:

- A clear description of the vulnerability and its potential impact.
- Steps to reproduce the issue (or a proof of concept).
- Affected files, components, or browser/OS environments.
- Any suggested remediation, if you have one.

## Response Expectations

- You can expect an initial acknowledgment as soon as possible.
- Confirmed issues will be investigated and patched on the `main` branch.
- Please allow reasonable time for a fix before any public disclosure.

## Scope & Known Limitations

Casslock is a browser-local, offline-first vault and is not yet professionally audited. Inherent browser limitations apply, including:

- JavaScript strings cannot be guaranteed zeroized in physical memory.
- Clipboard auto-clearing is best-effort and subject to browser permissions.
- OS-level screenshots, screen recording, and same-origin XSS / malicious browser extensions are outside what client-side UI protections (such as the scratch-to-reveal canvas) can fully prevent.
