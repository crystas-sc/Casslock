import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { db } from "./db";
import { decryptVaultFile, encryptVaultFile, validateEnvelope } from "./crypto";
import {
  decryptSecretWithWebAuthn,
  encryptSecretWithWebAuthn,
  isWebAuthnSupported,
  registerWebAuthnCredential,
  verifyWebAuthnAssertion
} from "./webauthn";
import type {
  Credential,
  Envelope,
  StoredFile,
  VaultFile,
  WebAuthnCredentialSetting,
  WebAuthnSecretKind,
  WebAuthnSecretSetting
} from "./types";
import type { AppRoute, View } from "./lib/routing";
import { fileSlug, formatDecryptError, now, stripFilePasswords } from "./lib/vaultUtils";
import { useTheme } from "./hooks/useTheme";
import { useHashRouter } from "./hooks/useHashRouter";
import AppHeader from "./components/AppHeader";
import BottomDock from "./components/BottomDock";
import ConfirmDialog, { type ConfirmDialogState } from "./components/ConfirmDialog";
import VaultLandingView, { type ChosenExternalFile } from "./components/VaultLandingView";
import FileDetailView from "./components/FileDetailView";
import CredentialDetailView from "./components/CredentialDetailView";
import NewFileView from "./components/NewFileView";
import AddCredentialView from "./components/AddCredentialView";
import SettingsView from "./components/SettingsView";

