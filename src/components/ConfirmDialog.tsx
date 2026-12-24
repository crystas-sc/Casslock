export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}

interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  onSettle: (confirmed: boolean) => void;
}

export default function ConfirmDialog({ dialog, onSettle }: ConfirmDialogProps) {
  if (!dialog) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(15, 23, 42, 0.55)", backdropFilter: "blur(4px)" }}
      onClick={() => onSettle(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="casslock-confirm-title"
        aria-describedby="casslock-confirm-desc"
        className="irr-card w-full max-w-[380px] p-5 flex flex-col gap-3"
        onClick={e => e.stopPropagation()}
      >
        <h2
          id="casslock-confirm-title"
          className="text-[16px] font-bold txt-surface m-0"
        >
          {dialog.title}
        </h2>
        <p
          id="casslock-confirm-desc"
          className="text-[13px] txt-muted m-0 leading-relaxed"
        >
          {dialog.message}
        </p>
        <div className="flex gap-2 mt-2">
          <button
            type="button"
            onClick={() => onSettle(false)}
            className="btn-irr-secondary flex-1 min-h-[42px]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSettle(true)}
            className={`${
              dialog.danger ? "btn-irr-danger" : "btn-irr-primary"
            } flex-1 min-h-[42px]`}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
