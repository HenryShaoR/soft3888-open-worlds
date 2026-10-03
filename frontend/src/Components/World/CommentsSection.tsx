import { useMemo } from "react";
import { buildCommentTree } from "./commentTypes";
import { Link } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import { useAuth } from "../../Context";
import { Button } from "../UI/Button";
import Spinner from "../UI/Spinner";
import { CommentForm } from "./CommentForm";
import { CommentItem } from "./CommentItem";
import { useComments } from "./useComments";

export function CommentsSection({ worldId, ownerId }: { worldId: number; ownerId: number }) {
  const { user } = useAuth();
  // Remount on identity changes so old requests, comments and drafts cannot cross sessions.
  return <WorldComments key={`${worldId}:${user?.user_id ?? "guest"}`} worldId={worldId} ownerId={ownerId} />;
}

function WorldComments({ worldId, ownerId }: { worldId: number; ownerId: number }) {
  const { user } = useAuth();
  const { comments, loading, error, reload, create, edit, remove, setLike } = useComments(worldId);
  const threads = useMemo(() => buildCommentTree(comments), [comments]);
  const signedIn = !!user?.user_id && !user.is_guest;
  return (
    <section aria-label="World comments" className="space-y-5 max-w-4xl">
      <h2 className="flex items-center gap-2 text-lg font-bold text-white">
        <MessageSquare className="h-5 w-5 text-[#8d74ff]" /> Comments
      </h2>
      <p className="text-xs text-[#8c909f]">Discussion for this world across all versions.</p>
      {loading ? <div role="status" className="flex gap-3 text-[#8c909f] text-sm">
        <Spinner containerClassName="" /> Loading comments...
      </div> : error ? <div role="alert" className="space-y-3 text-sm text-rose-300">
        <p>{error}</p><Button variant="secondary" size="sm" onClick={reload}>Retry</Button>
      </div> : <>
        {comments.length === 0 && <p className="py-3 text-sm text-[#8c909f]">
          No comments yet. Be the first to comment.
        </p>}
        {threads.map(({ comment, replies }) => <CommentItem key={comment.comment_id} comment={comment} replies={replies}
          currentUsername={user?.username} onReply={(id, content) => create(content, id)}
          userId={signedIn ? user.user_id : null} ownerId={ownerId} onEdit={edit} onDelete={remove} onLike={setLike} />)}
        {signedIn ? <CommentForm onSubmit={create} /> : <p className="text-sm text-[#8c909f]">
          <Link to="/login" className="text-[#cbb8ff] hover:underline">Sign in</Link> to add a comment.
        </p>}
      </>}
    </section>
  );
}
