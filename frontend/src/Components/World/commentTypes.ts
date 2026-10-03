export interface WorldComment {
  comment_id: number;
  world_id: number;
  content: string;
  created_at: string;
  updated_at: string;
  like_count: number;
  liked_by_current_user: boolean;
  author: { user_id: number | null; username: string };
}

export function commentPermissions(
  comment: WorldComment,
  userId: number | string | null | undefined,
  ownerId: number | string,
) {
  const signedIn = userId != null;
  const canEdit = signedIn && comment.author.user_id != null
    && String(userId) === String(comment.author.user_id);
  return { canEdit, canDelete: canEdit || (signedIn && String(userId) === String(ownerId)) };
}

export function applyComment(comments: WorldComment[], comment: WorldComment) {
  return [...comments.filter((item) => item.comment_id !== comment.comment_id), comment]
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.comment_id - b.comment_id);
}
