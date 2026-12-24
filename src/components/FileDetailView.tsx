import {
  ChevronRight,
  Download,
  Eye,
  KeyRound,
  LockOpen,
  Plus,
  Search,
  Trash2,
  X
} from "lucide-react";
import ScratchRevealPassword from "../ScratchRevealPassword";
import { fileSlug } from "../lib/vaultUtils";
import type { Credential, VaultFile } from "../types";

interface FileDetailViewProps {
  file: VaultFile;
  isViewOnly: boolean;
  filteredCredentials: Credential[];
  query: string;
  onQueryChange: (value: string) => void;
  lockVersion: number;
  isDark: boolean;
  onCloseViewOnly: () => void;
  onAddCredential: () => void;
  onExport: () => void;
  onDeleteFile: () => void;
  onSelectCredential: (credId: string) => void;
  onRevealPassword: (credId: string) => Promise<string>;
  onSecretCovered: () => void;
}

export default function FileDetailView({
  file,
  isViewOnly,
  filteredCredentials,
  query,
  onQueryChange,
  lockVersion,
  isDark,
  onCloseViewOnly,
  onAddCredential,
  onExport,
  onDeleteFile,
  onSelectCredential,
  onRevealPassword,
  onSecretCovered
}: FileDetailViewProps) {
  return (
    <>
      {/* Asymmetrical 8/4 Bento File Summary */}
      <div className="grid grid-cols-12 gap-2 items-stretch">
        <section className="col-span-8 irr-card p-4 flex flex-col justify-between gap-1 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider txt-secondary">
            Encrypted File
          </span>
          <h2 className="section-heading truncate">{file.name}</h2>
          <span className="txt-mono text-xs txt-muted truncate">
            {fileSlug(file.name)}.json
          </span>
        </section>

        <section className="col-span-4 bento-primary-alt p-4 flex flex-col justify-between items-end text-right">
          <LockOpen size={18} />
          <div className="flex flex-col items-end">
            <span className="text-xl font-bold tabular-nums leading-tight">
              {file.credentials.length}
            </span>
            <span className="text-[11px] font-semibold">
              {file.credentials.length === 1 ? "entry" : "entries"}
            </span>
          </div>
        </section>
      </div>

      {/* Action Row */}
      {isViewOnly ? (
        <div className="flex items-center justify-between gap-2 well-box px-3 py-2">
          <span className="text-xs txt-muted flex items-center gap-1.5 min-w-0">
            <Eye size={14} className="txt-primary shrink-0" />
            <span className="truncate">View only · not stored when closed</span>
          </span>
          <button
            type="button"
            onClick={onCloseViewOnly}
            className="btn-irr-secondary min-h-[36px] px-3 py-1 text-xs shrink-0"
          >
            <X size={14} /> Close
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onAddCredential}
            className="btn-irr-primary flex-1 min-h-[44px]"
          >
            <Plus size={17} />
            <span>Add credential</span>
          </button>

          <button type="button" onClick={onExport} className="btn-irr-secondary">
            <Download size={16} className="txt-primary" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={onDeleteFile}
            aria-label="Delete encrypted file"
            className="btn-irr-danger w-11 h-11 p-0"
          >
            <Trash2 size={17} />
          </button>
        </div>
      )}

      {/* Filter Search Input */}
      <label className="relative flex items-center">
        <span className="sr-only">Filter credentials in this file</span>
        <Search size={17} className="txt-muted absolute left-3 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={e => onQueryChange(e.target.value)}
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
          {!query && !isViewOnly && (
            <button
              type="button"
              onClick={onAddCredential}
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
                  onClick={() => onSelectCredential(c.id)}
                  className="w-full flex items-center justify-between gap-2 text-left bg-transparent border-0 p-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={isAlt ? "crest-icon-secondary" : "crest-icon-primary"}>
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
                  onReveal={() => onRevealPassword(c.id)}
                  onCovered={onSecretCovered}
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
  );
}
