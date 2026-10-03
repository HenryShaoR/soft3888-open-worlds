export interface WorldComment {
  comment_id: number;
  world_id: number;
  reply_to: number | null;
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


export interface CommentActions {
  create: (content: string, replyTo?: number | null) => Promise<void>;
  edit: (id: number, content: string) => Promise<void>;
  remove: (id: number) => Promise<void>;
  like: (id: number, liked: boolean) => Promise<void>;
}

export interface CommentNode {
  comment: WorldComment;
  replies: CommentNode[];
}

/** O(n) indexing/linking. Invalid parents and cycles are promoted to roots. */
export function buildCommentTree(comments: WorldComment[]): CommentNode[] {
  const nodes = new Map(comments.map((comment) => [comment.comment_id, { comment, replies: [] } as CommentNode]));
  const parents = new Map<number, number | null>();
  for (const { comment } of nodes.values()) {
    const parent = nodes.get(comment.reply_to ?? -1)?.comment;
    parents.set(comment.comment_id, parent && parent.comment_id !== comment.comment_id
      && parent.world_id === comment.world_id ? parent.comment_id : null);
  }
  const resolved = new Set<number>();
  for (const id of nodes.keys()) {
    const path = new Set<number>();
    let current: number | null = id;
    while (current !== null && !resolved.has(current)) {
      if (path.has(current)) { parents.set(current, null); break; }
      path.add(current);
      current = parents.get(current) ?? null;
    }
    for (const entry of path) resolved.add(entry);
  }
  const roots: CommentNode[] = [];
  for (const [id, node] of nodes) {
    const parent = parents.get(id);
    if (parent == null) roots.push(node);
    else nodes.get(parent)!.replies.push(node);
  }
  return roots;
}
