import { useRef } from "react";
import {
  ChevronRight,
  Eye,
  FilePlus2,
  Fingerprint,
  FolderKey,
  LockOpen,
  Search,
  ShieldCheck,
  Upload,
  X
} from "lucide-react";
import IrregularSelect from "./IrregularSelect";
import type { Envelope, StoredFile, VaultFile, WebAuthnSecretKind } from "../types";

export interface ChosenExternalFile {
  name: string;
  envelope: Envelope;
  mode: "view" | "import";
}

interface VaultLandingViewProps {
  localFiles: StoredFile[];
  selectedLocalTarget: string;
  onSelectLocalTarget: (value: string) => void;
  chosenExternalFile: ChosenExternalFile | null;
  onChooseFile: (file: File | undefined, mode: "view" | "import") => Promise<void>;
  onClearExternalFile: () => void;
  pin: string;
  onPinChange: (value: string) => void;
  paddingInput: string;
  onPaddingChange: (value: string) => void;
  openError: string;
  onOpenSubmit: () => Promise<void>;
  webAuthnBusy: boolean;
  webAuthnBusyKind: WebAuthnSecretKind | "settings" | null;
  onRetrieveWebAuthnSecret: (kind: WebAuthnSecretKind) => Promise<void>;
  files: VaultFile[];
  filteredFiles: VaultFile[];
  query: string;
  onQueryChange: (value: string) => void;
  onSelectFile: (fileId: string) => void;
  onOpenNewFile: () => void;
}

