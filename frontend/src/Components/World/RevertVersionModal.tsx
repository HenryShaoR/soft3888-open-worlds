import { useState, useId } from "react";
import { RotateCcw, AlertTriangle, Calendar, User, FileText } from "lucide-react";
import { Modal } from "../UI/Modal";
import { Button } from "../UI/Button";
import { Badge } from "../UI/Badge";
import Spinner from "../UI/Spinner";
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
  const notesInputId = useId();

  const versionNumber = targetVersion.version_number ?? targetVersion.version;
  const [versionName, setVersionName] = useState(
    () => `Revert to ${targetVersion.version_name}`
  );
  const [notes, setNotes] = useState(
    () =>
      `Reverted to historical version ${targetVersion.version_name} (snapshot #${versionNumber}).`
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  const handleConfirmRevert = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch(`${API_URL}/worlds/${worldId}/revert`, {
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
      const msg = "A network error occurred while reverting";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleConfirmRevert} className="space-y-5">
      {/* Informational Callout */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200/90 leading-relaxed space-y-2">
        <div className="flex items-center gap-2 font-bold text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Version Rollback</span>
        </div>
        <p>
          Reverting does <strong>not</strong> delete history. A brand new version checkpoint will be created that restores world lore and all entities to their exact configuration at this snapshot.
        </p>
      </div>

      {/* Snapshot Summary Box */}
      <div className="rounded-xl border border-white/[0.08] bg-[#090c13] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">{targetVersion.version_name}</span>
            <Badge variant="purple" size="sm">
              Snapshot #{versionNumber}
            </Badge>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#8c90a2]">
            <div className="flex items-center gap-1">
              <Calendar className="h-3 w-3 text-[#8d74ff]" />
              <span>
                {new Date(targetVersion.edited_at).toLocaleDateString(undefined, {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </span>
            </div>
            {targetVersion.edited_by_username && (
              <div className="flex items-center gap-1">
                <User className="h-3 w-3 text-[#54d8e4]" />
                <span>@{targetVersion.edited_by_username}</span>
              </div>
            )}
          </div>
        </div>

        {targetVersion.snapshot_name && (
          <div className="text-xs text-[#b8b5c8]">
            <span className="text-[#7d8294] font-medium">Realm Name at Snapshot: </span>
            <span className="font-semibold text-white">{targetVersion.snapshot_name}</span>
          </div>
        )}

        {targetVersion.notes && (
          <div className="text-xs text-[#9d9aa8] line-clamp-2 italic">
            &ldquo;{targetVersion.notes}&rdquo;
          </div>
        )}
      </div>

      {/* Form Inputs: Version Name & Changelog Notes */}
      <div className="space-y-4">
        <div>
          <label
            htmlFor={versionNameInputId}
            className="block text-xs font-semibold uppercase tracking-wider text-[#b8b5c8] mb-1.5"
          >
            New Version Name
          </label>
          <input
            id={versionNameInputId}
            type="text"
            value={versionName}
            onChange={(e) => setVersionName(e.target.value)}
            placeholder={`Revert to ${targetVersion.version_name}`}
            disabled={isSubmitting}
            required
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder-[#5a5f70] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff] transition"
          />
        </div>

        <div>
          <label
            htmlFor={notesInputId}
            className="block text-xs font-semibold uppercase tracking-wider text-[#b8b5c8] mb-1.5 flex items-center gap-1.5"
          >
            <FileText className="h-3 w-3 text-[#8d74ff]" />
            <span>Version Changelog & Notes</span>
          </label>
          <textarea
            id={notesInputId}
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Describe the reason for this revert..."
            disabled={isSubmitting}
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder-[#5a5f70] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff] transition leading-relaxed resize-y"
          />
          <p className="mt-1 text-[11px] text-[#717688]">
            Document the reason or context for rolling back to this version snapshot.
          </p>
        </div>
      </div>

      {/* Error message if any */}
      {errorMessage && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {errorMessage}
        </div>
      )}

      {/* Action Footer */}
      <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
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
          disabled={isSubmitting || !versionName.trim()}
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
  if (!targetVersion) return null;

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
            <span className="block text-xs text-[#8e92a4] font-normal">
              Restore realm to {targetVersion.version_name}
            </span>
          </div>
        </div>
      }
      maxWidth="lg"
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
