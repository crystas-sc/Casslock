import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { db } from "./db";
import {
  decryptVaultFile,
  encryptVaultFile,
  makePassword,
  makePasswordPadding,
  validateEnvelope
} from "./crypto";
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
import ScratchRevealPassword from "./ScratchRevealPassword";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Copy,
  Download,
  FileKey2,
  FilePlus2,
  Fingerprint,
  FolderKey,
  Info,
  KeyRound,
  LockKeyhole,
  LockOpen,
  Moon,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X
} from "lucide-react";

type View = "vault" | "new-file" | "add-cred" | "settings";
const now = () => Date.now();

function BrandCrest({ size = "md" }: { size?: "sm" | "md" }) {
  const dim = size === "sm" ? "w-9 h-9" : "w-10 h-10";
  return (
    <div className={`${dim} crest-frame`}>
      <img
        src="/logo.jpg"
        alt="Casslock"
        className="w-full h-full object-cover chamfer-crest block"
        style={{ backgroundColor: "#0d120f" }}
      />
    </div>
  );
}

type SelectOption = {
  value: string;
  label: string;
};

function IrregularSelect({
  value,
  options,
  onChange,
  ariaLabel,
  searchable = false,
  searchPlaceholder = "Search..."
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selected = options.find(opt => opt.value === value) ?? options[0];
  const filteredOptions = useMemo(() => {
    if (!searchable || !search.trim()) return options;
    const q = search.trim().toLowerCase();
    return options.filter(opt => opt.label.toLowerCase().includes(q));
  }, [options, searchable, search]);

  return (
    <div className="irr-select-wrap" ref={wrapRef}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(prev => !prev)}
        className="irr-select-trigger"
      >
        <span className="truncate">{selected?.label ?? "Select..."}</span>
      </button>
      <span
        className={`irr-select-chevron ${open ? "irr-select-chevron-open" : ""}`}
        aria-hidden="true"
      >
        <ChevronDown size={14} />
      </span>

      {open && (
        <div role="listbox" aria-label={ariaLabel} className="irr-select-menu">
          {searchable && (
            <div className="p-2 pb-1.5 border-b divider-line">
              <div className="relative flex items-center">
                <Search
                  size={15}
                  className="txt-muted absolute left-3 pointer-events-none"
                />
                <input
                  type="search"
                  autoFocus
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  onClick={e => e.stopPropagation()}
                  placeholder={searchPlaceholder}
                  className="irr-input irr-input-search"
                  style={{ minHeight: 36, fontSize: 13 }}
                />
              </div>
            </div>
          )}
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-2.5 text-xs txt-muted text-center">
              No matching files
            </div>
          ) : (
            filteredOptions.map(opt => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`irr-select-option ${
                    isSelected ? "irr-select-option-selected" : ""
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check size={14} className="shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem("cpassd-theme");
      return saved ? saved === "dark" : true;
    } catch {
      return true;
    }
  });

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
  const [chosenExternalFile, setChosenExternalFile] = useState<{
    name: string;
    envelope: Envelope;
  } | null>(null);
  const [pin, setPin] = useState("");
  const [paddingInput, setPaddingInput] = useState("");
  const [openError, setOpenError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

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
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
  } | null>(null);
  const confirmResolverRef = useRef<((confirmed: boolean) => void) | null>(null);
  const [lockVersion, setLockVersion] = useState(0);
  const lockVersionRef = useRef(0);
  const clipboardTimerRef = useRef<number | undefined>(undefined);
  const activeSecret = useRef("");
  const fileSecrets = useRef<Map<string, { pin: string; padding: string }>>(new Map());
  const systemDialogActive = useRef(false);

  const selectedFile = files.find(f => f.id === selectedFileId) ?? null;
  const selectedCred = selectedFile?.credentials.find(c => c.id === selectedCredId) ?? null;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", isDark ? "#121412" : "#FAF9F6");
    }
    try {
      window.localStorage.setItem("cpassd-theme", isDark ? "dark" : "light");
    } catch {
      /* ignore storage errors */
    }
  }, [isDark]);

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

  const handleChooseFile = async (file?: File) => {
    if (!file) return;
    setOpenError("");
    try {
      if (file.size > 2_000_000) throw new Error("Selected file exceeds 2 MB.");
      const envelope = validateEnvelope(JSON.parse(await file.text()));
      setChosenExternalFile({ name: file.name, envelope });
      setSelectedLocalTarget("external");
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : "Could not read selected file.");
    }
  };

  const stripFilePasswords = (file: VaultFile): VaultFile => ({
    ...file,
    credentials: file.credentials.map(c => ({ ...c, password: "" }))
  });

  const readFullFileFromDb = useCallback(async (fileId: string): Promise<VaultFile> => {
    const secret = fileSecrets.current.get(fileId);
    if (!secret?.pin || !secret?.padding) {
      throw new Error("Missing encryption credentials for this file.");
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

      if (chosenExternalFile && selectedLocalTarget === "external") {
        const decrypted = await decryptVaultFile(chosenExternalFile.envelope, p, pad);
        if (lockVersionRef.current !== startLockVersion) return;
        await db.files.put({
          id: decrypted.id,
          name: decrypted.name,
          envelope: chosenExternalFile.envelope
        });
        if (lockVersionRef.current !== startLockVersion) return;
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
      // Store only non-password metadata in React state; decrypt passwords on demand (H-02)
      setFiles(prev => {
        const map = new Map(prev.map(f => [f.id, f]));
        for (const item of opened) map.set(item.id, stripFilePasswords(item));
        return Array.from(map.values());
      });
      setSelectedFileId(opened[0].id);
      setSelectedCredId(null);
      setPin("");
      setPaddingInput("");
      await refreshMetadata();
      setNotice(`Opened "${opened[0].name}" (${opened[0].credentials.length} credentials).`);
    } catch (e) {
      const msg =
        e instanceof Error && e.name === "OperationError"
          ? "Decryption failed. Incorrect PIN or password padding, or the file is corrupted."
          : e instanceof Error && e.message.trim()
            ? e.message
            : "Decryption failed. Check your PIN and password padding.";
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

  const lockOpenedFiles = useCallback(() => {
    lockVersionRef.current += 1;
    setLockVersion(lockVersionRef.current);
    activeSecret.current = "";
    fileSecrets.current.clear();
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
    (opts: { title: string; message: string; confirmLabel: string; danger?: boolean }) =>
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
    const slug = (file?.name || fileId)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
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
    (view === "vault" && (selectedCred !== null || selectedFile !== null));

  const handleBack = () => {
    if (view === "new-file") {
      navigateTo("vault");
      return;
    }
    if (view === "add-cred") {
      navigateTo("vault");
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

  const fileSlug = (name: string) =>
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "vault";

  return (
    <div className="vault-shell">
      <div className="vault-frame">
        {/* Asymmetrical Brand / Contextual Header */}
        <header className="vault-header">
          <div className="flex items-center gap-3 min-w-0">
            {canGoBack ? (
              <button
                type="button"
                onClick={handleBack}
                aria-label="Go back"
                className="btn-irr-icon"
              >
                <ArrowLeft size={19} />
              </button>
            ) : (
              <BrandCrest />
            )}

            <div className="flex flex-col min-w-0">
              <span className="eyebrow-label truncate">PRIVATE · LOCAL · ENCRYPTED</span>
              <h1 className="header-title truncate">{screenTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!canGoBack && view === "vault" && <span className="badge-aes">AES-256</span>}
            <button
              type="button"
              onClick={() => setIsDark(prev => !prev)}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Light mode" : "Dark mode"}
              className="btn-irr-icon w-9 h-9"
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            {canGoBack && <BrandCrest size="sm" />}
          </div>
        </header>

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

        {/* Main Content */}
        <main className="flex-1 px-4 py-4 pb-28 flex flex-col gap-4">
          {/* ==========================================================
              VIEW 1: VAULT — UNLOCK / LANDING
             ========================================================== */}
          {view === "vault" && !selectedFile && (
            <>
              {/* Asymmetrical 7/5 Bento Quick Strip */}
              <div className="grid grid-cols-12 gap-2 items-stretch">
                <div className="col-span-7 irr-card p-4 flex flex-col justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 txt-primary">
                    <ShieldCheck size={16} className="shrink-0" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider">
                      Local-first
                    </span>
                  </div>
                  <p className="text-xs txt-muted m-0 leading-relaxed">
                    Encrypted in IndexedDB on this device.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={openNewFileScreen}
                  className="col-span-5 bento-secondary-btn p-4 flex flex-col justify-between items-start text-left gap-2"
                >
                  <FilePlus2 size={20} />
                  <span className="text-xs font-semibold tracking-wide">New file</span>
                </button>
              </div>

              {/* Irregular Chamfered Unlock Card */}
              <section className="irr-card p-4 flex flex-col gap-4 relative">
                <div className="foil-banner p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="crest-icon-primary">
                      <FileKey2 size={17} />
                    </div>
                    <h2 className="text-base font-semibold txt-surface m-0 truncate">
                      Open an encrypted file
                    </h2>
                  </div>
                  <KeyRound size={17} className="txt-secondary shrink-0" />
                </div>

                <form
                  className="flex flex-col gap-4"
                  onSubmit={e => {
                    e.preventDefault();
                    void openFileWithCredentials(pin, paddingInput);
                  }}
                >
                  {/* File selector well */}
                  <div className="well-box flex flex-col gap-2">
                    {localFiles.length > 0 && (
                      <IrregularSelect
                        ariaLabel="Saved local files"
                        searchable
                        searchPlaceholder="Search files..."
                        value={selectedLocalTarget}
                        onChange={val => {
                          setSelectedLocalTarget(val);
                          if (val !== "external") setChosenExternalFile(null);
                        }}
                        options={[
                          {
                            value: "all",
                            label: `All saved local files (${localFiles.length})`
                          },
                          ...localFiles.map((row, idx) => ({
                            value: row.id,
                            label: row.name || `Local file ${idx + 1} (${row.id.slice(0, 8)})`
                          })),
                          ...(chosenExternalFile
                            ? [
                                {
                                  value: "external",
                                  label: `External: ${chosenExternalFile.name}`
                                }
                              ]
                            : [])
                        ]}
                      />
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden-input"
                      onChange={e => {
                        void handleChooseFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="btn-irr-secondary flex-1 min-w-0"
                      >
                        <Upload size={16} className="txt-primary shrink-0" />
                        <span className="truncate">
                          {chosenExternalFile ? chosenExternalFile.name : "Choose .json file"}
                        </span>
                      </button>
                      {chosenExternalFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setChosenExternalFile(null);
                            setSelectedLocalTarget("all");
                          }}
                          title="Clear chosen file"
                          aria-label="Clear chosen file"
                          className="btn-irr-icon w-11 h-11"
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Staggered Asymmetric 5/7 WebAuthn Quick-Unlock Bar */}
                  {(chosenExternalFile || localFiles.length > 0) && (
                    <div
                      className="well-box grid grid-cols-12 gap-1 p-1"
                      aria-label="WebAuthn unlock mode"
                    >
                      <button
                        type="button"
                        disabled={webAuthnBusy}
                        onClick={() => void retrieveWebAuthnSecret("pin", "open")}
                        className="col-span-5 webauthn-pill-active"
                      >
                        <Fingerprint size={16} className="shrink-0" />
                        <span className="truncate">
                          {webAuthnBusyKind === "pin" ? "Verifying..." : "PIN"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={webAuthnBusy}
                        onClick={() => void retrieveWebAuthnSecret("padding", "open")}
                        className="col-span-7 webauthn-pill-inactive"
                      >
                        <Fingerprint size={16} className="shrink-0" />
                        <span className="truncate">
                          {webAuthnBusyKind === "padding" ? "Verifying..." : "WebAuthn Padding"}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* PIN & Padding Inputs */}
                  <div className="flex flex-col gap-3.5">
                    <label className="flex flex-col gap-1.5">
                      <span className="text-xs font-semibold txt-surface tracking-wide">
                        Four-digit PIN
                      </span>
                      <input
                        type="password"
                        value={pin}
                        onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="••••"
                        className="irr-input irr-input-mono"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="text-xs font-semibold txt-surface tracking-wide">
                        Password padding
                      </span>
                      <input
                        type="password"
                        value={paddingInput}
                        onChange={e => setPaddingInput(e.target.value)}
                        placeholder="Enter your password padding"
                        className="irr-input"
                      />
                    </label>
                  </div>

                  {openError && <div className="error-box">{openError}</div>}

                  <button type="submit" className="btn-irr-primary w-full">
                    <LockOpen size={17} />
                    <span>Decrypt &amp; open file</span>
                  </button>
                </form>
              </section>

              {/* Opened files list */}
              {files.length > 0 && (
                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="section-heading">Opened files</h2>
                      <p className="text-xs txt-muted m-0">
                        Tap a file to view or scratch credentials.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openNewFileScreen}
                      className="btn-irr-primary min-h-[38px] px-3 py-2 text-xs"
                    >
                      <Plus size={15} /> New file
                    </button>
                  </div>

                  <label className="relative flex items-center">
                    <span className="sr-only">Search opened files or credentials</span>
                    <Search
                      size={16}
                      className="txt-muted absolute left-3 pointer-events-none"
                    />
                    <input
                      type="search"
                      value={query}
                      onChange={e => setQuery(e.target.value)}
                      placeholder="Search opened files or credentials..."
                      className="irr-input pl-10"
                    />
                  </label>

                  <div className="flex flex-col gap-2.5">
                    {filteredFiles.map((f, idx) => {
                      const isAlt = idx % 2 === 1;
                      return (
                        <button
                          type="button"
                          key={f.id}
                          onClick={() => {
                            setSelectedFileId(f.id);
                            setSelectedCredId(null);
                          }}
                          className={`w-full text-left flex items-center justify-between gap-3 p-3.5 ${
                            isAlt
                              ? "irr-card-alt irr-card-rail-secondary"
                              : "irr-card irr-card-rail-primary"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={isAlt ? "crest-icon-secondary" : "crest-icon-primary"}
                            >
                              <FolderKey size={18} />
                            </div>
                            <div className="flex flex-col min-w-0">
                              <strong className="text-[15px] font-semibold txt-surface truncate">
                                {f.name}
                              </strong>
                              <span className="txt-mono text-xs txt-muted truncate">
                                {f.credentials.length}{" "}
                                {f.credentials.length === 1 ? "credential" : "credentials"} ·{" "}
                                {new Date(f.updatedAt).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                          <ChevronRight size={18} className="txt-muted shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

            </>
          )}

          {/* ==========================================================
              VIEW 2: OPENED ENCRYPTED FILE DETAIL
             ========================================================== */}
          {view === "vault" && selectedFile && !selectedCred && (
            <>
              {/* Asymmetrical 8/4 Bento File Summary */}
              <div className="grid grid-cols-12 gap-2 items-stretch">
                <section className="col-span-8 irr-card p-4 flex flex-col justify-between gap-1 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider txt-secondary">
                    Encrypted File
                  </span>
                  <h2 className="section-heading truncate">{selectedFile.name}</h2>
                  <span className="txt-mono text-xs txt-muted truncate">
                    {fileSlug(selectedFile.name)}.json
                  </span>
                </section>

                <section className="col-span-4 bento-primary-alt p-4 flex flex-col justify-between items-end text-right">
                  <LockOpen size={18} />
                  <div className="flex flex-col items-end">
                    <span className="text-xl font-bold tabular-nums leading-tight">
                      {selectedFile.credentials.length}
                    </span>
                    <span className="text-[11px] font-semibold">
                      {selectedFile.credentials.length === 1 ? "entry" : "entries"}
                    </span>
                  </div>
                </section>
              </div>

              {/* Action Row */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddCredentialScreen(selectedFile.id)}
                  className="btn-irr-primary flex-1 min-h-[44px]"
                >
                  <Plus size={17} />
                  <span>Add credential</span>
                </button>

                <button
                  type="button"
                  onClick={() => void exportFile(selectedFile.id)}
                  className="btn-irr-secondary"
                >
                  <Download size={16} className="txt-primary" />
                  <span>Export</span>
                </button>

                <button
                  type="button"
                  onClick={() => void removeFile(selectedFile.id)}
                  aria-label="Delete encrypted file"
                  className="btn-irr-danger w-11 h-11 p-0"
                >
                  <Trash2 size={17} />
                </button>
              </div>

              {/* Filter Search Input */}
              <label className="relative flex items-center">
                <span className="sr-only">Filter credentials in this file</span>
                <Search size={17} className="txt-muted absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Filter credentials in this file..."
                  className="irr-input irr-input-search"
                />
              </label>

              {/* Credentials List or Empty State */}
              {filteredCredentials.length === 0 ? (
                <section className="irr-card-alt p-6 text-center flex flex-col items-center gap-3">
                  <div className="crest-icon-primary w-12 h-12">
                    <KeyRound size={22} />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold txt-surface m-0">
                      {query ? "No matching credentials" : "This file is empty"}
                    </h3>
                    <p className="text-xs txt-muted mt-1 mb-0">
                      {query
                        ? "Try another filter."
                        : "Add one or more credentials to this encrypted file."}
                    </p>
                  </div>
                  {!query && (
                    <button
                      type="button"
                      onClick={() => openAddCredentialScreen(selectedFile.id)}
                      className="btn-irr-primary min-h-[44px]"
                    >
                      <Plus size={16} /> Add credential
                    </button>
                  )}
                </section>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {filteredCredentials.map((c, idx) => {
                    const isAlt = idx % 2 === 1;
                    return (
                      <article
                        key={c.id}
                        className={`p-4 flex flex-col gap-2.5 ${
                          isAlt
                            ? "irr-card-alt irr-card-rail-secondary"
                            : "irr-card irr-card-rail-primary"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedCredId(c.id)}
                          className="w-full flex items-center justify-between gap-2 text-left bg-transparent border-0 p-0"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={isAlt ? "crest-icon-secondary" : "crest-icon-primary"}
                            >
                              <KeyRound size={17} />
                            </div>
                            <div className="flex flex-col min-w-0">
                              <h3 className="text-[15px] font-semibold txt-surface m-0 truncate">
                                {c.title}
                              </h3>
                              <span className="txt-mono text-xs txt-muted truncate">
                                {c.loginId || "No login ID"}
                              </span>
                              {c.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {c.tags.slice(0, 3).map(t => (
                                    <span key={t} className="tag-chip">
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {c.description && (
                                <p className="text-xs txt-muted mt-1 mb-0 truncate">
                                  {c.description}
                                </p>
                              )}
                            </div>
                          </div>
                          <ChevronRight size={18} className="txt-muted shrink-0" />
                        </button>

                        <ScratchRevealPassword
                          onReveal={() => decryptCredentialPassword(selectedFile.id, c.id)}
                          onCovered={() => {
                            activeSecret.current = "";
                          }}
                          locked={false}
                          lockVersion={lockVersion}
                          isDark={isDark}
                        />
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ==========================================================
              VIEW 3: CREDENTIAL DETAIL / EDIT
             ========================================================== */}
          {view === "vault" && selectedFile && selectedCred && (
            <>
              <div className="grid grid-cols-12 gap-2 items-stretch">
                <section className="col-span-8 irr-card p-4 flex flex-col justify-between gap-1 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider txt-secondary truncate">
                    {selectedFile.name}
                  </span>
                  <h2 className="section-heading truncate">{selectedCred.title}</h2>
                  <span className="txt-mono text-xs txt-muted">
                    Updated {new Date(selectedCred.updatedAt).toLocaleDateString()}
                  </span>
                </section>
                <div className="col-span-4 bento-primary-alt p-4 flex items-center justify-center">
                  <KeyRound size={26} />
                </div>
              </div>

              {editingCred ? (
                <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-3.5">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold txt-surface">Title *</span>
                    <input
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      placeholder="Credential title"
                      className="irr-input"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold txt-surface">Login ID</span>
                    <input
                      value={loginId}
                      onChange={e => setLoginId(e.target.value)}
                      placeholder="Username or email"
                      className="irr-input irr-input-mono"
                    />
                  </label>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold txt-surface">Password</span>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="Enter a strong password"
                        className="irr-input irr-input-mono flex-1 min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() => setPassword(makePassword())}
                        className="btn-irr-accent"
                      >
                        <Sparkles size={14} /> Generate
                      </button>
                    </div>
                  </div>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold txt-surface">
                      Tags <span className="txt-muted font-normal">(comma separated)</span>
                    </span>
                    <input
                      value={tags}
                      onChange={e => setTags(e.target.value)}
                      placeholder="work, dev"
                      className="irr-input"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold txt-surface">Description</span>
                    <textarea
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      rows={3}
                      placeholder="Optional notes"
                      className="irr-input"
                    />
                  </label>

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      className="btn-irr-secondary flex-1"
                      onClick={() => {
                        setEditingCred(false);
                        resetCredentialFields();
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn-irr-primary flex-1 min-h-[44px]"
                      onClick={() => void saveEditedCredential()}
                    >
                      <ShieldCheck size={16} /> Save changes
                    </button>
                  </div>
                </section>
              ) : (
                <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-3 pb-3.5 border-b divider-line">
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted block mb-1">
                        Login ID
                      </span>
                      <strong className="txt-mono text-sm txt-surface break-all">
                        {selectedCred.loginId || "Not provided"}
                      </strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copy(selectedCred.loginId)}
                      className="btn-irr-secondary min-h-[36px] px-3 py-1.5 text-xs shrink-0"
                    >
                      <Copy size={14} className="txt-primary" /> Copy
                    </button>
                  </div>

                  <div className="pb-3.5 border-b divider-line">
                    <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted block mb-2">
                      Password · Scratch to reveal
                    </span>
                    <ScratchRevealPassword
                      onReveal={() => decryptCredentialPassword(selectedFile.id, selectedCred.id)}
                      onCovered={() => {
                        activeSecret.current = "";
                      }}
                      locked={false}
                      lockVersion={lockVersion}
                      isDark={isDark}
                    />
                  </div>

                  <div className="pb-3.5 border-b divider-line">
                    <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted block mb-1.5">
                      Tags
                    </span>
                    {selectedCred.tags.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedCred.tags.map(t => (
                          <span key={t} className="tag-chip">
                            {t}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs txt-muted">No tags</span>
                    )}
                  </div>

                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted block mb-1">
                      Description
                    </span>
                    <p className="text-sm txt-muted m-0 whitespace-pre-wrap">
                      {selectedCred.description || "No description"}
                    </p>
                  </div>

                  <div className="flex gap-2 pt-3 border-t divider-line">
                    <button
                      type="button"
                      className="btn-irr-secondary flex-1 px-2 text-xs"
                      onClick={() => void startEditCredential(selectedCred)}
                    >
                      <Pencil size={15} className="txt-primary" /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn-irr-secondary flex-1 px-2 text-xs"
                      onClick={() => {
                        void decryptCredentialPassword(selectedFile.id, selectedCred.id)
                          .then(pw => copy(pw))
                          .catch(e =>
                            setNotice(
                              e instanceof Error ? e.message : "Unable to decrypt password."
                            )
                          );
                      }}
                    >
                      <Copy size={15} className="txt-primary" /> Copy
                    </button>
                    <button
                      type="button"
                      className="btn-irr-danger px-3"
                      onClick={() =>
                        void removeCredentialFromFile(selectedFile.id, selectedCred.id)
                      }
                    >
                      <Trash2 size={15} /> Delete
                    </button>
                  </div>
                </section>
              )}
            </>
          )}

          {/* ==========================================================
              VIEW 4: NEW ENCRYPTED FILE
             ========================================================== */}
          {view === "new-file" && (
            <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-4">
              {(hasWebAuthnPin || hasWebAuthnPadding) && (
                <div className="flex gap-2">
                  {hasWebAuthnPin && (
                    <button
                      type="button"
                      disabled={webAuthnBusy}
                      onClick={() => void retrieveWebAuthnSecret("pin", "new-file")}
                      className="btn-irr-accent flex-1"
                    >
                      <Fingerprint size={15} />
                      <span className="truncate">
                        {webAuthnBusyKind === "pin" ? "Verifying..." : "Apply PIN"}
                      </span>
                    </button>
                  )}
                  {hasWebAuthnPadding && (
                    <button
                      type="button"
                      disabled={webAuthnBusy}
                      onClick={() => void retrieveWebAuthnSecret("padding", "new-file")}
                      className="btn-irr-secondary flex-1 px-3 text-xs"
                    >
                      <Fingerprint size={15} className="txt-primary shrink-0" />
                      <span className="truncate">
                        {webAuthnBusyKind === "padding" ? "Verifying..." : "Apply padding"}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">File name *</span>
                  <input
                    value={fileName}
                    onChange={e => setFileName(e.target.value)}
                    placeholder="e.g. Personal Accounts"
                    className="irr-input"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">
                    Four-digit file PIN *{" "}
                    {defaultPin && (
                      <span className="txt-primary font-normal">(Default applied)</span>
                    )}
                  </span>
                  <input
                    type="password"
                    value={formPin}
                    onChange={e => setFormPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="4 digits"
                    className="irr-input irr-input-mono"
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">
                    Password padding *{" "}
                    {defaultPadding && (
                      <span className="txt-primary font-normal">(Default applied)</span>
                    )}
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={formPadding}
                      onChange={e => setFormPadding(e.target.value)}
                      placeholder="At least 20 characters"
                      className="irr-input flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setFormPadding(makePasswordPadding())}
                      className="btn-irr-accent"
                    >
                      <Sparkles size={14} /> Generate
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t divider-line pt-4 flex flex-col gap-3.5">
                <div className="flex items-center gap-2 txt-primary text-sm font-semibold">
                  <KeyRound size={16} />
                  <span>First credential (optional)</span>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">Credential title</span>
                  <input
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="e.g. Email or Banking"
                    className="irr-input"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">Login ID</span>
                  <input
                    value={loginId}
                    onChange={e => setLoginId(e.target.value)}
                    placeholder="Username or email"
                    className="irr-input irr-input-mono"
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">Password</span>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Enter a strong password"
                      className="irr-input irr-input-mono flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setPassword(makePassword())}
                      className="btn-irr-accent"
                    >
                      <Sparkles size={14} /> Generate
                    </button>
                  </div>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">
                    Tags <span className="txt-muted font-normal">(comma separated)</span>
                  </span>
                  <input
                    value={tags}
                    onChange={e => setTags(e.target.value)}
                    placeholder="banking, personal"
                    className="irr-input"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">Description</span>
                  <textarea
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    rows={2}
                    placeholder="Optional notes"
                    className="irr-input"
                  />
                </label>
              </div>

              <aside className="notice-amber p-3 flex items-start gap-2.5">
                <CircleHelp size={16} className="shrink-0 mt-0.5" />
                <p className="text-xs m-0 leading-relaxed">
                  Keep your password padding safe. You need both the PIN and password padding to
                  decrypt this file on any device.
                </p>
              </aside>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  className="btn-irr-secondary flex-1"
                  onClick={() => navigateTo("vault")}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-irr-primary flex-1 min-h-[44px]"
                  onClick={() => void createNewFile()}
                >
                  <ShieldCheck size={16} /> Create file
                </button>
              </div>
            </section>
          )}

          {/* ==========================================================
              VIEW 5: ADD CREDENTIAL
             ========================================================== */}
          {view === "add-cred" && (
            <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-3.5">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold txt-surface">Target file *</span>
                <IrregularSelect
                  ariaLabel="Target file"
                  value={targetFileId}
                  onChange={setTargetFileId}
                  options={files.map(f => ({
                    value: f.id,
                    label: `${f.name} (${f.credentials.length})`
                  }))}
                />
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold txt-surface">Title *</span>
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="e.g. GitHub"
                  className="irr-input"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold txt-surface">Login ID</span>
                <input
                  value={loginId}
                  onChange={e => setLoginId(e.target.value)}
                  placeholder="Username or email"
                  className="irr-input irr-input-mono"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold txt-surface">Password</span>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter a strong password"
                    className="irr-input irr-input-mono flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setPassword(makePassword())}
                    className="btn-irr-accent"
                  >
                    <Sparkles size={14} /> Generate
                  </button>
                </div>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold txt-surface">
                  Tags <span className="txt-muted font-normal">(comma separated)</span>
                </span>
                <input
                  value={tags}
                  onChange={e => setTags(e.target.value)}
                  placeholder="work, dev"
                  className="irr-input"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold txt-surface">Description</span>
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Optional notes"
                  className="irr-input"
                />
              </label>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  className="btn-irr-secondary flex-1"
                  onClick={() => navigateTo("vault")}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-irr-primary flex-1 min-h-[44px]"
                  onClick={() => void saveCredentialToFile()}
                >
                  <ShieldCheck size={16} /> Save to file
                </button>
              </div>
            </section>
          )}

          {/* ==========================================================
              VIEW 6: WEBAUTHN SETTINGS
             ========================================================== */}
          {view === "settings" && settingsVerified && (
            <>
              {/* Asymmetrical 7/5 Bento Status Strip */}
              <div className="grid grid-cols-12 gap-2 items-stretch">
                <div className="col-span-7 bento-primary p-4 flex flex-col justify-between gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider">
                    Hardware Key
                  </span>
                  <span className="text-[15px] font-semibold">WebAuthn PRF</span>
                </div>
                <div className="col-span-5 bento-low-alt p-4 flex flex-col justify-between items-end text-right">
                  <span className="text-[11px] font-semibold uppercase tracking-wider txt-secondary">
                    Reveal
                  </span>
                  <span className="text-[15px] font-semibold txt-surface tabular-nums">
                    10 sec
                  </span>
                </div>
              </div>

              {/* Default Password (PIN) Card */}
              <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-1 min-w-0">
                    <h2 className="text-[15px] font-semibold txt-surface m-0">
                      Default password (PIN)
                    </h2>
                    <p className="text-xs txt-muted m-0 leading-relaxed">
                      Store your default 4-digit PIN encrypted with its own WebAuthn credential.
                    </p>
                  </div>
                  <span
                    className={hasWebAuthnPin ? "badge-status-active" : "badge-status-muted"}
                  >
                    {hasWebAuthnPin ? webAuthnPinModeLabel || "WebAuthn" : "Not set"}
                  </span>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">
                    Default four-digit PIN (password)
                  </span>
                  <input
                    type="password"
                    value={settingsPinDraft}
                    onChange={e =>
                      setSettingsPinDraft(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="4 digits"
                    className="irr-input irr-input-mono"
                  />
                </label>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={webAuthnBusy}
                    onClick={() => void saveWebAuthnSecret("pin")}
                    className="btn-irr-primary w-full min-h-[44px]"
                  >
                    <Fingerprint size={17} />
                    <span>
                      {webAuthnBusyKind === "pin"
                        ? "Verifying WebAuthn..."
                        : "Save PIN with WebAuthn"}
                    </span>
                  </button>

                  {hasWebAuthnPin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={webAuthnBusy}
                        onClick={() => void retrieveWebAuthnSecret("pin", "settings")}
                        className="btn-irr-secondary flex-1 px-2 text-xs"
                      >
                        <Fingerprint size={15} className="txt-primary shrink-0" />
                        <span className="truncate">Retrieve PIN (WebAuthn)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void clearWebAuthnSecret("pin")}
                        className="btn-irr-danger"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Default Password Padding Card */}
              <section className="irr-card-alt irr-card-rail-secondary p-4 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-1 min-w-0">
                    <h2 className="text-[15px] font-semibold txt-surface m-0">
                      Default password padding
                    </h2>
                    <p className="text-xs txt-muted m-0 leading-relaxed">
                      Store your default password padding encrypted with its own WebAuthn
                      credential.
                    </p>
                  </div>
                  <span
                    className={
                      hasWebAuthnPadding ? "badge-status-active" : "badge-status-muted"
                    }
                  >
                    {hasWebAuthnPadding ? webAuthnPaddingModeLabel || "WebAuthn" : "Not set"}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold txt-surface">
                    Default password padding (min 20 chars)
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={settingsPaddingDraft}
                      onChange={e => setSettingsPaddingDraft(e.target.value)}
                      placeholder="Enter or generate password padding"
                      aria-label="Default password padding"
                      className="irr-input flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setSettingsPaddingDraft(makePasswordPadding())}
                      className="btn-irr-accent"
                    >
                      <Sparkles size={14} />
                      <span>Generate</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={webAuthnBusy}
                    onClick={() => void saveWebAuthnSecret("padding")}
                    className="btn-irr-primary w-full min-h-[44px]"
                  >
                    <Fingerprint size={17} />
                    <span>
                      {webAuthnBusyKind === "padding"
                        ? "Verifying WebAuthn..."
                        : "Save padding with WebAuthn"}
                    </span>
                  </button>

                  {hasWebAuthnPadding && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={webAuthnBusy}
                        onClick={() => void retrieveWebAuthnSecret("padding", "settings")}
                        className="btn-irr-secondary flex-1 px-2 text-xs"
                      >
                        <Fingerprint size={15} className="txt-primary shrink-0" />
                        <span className="truncate">Retrieve padding (WebAuthn)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void clearWebAuthnSecret("padding")}
                        className="btn-irr-danger"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Security Notice Card */}
              <aside className="notice-amber p-4 flex items-start gap-2.5">
                <Info size={18} className="shrink-0 mt-0.5" />
                <p className="text-xs m-0 leading-relaxed">
                  Passwords cover again after 10 seconds. Browser apps cannot guarantee physical
                  memory zeroization or prevent OS screenshots.
                </p>
              </aside>
            </>
          )}
        </main>

        {/* In-App Confirmation Modal */}
        {confirmDialog && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: "rgba(15, 23, 42, 0.55)", backdropFilter: "blur(4px)" }}
            onClick={() => settleConfirm(false)}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="casslock-confirm-title"
              aria-describedby="casslock-confirm-desc"
              className="irr-card w-full max-w-[380px] p-5 flex flex-col gap-3"
              onClick={e => e.stopPropagation()}
            >
              <h2
                id="casslock-confirm-title"
                className="text-[16px] font-bold txt-surface m-0"
              >
                {confirmDialog.title}
              </h2>
              <p
                id="casslock-confirm-desc"
                className="text-[13px] txt-muted m-0 leading-relaxed"
              >
                {confirmDialog.message}
              </p>
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => settleConfirm(false)}
                  className="btn-irr-secondary flex-1 min-h-[42px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => settleConfirm(true)}
                  className={`${
                    confirmDialog.danger ? "btn-irr-danger" : "btn-irr-primary"
                  } flex-1 min-h-[42px]`}
                >
                  {confirmDialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Asymmetrical Floating Bottom Navigation Dock */}
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 w-full max-w-[448px] px-4 z-30 pointer-events-none">
          <nav aria-label="Primary navigation" className="pointer-events-auto dock-container">
            <button
              type="button"
              aria-current={view === "vault" ? "page" : undefined}
              onClick={() => {
                lockOpenedFiles();
                navigateTo("vault");
              }}
              className={`dock-item ${view === "vault" ? "dock-item-active" : ""}`}
            >
              <LockKeyhole size={20} />
              <span>Vault</span>
            </button>

            <button
              type="button"
              aria-current={view === "new-file" ? "page" : undefined}
              onClick={openNewFileScreen}
              className={`dock-item ${view === "new-file" ? "dock-item-active" : ""}`}
            >
              <FilePlus2 size={20} />
              <span>New file</span>
            </button>

            <button
              type="button"
              aria-current={view === "settings" ? "page" : undefined}
              disabled={webAuthnBusyKind === "settings"}
              onClick={() => void openSettingsWithWebAuthn()}
              className={`dock-item ${view === "settings" ? "dock-item-active" : ""}`}
            >
              <Fingerprint size={20} />
              <span>{webAuthnBusyKind === "settings" ? "Verifying..." : "Settings"}</span>
            </button>
          </nav>
        </div>
      </div>
    </div>
  );
}
