import { ShieldCheck, Sparkles } from "lucide-react";
import { makePassword } from "../crypto";
import IrregularSelect from "./IrregularSelect";
import type { VaultFile } from "../types";

interface AddCredentialViewProps {
  files: VaultFile[];
  targetFileId: string;
  onTargetFileIdChange: (value: string) => void;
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
  onCancel: () => void;
  onSave: () => void;
}

export default function AddCredentialView({
  files,
  targetFileId,
  onTargetFileIdChange,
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
  onCancel,
  onSave
}: AddCredentialViewProps) {
  return (
    <section className="irr-card irr-card-rail-primary p-4 flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold txt-surface">Target file *</span>
        <IrregularSelect
          ariaLabel="Target file"
          value={targetFileId}
          onChange={onTargetFileIdChange}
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
          onChange={e => onTitleChange(e.target.value)}
          placeholder="e.g. GitHub"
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
        <button type="button" className="btn-irr-secondary flex-1" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-irr-primary flex-1 min-h-[44px]"
          onClick={onSave}
        >
          <ShieldCheck size={16} /> Save to file
        </button>
      </div>
    </section>
  );
}