export default function VaultLandingView({
  localFiles,
  selectedLocalTarget,
  onSelectLocalTarget,
  chosenExternalFile,
  onChooseFile,
  onClearExternalFile,
  pin,
  onPinChange,
  paddingInput,
  onPaddingChange,
  openError,
  onOpenSubmit,
  webAuthnBusy,
  webAuthnBusyKind,
  onRetrieveWebAuthnSecret,
  files,
  filteredFiles,
  query,
  onQueryChange,
  onSelectFile,
  onOpenNewFile
}: VaultLandingViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadModeRef = useRef<"view" | "import">("import");

  return (
    <>
      {/* Asymmetrical 7/5 Bento Quick Strip */}
      <div className="grid grid-cols-12 gap-2 items-stretch">
        <div className="col-span-7 irr-card p-3.5 flex flex-col justify-between gap-1">
          <div className="flex items-center gap-1.5 txt-primary">
            <ShieldCheck size={15} className="shrink-0" />
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Local-first
            </span>
          </div>
          <p className="text-xs txt-muted m-0 leading-snug">
            Encrypted in IndexedDB on this device.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewFile}
          className="col-span-5 bento-secondary-btn p-3.5 flex flex-col justify-between items-start text-left gap-1.5"
        >
          <FilePlus2 size={18} />
          <span className="text-xs font-semibold tracking-wide">New file</span>
        </button>
      </div>

      <section className="irr-card p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold txt-surface m-0">Open vault</h2>
          <LockOpen size={16} className="txt-primary shrink-0" />
        </div>

        <form
          className="flex flex-col gap-3"
          onSubmit={e => {
            e.preventDefault();
            void onOpenSubmit();
          }}
        >
          {/* File source */}
          <div className="flex flex-col gap-2">
            {localFiles.length > 0 && (
              <IrregularSelect
                ariaLabel="Saved local files"
                searchable
                searchPlaceholder="Search files..."
                value={selectedLocalTarget}
                onChange={onSelectLocalTarget}
                options={[
                  {
                    value: "all",
                    label: `All saved files (${localFiles.length})`
                  },
                  ...localFiles.map((row, idx) => ({
                    value: row.id,
                    label: row.name || `Local file ${idx + 1} (${row.id.slice(0, 8)})`
                  })),
                  ...(chosenExternalFile
                    ? [
                        {
                          value: "external",
                          label: `${chosenExternalFile.mode === "view" ? "View" : "Import"}: ${chosenExternalFile.name}`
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
                void onChooseFile(e.target.files?.[0], pendingUploadModeRef.current);
                e.target.value = "";
              }}
            />

            <div className="border border-dashed divider-line rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-xs txt-muted flex items-center gap-1.5 min-w-0 truncate">
                <Upload size={13} className="txt-primary shrink-0" />
                <span className="truncate">.json file</span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  title="Open without saving to this browser"
                  onClick={() => {
                    pendingUploadModeRef.current = "view";
                    fileInputRef.current?.click();
                  }}
                  className={`${
                    chosenExternalFile?.mode === "view"
                      ? "btn-irr-accent"
                      : "btn-irr-secondary"
                  } min-h-[34px] px-2.5 py-1 text-xs`}
                >
                  <Eye size={13} className="shrink-0" />
                  <span>View</span>
                </button>
                <button
                  type="button"
                  title="Save encrypted file to this browser"
                  onClick={() => {
                    pendingUploadModeRef.current = "import";
                    fileInputRef.current?.click();
                  }}
                  className={`${
                    chosenExternalFile?.mode === "import"
                      ? "btn-irr-accent"
                      : "btn-irr-secondary"
                  } min-h-[34px] px-2.5 py-1 text-xs`}
                >
                  <Upload size={13} className="shrink-0" />
                  <span>Import</span>
                </button>
              </div>
            </div>

            {chosenExternalFile && (
              <div className="well-box px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <span className="text-xs font-semibold txt-surface truncate">
                    {chosenExternalFile.name}
                  </span>
                  <span className="tag-chip shrink-0">
                    {chosenExternalFile.mode === "view" ? "View only" : "Import"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClearExternalFile}
                  title="Clear chosen file"
                  aria-label="Clear chosen file"
                  className="btn-irr-icon w-7 h-7 shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>

          {/* Credentials */}
          <div className="flex flex-col gap-2.5">
            {(chosenExternalFile || localFiles.length > 0) && (
              <div
                className="well-box grid grid-cols-2 gap-1 p-1"
                aria-label="WebAuthn unlock mode"
              >
                <button
                  type="button"
                  disabled={webAuthnBusy}
                  onClick={() => void onRetrieveWebAuthnSecret("pin")}
                  className="webauthn-pill-active min-h-[36px] text-xs"
                >
                  <Fingerprint size={14} className="shrink-0" />
                  <span className="truncate">
                    {webAuthnBusyKind === "pin" ? "Verifying..." : "Use PIN"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={webAuthnBusy}
                  onClick={() => void onRetrieveWebAuthnSecret("padding")}
                  className="webauthn-pill-inactive min-h-[36px] text-xs"
                >
                  <Fingerprint size={14} className="shrink-0" />
                  <span className="truncate">
                    {webAuthnBusyKind === "padding" ? "Verifying..." : "Use Padding"}
                  </span>
                </button>
              </div>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium txt-muted">PIN</span>
              <input
                type="password"
                value={pin}
                onChange={e => onPinChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                maxLength={4}
                placeholder="••••"
                className="irr-input irr-input-mono"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium txt-muted">Password padding</span>
              <input
                type="password"
                value={paddingInput}
                onChange={e => onPaddingChange(e.target.value)}
                placeholder="Enter password padding"
                className="irr-input"
              />
            </label>
          </div>

          {openError && <div className="error-box">{openError}</div>}

          <button type="submit" className="btn-irr-primary w-full min-h-[44px]">
            <LockOpen size={16} />
            <span>Unlock</span>
          </button>
        </form>
      </section>

      {/* Opened files list */}
      {files.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold txt-surface m-0">Opened files</h2>
            <span className="text-xs txt-muted tabular-nums">{files.length}</span>
          </div>

          <label className="relative flex items-center">
            <span className="sr-only">Search opened files or credentials</span>
            <Search size={15} className="txt-muted absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={e => onQueryChange(e.target.value)}
              placeholder="Search files or credentials..."
              className="irr-input pl-9"
            />
          </label>

          <div className="flex flex-col gap-2">
            {filteredFiles.map(f => (
              <button
                type="button"
                key={f.id}
                onClick={() => onSelectFile(f.id)}
                className="w-full text-left flex items-center justify-between gap-3 p-3 irr-card"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="crest-icon-primary">
                    <FolderKey size={16} />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <strong className="text-sm font-semibold txt-surface truncate">
                      {f.name}
                    </strong>
                    <span className="txt-mono text-[11px] txt-muted truncate">
                      {f.credentials.length}{" "}
                      {f.credentials.length === 1 ? "entry" : "entries"} ·{" "}
                      {new Date(f.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                <ChevronRight size={16} className="txt-muted shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
