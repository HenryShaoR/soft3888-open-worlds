import { useState, useId, useEffect } from "react";
import { versionMutate, requireVersion, VersionConflictError, type VersionContext } from "../../utils/versioning";
import type { ApiWorldDetails } from "../../Pages/viewWorld";
import { apiGet } from "../../utils/apiCache";
import {
  RotateCcw,
  AlertTriangle,
  Calendar,
  User,
  FileText,
  History,
  CheckCircle2,
} from "lucide-react";
import { Modal } from "../UI/Modal";
import { Button } from "../UI/Button";
import { Badge } from "../UI/Badge";
import Spinner from "../UI/Spinner";
import { MarkdownEditor } from "../Markdown/MarkdownEditor";
import { useToast } from "../../Context";
import type { VersionItem } from "./VersionHistoryTimeline";

export interface RevertVersionModalProps {
  isOpen: boolean;
  onClose: () => void;
  worldId: number | string;
  targetVersion: VersionItem | null;
  onSuccess: (newVersionName: string, newVersionId: number) => void;
}

interface RevertFormContentProps {
  worldId: number | string;
  targetVersion: VersionItem;
  onClose: () => void;
  onSuccess: (newVersionName: string, newVersionId: number) => void;
}

function RevertFormContent({
  worldId,
  targetVersion,
  onClose,
  onSuccess,
}: RevertFormContentProps) {
  const { showToast } = useToast();
  const versionNameInputId = useId();

  const versionNumber = targetVersion.version_number ?? targetVersion.version;
  const [versionName, setVersionName] = useState(
    () => `Revert to ${targetVersion.version_name}`
  );
  const [notes, setNotes] = useState(
    () =>
      `Reverted to historical version ${targetVersion.version_name} (snapshot #${versionNumber}).`
  );
  const [currentContext, setCurrentContext] = useState<VersionContext | null>(null);
  const [currentRelease, setCurrentRelease] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  useEffect(() => {
    let cancelled = false;
    apiGet<{ world: ApiWorldDetails }>(`${API_URL}/worlds/${worldId}?for_edit=true`)
      .then(({ world }) => {
        if (cancelled) return;
        if (world.user_role !== "owner") throw new Error("Only the owner can revert a version.");
        const context = requireVersion(world.version_context);
        if (!context.is_approved || world.has_pending_version) throw new Error("Resolve the pending draft before reverting.");
        setCurrentContext(context);
        setCurrentRelease(world.version_name);
      })
      .catch((error: unknown) => {
        if (!cancelled) setErrorMessage(error instanceof Error ? error.message : "Could not load the current release.");
      });
    return () => { cancelled = true; };
  }, [API_URL, worldId]);

  const handleConfirmRevert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentContext || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await versionMutate(`${API_URL}/worlds/${worldId}/revert`, currentContext, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          target_version: targetVersion.version,
          version_name: versionName.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.error || "Failed to revert version");
        showToast(data.error || "Failed to revert version", "error");
        setIsSubmitting(false);
        return;
      }

      showToast(
        `Successfully created ${data.version_name || "new version"} reverting to ${targetVersion.version_name}!`,
        "success"
      );
      onSuccess(data.version_name, data.version);
      onClose();
    } catch (err) {
      console.error("Revert version error:", err);
      if (err instanceof VersionConflictError) setCurrentContext(null);
      const msg = (err instanceof Error ? err.message : "Could not revert this version.") + " Close and reopen this dialog to review the current release.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleConfirmRevert} className="space-y-6">
      {currentRelease && <p className="text-sm text-amber-200">This creates a new release after {currentRelease}.</p>}
      {/* 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* ================================================================= */}
        {/* LEFT COLUMN: Snapshot Details & Rollback Safety Guidance (5 cols) */}
        {/* ================================================================= */}
        <div className="lg:col-span-5 flex flex-col gap-4 h-full">
          {/* Target Snapshot Details Card */}
          <div className="rounded-2xl border border-white/[0.08] bg-dark-900 p-4.5 flex-1 flex flex-col min-h-0 shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-primary/20 text-brand-primary">
                  <History className="h-3.5 w-3.5" />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
                  Target Snapshot
                </span>
              </div>
              <Badge variant="purple" size="sm">
                Snapshot #{versionNumber}
              </Badge>
            </div>

            <div className="shrink-0 pt-3 pb-2">
              <h4 className="text-base font-bold text-white tracking-tight">
                {targetVersion.version_name}
              </h4>
            </div>

            {/* Snapshot Changelog Notes Preview: takes up exactly the height remaining */}
            <div className="flex-1 min-h-24 lg:min-h-0 flex flex-col rounded-xl border border-white/[0.06] bg-dark-950 p-3 text-xs text-text-secondary overflow-y-auto leading-relaxed">
              {targetVersion.notes ? (
                <MarkdownEditor content={targetVersion.notes} readOnly />
              ) : (
                <em className="text-text-subtle">No changelog notes recorded for this snapshot.</em>
              )}
            </div>

            {/* Metadata Rows: Date & Author */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-text-muted pt-3 shrink-0 border-t border-white/[0.06] mt-3">
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-brand-primary shrink-0" />
                <span>
                  {new Date(targetVersion.edited_at).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              </div>
              {targetVersion.edited_by_username && (
                <div className="flex items-center gap-1.5 truncate">
                  <User className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">@{targetVersion.edited_by_username}</span>
                </div>
              )}
            </div>
          </div>

          {/* Rollback Safety Callout */}
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200/90 leading-relaxed space-y-2.5 shrink-0">
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Non-Destructive Rollback</span>
            </div>
            <p className="text-xs text-amber-200/80">
              Reverting creates a <strong>brand new version checkpoint</strong> that restores
              world lore and entity data to this snapshot state.
            </p>
            <ul className="space-y-1.5 text-xs text-amber-300/80 pt-1.5 border-t border-amber-500/20">
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Complete chronological history is retained</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Lore text & entities restored to snapshot</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Can be reverted or updated again at any time</span>
              </li>
            </ul>
          </div>
        </div>

        {/* ================================================================= */}
        {/* RIGHT COLUMN: New Version Name & Markdown Notes Editor (7 cols)   */}
        {/* ================================================================= */}
        <div className="lg:col-span-7 space-y-4 flex flex-col h-full">
          {/* New Version Name Input */}
          <div className="shrink-0">
            <label
              htmlFor={versionNameInputId}
              className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1.5 flex items-center justify-between"
            >
              <span>New Version Name</span>
              <span className="text-xs font-normal text-brand-primary">Required</span>
            </label>
            <input
              id={versionNameInputId}
              type="text"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              placeholder={`Revert to ${targetVersion.version_name}`}
              disabled={isSubmitting}
              required
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-text-subtle focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary transition"
            />
          </div>

          {/* New Version Notes Markdown Editor */}
          <div className="flex-1 flex flex-col min-h-0">
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1 flex items-center gap-1.5 shrink-0">
              <FileText className="h-3.5 w-3.5 text-brand-primary" />
              <span>Version Changelog & Notes</span>
            </label>
            <p className="text-xs text-text-muted mb-2 shrink-0">
              Document the reason or context for rolling back to this version snapshot.
            </p>
            <MarkdownEditor
              value={notes}
              onChange={(newMd) => setNotes(newMd)}
              placeholder="Describe the context or reason for this rollback..."
              className="h-full max-h-96"
              disabled={isSubmitting}
            />
          </div>
        </div>
      </div>

      {/* Error message if any */}
      {errorMessage && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {errorMessage}
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={isSubmitting || !currentContext || !versionName.trim()}
            leftIcon={
              isSubmitting ? (
                <Spinner spinnerClassName="h-3.5 w-3.5" containerClassName="h-3.5 w-3.5" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )
            }
            className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-bold shadow-[0_0_20px_rgba(245,158,11,0.25)] cursor-pointer"
          >
            {isSubmitting ? "Creating Version..." : "Confirm & Revert"}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function RevertVersionModal({
  isOpen,
  onClose,
  worldId,
  targetVersion,
  onSuccess,
}: RevertVersionModalProps) {
  if (
    !isOpen || !targetVersion ||
    targetVersion.is_approved === false
  ) {
    return null;
  }

  const versionNumber = targetVersion.version_number ?? targetVersion.version;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <RotateCcw className="h-4 w-4" />
          </div>
          <div>
            <span className="text-white font-bold text-base">Revert to Historical Version</span>
            <span className="block text-xs text-text-muted font-normal">
              Restore realm to {targetVersion.version_name} (Snapshot #{versionNumber})
            </span>
          </div>
        </div>
      }
      maxWidth="5xl"
    >
      <RevertFormContent
        key={targetVersion.version}
        worldId={worldId}
        targetVersion={targetVersion}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </Modal>
  );
}

export default RevertVersionModal;
