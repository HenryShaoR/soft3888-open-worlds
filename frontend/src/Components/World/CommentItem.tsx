import { useId, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, ThumbsUp, Trash2 } from "lucide-react";
import { Button } from "../UI/Button";
import { Modal } from "../UI/Modal";
import { UserAvatar } from "../UI/UserAvatar";
import { formatRelativeTime } from "../../utils/formatRelativeTime";
import { CommentForm } from "./CommentForm";
import { commentPermissions, type CommentNode, type WorldComment } from "./commentTypes";

interface CommentItemProps {
  comment: WorldComment;
  replies?: CommentNode[];
  depth?: number;
  currentUsername?: string | null;
  onReply: (parentId: number, content: string) => Promise<void>;
  userId: number | string | null | undefined;
  ownerId: number;
  onLike: (id: number, liked: boolean) => Promise<void>;
  onEdit: (id: number, content: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

export function CommentItem({ comment, userId, ownerId, onEdit, onDelete, onLike,
  replies = [], depth = 0, currentUsername, onReply }: CommentItemProps) {
  const { canEdit, canDelete } = commentPermissions(comment, userId, ownerId);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liking, setLiking] = useState(false);
  const likePending = useRef(false);
  const [likeError, setLikeError] = useState<string | null>(null);
  const [replying, setReplying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const repliesId = useId();
  const edited = Date.parse(comment.updated_at) > Date.parse(comment.created_at);
  return (
    <div className="min-w-0">
      <article data-comment-id={comment.comment_id} data-depth={depth}
        style={{ "--comment-depth": Math.min(depth, 6) } as CSSProperties}
        className="flex min-w-0 items-start gap-3 py-2 pl-[calc(var(--comment-depth)*0.5rem)] sm:pl-[calc(var(--comment-depth)*1.5rem)]">
        <UserAvatar username={comment.author.username} userId={comment.author.user_id} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-white [overflow-wrap:anywhere]">{comment.author.username}</span>
            <span className="text-xs text-[#8c909f]">
              <time dateTime={comment.created_at} title={new Date(comment.created_at).toLocaleString()}>
                {formatRelativeTime(comment.created_at)}
              </time>
              {edited && <span title={`Updated ${new Date(comment.updated_at).toLocaleString()}`}> · Edited</span>}
            </span>
          </div>
          {editing && canEdit ? <CommentForm initialContent={comment.content}
            onCancel={() => setEditing(false)} onSubmit={async (content) => {
              await onEdit(comment.comment_id, content);
              setEditing(false);
            }} /> : <>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-[#d6d2e6]">{comment.content}</p>
          </>}
          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="ghost" size="sm" disabled={userId == null || liking || deleting}
              aria-label={`${comment.liked_by_current_user ? "Unlike" : "Like"} comment by ${comment.author.username}`}
              aria-pressed={comment.liked_by_current_user} aria-busy={liking}
              title={userId == null ? "Sign in to like comments" : undefined}
              className={comment.liked_by_current_user ? "!text-[#cbb8ff]" : ""}
              leftIcon={<ThumbsUp className="h-4 w-4" fill={comment.liked_by_current_user ? "currentColor" : "none"} />}
              onClick={async () => {
                if (likePending.current || userId == null) return;
                likePending.current = true;
                setLiking(true);
                setLikeError(null);
                try { await onLike(comment.comment_id, !comment.liked_by_current_user); }
                catch (err) { setLikeError(err instanceof Error ? err.message : "Could not update like"); }
                finally { likePending.current = false; setLiking(false); }
              }}>{comment.like_count}</Button>
            {userId != null && <Button variant="ghost" size="sm" disabled={editing || replying || deleting}
              onClick={() => setReplying(true)}>Reply</Button>}
            {canEdit && <Button variant="ghost" size="sm" disabled={editing || replying || deleting}
              onClick={() => setEditing(true)}>Edit</Button>}
            {canDelete && <Button variant="ghost" size="sm" disabled={editing || replying || deleting}
              aria-label={`Delete comment by ${comment.author.username}`}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => { setError(null); setConfirmDelete(true); }}>Delete</Button>}
          </div>
          {likeError && <p role="alert" className="text-sm text-rose-300">{likeError}</p>}
          {replying && userId != null && <div className="flex items-start gap-3 py-2">
            <UserAvatar username={currentUsername} userId={userId} />
            <div className="min-w-0 flex-1"><CommentForm mode="reply" onCancel={() => setReplying(false)}
              onSubmit={async (content) => {
                await onReply(comment.comment_id, content);
                setReplying(false);
                setExpanded(true);
              }} /></div>
          </div>}
          {replies.length > 0 && <Button type="button" variant="ghost" size="sm"
            className="!text-[#cbb8ff]" aria-expanded={expanded} aria-controls={repliesId}
            leftIcon={expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Hide" : "View"} {replies.length} {replies.length === 1 ? "reply" : "replies"}
          </Button>}
          {confirmDelete && <Modal isOpen onClose={() => { if (!deleting) setConfirmDelete(false); }}
            title="Delete comment" description="This comment will be permanently removed. Its replies will be kept as top-level comments." maxWidth="md">
            <div className="space-y-4">
              {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancel</Button>
                <Button variant="danger" isLoading={deleting} onClick={async () => {
                  if (deleting) return;
                  setDeleting(true);
                  setError(null);
                  try { await onDelete(comment.comment_id); setConfirmDelete(false); }
                  catch (err) { setError(err instanceof Error ? err.message : "Could not delete comment"); }
                  finally { setDeleting(false); }
                }}>Delete</Button>
              </div>
            </div>
          </Modal>}
        </div>
      </article>
      {replies.length > 0 && <div id={repliesId} hidden={!expanded}>
        {expanded && replies.map(({ comment: reply, replies: children }) => <CommentItem
          key={reply.comment_id} comment={reply} replies={children} depth={depth + 1}
          userId={userId} ownerId={ownerId} currentUsername={currentUsername}
          onReply={onReply} onLike={onLike} onEdit={onEdit} onDelete={onDelete} />)}
      </div>}
    </div>
  );
}
