import { Copy, KeyRound, Pencil, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { makePassword } from "../crypto";
import ScratchRevealPassword from "../ScratchRevealPassword";
import type { Credential, VaultFile } from "../types";

interface CredentialDetailViewProps {
  file: VaultFile;
  cred: Credential;
  isViewOnly: boolean;
  editing: boolean;
  title: string;
  loginId: string;
  password: string;
  tags: string;
  description: string;
  onTitleChange: (value: string) => void;
  onLoginIdChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onTagsChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  lockVersion: number;
  isDark: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onCopyPassword: () => void;
  onDelete: () => void;
  onRevealPassword: () => Promise<string>;
  onSecretCovered: () => void;
}

export default function CredentialDetailView({
  file,
  cred,
  isViewOnly,
  editing,
  title,
  loginId,
  password,
  tags,
  description,
  onTitleChange,
  onLoginIdChange,
  onPasswordChange,
  onTagsChange,
  onDescriptionChange,
  lockVersion,
  isDark,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onCopyPassword,
  onDelete,
  onRevealPassword,
  onSecretCovered
}: CredentialDetailViewProps) {
  return (
    <>
      <div className="grid grid-cols-12 gap-2 items-stretch">
        <section className="col-span-8 irr-card p-4 flex flex-col justify-between gap-1 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider txt-secondary truncate">
            {file.name}
          </span>
          <h2 className="section-heading truncate">{cred.title}</h2>
          <span className="txt-mono text-xs txt-muted">
            Updated {new Date(cred.updatedAt).toLocaleDateString()}
          </span>
        </section>
        <div className="col-span-4 bento-primary-alt p-4 flex items-center justify-center">
          <KeyRound size={26} />
        </div>
      </div>

      {editing ? (
        <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-3.5">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold txt-surface">Title *</span>
            <input
              value={title}
              onChange={e => onTitleChange(e.target.value)}
              placeholder="Credential title"
              className="irr-input"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold txt-surface">Login ID</span>
            <input
              value={loginId}
              onChange={e => onLoginIdChange(e.target.value)}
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
                onChange={e => onPasswordChange(e.target.value)}
                placeholder="Enter a strong password"
                className="irr-input irr-input-mono flex-1 min-w-0"
              />
              <button
                type="button"
                onClick={() => onPasswordChange(makePassword())}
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
              onChange={e => onTagsChange(e.target.value)}
              placeholder="work, dev"
              className="irr-input"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold txt-surface">Description</span>
            <textarea
              value={description}
              onChange={e => onDescriptionChange(e.target.value)}
              rows={3}
              placeholder="Optional notes"
              className="irr-input"
            />
          </label>

          <div className="flex gap-2 pt-2">
            <button type="button" className="btn-irr-secondary flex-1" onClick={onCancelEdit}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-irr-primary flex-1 min-h-[44px]"
              onClick={onSaveEdit}
            >
              <ShieldCheck size={16} /> Save changes
            </button>
          </div>
        </section>
      ) : (
        <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-4">
          <div className="pb-3.5 border-b divider-line">
            <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted block mb-1">
              Login ID
            </span>
            <strong className="txt-mono text-sm txt-surface break-all">
              {cred.loginId || "Not provided"}
            </strong>
          </div>

          <div className="pb-3.5 border-b divider-line">
            <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted block mb-2">
              Password · Scratch to reveal
            </span>
            <ScratchRevealPassword
              onReveal={onRevealPassword}
              onCovered={onSecretCovered}
              locked={false}
              lockVersion={lockVersion}
              isDark={isDark}
            />
          </div>

          <div className="pb-3.5 border-b divider-line">
            <span className="text-[11px] font-semibold uppercase tracking-wider txt-muted block mb-1.5">
              Tags
            </span>
            {cred.tags.length ? (
              <div className="flex flex-wrap gap-1.5">
                {cred.tags.map(t => (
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
              {cred.description || "No description"}
            </p>
          </div>

          <div className="flex gap-2 pt-3 border-t divider-line">
            {!isViewOnly && (
              <button
                type="button"
                className="btn-irr-secondary flex-1 px-2 text-xs"
                onClick={onStartEdit}
              >
                <Pencil size={15} className="txt-primary" /> Edit
              </button>
            )}
            <button
              type="button"
              className="btn-irr-secondary flex-1 px-2 text-xs"
              onClick={onCopyPassword}
            >
              <Copy size={15} className="txt-primary" /> Copy
            </button>
            {!isViewOnly && (
              <button type="button" className="btn-irr-danger px-3" onClick={onDelete}>
                <Trash2 size={15} /> Delete
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
