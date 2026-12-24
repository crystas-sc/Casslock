import { useRef } from "react";
import {
  ChevronRight,
  Eye,
  FileKey2,
  FilePlus2,
  Fingerprint,
  FolderKey,
  KeyRound,
  LockOpen,
  Plus,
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
          onClick={onOpenNewFile}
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
            void onOpenSubmit();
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
                onChange={onSelectLocalTarget}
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
                void onChooseFile(e.target.files?.[0], pendingUploadModeRef.current);
                e.target.value = "";
              }}
            />

            <div className="border border-dashed divider-line rounded-xl p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted flex items-center gap-1.5">
                  <Upload size={13} className="txt-primary shrink-0" />
                  Upload .json file
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    pendingUploadModeRef.current = "view";
                    fileInputRef.current?.click();
                  }}
                  className={`${
                    chosenExternalFile?.mode === "view"
                      ? "btn-irr-accent"
                      : "btn-irr-secondary"
                  } min-w-0 h-auto py-2.5 px-2 flex-col gap-0.5 text-center`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <Eye size={14} className="shrink-0" />
                    <span>View file</span>
                  </span>
                  <span className="text-[10px] opacity-75 font-normal">
                    Not saved locally
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pendingUploadModeRef.current = "import";
                    fileInputRef.current?.click();
                  }}
                  className={`${
                    chosenExternalFile?.mode === "import"
                      ? "btn-irr-accent"
                      : "btn-irr-secondary"
                  } min-w-0 h-auto py-2.5 px-2 flex-col gap-0.5 text-center`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <Upload size={14} className="shrink-0" />
                    <span>Import file</span>
                  </span>
                  <span className="text-[10px] opacity-75 font-normal">
                    Save in browser
                  </span>
                </button>
              </div>
            </div>

            {chosenExternalFile && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-semibold txt-surface block truncate">
                    {chosenExternalFile.name}
                  </span>
                  <span className="text-[11px] txt-muted block">
                    {chosenExternalFile.mode === "view"
                      ? "View only — not stored after closing"
                      : "Import — will be saved in this browser"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClearExternalFile}
                  title="Clear chosen file"
                  aria-label="Clear chosen file"
                  className="btn-irr-icon w-9 h-9 shrink-0"
                >
                  <X size={15} />
                </button>
              </div>
            )}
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
                onClick={() => void onRetrieveWebAuthnSecret("pin")}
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
                onClick={() => void onRetrieveWebAuthnSecret("padding")}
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
                onChange={e => onPinChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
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
                onChange={e => onPaddingChange(e.target.value)}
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
              onClick={onOpenNewFile}
              className="btn-irr-primary min-h-[38px] px-3 py-2 text-xs"
            >
              <Plus size={15} /> New file
            </button>
          </div>

          <label className="relative flex items-center">
            <span className="sr-only">Search opened files or credentials</span>
            <Search size={16} className="txt-muted absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={e => onQueryChange(e.target.value)}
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
                  onClick={() => onSelectFile(f.id)}
                  className={`w-full text-left flex items-center justify-between gap-3 p-3.5 ${
                    isAlt
                      ? "irr-card-alt irr-card-rail-secondary"
                      : "irr-card irr-card-rail-primary"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={isAlt ? "crest-icon-secondary" : "crest-icon-primary"}>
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
  );
}