export default function App() {
  const { isDark, toggleTheme } = useTheme();

  const [files, setFiles] = useState<VaultFile[]>([]);
  const [view, setView] = useState<View>("vault");
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [selectedCredId, setSelectedCredId] = useState<string | null>(null);
  const [editingCred, setEditingCred] = useState(false);
  const [query, setQuery] = useState("");
  const [settingsVerified, setSettingsVerified] = useState(false);

  // File chooser & open-file state
  const [localFiles, setLocalFiles] = useState<StoredFile[]>([]);
  const [selectedLocalTarget, setSelectedLocalTarget] = useState<string>("all");
  const [chosenExternalFile, setChosenExternalFile] = useState<ChosenExternalFile | null>(null);
  const [ephemeralFileIds, setEphemeralFileIds] = useState<string[]>([]);
  const ephemeralEnvelopesRef = useRef<Map<string, Envelope>>(new Map());
  const [pin, setPin] = useState("");
  const [paddingInput, setPaddingInput] = useState("");
  const [openError, setOpenError] = useState("");

  // New file form state
  const [fileName, setFileName] = useState("");
  const [formPin, setFormPin] = useState("");
  const [formPadding, setFormPadding] = useState("");

  // Credential form state
  const [targetFileId, setTargetFileId] = useState("");
  const [title, setTitle] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [tags, setTags] = useState("");
  const [description, setDescription] = useState("");

  // Settings & WebAuthn default PIN / padding state
  const [defaultPin, setDefaultPin] = useState("");
  const [defaultPadding, setDefaultPadding] = useState("");
  const [settingsPinDraft, setSettingsPinDraft] = useState("");
  const [settingsPaddingDraft, setSettingsPaddingDraft] = useState("");
  const [hasWebAuthnPin, setHasWebAuthnPin] = useState(false);
  const [hasWebAuthnPadding, setHasWebAuthnPadding] = useState(false);
  const [webAuthnPinModeLabel, setWebAuthnPinModeLabel] = useState("");
  const [webAuthnPaddingModeLabel, setWebAuthnPaddingModeLabel] = useState("");
  const [webAuthnBusyKind, setWebAuthnBusyKind] = useState<WebAuthnSecretKind | "settings" | null>(
    null
  );
  const webAuthnBusy = webAuthnBusyKind !== null;

  const [notice, setNotice] = useState("");
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const confirmResolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const [lockVersion, setLockVersion] = useState(0);
  const lockVersionRef = useRef(0);
  const clipboardTimerRef = useRef<number | undefined>(undefined);
  const activeSecret = useRef("");
  const fileSecrets = useRef<Map<string, { pin: string; padding: string }>>(new Map());
  const systemDialogActive = useRef(false);

  const selectedFile = files.find(f => f.id === selectedFileId) ?? null;
  const selectedCred = selectedFile?.credentials.find(c => c.id === selectedCredId) ?? null;
  const isSelectedFileViewOnly = selectedFile ? ephemeralFileIds.includes(selectedFile.id) : false;

  const refreshMetadata = useCallback(async () => {
    await db.settings.delete("default-password-padding").catch(() => undefined);

    const [fileRows, legacyRows, webAuthnPin, webAuthnPadding] = await Promise.all([
      db.files.toArray(),
      db.credentials.toArray(),
      db.settings.get("webauthn-default-pin"),
      db.settings.get("webauthn-default-padding")
    ]);
    setLocalFiles([...fileRows, ...legacyRows]);

    if (webAuthnPin && webAuthnPin.id === "webauthn-default-pin") {
      setHasWebAuthnPin(true);
      setWebAuthnPinModeLabel(
        webAuthnPin.mode === "prf" ? "WebAuthn PRF" : "Legacy (re-save)"
      );
    } else {
      setHasWebAuthnPin(false);
      setWebAuthnPinModeLabel("");
    }

    if (webAuthnPadding && webAuthnPadding.id === "webauthn-default-padding") {
      setHasWebAuthnPadding(true);
      setWebAuthnPaddingModeLabel(
        webAuthnPadding.mode === "prf" ? "WebAuthn PRF" : "Legacy (re-save)"
      );
    } else {
      setHasWebAuthnPadding(false);
      setWebAuthnPaddingModeLabel("");
    }
  }, []);

  useEffect(() => {
    void refreshMetadata();
  }, [refreshMetadata]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const lockOpenedFiles = useCallback(() => {
    lockVersionRef.current += 1;
    setLockVersion(lockVersionRef.current);
    activeSecret.current = "";
    fileSecrets.current.clear();
    ephemeralEnvelopesRef.current.clear();
    setEphemeralFileIds([]);
    setChosenExternalFile(prev => (prev?.mode === "view" ? null : prev));
    setFiles([]);
    setSelectedFileId(null);
    setSelectedCredId(null);
    setEditingCred(false);
    setQuery("");
    // Clear all credential form fields & sensitive React state (C-02)
    setTitle("");
    setLoginId("");
    setPassword("");
    setTags("");
    setDescription("");
    setPin("");
    setPaddingInput("");
    setFormPin("");
    setFormPadding("");
    setDefaultPin("");
    setDefaultPadding("");
    setSettingsPinDraft("");
    setSettingsPaddingDraft("");
    setSettingsVerified(false);
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && !systemDialogActive.current) {
        lockOpenedFiles();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(clipboardTimerRef.current);
    };
  }, [lockOpenedFiles]);

  const askConfirm = useCallback(
    (opts: ConfirmDialogState) =>
      new Promise<boolean>(resolve => {
        confirmResolverRef.current = resolve;
        setConfirmDialog(opts);
      }),
    []
  );

  const settleConfirm = useCallback((confirmed: boolean) => {
    setConfirmDialog(null);
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    resolver?.(confirmed);
  }, []);

  const resetCredentialFields = () => {
    setTitle("");
    setLoginId("");
    setPassword("");
    setTags("");
    setDescription("");
  };

  const navigateTo = (nextView: View) => {
    if (nextView !== "settings") {
      setSettingsVerified(false);
      setSettingsPinDraft("");
      setSettingsPaddingDraft("");
    }
    setView(nextView);
  };

  const handleChooseFile = async (file: File | undefined, mode: "view" | "import") => {
    if (!file) return;
    setOpenError("");
    try {
      if (file.size > 2_000_000) throw new Error("Selected file exceeds 2 MB.");
      const envelope = validateEnvelope(JSON.parse(await file.text()));
      setChosenExternalFile({ name: file.name, envelope, mode });
      setSelectedLocalTarget("external");
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : "Could not read selected file.");
    }
  };

  const readFullFileFromDb = useCallback(async (fileId: string): Promise<VaultFile> => {
    const secret = fileSecrets.current.get(fileId);
    if (!secret?.pin || !secret?.padding) {
      throw new Error("Missing encryption credentials for this file.");
    }
    const ephemeralEnvelope = ephemeralEnvelopesRef.current.get(fileId);
    if (ephemeralEnvelope) {
      return decryptVaultFile(ephemeralEnvelope, secret.pin, secret.padding);
    }
    const row = (await db.files.get(fileId)) ?? (await db.credentials.get(fileId));
    if (!row) {
      throw new Error("Encrypted file not found in local storage.");
    }
    return decryptVaultFile(row.envelope, secret.pin, secret.padding);
  }, []);

  const decryptCredentialPassword = useCallback(
    async (fileId: string, credId: string): Promise<string> => {
      const startLockVersion = lockVersionRef.current;
      const full = await readFullFileFromDb(fileId);
      if (lockVersionRef.current !== startLockVersion) return "";
      return full.credentials.find(c => c.id === credId)?.password ?? "";
    },
    [readFullFileFromDb]
  );

  const openFileWithCredentials = async (p: string, pad: string) => {
    setOpenError("");
    const startLockVersion = lockVersionRef.current;
    try {
      const opened: VaultFile[] = [];
      let openedViewOnly = false;

      if (chosenExternalFile && selectedLocalTarget === "external") {
        const decrypted = await decryptVaultFile(chosenExternalFile.envelope, p, pad);
        if (lockVersionRef.current !== startLockVersion) return;
        if (chosenExternalFile.mode === "view") {
          openedViewOnly = true;
          ephemeralEnvelopesRef.current.set(decrypted.id, chosenExternalFile.envelope);
          setEphemeralFileIds(prev => (prev.includes(decrypted.id) ? prev : [...prev, decrypted.id]));
          setChosenExternalFile(null);
          setSelectedLocalTarget("all");
        } else {
          ephemeralEnvelopesRef.current.delete(decrypted.id);
          setEphemeralFileIds(prev => prev.filter(id => id !== decrypted.id));
          await db.files.put({
            id: decrypted.id,
            name: decrypted.name,
            envelope: chosenExternalFile.envelope
          });
          if (lockVersionRef.current !== startLockVersion) return;
        }
        fileSecrets.current.set(decrypted.id, { pin: p, padding: pad });
        opened.push(decrypted);
      } else {
        const [fileRows, legacyRows] = await Promise.all([
          db.files.toArray(),
          db.credentials.toArray()
        ]);
        const allRows = [...fileRows, ...legacyRows];
        if (allRows.length === 0) {
          throw new Error("Choose a .json file or create a new file first.");
        }
        const targetRows =
          selectedLocalTarget !== "all" && selectedLocalTarget !== "external"
            ? allRows.filter(r => r.id === selectedLocalTarget)
            : allRows;

        for (const row of targetRows) {
          try {
            const item = await decryptVaultFile(row.envelope, p, pad);
            if (lockVersionRef.current !== startLockVersion) return;
            fileSecrets.current.set(item.id, { pin: p, padding: pad });
            opened.push(item);
          } catch {
            /* A vault can contain files protected by different credentials. */
          }
        }

        if (opened.length === 0) {
          throw new Error("Could not decrypt the selected file with those credentials.");
        }
      }

      if (lockVersionRef.current !== startLockVersion) return;
      setFiles(prev => {
        const map = new Map(prev.map(f => [f.id, f]));
        for (const item of opened) map.set(item.id, stripFilePasswords(item));
        return Array.from(map.values());
      });
      setSelectedFileId(opened[0].id);
      setSelectedCredId(null);
      setPin("");
      setPaddingInput("");
      if (openedViewOnly) {
        setNotice(
          `Opened "${opened[0].name}" in view-only mode (not saved · ${opened[0].credentials.length} credentials).`
        );
      } else {
        await refreshMetadata();
        setNotice(`Opened "${opened[0].name}" (${opened[0].credentials.length} credentials).`);
      }
    } catch (e) {
      const msg = formatDecryptError(e);
      setOpenError(msg);
      setNotice(msg);
    }
  };

  const retrieveWebAuthnSecret = async (
    kind: WebAuthnSecretKind,
    target: "open" | "settings" | "new-file"
  ) => {
    setOpenError("");
    const startLockVersion = lockVersionRef.current;
    systemDialogActive.current = true;
    setWebAuthnBusyKind(kind);
    try {
      const settingId = kind === "pin" ? "webauthn-default-pin" : "webauthn-default-padding";
      const credIdKey =
        kind === "pin" ? "webauthn-credential-pin" : "webauthn-credential-padding";
      const [setting, credSetting] = (await Promise.all([
        db.settings.get(settingId),
        db.settings.get(credIdKey)
      ])) as [WebAuthnSecretSetting | undefined, WebAuthnCredentialSetting | undefined];
      if (!setting) {
        throw new Error(
          kind === "pin"
            ? "No WebAuthn default PIN saved yet. Configure it in Settings."
            : "No WebAuthn default password padding saved yet. Configure it in Settings."
        );
      }
      const { value, signCount } = await decryptSecretWithWebAuthn(setting, credSetting);
      if (
        credSetting &&
        typeof credSetting.signCount === "number" &&
        (signCount > 0 || credSetting.signCount > 0) &&
        signCount <= credSetting.signCount
      ) {
        throw new Error("WebAuthn signature counter regression detected.");
      }
      if (credSetting && signCount !== credSetting.signCount) {
        await db.settings.put({ ...credSetting, signCount });
      }
      // Guard against locking or hiding tab during async WebAuthn prompt (C-07)
      if (lockVersionRef.current !== startLockVersion || document.visibilityState === "hidden") {
        return;
      }
      if (kind === "pin") setDefaultPin(value);
      else setDefaultPadding(value);

      if (target === "open") {
        const nextPin = kind === "pin" ? value : pin;
        const nextPadding = kind === "padding" ? value : paddingInput;
        if (kind === "pin") setPin(value);
        else setPaddingInput(value);
        if (/^\d{4}$/.test(nextPin) && nextPadding.trim().length >= 20) {
          await openFileWithCredentials(nextPin, nextPadding);
        }
      } else if (target === "settings") {
        if (kind === "pin") setSettingsPinDraft(value);
        else setSettingsPaddingDraft(value);
        setNotice(
          kind === "pin"
            ? "Default PIN retrieved via WebAuthn."
            : "Default password padding retrieved via WebAuthn."
        );
      } else if (target === "new-file") {
        if (kind === "pin") setFormPin(value);
        else setFormPadding(value);
        setNotice(
          kind === "pin"
            ? "Applied default PIN from WebAuthn."
            : "Applied default password padding from WebAuthn."
        );
      }
    } catch (e) {
      const msg =
        e instanceof Error && e.name === "OperationError"
          ? "WebAuthn decryption failed. Try re-saving this default in Settings."
          : e instanceof Error && e.message.trim()
            ? e.message
            : "WebAuthn retrieval failed.";
      if (target === "open") setOpenError(msg);
      setNotice(msg);
    } finally {
      systemDialogActive.current = false;
      setWebAuthnBusyKind(null);
      if (document.visibilityState === "hidden") {
        lockOpenedFiles();
      }
    }
  };

  const openSettingsWithWebAuthn = async () => {
    if (view === "settings" && settingsVerified) return;
    if (!isWebAuthnSupported()) {
      setNotice("WebAuthn is not supported in this browser.");
      return;
    }
    const startLockVersion = lockVersionRef.current;
    systemDialogActive.current = true;
    setWebAuthnBusyKind("settings");
    try {
      let credSetting = (await db.settings.get("webauthn-credential-settings")) as
        | WebAuthnCredentialSetting
        | undefined;

      if (
        !credSetting ||
        !credSetting.prfSupported ||
        !credSetting.publicKeySpki ||
        typeof credSetting.publicKeyAlg !== "number"
      ) {
        // Explicit enrollment confirmation rather than treating registration as auth (C-04)
        const confirmed = await askConfirm({
          title: "Enroll Settings authenticator",
          message:
            "No WebAuthn Settings authenticator is enrolled yet. Enroll this device now as the owner authenticator for Settings?",
          confirmLabel: "Enroll device"
        });
        if (!confirmed) return;

        const reg = await registerWebAuthnCredential("settings");
        credSetting = {
          id: "webauthn-credential-settings",
          credentialId: reg.credentialId,
          publicKeySpki: reg.publicKeySpki,
          publicKeyAlg: reg.publicKeyAlg,
          signCount: 0,
          prfSupported: true,
          createdAt: now()
        };
        await db.settings.put(credSetting);
        setNotice("Settings authenticator enrolled. Verify with WebAuthn to open Settings.");
        return;
      }

      const { signCount } = await verifyWebAuthnAssertion(credSetting);
      if (
        typeof credSetting.signCount === "number" &&
        (signCount > 0 || credSetting.signCount > 0) &&
        signCount <= credSetting.signCount
      ) {
        throw new Error("WebAuthn signature counter regression detected.");
      }
      if (signCount !== credSetting.signCount) {
        await db.settings.put({ ...credSetting, signCount });
      }

      if (lockVersionRef.current !== startLockVersion || document.visibilityState === "hidden") {
        return;
      }

      lockOpenedFiles();
      setSettingsVerified(true);
      setView("settings");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "WebAuthn verification failed for Settings.");
    } finally {
      systemDialogActive.current = false;
      setWebAuthnBusyKind(null);
      if (document.visibilityState === "hidden") {
        lockOpenedFiles();
      }
    }
  };

  const saveWebAuthnSecret = async (kind: WebAuthnSecretKind) => {
    const value = kind === "pin" ? settingsPinDraft : settingsPaddingDraft;
    if (kind === "pin" && !/^\d{4}$/.test(value)) {
      setNotice("Enter a 4-digit default PIN first.");
      return;
    }
    if (kind === "padding" && value.trim().length < 20) {
      setNotice("Password padding must be at least 20 characters.");
      return;
    }
    if (!isWebAuthnSupported()) {
      setNotice("WebAuthn is not supported in this browser.");
      return;
    }

    systemDialogActive.current = true;
    setWebAuthnBusyKind(kind);
    try {
      const credIdKey =
        kind === "pin" ? "webauthn-credential-pin" : "webauthn-credential-padding";
      let credSetting = (await db.settings.get(credIdKey)) as
        | WebAuthnCredentialSetting
        | undefined;

      if (!credSetting || !credSetting.prfSupported) {
        const reg = await registerWebAuthnCredential(kind);
        credSetting = {
          id: credIdKey,
          credentialId: reg.credentialId,
          publicKeySpki: reg.publicKeySpki,
          publicKeyAlg: reg.publicKeyAlg,
          signCount: 0,
          prfSupported: true,
          createdAt: now()
        };
        await db.settings.put(credSetting);
      }

      const { secret: encrypted, signCount } = await encryptSecretWithWebAuthn(
        kind,
        value,
        credSetting.credentialId,
        credSetting
      );
      if (
        typeof credSetting.signCount === "number" &&
        (signCount > 0 || credSetting.signCount > 0) &&
        signCount <= credSetting.signCount
      ) {
        throw new Error("WebAuthn signature counter regression detected.");
      }
      if (signCount !== credSetting.signCount) {
        await db.settings.put({ ...credSetting, signCount });
      }
      await db.settings.put(encrypted);

      if (kind === "pin") {
        setDefaultPin(value);
        setHasWebAuthnPin(true);
        setWebAuthnPinModeLabel("WebAuthn PRF");
        setNotice("Default PIN encrypted and stored with WebAuthn PRF.");
      } else {
        setDefaultPadding(value);
        setHasWebAuthnPadding(true);
        setWebAuthnPaddingModeLabel("WebAuthn PRF");
        setNotice("Default password padding encrypted and stored with WebAuthn PRF.");
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to save WebAuthn setting.");
    } finally {
      systemDialogActive.current = false;
      setWebAuthnBusyKind(null);
      if (document.visibilityState === "hidden") {
        lockOpenedFiles();
      }
    }
  };

  const clearWebAuthnSecret = async (kind: WebAuthnSecretKind) => {
    if (kind === "pin") {
      await db.settings.delete("webauthn-default-pin");
      setDefaultPin("");
      setSettingsPinDraft("");
      setHasWebAuthnPin(false);
      setWebAuthnPinModeLabel("");
      setNotice("Stored default PIN cleared.");
    } else {
      await db.settings.delete("webauthn-default-padding");
      setDefaultPadding("");
      setSettingsPaddingDraft("");
      setHasWebAuthnPadding(false);
      setWebAuthnPaddingModeLabel("");
      setNotice("Stored default password padding cleared.");
    }
  };

  const openNewFileScreen = useCallback(() => {
    lockOpenedFiles();
    setFileName("");
    setFormPin(defaultPin || pin);
    setFormPadding(defaultPadding || paddingInput || "");
    resetCredentialFields();
    setSettingsVerified(false);
    setSettingsPinDraft("");
    setSettingsPaddingDraft("");
    setView("new-file");
  }, [lockOpenedFiles, defaultPin, pin, defaultPadding, paddingInput]);

  useEffect(() => {
    if (view !== "new-file") return;
    if (!formPin && (defaultPin || pin)) {
      setFormPin(defaultPin || pin);
    }
    if (!formPadding && (defaultPadding || paddingInput)) {
      setFormPadding(defaultPadding || paddingInput);
    }
  }, [view, formPin, formPadding, defaultPin, pin, defaultPadding, paddingInput]);

  const openAddCredentialScreen = (fileId?: string) => {
    if (files.length === 0) {
      openNewFileScreen();
      setNotice("Open or create a file first to add credentials.");
      return;
    }
    setTargetFileId(fileId || selectedFileId || files[0].id);
    resetCredentialFields();
    navigateTo("add-cred");
  };

  const createNewFile = async () => {
    if (!fileName.trim() || !formPin || !formPadding) {
      setNotice("File name, PIN, and password padding are required.");
      return;
    }
    if (!/^\d{4}$/.test(formPin)) {
      setNotice("PIN must be exactly four digits.");
      return;
    }
    if (formPadding.trim().length < 20) {
      setNotice("Password padding must be at least 20 characters.");
      return;
    }

    const timestamp = now();
    const initialCredentials: Credential[] = title.trim()
      ? [
          {
            id: crypto.randomUUID(),
            title: title.trim(),
            loginId,
            password,
            tags: tags
              .split(",")
              .map(t => t.trim())
              .filter(Boolean),
            description,
            createdAt: timestamp,
            updatedAt: timestamp
          }
        ]
      : [];

    const newFile: VaultFile = {
      id: crypto.randomUUID(),
      name: fileName.trim(),
      credentials: initialCredentials,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    try {
      const envelope = await encryptVaultFile(newFile, formPin, formPadding);
      await db.files.put({ id: newFile.id, name: newFile.name, envelope });
      fileSecrets.current.set(newFile.id, { pin: formPin, padding: formPadding });
      setFiles(old => [...old, stripFilePasswords(newFile)]);
      setSelectedFileId(newFile.id);
      setSelectedCredId(null);
      navigateTo("vault");
      setFileName("");
      setFormPin("");
      setFormPadding("");
      resetCredentialFields();
      await refreshMetadata();
      setNotice("Encrypted file created.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to create file.");
    }
  };

  const saveCredentialToFile = async () => {
    const file = files.find(f => f.id === targetFileId);
    if (!file) {
      setNotice("Select a target file.");
      return;
    }
    if (!title.trim()) {
      setNotice("Credential title is required.");
      return;
    }
    const secret = fileSecrets.current.get(file.id);
    if (!secret?.pin || !secret?.padding) {
      setNotice("Missing encryption credentials for this file.");
      return;
    }

    const timestamp = now();
    const cred: Credential = {
      id: crypto.randomUUID(),
      title: title.trim(),
      loginId,
      password,
      tags: tags
        .split(",")
        .map(t => t.trim())
        .filter(Boolean),
      description,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    try {
      const fullFile = await readFullFileFromDb(file.id);
      const updatedFile: VaultFile = {
        ...fullFile,
        credentials: [...fullFile.credentials, cred],
        updatedAt: timestamp
      };
      const envelope = await encryptVaultFile(updatedFile, secret.pin, secret.padding);
      await db.files.put({ id: updatedFile.id, name: updatedFile.name, envelope });
      setFiles(old => old.map(f => (f.id === updatedFile.id ? stripFilePasswords(updatedFile) : f)));
      setSelectedFileId(updatedFile.id);
      setSelectedCredId(null);
      navigateTo("vault");
      resetCredentialFields();
      setNotice("Credential added and file re-encrypted.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to save credential.");
    }
  };

  const removeCredentialFromFile = async (fileId: string, credId: string) => {
    const confirmed = await askConfirm({
      title: "Delete credential",
      message: "Permanently delete this credential from the file? This action cannot be undone.",
      confirmLabel: "Delete",
      danger: true
    });
    if (!confirmed) return;
    const file = files.find(f => f.id === fileId);
    if (!file) return;
    const secret = fileSecrets.current.get(fileId);
    if (!secret) {
      setNotice("Missing encryption credentials for this file.");
      return;
    }
    try {
      const fullFile = await readFullFileFromDb(fileId);
      const updatedFile: VaultFile = {
        ...fullFile,
        credentials: fullFile.credentials.filter(c => c.id !== credId),
        updatedAt: now()
      };
      const envelope = await encryptVaultFile(updatedFile, secret.pin, secret.padding);
      await db.files.put({ id: updatedFile.id, name: updatedFile.name, envelope });
      setFiles(old => old.map(f => (f.id === fileId ? stripFilePasswords(updatedFile) : f)));
      setSelectedCredId(null);
      setNotice("Credential removed from file.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to update file.");
    }
  };

  const startEditCredential = async (cred: Credential) => {
    if (!selectedFile) return;
    const startLockVersion = lockVersionRef.current;
    try {
      const pw = await decryptCredentialPassword(selectedFile.id, cred.id);
      if (lockVersionRef.current !== startLockVersion) return;
      setTitle(cred.title);
      setLoginId(cred.loginId);
      setPassword(pw);
      setTags(cred.tags.join(", "));
      setDescription(cred.description);
      setEditingCred(true);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to decrypt credential for editing.");
    }
  };

  const saveEditedCredential = async () => {
    if (!selectedFile || !selectedCred) return;
    if (!title.trim()) {
      setNotice("Credential title is required.");
      return;
    }
    const secret = fileSecrets.current.get(selectedFile.id);
    if (!secret) {
      setNotice("Missing encryption credentials for this file.");
      return;
    }
    const timestamp = now();
    const updatedCred: Credential = {
      ...selectedCred,
      title: title.trim(),
      loginId,
      password,
      tags: tags
        .split(",")
        .map(t => t.trim())
        .filter(Boolean),
      description,
      updatedAt: timestamp
    };
    try {
      const fullFile = await readFullFileFromDb(selectedFile.id);
      const updatedFile: VaultFile = {
        ...fullFile,
        credentials: fullFile.credentials.map(c =>
          c.id === selectedCred.id ? updatedCred : c
        ),
        updatedAt: timestamp
      };
      const envelope = await encryptVaultFile(updatedFile, secret.pin, secret.padding);
      await db.files.put({ id: updatedFile.id, name: updatedFile.name, envelope });
      setFiles(old => old.map(f => (f.id === updatedFile.id ? stripFilePasswords(updatedFile) : f)));
      setEditingCred(false);
      resetCredentialFields();
      setNotice("Credential updated and file re-encrypted.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to update credential.");
    }
  };

  const removeFile = async (fileId: string) => {
    const confirmed = await askConfirm({
      title: "Delete encrypted file",
      message:
        "Permanently delete this encrypted file and all credentials inside it? This action cannot be undone.",
      confirmLabel: "Delete file",
      danger: true
    });
    if (!confirmed) return;
    await Promise.all([db.files.delete(fileId), db.credentials.delete(fileId)]);
    fileSecrets.current.delete(fileId);
    setFiles(old => old.filter(f => f.id !== fileId));
    setSelectedFileId(null);
    setSelectedCredId(null);
    await refreshMetadata();
    setNotice("Encrypted file deleted.");
  };

  const exportFile = async (fileId: string) => {
    const row = (await db.files.get(fileId)) ?? (await db.credentials.get(fileId));
    if (!row) return;
    const file = files.find(f => f.id === fileId);
    const slug = fileSlug(file?.name || fileId);
    const blob = new Blob([JSON.stringify(row.envelope, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `casslock-${slug || fileId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      activeSecret.current = value;
      window.clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = window.setTimeout(() => {
        activeSecret.current = "";
        void navigator.clipboard.writeText("").catch(() => {
          /* Clipboard permissions may have changed. */
        });
      }, 10_000);
      setNotice("Copied. Best-effort clipboard clear scheduled in 10s.");
    } catch {
      setNotice("Clipboard access is unavailable. Use a secure browser context.");
    }
  };

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter(f => {
      if (f.name.toLowerCase().includes(q)) return true;
      return f.credentials.some(c =>
        `${c.title} ${c.loginId} ${c.tags.join(" ")}`.toLowerCase().includes(q)
      );
    });
  }, [files, query]);

  const filteredCredentials = useMemo(() => {
    if (!selectedFile) return [];
    const q = query.trim().toLowerCase();
    if (!q) return selectedFile.credentials;
    return selectedFile.credentials.filter(c =>
      `${c.title} ${c.loginId} ${c.tags.join(" ")}`.toLowerCase().includes(q)
    );
  }, [selectedFile, query]);

  const screenTitle = (() => {
    if (view === "new-file") return "New file";
    if (view === "add-cred") return "Add credential";
    if (view === "settings") return "WebAuthn Settings";
    if (selectedCred) return selectedCred.title;
    if (selectedFile) return selectedFile.name;
    return "Casslock";
  })();

  const canGoBack =
    view === "new-file" ||
    view === "add-cred" ||
    (view === "settings" && settingsVerified) ||
    (view === "vault" && (selectedCred !== null || selectedFile !== null));

  const currentRoute: AppRoute = (() => {
    if (view === "new-file") return "/new-file";
    if (view === "add-cred") return "/file/add-credential";
    if (view === "settings" && settingsVerified) return "/settings";
    if (selectedFile && selectedCred) {
      return editingCred ? "/file/credential/edit" : "/file/credential";
    }
    if (selectedFile) return "/file";
    return "/";
  })();

  const applyRouteFromHistory = useCallback(
    (target: AppRoute) => {
      if (target === "/") {
        setSettingsVerified(false);
        setSettingsPinDraft("");
        setSettingsPaddingDraft("");
        if (selectedFile || view !== "vault") {
          lockOpenedFiles();
          setView("vault");
        }
        return;
      }

      if (target === "/new-file") {
        setSettingsVerified(false);
        setSettingsPinDraft("");
        setSettingsPaddingDraft("");
        setView("new-file");
        return;
      }

      if (target === "/settings") {
        // Never allow back/forward history to bypass WebAuthn Settings verification.
        if (!settingsVerified) {
          replaceRoot();
          setView("vault");
          return;
        }
        setView("settings");
        return;
      }

      // All /file* routes require an already-decrypted file in memory.
      if (!selectedFile) {
        replaceRoot();
        setView("vault");
        return;
      }

      if (target === "/file/add-credential") {
        setView("add-cred");
        return;
      }

      if (target === "/file") {
        setEditingCred(false);
        setSelectedCredId(null);
        setView("vault");
        return;
      }

      if (!selectedCred) {
        replaceRoute("/file");
        setEditingCred(false);
        setView("vault");
        return;
      }

      setEditingCred(target === "/file/credential/edit");
      setView("vault");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedFile, selectedCred, settingsVerified, view, lockOpenedFiles]
  );

  const { replaceRoot, replaceRoute, goBackInHistory } = useHashRouter({
    currentRoute,
    onRouteFromHistory: applyRouteFromHistory,
    hasOpenDialog: confirmDialog !== null,
    onDismissDialog: () => settleConfirm(false)
  });

  const handleBack = () => {
    if (!canGoBack) return;
    if (goBackInHistory()) return;
    if (view === "new-file" || view === "add-cred" || view === "settings") {
      navigateTo("vault");
      return;
    }
    if (editingCred && selectedCred) {
      setEditingCred(false);
      return;
    }
    if (selectedCred) {
      setEditingCred(false);
      setSelectedCredId(null);
      return;
    }
    if (selectedFile) {
      lockOpenedFiles();
    }
  };

  return (
    <div className="vault-shell">
      <div className="vault-frame">
        <AppHeader
          view={view}
          screenTitle={screenTitle}
          canGoBack={canGoBack}
          isDark={isDark}
          onBack={handleBack}
          onToggleTheme={toggleTheme}
        />

        {/* Status Toast Notice */}
        {notice && (
          <div
            role="status"
            className="toast-bar fixed left-1/2 -translate-x-1/2 top-[76px] w-[calc(100%-32px)] max-w-[416px] z-40 px-4 py-3 text-xs flex items-center justify-between gap-3"
          >
            <span className="min-w-0 break-words">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss"
              className="shrink-0 opacity-80 hover:opacity-100 bg-transparent border-0 p-0 text-inherit"
            >
              <X size={16} />
            </button>
          </div>
        )}

        <main className="flex-1 px-4 py-4 pb-28 flex flex-col gap-4">
          {view === "vault" && !selectedFile && (
            <VaultLandingView
              localFiles={localFiles}
              selectedLocalTarget={selectedLocalTarget}
              onSelectLocalTarget={val => {
                setSelectedLocalTarget(val);
                if (val !== "external") setChosenExternalFile(null);
              }}
              chosenExternalFile={chosenExternalFile}
              onChooseFile={handleChooseFile}
              onClearExternalFile={() => {
                setChosenExternalFile(null);
                setSelectedLocalTarget("all");
              }}
              pin={pin}
              onPinChange={setPin}
              paddingInput={paddingInput}
              onPaddingChange={setPaddingInput}
              openError={openError}
              onOpenSubmit={() => openFileWithCredentials(pin, paddingInput)}
              webAuthnBusy={webAuthnBusy}
              webAuthnBusyKind={webAuthnBusyKind}
              onRetrieveWebAuthnSecret={kind => retrieveWebAuthnSecret(kind, "open")}
              files={files}
              filteredFiles={filteredFiles}
              query={query}
              onQueryChange={setQuery}
              onSelectFile={id => {
                setSelectedFileId(id);
                setSelectedCredId(null);
              }}
              onOpenNewFile={openNewFileScreen}
            />
          )}

          {view === "vault" && selectedFile && !selectedCred && (
            <FileDetailView
              file={selectedFile}
              isViewOnly={isSelectedFileViewOnly}
              filteredCredentials={filteredCredentials}
              query={query}
              onQueryChange={setQuery}
              lockVersion={lockVersion}
              isDark={isDark}
              onCloseViewOnly={lockOpenedFiles}
              onAddCredential={() => openAddCredentialScreen(selectedFile.id)}
              onExport={() => void exportFile(selectedFile.id)}
              onDeleteFile={() => void removeFile(selectedFile.id)}
              onSelectCredential={setSelectedCredId}
              onRevealPassword={credId => decryptCredentialPassword(selectedFile.id, credId)}
              onSecretCovered={() => {
                activeSecret.current = "";
              }}
            />
          )}

          {view === "vault" && selectedFile && selectedCred && (
            <CredentialDetailView
              file={selectedFile}
              cred={selectedCred}
              isViewOnly={isSelectedFileViewOnly}
              editing={editingCred}
              title={title}
              loginId={loginId}
              password={password}
              tags={tags}
              description={description}
              onTitleChange={setTitle}
              onLoginIdChange={setLoginId}
              onPasswordChange={setPassword}
              onTagsChange={setTags}
              onDescriptionChange={setDescription}
              lockVersion={lockVersion}
              isDark={isDark}
              onStartEdit={() => void startEditCredential(selectedCred)}
              onCancelEdit={() => {
                setEditingCred(false);
                resetCredentialFields();
              }}
              onSaveEdit={() => void saveEditedCredential()}
              onCopyPassword={() => {
                void decryptCredentialPassword(selectedFile.id, selectedCred.id)
                  .then(pw => copy(pw))
                  .catch(e =>
                    setNotice(e instanceof Error ? e.message : "Unable to decrypt password.")
                  );
              }}
              onDelete={() => void removeCredentialFromFile(selectedFile.id, selectedCred.id)}
              onRevealPassword={() => decryptCredentialPassword(selectedFile.id, selectedCred.id)}
              onSecretCovered={() => {
                activeSecret.current = "";
              }}
            />
          )}

          {view === "new-file" && (
            <NewFileView
              hasWebAuthnPin={hasWebAuthnPin}
              hasWebAuthnPadding={hasWebAuthnPadding}
              webAuthnBusy={webAuthnBusy}
              webAuthnBusyKind={webAuthnBusyKind}
              onRetrieveWebAuthnSecret={kind => void retrieveWebAuthnSecret(kind, "new-file")}
              fileName={fileName}
              formPin={formPin}
              formPadding={formPadding}
              defaultPin={defaultPin}
              defaultPadding={defaultPadding}
              title={title}
              loginId={loginId}
              password={password}
              tags={tags}
              description={description}
              onFileNameChange={setFileName}
              onFormPinChange={setFormPin}
              onFormPaddingChange={setFormPadding}
              onTitleChange={setTitle}
              onLoginIdChange={setLoginId}
              onPasswordChange={setPassword}
              onTagsChange={setTags}
              onDescriptionChange={setDescription}
              onCancel={() => navigateTo("vault")}
              onCreate={() => void createNewFile()}
            />
          )}

          {view === "add-cred" && (
            <AddCredentialView
              files={files}
              targetFileId={targetFileId}
              onTargetFileIdChange={setTargetFileId}
              title={title}
              loginId={loginId}
              password={password}
              tags={tags}
              description={description}
              onTitleChange={setTitle}
              onLoginIdChange={setLoginId}
              onPasswordChange={setPassword}
              onTagsChange={setTags}
              onDescriptionChange={setDescription}
              onCancel={() => navigateTo("vault")}
              onSave={() => void saveCredentialToFile()}
            />
          )}

          {view === "settings" && settingsVerified && (
            <SettingsView
              hasWebAuthnPin={hasWebAuthnPin}
              hasWebAuthnPadding={hasWebAuthnPadding}
              webAuthnPinModeLabel={webAuthnPinModeLabel}
              webAuthnPaddingModeLabel={webAuthnPaddingModeLabel}
              settingsPinDraft={settingsPinDraft}
              settingsPaddingDraft={settingsPaddingDraft}
              onSettingsPinDraftChange={setSettingsPinDraft}
              onSettingsPaddingDraftChange={setSettingsPaddingDraft}
              webAuthnBusy={webAuthnBusy}
              webAuthnBusyKind={webAuthnBusyKind}
              onSaveSecret={kind => void saveWebAuthnSecret(kind)}
              onRetrieveSecret={kind => void retrieveWebAuthnSecret(kind, "settings")}
              onClearSecret={kind => void clearWebAuthnSecret(kind)}
            />
          )}
        </main>

        <ConfirmDialog dialog={confirmDialog} onSettle={settleConfirm} />

        <BottomDock
          view={view}
          webAuthnBusyKind={webAuthnBusyKind}
          onGoVault={() => {
            lockOpenedFiles();
            navigateTo("vault");
          }}
          onGoNewFile={openNewFileScreen}
          onGoSettings={() => void openSettingsWithWebAuthn()}
        />
      </div>
    </div>
  );
}
