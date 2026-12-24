import { Fingerprint, Info, Sparkles } from "lucide-react";
import { makePasswordPadding } from "../crypto";
import type { WebAuthnSecretKind } from "../types";

interface SettingsViewProps {
  hasWebAuthnPin: boolean;
  hasWebAuthnPadding: boolean;
  webAuthnPinModeLabel: string;
  webAuthnPaddingModeLabel: string;
  settingsPinDraft: string;
  settingsPaddingDraft: string;
  onSettingsPinDraftChange: (value: string) => void;
  onSettingsPaddingDraftChange: (value: string) => void;
  webAuthnBusy: boolean;
  webAuthnBusyKind: WebAuthnSecretKind | "settings" | null;
  onSaveSecret: (kind: WebAuthnSecretKind) => void;
  onRetrieveSecret: (kind: WebAuthnSecretKind) => void;
  onClearSecret: (kind: WebAuthnSecretKind) => void;
}

export default function SettingsView({
  hasWebAuthnPin,
  hasWebAuthnPadding,
  webAuthnPinModeLabel,
  webAuthnPaddingModeLabel,
  settingsPinDraft,
  settingsPaddingDraft,
  onSettingsPinDraftChange,
  onSettingsPaddingDraftChange,
  webAuthnBusy,
  webAuthnBusyKind,
  onSaveSecret,
  onRetrieveSecret,
  onClearSecret
}: SettingsViewProps) {
  return (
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
          <span className="text-[15px] font-semibold txt-surface tabular-nums">10 sec</span>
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
          <span className={hasWebAuthnPin ? "badge-status-active" : "badge-status-muted"}>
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
              onSettingsPinDraftChange(e.target.value.replace(/\D/g, "").slice(0, 4))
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
            onClick={() => onSaveSecret("pin")}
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
                onClick={() => onRetrieveSecret("pin")}
                className="btn-irr-secondary flex-1 px-2 text-xs"
              >
                <Fingerprint size={15} className="txt-primary shrink-0" />
                <span className="truncate">Retrieve PIN (WebAuthn)</span>
              </button>
              <button
                type="button"
                onClick={() => onClearSecret("pin")}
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
              Store your default password padding encrypted with its own WebAuthn credential.
            </p>
          </div>
          <span
            className={hasWebAuthnPadding ? "badge-status-active" : "badge-status-muted"}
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
              onChange={e => onSettingsPaddingDraftChange(e.target.value)}
              placeholder="Enter or generate password padding"
              aria-label="Default password padding"
              className="irr-input flex-1 min-w-0"
            />
            <button
              type="button"
              onClick={() => onSettingsPaddingDraftChange(makePasswordPadding())}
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
            onClick={() => onSaveSecret("padding")}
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
                onClick={() => onRetrieveSecret("padding")}
                className="btn-irr-secondary flex-1 px-2 text-xs"
              >
                <Fingerprint size={15} className="txt-primary shrink-0" />
                <span className="truncate">Retrieve padding (WebAuthn)</span>
              </button>
              <button
                type="button"
                onClick={() => onClearSecret("padding")}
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
  );
}
