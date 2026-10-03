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

  const mutate = useCallback(async (method: "POST" | "PATCH" | "DELETE", id?: number, content?: string) => {
    const url = method === "POST" ? `${API_URL}/worlds/${worldId}/comments` : `${API_URL}/comments/${id}`;
    const response = await apiMutate(url, {
      method,
      ...(content !== undefined ? {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content }),
      } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not save comment");
    if (!active.current) return;
    if (method === "DELETE") setComments((items) => items.filter((item) => item.comment_id !== id));
    else setComments((items) => applyComment(items, data.comment));
  }, [worldId]);

  return {
    comments, loading, error, reload,
    create: (content: string) => mutate("POST", undefined, content),
    edit: (id: number, content: string) => mutate("PATCH", id, content),
    remove: (id: number) => mutate("DELETE", id),
  };
}
