import { useState, useEffect, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableHeader } from "@tiptap/extension-table-header";
import { TableCell } from "@tiptap/extension-table-cell";
import { Markdown } from "tiptap-markdown";

import { EditorToolbar } from "./EditorToolbar";
import { InsertLinkModal } from "./InsertLinkModal";
import { InsertImageModal } from "./InsertImageModal";
import { TemplateSelectorModal } from "./TemplateSelectorModal";
import { BookOpen, Clock, Hash, FileText } from "lucide-react";

export interface RichMarkdownEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  minHeight?: string;
  disabled?: boolean;
  showTemplates?: boolean;
}

export function RichMarkdownEditor({
  value,
  onChange,
  placeholder = "Write your world overview, history, magic rules, or faction lore...",
  minHeight = "280px",
  disabled = false,
  showTemplates = true,
}: RichMarkdownEditorProps) {
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRawMode, setIsRawMode] = useState(false);
  const rawText = value;

  const containerRef = useRef<HTMLDivElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // These extensions are configured separately below.
        link: false,
        underline: false,
        heading: {
          levels: [1, 2, 3, 4],
        },
      }),
      Underline,
      Placeholder.configure({
        placeholder,
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "text-[#8d74ff] underline hover:text-[#b5a0ff] transition-colors cursor-pointer",
        },
      }),
      Image.configure({
        inline: true,
        HTMLAttributes: {
          class: "rounded-xl max-h-96 my-4 border border-white/10 shadow-lg object-contain",
        },
      }),
      Table.configure({
        resizable: true,
        HTMLAttributes: {
          class: "border-collapse table-auto w-full my-4 border border-white/15 rounded-lg overflow-hidden",
        },
      }),
      TableRow,
      TableHeader.configure({
        HTMLAttributes: {
          class: "border border-white/10 bg-white/[0.06] p-2 text-left font-bold text-white text-xs",
        },
      }),
      TableCell.configure({
        HTMLAttributes: {
          class: "border border-white/10 p-2 text-xs text-[#dcd9e8]",
        },
      }),
      Markdown.configure({
        html: false,
        tightLists: true,
        bulletListMarker: "-",
        linkify: true,
        breaks: false,
      }),
    ],
    content: value,
    editable: !disabled,
    onCreate: ({ editor }) => {
      // Navigation can deliver an accepted draft during the editor's initial
      // mount. Tiptap's initial content may predate that latest value.
      editor.commands.setContent(value, { emitUpdate: false });
    },
    onUpdate: ({ editor }) => {
      // @ts-expect-error tiptap-markdown extends storage
      const markdown = editor.storage.markdown?.getMarkdown?.() || editor.getText();
      onChange(markdown);
    },
  });

  // Synchronize when value changes externally (e.g. from template or reset)
  useEffect(() => {
    if (editor) {
      // The parent value is the single source of truth for both editor modes.
      // @ts-expect-error tiptap-markdown extends storage
      const editorMarkdown = editor.storage.markdown?.getMarkdown?.() ?? editor.getText();
      if (value !== editorMarkdown) editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [value, editor]);

  // Synchronize editable state when disabled changes
  useEffect(() => {
    if (editor) {
      editor.setEditable(!disabled);
    }
  }, [editor, disabled]);

  // Handle Raw Mode toggle
  const handleToggleRawMode = () => {
    if (isRawMode) {
      // Switching from Raw to GUI
      if (editor) {
        editor.commands.setContent(rawText, { emitUpdate: false });
      }
      setIsRawMode(false);
    } else {
      // Visual edits already update the parent value through onUpdate.
      setIsRawMode(true);
    }
  };

  const handleRawChange = (newMd: string) => {
    onChange(newMd);
  };

  // GUI Dialog Handlers
  const handleInsertLink = (url: string, text?: string) => {
    if (!editor) return;
    if (text && !editor.state.selection.empty) {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: url })
        .run();
    } else if (text) {
      editor
        .chain()
        .focus()
        .insertContent(`<a href="${url}">${text}</a>`)
        .run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: url })
        .run();
    }
  };

  const handleInsertImage = (url: string, alt?: string, title?: string) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .setImage({ src: url, alt: alt || "", title: title || "" })
      .run();
  };

  const handleSelectTemplate = (templateContent: string, mode: "replace" | "append") => {
    if (!editor) return;
    if (mode === "replace") {
      editor.commands.setContent(templateContent, { emitUpdate: false });
      onChange(templateContent);
    } else {
      // @ts-expect-error tiptap-markdown extends storage
      const currentMd = editor.storage.markdown?.getMarkdown?.() || "";
      const combined = currentMd ? `${currentMd}\n\n${templateContent}` : templateContent;
      editor.commands.setContent(combined, { emitUpdate: false });
      onChange(combined);
    }
  };

  // Metrics
  const plainText = editor ? editor.getText() : rawText;
  const wordCount = plainText.trim() ? plainText.trim().split(/\s+/).length : 0;
  const charCount = plainText.length;
  const readTimeMin = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col rounded-2xl border transition-all duration-200 bg-[#0b0e16] ${isFullscreen
          ? "fixed inset-4 z-50 shadow-[0_0_100px_rgba(0,0,0,0.85)] border-[#8d74ff]/50 ring-4 ring-[#8d74ff]/20"
          : "border-white/[0.1] hover:border-white/[0.18] focus-within:border-[#8d74ff]/60 focus-within:ring-2 focus-within:ring-[#8d74ff]/20"
        }`}
    >
      {/* Editor GUI Formatting Toolbar */}
      <EditorToolbar
        editor={editor}
        onOpenLinkModal={() => setIsLinkModalOpen(true)}
        onOpenImageModal={() => setIsImageModalOpen(true)}
        onOpenTemplateModal={() => setIsTemplateModalOpen(true)}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
        isRawMode={isRawMode}
        onToggleRawMode={handleToggleRawMode}
        showTemplates={showTemplates}
      />

      {/* Editor Content Area */}
      <div className="flex-1 overflow-y-auto" style={{ minHeight }}>
        {isRawMode ? (
          <textarea
            value={rawText}
            onChange={(e) => handleRawChange(e.target.value)}
            disabled={disabled}
            placeholder={placeholder}
            className="h-full w-full bg-transparent p-5 font-mono text-sm text-[#e4e2ef] placeholder-[#6b6f7d] outline-none resize-none leading-relaxed"
            style={{ minHeight }}
          />
        ) : (
          <div className="tiptap-wrapper p-5">
            <EditorContent editor={editor} />
          </div>
        )}
      </div>

      {/* Bottom Status Bar with Metrics & Guidance */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] bg-[#090c13] px-4 py-2 text-[11px] text-[#787c8b]">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 font-medium">
            <FileText className="h-3 w-3 text-[#b6a0ff]" />
            <strong className="text-[#d7d4e5]">{wordCount}</strong> words
          </span>
          <span className="flex items-center gap-1.5 font-medium">
            <Hash className="h-3 w-3 text-[#54d8e4]" />
            <strong className="text-[#d7d4e5]">{charCount}</strong> chars
          </span>
          <span className="flex items-center gap-1.5 font-medium hidden sm:flex">
            <Clock className="h-3 w-3 text-[#f59e0b]" />
            ~{readTimeMin} min read
          </span>
        </div>

        {showTemplates && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsTemplateModalOpen(true)}
              className="flex items-center gap-1 text-[#b59cff] hover:text-white cursor-pointer transition-colors"
            >
              <BookOpen className="h-3 w-3" />
              <span>Need inspiration? Insert a Template</span>
            </button>
          </div>
        )}
      </div>

      {/* Link Insertion Modal */}
      <InsertLinkModal
        isOpen={isLinkModalOpen}
        onClose={() => setIsLinkModalOpen(false)}
        onInsert={handleInsertLink}
        initialText={editor ? editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to) : ""}
      />

      {/* Image Insertion Modal */}
      <InsertImageModal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        onInsert={handleInsertImage}
      />

      {/* Lore Starter Templates Modal */}
      <TemplateSelectorModal
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        onSelectTemplate={handleSelectTemplate}
      />
    </div>
  );
}

export default RichMarkdownEditor;
