import { useId, useRef, useState } from "react";
import { Button } from "../UI/Button";

interface CommentFormProps {
  initialContent?: string;
  mode?: "comment" | "edit" | "reply";
  onSubmit: (content: string) => Promise<void>;
  onCancel?: () => void;
}

export function CommentForm({ initialContent = "", onSubmit, onCancel, mode = onCancel ? "edit" : "comment" }: CommentFormProps) {
  const id = useId();
  const pending = useRef(false);
  const [content, setContent] = useState(initialContent);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="space-y-3" onSubmit={async (event) => {
      event.preventDefault();
      if (!content.trim() || pending.current) return;
      pending.current = true;
      setSubmitting(true);
      setError(null);
      try {
        await onSubmit(content.trim());
        if (!onCancel) setContent("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save comment");
      } finally {
        pending.current = false;
        setSubmitting(false);
      }
    }}>
      <label htmlFor={id} className="block text-sm font-semibold text-white">
        {mode === "reply" ? "Write a reply" : mode === "edit" ? "Edit comment" : "Add a comment"}
      </label>
      <textarea id={id} rows={mode === "reply" ? 2 : 3} autoFocus={mode !== "comment"} value={content} onChange={(event) => setContent(event.target.value)}
        disabled={submitting} placeholder={mode === "reply" ? "Write a reply..." : "Write a comment..."}
        className="w-full rounded-xl border border-white/10 bg-[#121622] p-3 text-sm text-white placeholder-[#686c7c] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff] disabled:opacity-50" />
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && <Button type="button" variant="secondary" size="sm" disabled={submitting} onClick={onCancel}>Cancel</Button>}
        <Button type="submit" size="sm" isLoading={submitting} disabled={!content.trim()}>
          {mode === "reply" ? "Reply" : mode === "edit" ? "Save" : "Comment"}
        </Button>
      </div>
    </form>
  );
}
