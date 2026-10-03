import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, apiMutate } from "../../utils/apiCache";
import { applyComment, type WorldComment } from "./commentTypes";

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
    apiGet<{ comments: WorldComment[] }>(`${API_URL}/worlds/${worldId}/comments`, {
      cache: "no-store", signal: controller.signal,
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
    return () => { active.current = false; controller.abort(); };
  }, [worldId, retry]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setRetry((value) => value + 1);
  }, []);

  const mutate = useCallback(async (method: "POST" | "PATCH" | "DELETE", id?: number, content?: string, replyTo: number | null = null) => {
    const url = method === "POST" ? `${API_URL}/worlds/${worldId}/comments` : `${API_URL}/comments/${id}`;
    const response = await apiMutate(url, {
      method,
      ...(content !== undefined ? {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(method === "POST" ? { content, reply_to: replyTo } : { content }),
      } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not save comment");
    if (!active.current) return;
    if (method === "DELETE") setComments((items) => items.filter((item) => item.comment_id !== id)
      .map((item) => item.reply_to === id ? { ...item, reply_to: null } : item));
    else setComments((items) => {
      const current = items.find((item) => item.comment_id === data.comment.comment_id);
      if (method === "PATCH" && !current) return items;
      return applyComment(items, current ? { ...data.comment, reply_to: current.reply_to, like_count: current.like_count,
        liked_by_current_user: current.liked_by_current_user } : data.comment);
    });
  }, [worldId]);

  const pendingLikes = useRef(new Set<number>());
  const setLike = useCallback(async (id: number, liked: boolean) => {
    if (pendingLikes.current.has(id)) return;
    pendingLikes.current.add(id);
    try {
      const response = await apiMutate(`${API_URL}/comments/${id}/like`, { method: liked ? "POST" : "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || `Could not update like (HTTP ${response.status}${
        typeof data?.detail === "string" ? `: ${data.detail}` : ""
      })`);
      if (!Number.isSafeInteger(data?.like_count) || data.like_count < 0
        || typeof data.liked_by_current_user !== "boolean") {
        throw new Error("Server returned an invalid like response");
      }
      if (active.current) setComments((items) => items.map((item) => item.comment_id === id
        ? { ...item, like_count: data.like_count, liked_by_current_user: data.liked_by_current_user } : item));
    } finally {
      pendingLikes.current.delete(id);
    }
  }, []);

  return {
    comments, loading, error, reload, setLike,
    create: (content: string, replyTo: number | null = null) => mutate("POST", undefined, content, replyTo),
    edit: (id: number, content: string) => mutate("PATCH", id, content),
    remove: (id: number) => mutate("DELETE", id),
  };
}
