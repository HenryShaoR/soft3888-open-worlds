import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export interface MarkdownPreviewProps {
  content?: string;
  className?: string;
}

export function MarkdownPreview({
  content,
  className = "",
}: MarkdownPreviewProps) {
  const text = content ?? "";

  if (!text.trim()) {
    return null;
  }

  return (
    <div className={`prose prose-invert max-w-none ${className}`.trim()}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}

export { ReactMarkdown };
export default MarkdownPreview;
