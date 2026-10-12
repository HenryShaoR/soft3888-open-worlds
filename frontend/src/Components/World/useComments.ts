import { useEffect, useRef, useState } from "react";
import { apiGet, apiMutate } from "../../utils/apiCache";
import {
  applyComment,
  type CommentActions,
  type CommentLikeResponse,
  type CommentResponse,
  type CommentsResponse,
  type WorldComment,
} from "./commentTypes";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export function useComments(worldId: number) {
  const [comments, setComments] = useState<WorldComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const active = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    active.current = true;
    apiGet<CommentsResponse>(`${API_URL}/worlds/${worldId}/comments`, {
      cache: "no-store",
      signal: controller.signal,
    }).then((data) => {
      if (controller.signal.aborted) return;
      setComments(data.comments);
      setError(null);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Could not load comments");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [worldId, retry]);

  function reload() {
    setLoading(true);
    setError(null);
    setRetry((value) => value + 1);
  }

  async function mutate<T>(
    path: string,
    method: "POST" | "PATCH" | "DELETE",
    update: (comments: WorldComment[], response: T) => WorldComment[],
    body?: object,
  ) {
    const response = await apiMutate(`${API_URL}${path}`, {
      method,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = typeof data?.detail === "string" ? `: ${data.detail}` : "";
      throw new Error(data?.error || `Could not update comment (HTTP ${response.status}${detail})`);
    }
    const isLike = path.endsWith("/like");
    if (!data || (!isLike && (method === "DELETE" ? data.success !== true : !data.comment))) {
      throw new Error("Server returned an invalid comment response");
    }
    if (isLike && (!Number.isSafeInteger(data?.like_count) || data.like_count < 0
      || typeof data.liked_by_current_user !== "boolean")) {
      throw new Error("Server returned an invalid like response");
    }
    if (active.current) setComments((comments) => update(comments, data as T));
  }

  const actions: CommentActions = {
    create: (content, replyTo = null) => mutate<CommentResponse>(
      `/worlds/${worldId}/comments`,
      "POST",
      (comments, { comment }) => applyComment(comments, comment),
      { content, reply_to: replyTo },
    ),
    edit: (id, content) => mutate<CommentResponse>(
      `/comments/${id}`,
      "PATCH",
      // Edit responses must not restore deleted comments or overwrite newer likes.
      (comments, { comment }) => comments.map((current) => current.comment_id === id
        ? {
            ...current,
            content: comment.content,
            updated_at: comment.updated_at,
            updated_version: comment.updated_version,
            updated_version_name: comment.updated_version_name,
          }
        : current),
      { content },
    ),
    remove: (id) => mutate(
      `/comments/${id}`,
      "DELETE",
      (comments) => comments
        .filter((comment) => comment.comment_id !== id)
        .map((comment) => comment.reply_to === id ? { ...comment, reply_to: null } : comment),
    ),
    toggleLike: (id) => mutate<CommentLikeResponse>(
      `/comments/${id}/like`,
      "POST",
      (comments, likes) => comments.map((comment) => comment.comment_id === id
        ? { ...comment, like_count: likes.like_count, liked_by_current_user: likes.liked_by_current_user }
        : comment),
    ),
  };

  return { comments, loading, error, reload, actions };
}
