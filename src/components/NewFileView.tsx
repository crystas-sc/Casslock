import { CircleHelp, Fingerprint, KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { makePassword, makePasswordPadding } from "../crypto";
import type { WebAuthnSecretKind } from "../types";

interface NewFileViewProps {
  hasWebAuthnPin: boolean;
  hasWebAuthnPadding: boolean;
  webAuthnBusy: boolean;
  webAuthnBusyKind: WebAuthnSecretKind | "settings" | null;
  onRetrieveWebAuthnSecret: (kind: WebAuthnSecretKind) => void;
  fileName: string;
  formPin: string;
  formPadding: string;
  defaultPin: string;
  defaultPadding: string;
  title: string;
  loginId: string;
  password: string;
  tags: string;
  description: string;
  onFileNameChange: (value: string) => void;
  onFormPinChange: (value: string) => void;
  onFormPaddingChange: (value: string) => void;
  onTitleChange: (value: string) => void;
  onLoginIdChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onTagsChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onCancel: () => void;
  onCreate: () => void;
}

export default function NewFileView({
  hasWebAuthnPin,
  hasWebAuthnPadding,
  webAuthnBusy,
  webAuthnBusyKind,
  onRetrieveWebAuthnSecret,
  fileName,
  formPin,
  formPadding,
  defaultPin,
  defaultPadding,
  title,
  loginId,
  password,
  tags,
  description,
  onFileNameChange,
  onFormPinChange,
  onFormPaddingChange,
  onTitleChange,
  onLoginIdChange,
  onPasswordChange,
  onTagsChange,
  onDescriptionChange,
  onCancel,
  onCreate
}: NewFileViewProps) {
  return (
    <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-4">
      {(hasWebAuthnPin || hasWebAuthnPadding) && (
        <div className="flex gap-2">
          {hasWebAuthnPin && (
            <button
              type="button"
              disabled={webAuthnBusy}
              onClick={() => onRetrieveWebAuthnSecret("pin")}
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
              onClick={() => onRetrieveWebAuthnSecret("padding")}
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
            onChange={e => onFileNameChange(e.target.value)}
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
            onChange={e => onFormPinChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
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
              onChange={e => onFormPaddingChange(e.target.value)}
              placeholder="At least 20 characters"
              className="irr-input flex-1 min-w-0"
            />
            <button
              type="button"
              onClick={() => onFormPaddingChange(makePasswordPadding())}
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
            onChange={e => onTitleChange(e.target.value)}
            placeholder="e.g. Email or Banking"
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
            placeholder="banking, personal"
            className="irr-input"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold txt-surface">Description</span>
          <textarea
            value={description}
            onChange={e => onDescriptionChange(e.target.value)}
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
        <button type="button" className="btn-irr-secondary flex-1" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-irr-primary flex-1 min-h-[44px]"
          onClick={onCreate}
        >
          <ShieldCheck size={16} /> Create file
        </button>
      </div>
    </section>
  );
}
