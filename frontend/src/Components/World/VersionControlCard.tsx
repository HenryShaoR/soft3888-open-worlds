import { useState } from "react";
import { GitBranch, ChevronDown, AlertCircle, Sparkles, RefreshCw, Clock } from "lucide-react";
import { Badge } from "../UI/Badge";
import { FormField } from "../Form/FormField";
import { MarkdownEditor } from "../Markdown/MarkdownEditor.tsx";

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
  isUpdateCurrentMode?: boolean;
  onIsUpdateCurrentModeChange?: (isUpdateCurrent: boolean) => void;
  showUpdateCurrentOption?: boolean;
  isCreateMode?: boolean;
  isCollaborator?: boolean;
  hasPendingDraft?: boolean;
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
  isUpdateCurrentMode = false,
  onIsUpdateCurrentModeChange,
  showUpdateCurrentOption = true,
  isCreateMode = false,
  isCollaborator = false,
  hasPendingDraft = false,
}: VersionControlCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [prevError, setPrevError] = useState<string | undefined>(error);

  if (error !== prevError) {
    setPrevError(error);
    if (error) {
      setIsOpen(true);
    }
  }

  const updateOptionTitle = isCreateMode ? "Append to Current" : "Update Current";

  const isCurrentVersionName =
    Boolean(currentVersionName) &&
    showUpdateCurrentOption &&
    !isUpdateCurrentMode &&
    Boolean(newVersionName.trim()) &&
    newVersionName.trim().toLowerCase() === currentVersionName.trim().toLowerCase();

  const activeError =
    error ||
    (isCurrentVersionName
      ? `'${currentVersionName}' is already the current version. Please choose a new version name or switch to '${updateOptionTitle}'.`
      : undefined);

  const isVersionNameChanged =
    Boolean(newVersionName.trim()) &&
    !isCurrentVersionName &&
    !isUpdateCurrentMode;

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-surface-card/90 p-5 shadow-lg backdrop-blur-xl transition-all duration-200 space-y-4">
      {/* Header Bar */}
      <div
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center justify-between border-b border-white/[0.08] pb-3 cursor-pointer select-none group"
        title={isOpen ? "Click to collapse" : "Click to expand"}
      >
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-brand-primary" />
          <h3 className="text-sm font-bold text-white group-hover:text-brand-300 transition-colors">
            Version Control
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {hasPendingDraft ? (
            <Badge variant="amber" size="sm">
              Pending Draft
            </Badge>
          ) : isCollaborator ? (
            <Badge variant="amber" size="sm">
              Collaborator Draft
            </Badge>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-text-muted">Current:</span>
              <Badge variant="purple" size="sm">
                {currentVersionName}
              </Badge>
              {isUpdateCurrentMode ? (
                <span className="text-2xs text-amber-400 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded">
                  In-place
                </span>
              ) : isVersionNameChanged ? (
                <span className="text-2xs text-emerald-400 font-bold">
                  → {newVersionName.trim()}
                </span>
              ) : null}
            </div>
          )}
          <div className="rounded-lg p-1 text-text-muted hover:bg-white/[0.06] hover:text-white transition-colors">
            <ChevronDown
              className={`h-4 w-4 text-brand-primary transition-transform duration-200 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </div>
        </div>
      </div>

      {isOpen ? (
        <>
          {!hasContentChanges && (
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-xs text-text-muted flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-brand-primary shrink-0" />
              <span>No {contentTypeName} changes yet. {hasPendingDraft || isCollaborator ? "You can still update draft notes." : "You can still update notes or create a release."}</span>
            </div>
          )}

          {hasPendingDraft ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <Clock className="h-4 w-4" />
                <span>Updating Current Pending Draft</span>
              </div>
              <p className="text-neutral-300 leading-relaxed text-xs">
                A pending draft exists for this realm. Any modifications will update the pending draft directly without creating a new checkpoint version. The official release version name will be designated upon review and approval.
              </p>
            </div>
          ) : isCollaborator ? (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-sky-300 font-bold">
                <Clock className="h-4 w-4" />
                <span>Collaborator Mode: Push for Approval</span>
              </div>
              <p className="text-neutral-300 leading-relaxed text-xs">
                Your first save creates a shared draft if none exists. Owners and collaborators can edit it; the owner approves the entire draft to publish it.
              </p>
            </div>
          ) : null}

          {/* Strategy Selector (New Version vs Update Current) */}
          {!isCollaborator && !hasPendingDraft && showUpdateCurrentOption && onIsUpdateCurrentModeChange && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                Version Strategy
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => onIsUpdateCurrentModeChange(false)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all duration-200 ${
                    !isUpdateCurrentMode
                      ? "bg-brand-primary text-white shadow-md shadow-brand-glow/30 font-bold"
                      : "text-text-muted hover:text-white hover:bg-white/[0.05]"
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>New Version</span>
                  <span className={`text-2xs px-1 py-0.5 rounded font-bold uppercase tracking-wider ${
                    !isUpdateCurrentMode ? "bg-white/20 text-white" : "bg-white/[0.08] text-text-muted"
                  }`}>
                    Default
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onIsUpdateCurrentModeChange(true);
                    onVersionNameChange("");
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all duration-200 ${
                    isUpdateCurrentMode
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-md font-bold"
                      : "text-text-muted hover:text-white hover:bg-white/[0.05]"
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  <span>{updateOptionTitle}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode-Specific Content */}
          {!isCollaborator && !hasPendingDraft && (isUpdateCurrentMode ? (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-xs text-amber-200/90 flex items-start gap-2.5">
              <RefreshCw className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-semibold text-amber-300">
                  {isCreateMode ? `Appending to ${currentVersionName}` : `Updating ${currentVersionName} In-Place`}
                </p>
                <p className="text-xs text-amber-200/70">
                  Changes will be saved directly into active version <strong>{currentVersionName}</strong> without creating a new checkpoint.
                </p>
              </div>
            </div>
          ) : (
            <FormField
              id="newVersionName"
              label={showUpdateCurrentOption ? "New Version Name" : "Initial Version Name"}
              error={activeError}
              description="Specify a version name to create a new release."
            >
              <input
                id="newVersionName"
                type="text"
                value={newVersionName}
                onChange={(e) => onVersionNameChange(e.target.value)}
                placeholder="e.g. v1.5.2 or Season-2"
                className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-white placeholder-text-subtle outline-none transition duration-200 hover:bg-white/[0.06] focus:border-brand-primary/60 focus:bg-white/[0.08] focus:ring-2 focus:ring-brand-primary/20 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white/[0.04]"
              />
            </FormField>
          ))}

          <FormField
            id="versionNotes"
            label={
              hasPendingDraft || isCollaborator
                ? "Submission Notes for Owner Review"
                : isUpdateCurrentMode
                ? `Changelog for ${currentVersionName}`
                : isVersionNameChanged
                ? `New Changelog for ${newVersionName.trim()}`
                : `Changelog for New Version`
            }
            description={
              hasPendingDraft || isCollaborator
                ? "Explain the purpose of your edits for the owner to review before approving."
                : isUpdateCurrentMode
                  ? `Update the changelog notes for current active version ${currentVersionName}.`
                  : "Write release notes or a summary for this new version."
            }
          >
            <div>
              <MarkdownEditor
                value={versionNotes}
                onChange={(newMd) => onVersionNotesChange(newMd)}
                placeholder={isCollaborator ? "Describe your edits for the owner to review..." : "List key updates, lore additions, or balance changes..."}
                minHeight="120px"
              />
            </div>
          </FormField>
        </>
      ) : (
        <div className="pt-1 text-xs text-text-muted flex items-center justify-between">
          <span>
            {hasPendingDraft || isCollaborator
              ? "Will save to draft for owner approval"
              : !hasContentChanges
              ? "No changes made yet"
              : isUpdateCurrentMode
              ? `Updating in-place (${currentVersionName})`
              : isCurrentVersionName
              ? `Version matches current (${currentVersionName})`
              : isVersionNameChanged
              ? `Will checkpoint as "${newVersionName.trim()}"`
              : "New version name required on save"}
          </span>
        </div>
      )}
    </div>
  );
}

export default VersionControlCard;
