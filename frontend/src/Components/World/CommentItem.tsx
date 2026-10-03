import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "../UI/Button";
import { Modal } from "../UI/Modal";
import { CommentForm } from "./CommentForm";
import { commentPermissions, type WorldComment } from "./commentTypes";

interface CommentItemProps {
  comment: WorldComment;
  userId: number | string | null | undefined;
  ownerId: number;
  onEdit: (id: number, content: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

export function CommentItem({ comment, userId, ownerId, onEdit, onDelete }: CommentItemProps) {
  const { canEdit, canDelete } = commentPermissions(comment, userId, ownerId);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const edited = Date.parse(comment.updated_at) > Date.parse(comment.created_at);
  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-white break-words">{comment.author.username}</p>
          <p className="text-xs text-[#8c909f] mt-1">
            <time dateTime={comment.created_at}>{new Date(comment.created_at).toLocaleString()}</time>
            {edited && <span title={`Updated ${new Date(comment.updated_at).toLocaleString()}`}> · Edited</span>}
          </p>
        </div>
        {canDelete && <Button variant="ghost" size="sm" disabled={editing || deleting}
          aria-label={`Delete comment by ${comment.author.username}`} onClick={() => { setError(null); setConfirmDelete(true); }}>
          <Trash2 className="h-4 w-4 text-rose-400" />
        </Button>}
      </div>
      {editing && canEdit ? <CommentForm initialContent={comment.content}
        onCancel={() => setEditing(false)} onSubmit={async (content) => {
          await onEdit(comment.comment_id, content);
          setEditing(false);
        }} /> : <>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#d6d2e6]">{comment.content}</p>
        {canEdit && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Edit</Button>}
      </>}
      {confirmDelete && <Modal isOpen onClose={() => { if (!deleting) setConfirmDelete(false); }}
        title="Delete comment" description="This comment will be permanently removed." maxWidth="md">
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
    </article>
  );
}
