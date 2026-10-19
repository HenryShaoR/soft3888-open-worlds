import { useId, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, ThumbsUp, Trash2 } from "lucide-react";
import { Button } from "../UI/Button";
import { Modal } from "../UI/Modal";
import { UserAvatar } from "../UI/UserAvatar";
import { formatRelativeTime } from "../../utils/formatRelativeTime";
import { CommentForm } from "./CommentForm";
import type { User } from "../../Context";
import { commentPermissions, type CommentActions, type CommentNode } from "./commentTypes";

interface CommentItemProps {
  node: CommentNode;
  currentUser: Pick<User, "user_id" | "username"> | null;
  ownerId: number;
  actions: CommentActions;
  depth?: number;
}

export function CommentItem({
  node: { comment, replies },
  currentUser,
  ownerId,
  actions,
  depth = 0,
}: CommentItemProps) {
  const userId = currentUser?.user_id;
  const { canEdit, canDelete } = commentPermissions(comment, userId, ownerId);
  const [mode, setMode] = useState<"edit" | "reply" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const repliesId = useId();

  async function runAction(action: "like" | "delete") {
    if (pending.current || userId == null) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (action === "like") {
        await actions.toggleLike(comment.comment_id);
      } else {
        await actions.remove(comment.comment_id);
        setMode(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update comment");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function closeDelete() {
    if (pending.current) return;
    setMode(null);
    setError(null);
  }

  const form = (mode === "edit" || mode === "reply") && (
    <CommentForm
      key={mode}
      mode={mode}
      initialContent={mode === "edit" ? comment.content : ""}
      onCancel={() => setMode(null)}
      onSubmit={async (content) => {
        if (mode === "edit") {
          await actions.edit(comment.comment_id, content);
        } else {
          await actions.create(content, comment.comment_id);
          setExpanded(true);
        }
        setMode(null);
      }}
    />
  );
  const edited = Date.parse(comment.updated_at) > Date.parse(comment.created_at);
  return (
    <div className="min-w-0">
      <article
        data-comment-id={comment.comment_id}
        data-depth={depth}
        style={{ "--comment-depth": Math.min(depth, 6) } as CSSProperties}
        className="flex min-w-0 items-start gap-3 py-2 pl-[calc(var(--comment-depth)*0.75rem)] sm:pl-[calc(var(--comment-depth)*2.5rem)]"
      >
        <UserAvatar username={comment.author.username} userId={comment.author.user_id} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-white [overflow-wrap:anywhere]">{comment.author.username}</span>
            <span className="text-xs text-text-muted">
              <time dateTime={comment.created_at} title={new Date(comment.created_at).toLocaleString()}>
                {formatRelativeTime(comment.created_at)}
              </time>
              <span>
                {" · "}
                <strong className="font-bold text-brand-300" title="World version when posted">
                  {comment.created_version_name ?? "Version unavailable"}
                </strong>
              </span>
              {edited && (
                <span title={`Updated ${new Date(comment.updated_at).toLocaleString()}`}>
                  {" · Edited "}
                  <strong className="font-bold text-brand-300">
                    {comment.updated_version_name ?? "Version unavailable"}
                  </strong>
                </span>
              )}
            </span>
          </div>
          {mode === "edit" ? form : (
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-text-secondary">
              {comment.content}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={userId == null || busy}
              aria-label={`${comment.liked_by_current_user ? "Unlike" : "Like"} comment by ${comment.author.username}`}
              aria-pressed={comment.liked_by_current_user}
              aria-busy={busy}
              title={userId == null ? "Sign in to like comments" : undefined}
              className={comment.liked_by_current_user ? "!text-brand-300" : ""}
              leftIcon={<ThumbsUp className="h-4 w-4" fill={comment.liked_by_current_user ? "currentColor" : "none"} />}
              onClick={() => runAction("like")}
            >
              {comment.like_count}
            </Button>
            {userId != null && (
              <Button variant="ghost" size="sm" disabled={mode !== null || busy} onClick={() => setMode("reply")}>
                Reply
              </Button>
            )}
            {canEdit && (
              <Button variant="ghost" size="sm" disabled={mode !== null || busy} onClick={() => setMode("edit")}>
                Edit
              </Button>
            )}
            {canDelete && (
              <Button
                variant="ghost"
                size="sm"
                disabled={mode !== null || busy}
                aria-label={`Delete comment by ${comment.author.username}`}
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => {
                  setError(null);
                  setMode("delete");
                }}
              >
                Delete
              </Button>
            )}
          </div>
          {error && mode !== "delete" && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          {mode === "reply" && (
            <div className="flex items-start gap-3 py-2">
              <UserAvatar username={currentUser?.username} userId={userId} />
              <div className="min-w-0 flex-1">{form}</div>
            </div>
          )}
          {replies.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="!text-brand-300"
              aria-expanded={expanded}
              aria-controls={repliesId}
              leftIcon={expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "Hide" : "View"} {replies.length} {replies.length === 1 ? "reply" : "replies"}
            </Button>
          )}
          {mode === "delete" && (
            <Modal
              isOpen
              onClose={closeDelete}
              title="Delete comment"
              description="This comment will be permanently removed. Its replies will be kept as top-level comments."
              maxWidth="md"
            >
              <div className="space-y-4">
                {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" disabled={busy} onClick={closeDelete}>Cancel</Button>
                  <Button variant="danger" isLoading={busy} onClick={() => runAction("delete")}>Delete</Button>
                </div>
              </div>
            </Modal>
          )}
        </div>
      </article>
      {replies.length > 0 && (
        <div id={repliesId} hidden={!expanded}>
          {expanded && replies.map((node) => (
            <CommentItem
              key={node.comment.comment_id}
              node={node}
              depth={depth + 1}
              currentUser={currentUser}
              ownerId={ownerId}
              actions={actions}
            />
          ))}
        </div>
      )}
    </div>
  );
}
