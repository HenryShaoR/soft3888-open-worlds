import { useState, useEffect, useCallback, type FormEvent } from "react";
import { apiMutate } from "../../utils/apiCache";
import { Clock, Shield, Trash2, User, UserPlus, Users, X } from "lucide-react";
import { Modal } from "../UI/Modal";
import { useToast } from "../../Context";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export interface AccessMember {
  user_id: number;
  username: string;
  role: "collaborator" | "viewer";
}

export interface AccessPending {
  notification_id: number;
  role: "collaborator" | "viewer";
  user_id: number;
  username: string;
  created_at: string;
}

export interface AccessSharingModalProps {
  isOpen: boolean;
  onClose: () => void;
  worldId: number | string;
  worldName?: string;
}

export default function AccessSharingModal({
  isOpen,
  onClose,
  worldId,
  worldName,
}: AccessSharingModalProps) {
  const [members, setMembers] = useState<AccessMember[]>([]);
  const [pending, setPending] = useState<AccessPending[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [revokingUserId, setRevokingUserId] = useState<number | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<number | null>(null);

  const [targetUsername, setTargetUsername] = useState("");
  const [role, setRole] = useState<"collaborator" | "viewer">("collaborator");
  const [formError, setFormError] = useState<string | null>(null);

  const { showToast } = useToast();

  const loadAccessData = useCallback(async () => {
    if (!worldId) return;
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/worlds/${worldId}/access`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        setMembers(data.members || []);
        setPending(data.pending || []);
      } else if (res.status === 403) {
        showToast("Only the world owner can manage access", "error");
        onClose();
      }
    } catch {
      showToast("Failed to load access list", "error");
    } finally {
      setIsLoading(false);
    }
  }, [worldId, showToast, onClose]);

  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTargetUsername("");
      setRole("collaborator");
      setFormError(null);
      setConfirmRevokeId(null);
      loadAccessData();
    }
  }, [isOpen, loadAccessData]);

  const handleShare = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUsername = targetUsername.trim();
    if (!cleanUsername) {
      setFormError("Please enter a username");
      return;
    }

    setFormError(null);
    setIsSharing(true);

    try {
      const res = await apiMutate(`${API_URL}/worlds/${worldId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          username: cleanUsername,
          role,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        showToast(
          `Invited ${cleanUsername} as a ${role}. An email and in-app notification were sent.`,
          "success"
        );
        setTargetUsername("");
        loadAccessData();
      } else {
        setFormError(data.error || "Failed to share access");
      }
    } catch {
      setFormError("Network error while sharing access");
    } finally {
      setIsSharing(false);
    }
  };

  const handleRevoke = async (member: AccessMember) => {
    setRevokingUserId(member.user_id);
    try {
      const res = await apiMutate(`${API_URL}/worlds/${worldId}/access/${member.user_id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Revoked ${member.role} access for ${member.username}`, "info");
        setConfirmRevokeId(null);
        loadAccessData();
      } else {
        showToast(data.error || "Failed to revoke access", "error");
      }
    } catch {
      showToast("Network error while revoking access", "error");
    } finally {
      setRevokingUserId(null);
    }
  };

  const handleCancelPending = async (item: AccessPending) => {
    setRevokingUserId(item.user_id);
    try {
      const res = await apiMutate(`${API_URL}/worlds/${worldId}/access/${item.user_id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Cancelled invitation for ${item.username}`, "info");
        loadAccessData();
      } else {
        showToast(data.error || "Failed to cancel invitation", "error");
      }
    } catch {
      showToast("Network error while cancelling invitation", "error");
    } finally {
      setRevokingUserId(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-brand-primary" />
          <span>Manage Access</span>
        </div>
      }
      description={
        worldName
          ? `Manage collaborators and viewers for "${worldName}"`
          : "Control who can view or collaborate on this world"
      }
      maxWidth="lg"
    >
      <div className="space-y-6">
        {/* Share / Invite Form */}
        <form onSubmit={handleShare} className="space-y-3.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-text-muted">
            Invite by Username
          </label>

          <div className="flex flex-col sm:flex-row gap-2.5">
            {/* Username Input */}
            <div className="relative flex-1">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-subtle">
                <User className="h-4 w-4" />
              </div>
              <input
                type="text"
                value={targetUsername}
                onChange={(e) => {
                  setTargetUsername(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Enter exact username..."
                className="w-full rounded-xl border border-white/[0.09] bg-black/40 py-2 pl-9 pr-3 text-sm text-white placeholder-text-subtle outline-none transition focus:border-brand-primary focus:ring-1 focus:ring-brand-primary"
              />
            </div>

            {/* Role Picker */}
            <div className="flex shrink-0 gap-1 rounded-xl border border-white/[0.08] bg-black/30 p-1">
              <button
                type="button"
                onClick={() => setRole("collaborator")}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  role === "collaborator"
                    ? "bg-brand-primary text-white shadow-sm"
                    : "text-text-muted hover:text-white"
                }`}
              >
                Collaborator
              </button>
              <button
                type="button"
                onClick={() => setRole("viewer")}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  role === "viewer"
                    ? "bg-cyan-500 text-white shadow-sm"
                    : "text-text-muted hover:text-white"
                }`}
              >
                Viewer
              </button>
            </div>

            {/* Invite Button */}
            <button
              type="submit"
              disabled={isSharing || !targetUsername.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-600 to-brand-500 px-4 py-2 text-xs font-bold text-white shadow-md transition duration-200 hover:from-brand-500 hover:to-brand-400 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{isSharing ? "Inviting..." : "Invite"}</span>
            </button>
          </div>

          <p className="text-xs text-text-muted">
            {role === "collaborator"
              ? "Collaborators can edit world lore, manage entities, and save version checkpoints."
              : "Viewers can view this world even if it is toggled to private."}
          </p>

          {formError && (
            <p className="text-xs font-semibold text-rose-400 animate-fadeIn">
              {formError}
            </p>
          )}
        </form>

        {/* Current Members Section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Active Members ({members.length})
            </h4>
          </div>

          {isLoading ? (
            <div className="py-6 text-center text-xs text-text-muted">
              Loading members...
            </div>
          ) : members.length === 0 ? (
            <div className="rounded-xl border border-white/[0.05] bg-white/[0.01] p-5 text-center text-xs text-text-muted">
              No collaborators or viewers added yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.08] bg-black/20 overflow-hidden">
              {members.map((member) => (
                <div
                  key={`${member.user_id}-${member.role}`}
                  className="flex items-center justify-between p-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-avatar-600 to-avatar-400 text-xs font-bold text-white">
                      {member.username.charAt(0).toUpperCase()}
                    </div>
                    <span className="truncate text-xs font-bold text-white">
                      {member.username}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-2xs font-bold uppercase tracking-wider ${
                        member.role === "collaborator"
                          ? "bg-brand-primary/20 text-brand-200 border border-brand-primary/30"
                          : "bg-cyan-500/20 text-cyan-200 border border-cyan-500/30"
                      }`}
                    >
                      <Shield className="h-2.5 w-2.5" />
                      {member.role}
                    </span>

                    {confirmRevokeId === member.user_id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={revokingUserId === member.user_id}
                          onClick={() => handleRevoke(member)}
                          className="px-2 py-0.5 text-2xs font-bold rounded bg-red-500/20 text-red-300 border border-red-500/30 hover:bg-red-500/30 transition cursor-pointer"
                        >
                          Revoke?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(null)}
                          className="px-1.5 py-0.5 text-2xs font-semibold text-text-muted hover:text-white transition cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeId(member.user_id)}
                        className="rounded-lg p-1.5 text-text-muted hover:bg-red-500/15 hover:text-red-300 transition-colors cursor-pointer"
                        title={`Revoke access for ${member.username}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Invitations Section */}
        {pending.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Pending Invitations ({pending.length})
            </h4>

            <div className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.08] bg-black/20 overflow-hidden">
              {pending.map((item) => (
                <div
                  key={item.notification_id}
                  className="flex items-center justify-between p-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-xs font-bold text-text-muted">
                      {item.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">
                        {item.username}
                      </p>
                      <p className="text-2xs text-text-muted">
                        Invited as {item.role}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-2xs font-semibold text-amber-300 border border-amber-500/25">
                      <Clock className="h-2.5 w-2.5" />
                      Awaiting acceptance
                    </span>
                    <button
                      type="button"
                      disabled={revokingUserId === item.user_id}
                      onClick={() => handleCancelPending(item)}
                      className="rounded-lg p-1.5 text-text-muted hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                      title="Cancel invitation"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
