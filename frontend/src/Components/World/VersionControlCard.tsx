import { useState } from "react";
import { GitBranch, ChevronDown, AlertCircle } from "lucide-react";
import { Badge } from "../UI/Badge";
import { FormField } from "../Form/FormField";
import { RichMarkdownEditor } from "../Markdown/RichMarkdownEditor";

export interface VersionControlCardProps {
  currentVersionName?: string;
  newVersionName: string;
  onVersionNameChange: (value: string) => void;
  versionNotes: string;
  onVersionNotesChange: (value: string) => void;
  hasContentChanges: boolean;
  error?: string;
  contentTypeName?: string; // e.g. "world", "character", "entity", "entry"
  defaultOpen?: boolean;
}

export function VersionControlCard({
  currentVersionName = "v1.0",
  newVersionName,
  onVersionNameChange,
  versionNotes,
  onVersionNotesChange,
  hasContentChanges,
  error,
  contentTypeName = "content",
  defaultOpen = true,
}: VersionControlCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const isVersionNameChanged =
    Boolean(newVersionName.trim()) && newVersionName.trim() !== currentVersionName;

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#111520]/90 p-5 shadow-lg backdrop-blur-xl transition-all duration-200 space-y-4">
      {/* Header Bar */}
      <div
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center justify-between border-b border-white/[0.08] pb-3 cursor-pointer select-none group"
        title={isOpen ? "Click to collapse" : "Click to expand"}
      >
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-[#8d74ff]" />
          <h3 className="text-sm font-bold text-white group-hover:text-[#c7abff] transition-colors">
            Version Control
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[#787c8d]">Current:</span>
            <Badge variant="purple" size="sm">
              {currentVersionName}
            </Badge>
            {isVersionNameChanged && (
              <span className="text-[10px] text-emerald-400 font-bold">
                → {newVersionName.trim()}
              </span>
            )}
          </div>
          <div className="rounded-lg p-1 text-[#8b90a0] hover:bg-white/[0.06] hover:text-white transition-colors">
            <ChevronDown
              className={`h-4 w-4 text-[#8d74ff] transition-transform duration-200 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </div>
        </div>
      </div>

      {isOpen ? (
        <>
          {!hasContentChanges && (
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-xs text-[#8e93a4] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#8d74ff] shrink-0" />
              <span>Modify {contentTypeName} lore or details to unlock checkpoint versioning.</span>
            </div>
          )}

          <FormField
            id="newVersionName"
            label="New Version Name (Optional)"
            error={error}
            description={
              hasContentChanges
                ? "Leave empty to append changes to the current active version."
                : `Disabled: no changes made to ${contentTypeName}.`
            }
          >
            <input
              id="newVersionName"
              type="text"
              value={newVersionName}
              onChange={(e) => onVersionNameChange(e.target.value)}
              disabled={!hasContentChanges}
              placeholder={
                hasContentChanges
                  ? "e.g. v1.5.2 or beta-13.2.7"
                  : `Make changes to ${contentTypeName} to enable`
              }
              className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-[#efedf4] placeholder-[#6e727e] outline-none transition duration-200 hover:bg-white/[0.06] focus:border-[#8d74ff]/60 focus:bg-white/[0.08] focus:ring-2 focus:ring-[#8d74ff]/20 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white/[0.04]"
            />
          </FormField>

          <FormField
            id="versionNotes"
            label={
              isVersionNameChanged
                ? `New Changelog for ${newVersionName.trim()}`
                : `Changelog for ${currentVersionName}`
            }
            description={
              hasContentChanges
                ? isVersionNameChanged
                  ? "Write release notes for this new version checkpoint."
                  : "Update the changelog notes for this active version."
                : `Disabled: no changes made to ${contentTypeName}.`
            }
          >
            <div
              className={
                !hasContentChanges
                  ? "opacity-40 pointer-events-none cursor-not-allowed select-none transition-opacity duration-200"
                  : ""
              }
            >
              <RichMarkdownEditor
                value={versionNotes}
                onChange={(newMd) => onVersionNotesChange(newMd)}
                disabled={!hasContentChanges}
                showTemplates={false}
                placeholder="List key updates, lore additions, or balance changes..."
                minHeight="120px"
              />
            </div>
          </FormField>
        </>
      ) : (
        <div className="pt-1 text-xs text-[#808494] flex items-center justify-between">
          <span>
            {!hasContentChanges
              ? "No changes made yet"
              : isVersionNameChanged
              ? `Will checkpoint as "${newVersionName.trim()}"`
              : `Updating in-place (${currentVersionName})`}
          </span>
        </div>
      )}
    </div>
  );
}

export default VersionControlCard;
