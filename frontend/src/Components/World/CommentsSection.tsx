import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import { useAuth } from "../../Context";
import { Button } from "../UI/Button";
import Spinner from "../UI/Spinner";
import { CommentForm } from "./CommentForm";
import { CommentItem } from "./CommentItem";
import { buildCommentTree } from "./commentTypes";
import { useComments } from "./useComments";

interface CommentsSectionProps {
  worldId: number;
  ownerId: number;
  onCountChange?: (count: number | null) => void;
}

export function CommentsSection({ worldId, ownerId, onCountChange }: CommentsSectionProps) {
  const { user } = useAuth();

  // Remount on identity changes so old requests, comments and drafts cannot cross sessions.
  return (
    <WorldComments
      key={`${worldId}:${user?.user_id ?? "guest"}`}
      worldId={worldId}
      ownerId={ownerId}
      onCountChange={onCountChange}
    />
  );
}

function WorldComments({ worldId, ownerId, onCountChange }: CommentsSectionProps) {
  const { user } = useAuth();
  const { comments, loading, error, reload, actions } = useComments(worldId);
  const threads = useMemo(() => buildCommentTree(comments), [comments]);
  const signedIn = !!user?.user_id && !user.is_guest;

  useEffect(() => {
    onCountChange?.(loading || error ? null : comments.length);
  }, [comments.length, loading, error, onCountChange]);

  return (
    <section aria-label="World comments" className="space-y-5 max-w-4xl">
      <h2 className="flex items-center gap-2 text-lg font-bold text-white">
        <MessageSquare className="h-5 w-5 text-brand-primary" /> Comments
      </h2>
      <p className="text-xs text-text-muted">Discussion for this world across all versions.</p>
      {loading ? (
        <div role="status" className="flex gap-3 text-text-muted text-sm">
          <Spinner containerClassName="" /> Loading comments...
        </div>
      ) : error ? (
        <div role="alert" className="space-y-3 text-sm text-rose-300">
          <p>{error}</p>
          <Button variant="secondary" size="sm" onClick={reload}>Retry</Button>
        </div>
      ) : (
        <>
          {comments.length === 0 && (
            <p className="py-3 text-sm text-text-muted">No comments yet. Be the first to comment.</p>
          )}
          {threads.map((node) => (
            <CommentItem
              key={node.comment.comment_id}
              node={node}
              currentUser={signedIn ? user : null}
              ownerId={ownerId}
              actions={actions}
            />
          ))}
          {signedIn ? (
            <CommentForm onSubmit={actions.create} />
          ) : (
            <p className="text-sm text-text-muted">
              <Link to="/login" className="text-brand-300 hover:underline">Sign in</Link> to add a comment.
            </p>
          )}
        </>
      )}
    </section>
  );
}
