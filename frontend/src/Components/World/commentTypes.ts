export interface WorldComment {
  comment_id: number;
  world_id: number;
  reply_to: number | null;
  content: string;
  created_at: string;
  updated_at: string;
  created_version: number | null;
  created_version_name: string | null;
  updated_version: number | null;
  updated_version_name: string | null;
  like_count: number;
  liked_by_current_user: boolean;
  author: { user_id: number | null; username: string };
}

export interface CommentResponse {
  comment: WorldComment;
}

export interface CommentsResponse {
  comments: WorldComment[];
}

export type CommentLikeResponse = Pick<WorldComment, "like_count" | "liked_by_current_user">;

export interface CommentActions {
  create: (content: string, replyTo?: number | null) => Promise<void>;
  edit: (id: number, content: string) => Promise<void>;
  remove: (id: number) => Promise<void>;
  toggleLike: (id: number) => Promise<void>;
}

export interface CommentNode {
  comment: WorldComment;
  replies: CommentNode[];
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

/** O(n) indexing/linking. Invalid parents and cycles are promoted to roots. */
export function buildCommentTree(comments: WorldComment[]): CommentNode[] {
  const nodes = new Map<number, CommentNode>(
    comments.map((comment) => [comment.comment_id, { comment, replies: [] }]),
  );
  const parents = new Map<CommentNode, CommentNode>();
  for (const node of nodes.values()) {
    const parent = nodes.get(node.comment.reply_to ?? -1);
    if (parent && parent !== node && parent.comment.world_id === node.comment.world_id) {
      parents.set(node, parent);
    }
  }
  const resolved = new Set<CommentNode>();
  for (const node of nodes.values()) {
    const path = new Set<CommentNode>();
    let current: CommentNode | undefined = node;
    while (current && !resolved.has(current)) {
      if (path.has(current)) {
        parents.delete(current);
        break;
      }
      path.add(current);
      current = parents.get(current);
    }
    for (const entry of path) resolved.add(entry);
  }
  const roots: CommentNode[] = [];
  for (const node of nodes.values()) {
    const parent = parents.get(node);
    if (parent) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
}
