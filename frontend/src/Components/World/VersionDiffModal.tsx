import { useState, useEffect } from "react";
import {
  GitCompare,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  ArrowRight,
  Globe,
  Users,
  Network,
  AlertCircle,
} from "lucide-react";
import { Modal } from "../UI/Modal";
import { Button } from "../UI/Button";
import Spinner from "../UI/Spinner";
import { versionMutate, VersionConflictError, type VersionContext } from "../../utils/versioning";
import { apiGet } from "../../utils/apiCache";
import { useToast } from "../../Context";

export interface VersionDiffModalProps {
  isOpen: boolean;
  onClose: () => void;
  worldId: number | string;
  isOwner: boolean;
  onApproveSuccess?: () => void;
  onDiscardSuccess?: () => void;
}

interface DiffDelta { base: unknown; pending: unknown }
interface DiffEntity {
  entity_id: number; name: string; entity_type: string; description?: string;
  changes?: Record<string, DiffDelta>;
}
interface DiffRelation {
  relation_id: number; entity_1: number; entity_2: number;
  entity_1_name?: string; entity_2_name?: string; relation_type?: string;
  changes?: Record<string, DiffDelta>;
}
export interface DiffResponse {
  version_context?: VersionContext;
  has_changes?: boolean;
  has_pending: boolean;
  base_version?: number;
  pending_version?: number;
  world_changed?: boolean;
  world?: Record<string, DiffDelta>;
  entities?: {
    added: DiffEntity[];
    modified: DiffEntity[];
    deleted: DiffEntity[];
  };
  relations?: {
    added: DiffRelation[];
    modified: DiffRelation[];
    deleted: DiffRelation[];
  };
}

function DeltaCompare({ before, after, label }: { before: unknown; after: unknown; label?: string }) {
  const fmt = (v: unknown) => (typeof v === "object" ? JSON.stringify(v) : String(v ?? "None"));
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
      <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-2 text-rose-300">
        <span className="text-[10px] text-rose-400/80 block uppercase font-mono">
          {label ? `${label} (Before)` : "Live"}
        </span>
        {fmt(before)}
      </div>
      <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2 text-emerald-300">
        <span className="text-[10px] text-emerald-400/80 block uppercase font-mono">
          {label ? `${label} (After)` : "Draft"}
        </span>
        {fmt(after)}
      </div>
    </div>
  );
}

