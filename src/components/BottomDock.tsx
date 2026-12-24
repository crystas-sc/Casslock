import { FilePlus2, Fingerprint, LockKeyhole } from "lucide-react";
import type { View } from "../lib/routing";
import type { WebAuthnSecretKind } from "../types";

interface BottomDockProps {
  view: View;
  webAuthnBusyKind: WebAuthnSecretKind | "settings" | null;
  onGoVault: () => void;
  onGoNewFile: () => void;
  onGoSettings: () => void;
}

export default function BottomDock({
  view,
  webAuthnBusyKind,
  onGoVault,
  onGoNewFile,
  onGoSettings
}: BottomDockProps) {
  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 w-full max-w-[448px] px-4 z-30 pointer-events-none">
      <nav aria-label="Primary navigation" className="pointer-events-auto dock-container">
        <button
          type="button"
          aria-current={view === "vault" ? "page" : undefined}
          onClick={onGoVault}
          className={`dock-item ${view === "vault" ? "dock-item-active" : ""}`}
        >
          <LockKeyhole size={20} />
          <span>Vault</span>
        </button>

        <button
          type="button"
          aria-current={view === "new-file" ? "page" : undefined}
          onClick={onGoNewFile}
          className={`dock-item ${view === "new-file" ? "dock-item-active" : ""}`}
        >
          <FilePlus2 size={20} />
          <span>New file</span>
        </button>

        <button
          type="button"
          aria-current={view === "settings" ? "page" : undefined}
          disabled={webAuthnBusyKind === "settings"}
          onClick={onGoSettings}
          className={`dock-item ${view === "settings" ? "dock-item-active" : ""}`}
        >
          <Fingerprint size={20} />
          <span>{webAuthnBusyKind === "settings" ? "Verifying..." : "Settings"}</span>
        </button>
      </nav>
    </div>
  );
}
