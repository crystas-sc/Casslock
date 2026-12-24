import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
};

interface IrregularSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
}

export default function IrregularSelect({
  value,
  options,
  onChange,
  ariaLabel,
  searchable = false,
  searchPlaceholder = "Search..."
}: IrregularSelectProps) {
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
