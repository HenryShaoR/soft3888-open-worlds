import { useMemo } from "react";

export interface MarkdownPreviewProps {
  content: string;
  className?: string;
}

export function MarkdownPreview({ content, className = "" }: MarkdownPreviewProps) {
  const renderedElements = useMemo(() => {
    if (!content) return null;

    const lines = content.split("\n");
    const elements: React.ReactNode[] = [];
    let i = 0;

    const parseInline = (text: string): React.ReactNode[] => {
      // Split by bold (**text**), inline code (`code`), and italic (*text*)
      const parts: React.ReactNode[] = [];
      const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = regex.exec(text)) !== null) {
        if (match.index > lastIndex) {
          parts.push(text.substring(lastIndex, match.index));
        }

        const token = match[0];
        if (token.startsWith("**") && token.endsWith("**")) {
          parts.push(
            <strong key={`b-${match.index}`} className="font-bold text-white">
              {token.slice(2, -2)}
            </strong>
          );
        } else if (token.startsWith("`") && token.endsWith("`")) {
          parts.push(
            <code
              key={`c-${match.index}`}
              className="rounded bg-white/[0.08] border border-white/10 px-1.5 py-0.5 font-mono text-[11px] text-[#e3a7ff]"
            >
              {token.slice(1, -1)}
            </code>
          );
        } else if (token.startsWith("*") && token.endsWith("*")) {
          parts.push(
            <em key={`i-${match.index}`} className="italic text-[#d2cef0]">
              {token.slice(1, -1)}
            </em>
          );
        }

        lastIndex = regex.lastIndex;
      }

      if (lastIndex < text.length) {
        parts.push(text.substring(lastIndex));
      }

      return parts.length > 0 ? parts : [text];
    };

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // 1. Headings
      if (trimmed.startsWith("# ")) {
        elements.push(
          <h1
            key={`h1-${i}`}
            className="text-lg font-extrabold text-white tracking-tight mt-4 mb-2 pb-1 border-b border-white/[0.08]"
          >
            {parseInline(trimmed.slice(2))}
          </h1>
        );
        i++;
        continue;
      }

      if (trimmed.startsWith("## ")) {
        elements.push(
          <h2
            key={`h2-${i}`}
            className="text-sm font-bold text-[#e4def8] tracking-tight mt-3 mb-1.5 flex items-center gap-2"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#8d74ff]" />
            <span>{parseInline(trimmed.slice(3))}</span>
          </h2>
        );
        i++;
        continue;
      }

      if (trimmed.startsWith("### ")) {
        elements.push(
          <h3
            key={`h3-${i}`}
            className="text-xs font-semibold text-[#c7abff] mt-2 mb-1"
          >
            {parseInline(trimmed.slice(4))}
          </h3>
        );
        i++;
        continue;
      }

      // 2. Table parsing
      if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
        const tableRows: string[][] = [];
        while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
          const rowText = lines[i].trim();
          // Check if separator line (| --- | --- |)
          if (!/^\|[\s\-:|]+\|$/.test(rowText)) {
            const cells = rowText
              .slice(1, -1)
              .split("|")
              .map((c) => c.trim());
            tableRows.push(cells);
          }
          i++;
        }

        if (tableRows.length > 0) {
          const headerRow = tableRows[0];
          const bodyRows = tableRows.slice(1);

          elements.push(
            <div key={`table-${i}`} className="my-3 overflow-x-auto rounded-xl border border-white/[0.1] bg-black/40">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.1] bg-white/[0.05]">
                    {headerRow.map((cell, cIdx) => (
                      <th key={cIdx} className="px-3 py-2 font-bold text-white">
                        {parseInline(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {bodyRows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-white/[0.02]">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-[#c3bfd5]">
                          {parseInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        continue;
      }

      // 3. Unordered Lists
      if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        const listItems: React.ReactNode[] = [];
        while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))) {
          const itemText = lines[i].trim().slice(2);
          listItems.push(
            <li key={`ul-item-${i}`} className="text-xs text-[#cfcbe0] leading-relaxed">
              {parseInline(itemText)}
            </li>
          );
          i++;
        }
        elements.push(
          <ul key={`ul-${i}`} className="my-2 list-disc pl-5 space-y-1">
            {listItems}
          </ul>
        );
        continue;
      }

      // 4. Ordered Lists
      if (/^\d+\.\s/.test(trimmed)) {
        const listItems: React.ReactNode[] = [];
        while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
          const itemText = lines[i].trim().replace(/^\d+\.\s/, "");
          listItems.push(
            <li key={`ol-item-${i}`} className="text-xs text-[#cfcbe0] leading-relaxed">
              {parseInline(itemText)}
            </li>
          );
          i++;
        }
        elements.push(
          <ol key={`ol-${i}`} className="my-2 list-decimal pl-5 space-y-1 text-[#b5a0ff]">
            {listItems}
          </ol>
        );
        continue;
      }

      // 5. Blockquote
      if (trimmed.startsWith("> ")) {
        elements.push(
          <blockquote
            key={`quote-${i}`}
            className="my-2 border-l-2 border-[#8d74ff] bg-[#8d74ff]/10 px-3 py-2 rounded-r-lg text-xs italic text-[#cfc9e5]"
          >
            {parseInline(trimmed.slice(2))}
          </blockquote>
        );
        i++;
        continue;
      }

      // 6. Regular Paragraph
      elements.push(
        <p key={`p-${i}`} className="text-xs text-[#beb9d1] leading-relaxed my-1.5">
          {parseInline(trimmed)}
        </p>
      );
      i++;
    }

    return elements;
  }, [content]);

  return <div className={`space-y-1 ${className}`}>{renderedElements}</div>;
}

export default MarkdownPreview;
