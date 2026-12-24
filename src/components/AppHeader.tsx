import { ArrowLeft, Moon, Sun } from "lucide-react";
import BrandCrest from "./BrandCrest";
import type { View } from "../lib/routing";

interface AppHeaderProps {
  view: View;
  screenTitle: string;
  canGoBack: boolean;
  isDark: boolean;
  onBack: () => void;
  onToggleTheme: () => void;
}

export default function AppHeader({
  view,
  screenTitle,
  canGoBack,
  isDark,
  onBack,
  onToggleTheme
}: AppHeaderProps) {
  return (
    <header className="vault-header">
      <div className="flex items-center gap-3 min-w-0">
        {canGoBack ? (
          <button
            type="button"
            onClick={onBack}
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
          onClick={onToggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Light mode" : "Dark mode"}
          className="btn-irr-icon w-9 h-9"
        >
          {isDark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        {canGoBack && <BrandCrest size="sm" />}
      </div>
    </header>
  );
}
