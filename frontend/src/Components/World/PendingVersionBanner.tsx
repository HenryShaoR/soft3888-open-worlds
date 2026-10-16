import { AlertTriangle, Eye, GitCompare } from "lucide-react";
import { Button } from "../UI/Button";

export interface PendingVersionBannerProps {
  worldId: number | string;
  isOwner?: boolean;
  onViewDiff: () => void;
  onTogglePreview?: () => void;
  isActionLoading?: boolean;
}

export function PendingVersionBanner({
  onViewDiff,
  onTogglePreview,
  isActionLoading = false,
}: PendingVersionBannerProps) {
  return (
    <div className="mb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-[#181528] to-purple-500/10 p-4 sm:p-5 backdrop-blur-xl shadow-[0_8px_32px_rgba(245,158,11,0.12)] transition-all">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/20 text-amber-300">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40">
              Pending Draft
            </span>
            <span className="text-xs font-semibold text-white/90">
              Awaiting Approval
            </span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
            There is an unapproved draft for this realm. Review the diff or preview the draft before it can be applied to the live version.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-end pt-2 md:pt-0 border-t border-white/5 md:border-t-0">
        {onTogglePreview && (
          <Button
            variant="outline"
            size="sm"
            onClick={onTogglePreview}
            disabled={isActionLoading}
            leftIcon={<Eye className="h-3.5 w-3.5 text-neutral-300" />}
            className="text-xs"
          >
            Preview Draft
          </Button>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={onViewDiff}
          disabled={isActionLoading}
          leftIcon={<GitCompare className="h-3.5 w-3.5" />}
          className="text-xs border-amber-500/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
        >
          View Diff
        </Button>
      </div>
    </div>
  );
}
