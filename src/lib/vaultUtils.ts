import type { VaultFile } from "../types";

export const now = () => Date.now();

export function fileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "vault"
  );
}

/** Store only non-password metadata in React state; decrypt passwords on demand (H-02). */
export function stripFilePasswords(file: VaultFile): VaultFile {
  return {
    ...file,
    credentials: file.credentials.map(c => ({ ...c, password: "" }))
  };
}

export function formatDecryptError(error: unknown): string {
  if (error instanceof Error && error.name === "OperationError") {
    return "Decryption failed. Incorrect PIN or password padding, or the file is corrupted.";
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return "Decryption failed. Check your PIN and password padding.";
}
