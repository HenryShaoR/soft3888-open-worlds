import { useState } from "react";
import {
  GitBranch,
  CheckCircle2,
  Calendar,
  FileText,
  Copy,
  Check,
  History,
  Tag as TagIcon,
  Layers,
} from "lucide-react";
import { Badge } from "../UI/Badge";
import { Button } from "../UI/Button";
import { MarkdownPreview } from "../Markdown/MarkdownPreview";
import { useToast } from "../../Context";
import { entityTypeLabel, entityTypeBadgeVariant } from "./entityConstants";

export interface VersionItem {
  version: number;
  version_number?: number;
  version_name: string;
  notes?: string | null;
  edited_at: string;
  edited_by?: number | null;
  edited_by_username?: string | null;
  // Snapshot fields (optional)
  snapshot_name?: string | null;
  snapshot_description?: string | null;
  snapshot_tags?: string[] | null;
  snapshot_entity_type?: string | null;
  snapshot_genre?: string | null;
  image_hash?: string | null;
  image_url?: string | null;
  is_active?: boolean;
}

export interface VersionHistoryTimelineProps {
  versions: VersionItem[];
  totalWorldVersions?: number;
  activeVersion?: string | number | null;
  onSelectVersion?: (version: VersionItem) => void;
  targetType?: "world" | "character" | "entity";
  isLoading?: boolean;
  emptyMessage?: string;
}

export function VersionHistoryTimeline({
  versions,
  activeVersion,
  onSelectVersion,
  targetType = "world",
  isLoading = false,
  emptyMessage,
}: VersionHistoryTimelineProps) {
  const { showToast } = useToast();
  const [copiedVersion, setCopiedVersion] = useState<string | number | null>(null);

  const handleCopyLink = (ver: VersionItem) => {
    const url = new URL(window.location.href);
    url.searchParams.set("version", String(ver.version));
    navigator.clipboard.writeText(url.toString());
    setCopiedVersion(ver.version);
    showToast(`Link to version ${ver.version_name} copied!`, "success");
    setTimeout(() => setCopiedVersion(null), 2500);
  };

  if (isLoading) {
    return (
      <div className="space-y-4 py-4">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6 space-y-3"
          >
            <div className="h-4 w-48 rounded bg-white/10" />
            <div className="h-3 w-full rounded bg-white/5" />
            <div className="h-3 w-3/4 rounded bg-white/5" />
          </div>
        ))}
      </div>
    );
  }

  if (versions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] py-16 text-center">
        <GitBranch className="h-10 w-10 text-[#7d8294] mb-3" />
        <h3 className="text-base font-bold text-white">No Version History</h3>
        <p className="text-xs text-[#8c909f] mt-1 max-w-sm">
          {emptyMessage ||
            `This ${targetType} has no recorded version modifications yet.`}
        </p>
      </div>
    );
  }

  return (
    <div className="relative pl-6 sm:pl-8 border-l-2 border-[#8d74ff]/25 space-y-8 my-6">
      {versions.map((ver, index) => {
        const isLatest = index === 0;
        const versionNumber = ver.version_number ?? ver.version;
        const isCurrentlyViewed = activeVersion
          ? String(ver.version) === String(activeVersion) ||
          ver.version_name === activeVersion
          : isLatest;

        const isCopied = copiedVersion === ver.version;

        return (
          <div key={ver.version} className="relative group">
            {/* Timeline Node Icon */}
            <div
              className={`absolute -left-[31px] sm:-left-[39px] top-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold transition-all ${isCurrentlyViewed
                ? "border-[#8d74ff] bg-[#8d74ff] text-white shadow-[0_0_16px_rgba(141,116,255,0.7)]"
                : isLatest
                  ? "border-[#54d8e4] bg-[#090c13] text-[#54d8e4]"
                  : "border-white/20 bg-[#090c13] text-[#8e92a4]"
                }`}
            >
              {isCurrentlyViewed ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <GitBranch className="h-3.5 w-3.5" />
              )}
            </div>

            {/* Version Card Container */}
            <div
              className={`rounded-2xl border p-5 sm:p-6 transition-all duration-300 backdrop-blur-xl ${isCurrentlyViewed
                ? "border-[#8d74ff]/50 bg-gradient-to-br from-[#8d74ff]/10 via-[#0d111a] to-[#090c13] shadow-[0_8px_30px_rgba(141,116,255,0.15)] ring-1 ring-[#8d74ff]/30"
                : "border-white/[0.08] bg-[#0d111a]/80 hover:border-white/[0.16] hover:bg-[#0d111a]"
                }`}
            >
              {/* Top Bar: Badges, Version Tag, Date & Author */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5 mb-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-extrabold text-white tracking-tight flex items-center gap-1.5">
                    <span>{ver.version_name}</span>
                    <span className="text-xs font-mono font-normal text-[#8c90a2]">
                      (Version #{versionNumber})
                    </span>
                  </span>

                  {isLatest && (
                    <Badge variant="purple" size="sm">
                      Latest
                    </Badge>
                  )}

                  {isCurrentlyViewed && (
                    <Badge variant="cyan" size="sm">
                      Currently Viewing
                    </Badge>
                  )}

                  {versionNumber === 1 && (
                    <Badge variant="emerald" size="sm">
                      Initial Creation
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs text-[#8c90a2]">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[#8d74ff]" />
                    <span>
                      {new Date(ver.edited_at).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  {ver.edited_by_username && (
                    <div className="flex items-center gap-1">
                      <span className="text-[#686c7d]">by</span>
                      <span className="font-semibold text-white">
                        @{ver.edited_by_username}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Entity Snapshot Summary (if entity version item) */}
              {ver.snapshot_name && (
                <div className="mb-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="h-3.5 w-3.5 text-[#8d74ff]" />
                      <span className="font-bold text-white">
                        {ver.snapshot_name}
                      </span>
                    </div>
                    {ver.snapshot_entity_type && (
                      <Badge
                        variant={entityTypeBadgeVariant(ver.snapshot_entity_type)}
                        size="sm"
                      >
                        {entityTypeLabel(ver.snapshot_entity_type)}
                      </Badge>
                    )}
                  </div>
                  {ver.snapshot_tags && ver.snapshot_tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#9c99b2]">
                      <TagIcon className="h-3 w-3 text-[#797d91]" />
                      {ver.snapshot_tags.map((tag, tIdx) => (
                        <span
                          key={tIdx}
                          className="rounded bg-white/[0.05] px-1.5 py-0.5"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Changelog Notes */}
              <div className="space-y-1.5 mb-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#aaa7b8] flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-[#8d74ff]" />
                  <span>Version Changelog</span>
                </span>
                <div className="rounded-xl border border-white/[0.06] bg-[#080a0f] p-3.5 text-xs text-[#c8c5d8] leading-relaxed max-h-48 overflow-y-auto">
                  {ver.notes ? (
                    <MarkdownPreview content={ver.notes} />
                  ) : (
                    <em className="text-[#6e7284]">
                      No changelog provided for this version.
                    </em>
                  )}
                </div>
              </div>

              {/* Actions Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => handleCopyLink(ver)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8c90a2] hover:text-white transition cursor-pointer"
                >
                  {isCopied ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{isCopied ? "Copied!" : "Copy Link"}</span>
                </button>

                <div className="flex items-center gap-2">
                  {!isCurrentlyViewed && onSelectVersion && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onSelectVersion(ver)}
                      leftIcon={<History className="h-3.5 w-3.5" />}
                    >
                      Checkout this Version
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default VersionHistoryTimeline;
