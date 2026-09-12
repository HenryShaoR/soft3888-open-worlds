import { History, ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "../UI/Button";

export interface HistoricalSnapshotBannerProps {
  versionIdentifier: string | number;
  versionName?: string;
  targetType?: "world" | "character" | "entity" | "realm";
  onReturnToActive: () => void;
  canRevert?: boolean;
  onRevert?: () => void;
}

export function HistoricalSnapshotBanner({
  versionIdentifier,
  versionName,
  targetType = "world",
  onReturnToActive,
  canRevert = false,
  onRevert,
}: HistoricalSnapshotBannerProps) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:p-5 backdrop-blur-md shadow-[0_0_24px_rgba(245,158,11,0.1)]">
      <div className="flex items-center gap-3.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
          <History className="h-5 w-5" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Historical Snapshot
            </span>
            <span className="text-xs font-mono font-semibold text-white">
              ({versionName ? `Version ${versionName}` : `Version #${versionIdentifier}`})
            </span>
          </div>
          <p className="text-xs text-amber-200/80 mt-0.5">
            You are exploring a past revision of this {targetType}. Changes made in subsequent updates are not reflected in this view.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {canRevert && onRevert && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onRevert}
            leftIcon={<RotateCcw className="h-3.5 w-3.5 text-amber-300" />}
            className="border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 hover:border-amber-500/60 cursor-pointer"
          >
            Revert to this Version
          </Button>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={onReturnToActive}
          leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
        >
          Return to Active Version
        </Button>
      </div>
    </div>
  );
}
