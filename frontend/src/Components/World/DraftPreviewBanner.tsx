import { Eye, ArrowLeft } from "lucide-react";
import { Button } from "../UI/Button";

export interface DraftPreviewBannerProps {
  onExitPreview: () => void;
}

export function DraftPreviewBanner({ onExitPreview }: DraftPreviewBannerProps) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-500/30 bg-purple-500/10 p-4 sm:p-5 backdrop-blur-md shadow-[0_0_24px_rgba(168,85,247,0.12)]">
      <div className="flex items-center gap-3.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/20 text-purple-300 border border-purple-500/30 shrink-0">
          <Eye className="h-5 w-5" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-400">
              Draft Preview
            </span>
          </div>
          <p className="text-xs text-purple-200/80 mt-0.5">
            You are currently previewing the unapproved draft.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <Button
          variant="secondary"
          size="sm"
          onClick={onExitPreview}
          leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
          className="border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25 hover:border-purple-500/60 cursor-pointer text-xs"
        >
          Exit Preview
        </Button>
      </div>
    </div>
  );
}
