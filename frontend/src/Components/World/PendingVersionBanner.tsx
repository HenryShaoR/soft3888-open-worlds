import { AlertTriangle, Clock, Eye, CheckCircle2, Trash2, Edit3 } from "lucide-react";
import { Button } from "../UI/Button";

export interface PendingVersionBannerProps {
  worldId: number | string;
  isOwner: boolean;
  isViewingPending?: boolean;
  onReviewDiff: () => void;
  onApprove?: () => void;
  onDiscard?: () => void;
  onTogglePreview?: () => void;
  onEditDraft?: () => void;
  isActionLoading?: boolean;
}

export function PendingVersionBanner({
  isOwner,
  isViewingPending = false,
  onReviewDiff,
  onApprove,
  onDiscard,
  onTogglePreview,
  onEditDraft,
  isActionLoading = false,
}: PendingVersionBannerProps) {
  return (
    <div
      className={`mb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 rounded-2xl border p-4 sm:p-5 backdrop-blur-xl shadow-lg transition-all ${
        isOwner
          ? "border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-[#181528] to-purple-500/10 shadow-[0_8px_32px_rgba(245,158,11,0.12)]"
          : "border-sky-500/40 bg-gradient-to-r from-sky-500/15 via-[#131b2c] to-indigo-500/10 shadow-[0_8px_32px_rgba(14,165,233,0.12)]"
      }`}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
            isOwner
              ? "border-amber-500/40 bg-amber-500/20 text-amber-300"
              : "border-sky-500/40 bg-sky-500/20 text-sky-300"
          }`}
        >
          {isOwner ? <AlertTriangle className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                isOwner
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "bg-sky-500/20 text-sky-300 border border-sky-500/40"
              }`}
            >
              {isOwner ? "Action Required" : "Draft Pending Review"}
            </span>
            <span className="text-xs font-semibold text-white/90">
              Pending Draft
            </span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
            {isOwner ? (
              <>
                There is an unapproved version for this world. Review the diff to decide whether to approve it to the live version.
              </>
            ) : (
              <>
                There is a version pending approval by the owner.
              </>
            )}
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
            {isViewingPending ? "Exit Preview" : "Preview Draft"}
          </Button>
        )}

        {onEditDraft && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onEditDraft}
            disabled={isActionLoading}
            leftIcon={<Edit3 className="h-3.5 w-3.5" />}
            className="text-xs border-indigo-500/40 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30"
          >
            Edit Draft
          </Button>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={onReviewDiff}
          disabled={isActionLoading}
          className={`text-xs ${
            isOwner
              ? "border-amber-500/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
              : "border-sky-500/40 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30"
          }`}
        >
          Review Diff
        </Button>

        {isOwner && onDiscard && (
          <Button
            variant="danger"
            size="sm"
            onClick={onDiscard}
            disabled={isActionLoading}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            className="text-xs"
          >
            Discard
          </Button>
        )}

        {isOwner && onApprove && (
          <Button
            variant="primary"
            size="sm"
            onClick={onApprove}
            disabled={isActionLoading}
            leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
            className="text-xs bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 border-emerald-400/30 shadow-[0_4px_16px_rgba(16,185,129,0.3)]"
          >
            Approve Changes
          </Button>
        )}
      </div>
    </div>
  );
}
