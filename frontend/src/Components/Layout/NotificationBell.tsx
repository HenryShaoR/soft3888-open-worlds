import { useEffect, useRef, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Bell, Check, Clock, UserMinus, UserPlus, X } from "lucide-react";
import { useToast } from "../../Context";
import { apiMutate } from "../../utils/apiCache";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export interface NotificationItem {
  notification_id: number;
  type: string;
  payload: {
    world_id?: number;
    world_name?: string;
    role?: "collaborator" | "viewer";
    invited_by?: string;
    invited_by_id?: number;
    revoked_by?: string;
    message?: string;
    [key: string]: unknown;
  };
  is_read: boolean;
  is_actioned: boolean;
  created_at: string;
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSeconds < 60) return "just now";
    if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
    if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
    if (diffSeconds < 604800) return `${Math.floor(diffSeconds / 86400)}d ago`;

    return date.toLocaleDateString("en-AU", { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export default function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [actioningId, setActioningId] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const readRevision = useRef(0);
  const { showToast } = useToast();

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    const revision = readRevision.current;
    try {
      const res = await fetch(`${API_URL}/notifications`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        if (revision === readRevision.current) setNotifications(data.notifications || []);
      }
    } catch {
      showToast("Failed to load notifications", "error");
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  // Refresh promptly for invitations sent from another user's browser.
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;

    const refreshUnreadCount = async () => {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      const revision = readRevision.current;
      try {
        const res = await fetch(`${API_URL}/notifications/unread-count`, {
          credentials: "include",
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (res.ok) {
          const data = await res.json();
          if (!controller.signal.aborted && revision === readRevision.current) {
            setUnreadCount(Number(data.count) || 0);
          }
        }
      } catch {
        // Keep the last count on transient failures and retry on the next poll.
      } finally {
        pending = false;
      }
    };

    void refreshUnreadCount();
    const interval = window.setInterval(refreshUnreadCount, 5000);
    window.addEventListener("focus", refreshUnreadCount);
    window.addEventListener("online", refreshUnreadCount);
    document.addEventListener("visibilitychange", refreshUnreadCount);

    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshUnreadCount);
      window.removeEventListener("online", refreshUnreadCount);
      document.removeEventListener("visibilitychange", refreshUnreadCount);
    };
  }, []);

  // Close on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch(`${API_URL}/notifications/read-all`, {
        method: "POST",
        credentials: "include",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error("Failed to mark notifications as read");
      // Ignore polls started before this write so they cannot restore the dot.
      readRevision.current += 1;
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      showToast("Failed to mark notifications as read", "error");
    }
  };

  const handleToggle = async () => {
    const opening = !isOpen;
    setIsOpen(opening);
    if (opening) setIsLoading(true);
    await handleMarkAllRead();
    // Load after marking read so the list reflects the saved read status.
    if (opening) await fetchNotifications();
  };

  const handleMarkOneRead = async (notificationId: number) => {
    try {
      const res = await fetch(`${API_URL}/notifications/${notificationId}/read`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) return;
      setNotifications((prev) =>
        prev.map((n) =>
          n.notification_id === notificationId ? { ...n, is_read: true } : n
        )
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Non-critical
    }
  };

  const handleAccept = async (notification: NotificationItem) => {
    setActioningId(notification.notification_id);
    try {
      const res = await apiMutate(
        `${API_URL}/notifications/${notification.notification_id}/accept`,
        {
          method: "POST",
          credentials: "include",
        }
      );
      const data = await res.json();
      if (res.ok) {
        showToast(
          `Joined ${notification.payload.world_name || "the world"} as ${notification.payload.role || "collaborator"}!`,
          "success"
        );
        setNotifications((prev) =>
          prev.map((n) =>
            n.notification_id === notification.notification_id
              ? { ...n, is_actioned: true, is_read: true }
              : n
          )
        );
        if (!notification.is_read) {
          setUnreadCount((c) => Math.max(0, c - 1));
        }
        window.location.reload();
      } else {
        showToast(data.error || "Failed to accept invitation", "error");
      }
    } catch {
      showToast("Network error while accepting invitation", "error");
    } finally {
      setActioningId(null);
    }
  };

  const handleDecline = async (notification: NotificationItem) => {
    setActioningId(notification.notification_id);
    try {
      const res = await fetch(
        `${API_URL}/notifications/${notification.notification_id}/decline`,
        {
          method: "POST",
          credentials: "include",
        }
      );
      const data = await res.json();
      if (res.ok) {
        showToast("Invitation declined", "info");
        setNotifications((prev) =>
          prev.map((n) =>
            n.notification_id === notification.notification_id
              ? { ...n, is_actioned: true, is_read: true }
              : n
          )
        );
        if (!notification.is_read) {
          setUnreadCount((c) => Math.max(0, c - 1));
        }
      } else {
        showToast(data.error || "Failed to decline invitation", "error");
      }
    } catch {
      showToast("Network error while declining invitation", "error");
    } finally {
      setActioningId(null);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={handleToggle}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
        aria-expanded={isOpen}
        className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/[0.08] text-text-muted transition hover:bg-white/[0.08] hover:text-white focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
      >
        <Bell className="h-4.5 w-4.5" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-surface-card"
          />
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div className="absolute right-0 top-full mt-2 z-50 w-80 sm:w-96 rounded-2xl border border-border-default bg-surface-card shadow-2xl backdrop-blur-2xl overflow-hidden animate-scaleUp">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3 bg-white/[0.02]">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-brand-primary/20 px-2 py-0.5 text-xs font-semibold text-brand-200">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-semibold text-brand-300 hover:text-white transition-colors cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* Body / List */}
          <div className="max-h-96 overflow-y-auto overscroll-contain divide-y divide-white/[0.04]">
            {isLoading ? (
              <div className="flex items-center justify-center py-12 text-sm text-text-muted">
                <Clock className="h-4 w-4 animate-spin mr-2 text-brand-primary" />
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <Bell className="mx-auto h-8 w-8 text-text-subtle mb-2 opacity-50" />
                <p className="text-sm font-semibold text-text-muted">No notifications yet</p>
                <p className="text-xs text-text-subtle mt-0.5">
                  Invitations and realm updates will show up here.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const payload = item.payload || {};
                const isInvite = item.type === "share_invite";
                const isRevoked = item.type === "share_revoked";
                const isBusy = actioningId === item.notification_id;

                return (
                  <div
                    key={item.notification_id}
                    onClick={() => {
                      if (!item.is_read) handleMarkOneRead(item.notification_id);
                    }}
                    className={`p-3.5 transition-colors ${
                      item.is_read
                        ? "bg-transparent hover:bg-white/[0.02]"
                        : isRevoked
                          ? "bg-rose-500/[0.06] hover:bg-rose-500/[0.09]"
                          : "bg-brand-primary/10 hover:bg-brand-primary/15"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Icon */}
                      {isRevoked ? (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/20 text-rose-300 mt-0.5">
                          <UserMinus className="h-4 w-4" />
                        </div>
                      ) : (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary/20 text-brand-200 mt-0.5">
                          <UserPlus className="h-4 w-4" />
                        </div>
                      )}

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-bold text-white truncate">
                            {isInvite
                              ? "World Invitation"
                              : isRevoked
                                ? "Access Revoked"
                                : "Notification"}
                          </p>
                          <span className="text-2xs text-text-subtle shrink-0">
                            {formatRelativeTime(item.created_at)}
                          </span>
                        </div>

                        {isInvite ? (
                          <div className="mt-1 text-xs text-text-secondary leading-relaxed">
                            <span className="font-semibold text-white">
                              {payload.invited_by || "Someone"}
                            </span>{" "}
                            invited you to be a{" "}
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded font-semibold text-brand-300 bg-brand-primary/15">
                              {payload.role || "viewer"}
                            </span>{" "}
                            on{" "}
                            {payload.world_id ? (
                              <Link
                                to={`/worlds/${payload.world_id}`}
                                onClick={() => setIsOpen(false)}
                                className="font-semibold text-white hover:text-cyan-400 underline underline-offset-2 transition-colors"
                              >
                                {payload.world_name || `World #${payload.world_id}`}
                              </Link>
                            ) : (
                              <span className="font-semibold text-white">
                                {payload.world_name || "a world"}
                              </span>
                            )}
                          </div>
                        ) : isRevoked ? (
                          <div className="mt-1 text-xs text-text-secondary leading-relaxed">
                            <span className="font-semibold text-white">
                              {payload.revoked_by || "The owner"}
                            </span>{" "}
                            has revoked your{" "}
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded font-semibold text-rose-300 bg-rose-500/15">
                              {payload.role || "collaborator"}
                            </span>{" "}
                            access to{" "}
                            <span className="font-semibold text-white">
                              {payload.world_name || `World #${payload.world_id}`}
                            </span>.
                          </div>
                        ) : (
                          <div className="mt-1 text-xs text-text-secondary">
                            {payload.message || "You have a new notification."}
                          </div>
                        )}

                        {/* Action buttons if actionable */}
                        {isInvite && (
                          <div className="mt-2.5 flex items-center gap-2">
                            {item.is_actioned ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-text-subtle">
                                <Check className="h-3 w-3 text-emerald-400" />
                                Actioned
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAccept(item);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 hover:text-white transition disabled:opacity-50 cursor-pointer"
                                >
                                  <Check className="h-3 w-3" />
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDecline(item);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-text-muted border border-border-subtle hover:bg-red-500/20 hover:text-red-300 hover:border-red-500/30 transition disabled:opacity-50 cursor-pointer"
                                >
                                  <X className="h-3 w-3" />
                                  Decline
                                </button>
                              </>
                            )}
                          </div>
                        )}

                        {/* Dismiss button for informational notifications */}
                        {!item.is_read && !isInvite && (
                          <div className="mt-2 flex items-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMarkOneRead(item.notification_id);
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 text-2xs font-semibold text-text-muted hover:bg-white/[0.1] hover:text-white transition cursor-pointer"
                            >
                              <Check className="h-2.5 w-2.5" />
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
