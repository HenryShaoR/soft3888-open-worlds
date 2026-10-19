import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../UI/Button";

interface CommentFormProps {
  initialContent?: string;
  mode?: "comment" | "edit" | "reply";
  onSubmit: (content: string) => Promise<void>;
  onCancel?: () => void;
}

export function CommentForm({
  initialContent = "",
  onSubmit,
  onCancel,
  mode = "comment",
}: CommentFormProps) {
  const id = useId();
  const pending = useRef(false);
  const [content, setContent] = useState(initialContent);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmedContent = content.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmedContent || pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(trimmedContent);
      if (mode === "comment") setContent("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save comment");
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={handleSubmit}>
      <label htmlFor={id} className="block text-sm font-semibold text-white">
        {mode === "reply" ? "Write a reply" : mode === "edit" ? "Edit comment" : "Add a comment"}
      </label>
      <textarea
        id={id}
        rows={mode === "reply" ? 2 : 3}
        autoFocus={mode !== "comment"}
        value={content}
        onChange={(event) => setContent(event.target.value)}
        disabled={submitting}
        placeholder={mode === "reply" ? "Write a reply..." : "Write a comment..."}
        className="w-full rounded-xl border border-white/10 bg-surface-modal p-3 text-sm text-white placeholder-text-subtle focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary disabled:opacity-50"
      />
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="secondary" size="sm" disabled={submitting} onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" isLoading={submitting} disabled={!trimmedContent}>
          {mode === "reply" ? "Reply" : mode === "edit" ? "Save" : "Comment"}
        </Button>
      </div>
    </form>
  );
}