function DiffBadge({ variant, label }: { variant: "emerald" | "amber" | "rose"; label: string }) {
  const colors = {
    emerald: "bg-emerald-500/20 text-emerald-300",
    amber: "bg-amber-500/20 text-amber-300",
    rose: "bg-rose-500/20 text-rose-300",
  }[variant];
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${colors}`}>{label}</span>;
}

export function VersionDiffModal(props: VersionDiffModalProps) {
  return props.isOpen ? <VersionDiffContent key={props.worldId} {...props} /> : null;
}

function VersionDiffContent({
  isOpen,
  onClose,
  worldId,
  isOwner,
  onApproveSuccess,
  onDiscardSuccess,
}: VersionDiffModalProps) {
  const { showToast } = useToast();
  const [diff, setDiff] = useState<DiffResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Approval form state
  const [isApproving, setIsApproving] = useState(false);
  const [versionName, setVersionName] = useState("");
  const [notes, setNotes] = useState("");
  const [reviewConflict, setReviewConflict] = useState<string | null>(null);
  const [reloadReview, setReloadReview] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Discard state
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  useEffect(() => {
    let cancelled = false;
    const fetchDiff = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await apiGet<DiffResponse>(`${API_URL}/worlds/${worldId}/diff`);
        if (cancelled) return;
        setReviewConflict(null);
        setDiff(data);
        if (data.has_pending) {
          setVersionName("");
          setNotes("Approved collaborator contributions");
        }
      } catch (err: unknown) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load version difference");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchDiff();
    return () => { cancelled = true; };
  }, [isOpen, worldId, API_URL, reloadReview]);

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !hasAnyChanges) return;
    if (isSubmitting || reviewConflict || isLoading || !diff?.has_pending || !diff.version_context) return;
    setIsSubmitting(true);
    try {
      const res = await versionMutate(`${API_URL}/worlds/${worldId}/approve`, diff?.version_context, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version_name: versionName.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to approve version");
      }
      showToast("Draft successfully approved and published!", "success");
      onApproveSuccess?.();
      onClose();
    } catch (err: unknown) {
      if (err instanceof VersionConflictError) {
        setReviewConflict(err.message);
        setIsApproving(false);
        setIsDiscardConfirmOpen(false);
      }
      showToast(err instanceof Error ? err.message : "Failed to approve version", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDiscard = async () => {
    if (!isOwner) return;
    if (isSubmitting || reviewConflict || isLoading || !diff?.has_pending || !diff.version_context) return;
    setIsSubmitting(true);
    try {
      const res = await versionMutate(`${API_URL}/worlds/${worldId}/discard`, diff?.version_context, {
        method: "POST",
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to discard draft");
      }
      showToast("Pending draft discarded", "info");
      onDiscardSuccess?.();
      onClose();
    } catch (err: unknown) {
      if (err instanceof VersionConflictError) {
        setReviewConflict(err.message);
        setIsApproving(false);
        setIsDiscardConfirmOpen(false);
      }
      showToast(err instanceof Error ? err.message : "Failed to discard draft", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalAdded = (diff?.entities?.added?.length || 0) + (diff?.relations?.added?.length || 0);
  const totalModified =
    (diff?.world_changed ? 1 : 0) +
    (diff?.entities?.modified?.length || 0) +
    (diff?.relations?.modified?.length || 0);
  const totalDeleted = (diff?.entities?.deleted?.length || 0) + (diff?.relations?.deleted?.length || 0);
  const hasAnyChanges = diff?.has_changes ?? (
    diff?.world_changed ||
    Boolean(
      diff?.entities?.added?.length ||
        diff?.entities?.modified?.length ||
        diff?.entities?.deleted?.length ||
        diff?.relations?.added?.length ||
        diff?.relations?.deleted?.length || diff?.relations?.modified?.length
    ));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="4xl"
      title={
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full pr-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-500/20 text-purple-300 border border-purple-500/30">
              <GitCompare className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Compare Pending Changes</h3>
              <p className="text-xs text-neutral-400">Comparing live version against collaborator pending draft</p>
            </div>
          </div>

          {diff?.has_pending && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 border border-emerald-500/30">
                <Plus className="h-3 w-3" /> {totalAdded} added
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 border border-amber-500/30">
                <RefreshCw className="h-3 w-3" /> {totalModified} modified
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-300 border border-rose-500/30">
                <Trash2 className="h-3 w-3" /> {totalDeleted} deleted
              </span>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {reviewConflict && <div role="alert" className="relative z-10 m-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          <p>{reviewConflict}</p>
          <button type="button" className="mt-2 underline" disabled={isLoading} onClick={() => {
            setIsApproving(false); setIsDiscardConfirmOpen(false); setDiff(null); setReloadReview((value) => value + 1);
          }}>Reload changes for review</button>
        </div>}

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 space-y-3">
            <Spinner />
            <p className="text-xs text-neutral-400">Computing version difference...</p>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
            <AlertCircle className="inline h-4 w-4 mr-2" />
            {error}
          </div>
        ) : !diff?.has_pending ? (
          <div className="rounded-xl border border-white/10 bg-white/5 p-8 text-center">
            <p className="text-sm text-neutral-300">No pending draft changes currently await review for this realm.</p>
          </div>
        ) : (
          <>
            <div className="space-y-6 max-h-[60vh] overflow-y-auto pr-2">
              {/* World Metadata Diff */}
              {diff.world_changed && diff.world && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
                    <Globe className="h-4 w-4 text-purple-400" />
                    Realm Metadata
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#171b26] p-4 space-y-3">
                    {Object.entries(diff.world).map(([field, delta]) => (
                      <div key={field} className="text-xs space-y-1">
                        <span className="font-semibold text-neutral-300 capitalize">{field}:</span>
                        <DeltaCompare before={delta.base} after={delta.pending} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Entities Diff */}
              {Boolean(diff.entities?.added?.length || diff.entities?.modified?.length || diff.entities?.deleted?.length) && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
                    <Users className="h-4 w-4 text-purple-400" />
                    Entities
                  </div>

                  {diff.entities?.added?.map((ent) => (
                    <div key={`ent-add-${ent.entity_id}`} className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-1">
                      <div className="flex items-center gap-2">
                        <DiffBadge variant="emerald" label="Added" />
                        <span className="text-sm font-semibold text-white">{ent.name}</span>
                        <span className="text-xs text-neutral-400">({ent.entity_type})</span>
                      </div>
                      {ent.description && <p className="text-xs text-neutral-300 line-clamp-2">{ent.description}</p>}
                    </div>
                  ))}

                  {diff.entities?.modified?.map((ent) => (
                    <div key={`ent-mod-${ent.entity_id}`} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <DiffBadge variant="amber" label="Modified" />
                        <span className="text-sm font-semibold text-white">
                          {ent.name || `Entity #${ent.entity_id}`}
                        </span>
                      </div>
                      {ent.changes &&
                        Object.entries(ent.changes).map(([f, delta]) => (
                          <DeltaCompare key={f} label={f} before={delta.base} after={delta.pending} />
                        ))}
                    </div>
                  ))}

                  {diff.entities?.deleted?.map((ent) => (
                    <div key={`ent-del-${ent.entity_id}`} className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <DiffBadge variant="rose" label="Removed" />
                        <span className="text-sm font-semibold text-neutral-300 line-through">{ent.name}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Relations Diff */}
              {Boolean(diff.relations?.added?.length || diff.relations?.modified?.length || diff.relations?.deleted?.length) && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
                    <Network className="h-4 w-4 text-purple-400" />
                    Entity Relations
                  </div>

                  {diff.relations?.added?.map((rel) => (
                    <div key={`rel-add-${rel.relation_id}`} className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center gap-2 text-xs text-white">
                      <DiffBadge variant="emerald" label="New Connection" />
                      <span className="font-semibold text-emerald-200">{rel.entity_1_name || `Entity ${rel.entity_1}`}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-neutral-400" />
                      <span className="rounded bg-white/10 px-2 py-0.5 text-neutral-200">{rel.relation_type}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-neutral-400" />
                      <span className="font-semibold text-emerald-200">{rel.entity_2_name || `Entity ${rel.entity_2}`}</span>
                    </div>
                  ))}

                  {diff.relations?.modified?.map((rel) => (
                    <div key={`rel-mod-${rel.relation_id}`} className="rounded-xl border border-amber-500/30 p-3 space-y-2">
                      <DiffBadge variant="amber" label="Modified Connection" />
                      <p className="text-xs">{rel.entity_1_name || `Entity ${rel.entity_1}`} → {rel.entity_2_name || `Entity ${rel.entity_2}`}</p>
                      {Object.entries(rel.changes ?? {}).map(([field, delta]) => (
                        <DeltaCompare key={field} label={field} before={delta.base} after={delta.pending} />
                      ))}
                    </div>
                  ))}

                  {diff.relations?.deleted?.map((rel) => (
                    <div key={`rel-del-${rel.relation_id}`} className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-center gap-2 text-xs text-neutral-400 line-through">
                      <DiffBadge variant="rose" label="Removed Connection" />
                      <span>{rel.entity_1_name || `Entity ${rel.entity_1}`}</span>
                      <span>--[{rel.relation_type}]--</span>
                      <span>{rel.entity_2_name || `Entity ${rel.entity_2}`}</span>
                    </div>
                  ))}
                </div>
              )}

              {!hasAnyChanges && (
                <div className="rounded-xl border border-white/5 bg-white/[0.02] p-8 text-center text-xs text-neutral-400">
                  No content changes remain. Discard this draft to resolve it.
                </div>
              )}
            </div>

            {/* Approval Sub-form */}
            {isOwner && isApproving && (
              <form onSubmit={handleConfirmApprove} className="mt-4 rounded-xl border border-purple-500/30 bg-purple-500/10 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-200 uppercase tracking-wider">
                  <CheckCircle2 className="h-4 w-4" />
                  Publish As Official Version
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-neutral-300 block mb-1">Version Name:</label>
                    <input
                      type="text"
                      value={versionName}
                      onChange={(e) => setVersionName(e.target.value)}
                      placeholder="e.g. v2.0"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:border-purple-400 focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-neutral-300 block mb-1">Release Notes:</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Summary of approved collaborator updates"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:border-purple-400 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setIsApproving(false)} disabled={isSubmitting}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting} disabled={Boolean(reviewConflict) || !diff?.version_context} className="bg-gradient-to-r from-emerald-600 to-teal-600">
                    Confirm & Publish
                  </Button>
                </div>
              </form>
            )}

            {/* Discard Confirmation Dialog */}
            {isOwner && isDiscardConfirmOpen && (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-3">
                <p className="text-xs text-rose-200 font-medium">
                  Are you sure you want to discard this draft? All pending collaborator edits in this version will be permanently removed.
                </p>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setIsDiscardConfirmOpen(false)} disabled={isSubmitting}>
                    Cancel
                  </Button>
                  <Button type="button" variant="danger" size="sm" isLoading={isSubmitting} disabled={Boolean(reviewConflict) || !diff?.version_context} onClick={handleConfirmDiscard}>
                    Yes, Discard Draft
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Modal Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
          <div className="text-xs text-neutral-400">
            {isOwner ? "As owner, you can publish or discard these changes." : "Collaborator view: You cannot publish changes directly."}
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
            {isOwner && diff?.has_pending && !isApproving && !isDiscardConfirmOpen && (
              <>
                <Button variant="danger" size="sm" disabled={Boolean(reviewConflict) || !diff?.version_context} onClick={() => setIsDiscardConfirmOpen(true)} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>
                  Discard Draft
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!hasAnyChanges || Boolean(reviewConflict) || !diff?.version_context} onClick={() => setIsApproving(true)}
                  leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                  className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500"
                >
                  Approve Draft
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
