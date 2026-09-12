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

import { createPortal } from "react-dom";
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
  const [rawText, setRawText] = useState(value);

  const containerRef = useRef<HTMLDivElement>(null);
  const isInternalChangeRef = useRef(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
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
    onUpdate: ({ editor }) => {
      isInternalChangeRef.current = true;
      // @ts-expect-error tiptap-markdown extends storage
      const markdown = editor.storage.markdown?.getMarkdown?.() || editor.getText();
      setRawText(markdown);
      onChange(markdown);
    },
  });

  // Synchronize when value changes externally (e.g. from template or reset)
  useEffect(() => {
    if (editor && !isInternalChangeRef.current && value !== rawText) {
      editor.commands.setContent(value, { emitUpdate: false });
      setRawText(value);
    }
    isInternalChangeRef.current = false;
  }, [value, editor, rawText]);

  // Synchronize editable state when disabled changes
  useEffect(() => {
    if (editor) {
      editor.setEditable(!disabled);
    }
  }, [editor, disabled]);

  // Handle Fullscreen toggle with browser Fullscreen API + portal
  const handleToggleFullscreen = () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (document.fullscreenEnabled && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => { });
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => { });
      }
    }
  };

  // Sync state if user exits browser native fullscreen (e.g. Esc or F11)
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [isFullscreen]);

  // Lock body scroll and capture Escape key when in fullscreen
  useEffect(() => {
    if (!isFullscreen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setIsFullscreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => { });
        }
      }
    };

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isFullscreen]);

  // Handle Raw Mode toggle
  const handleToggleRawMode = () => {
    if (isRawMode) {
      // Switching from Raw to GUI
      if (editor) {
        editor.commands.setContent(rawText, { emitUpdate: false });
      }
      setIsRawMode(false);
    } else {
      // Switching from GUI to Raw
      if (editor) {
        // @ts-expect-error tiptap-markdown extends storage
        const currentMd = editor.storage.markdown?.getMarkdown?.() || "";
        setRawText(currentMd);
      }
      setIsRawMode(true);
    }
  };

  const handleRawChange = (newMd: string) => {
    setRawText(newMd);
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
      setRawText(templateContent);
      onChange(templateContent);
    } else {
      // @ts-expect-error tiptap-markdown extends storage
      const currentMd = editor.storage.markdown?.getMarkdown?.() || "";
      const combined = currentMd ? `${currentMd}\n\n${templateContent}` : templateContent;
      editor.commands.setContent(combined, { emitUpdate: false });
      setRawText(combined);
      onChange(combined);
    }
  };

  // Metrics
  const plainText = editor ? editor.getText() : rawText;
  const wordCount = plainText.trim() ? plainText.trim().split(/\s+/).length : 0;
  const charCount = plainText.length;
  const readTimeMin = Math.max(1, Math.ceil(wordCount / 200));

  const editorElement = (
    <div
      ref={containerRef}
      className={`flex flex-col bg-[#0b0e16] transition-all duration-200 ${isFullscreen
        ? "fixed inset-0 z-[60] h-screen w-screen rounded-none border-0 overflow-hidden shadow-2xl"
        : "relative rounded-2xl border border-white/[0.1] hover:border-white/[0.18] focus-within:border-[#8d74ff]/60 focus-within:ring-2 focus-within:ring-[#8d74ff]/20"
        }`}
    >
      {/* Editor GUI Formatting Toolbar */}
      <EditorToolbar
        editor={editor}
        onOpenLinkModal={() => setIsLinkModalOpen(true)}
        onOpenImageModal={() => setIsImageModalOpen(true)}
        onOpenTemplateModal={() => setIsTemplateModalOpen(true)}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        isRawMode={isRawMode}
        onToggleRawMode={handleToggleRawMode}
        showTemplates={showTemplates}
      />

      {/* Editor Content Area */}
      <div className={`flex-1 min-h-0 overflow-y-auto w-full ${isFullscreen ? "tiptap-fullscreen" : ""}`}>
        {isRawMode ? (
          <textarea
            value={rawText}
            onChange={(e) => handleRawChange(e.target.value)}
            disabled={disabled}
            placeholder={placeholder}
            className={`w-full bg-transparent p-5 font-mono text-sm text-[#e4e2ef] placeholder-[#6b6f7d] outline-none resize-none leading-relaxed ${isFullscreen
              ? "h-full max-w-5xl mx-auto block p-6 md:p-10 text-base"
              : "h-full"
              }`}
            style={{ minHeight: isFullscreen ? "100%" : minHeight }}
          />
        ) : (
          <div
            className={`tiptap-wrapper ${isFullscreen
              ? "max-w-5xl mx-auto w-full p-6 md:p-10 min-h-full"
              : "p-5"
              }`}
          >
            <EditorContent editor={editor} className={isFullscreen ? "min-h-full" : ""} />
          </div>
        )}
      </div>

      {/* Bottom Status Bar with Metrics & Guidance */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] bg-[#090c13] px-4 py-2 text-[11px] text-[#787c8b] shrink-0">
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

        <div className="flex items-center gap-3">
          {showTemplates && (
            <button
              type="button"
              onClick={() => setIsTemplateModalOpen(true)}
              className="flex items-center gap-1 text-[#b59cff] hover:text-white cursor-pointer transition-colors"
            >
              <BookOpen className="h-3 w-3" />
              <span>Need inspiration? Insert a Template</span>
            </button>
          )}
        </div>
      </div>

      {/* Link Insertion Modal */}
      <InsertLinkModal
        isOpen={isLinkModalOpen}
        onClose={() => setIsLinkModalOpen(false)}
        onInsert={handleInsertLink}
        initialText={editor ? editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to) : ""}
        zIndex={isFullscreen ? "z-[70]" : "z-50"}
      />

      {/* Image Insertion Modal */}
      <InsertImageModal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        onInsert={handleInsertImage}
        zIndex={isFullscreen ? "z-[70]" : "z-50"}
      />

      {/* Lore Starter Templates Modal */}
      <TemplateSelectorModal
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        onSelectTemplate={handleSelectTemplate}
        zIndex={isFullscreen ? "z-[70]" : "z-50"}
      />
    </div>
  );

  return (
    <>
      {isFullscreen && (
        <div
          className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] flex items-center justify-center text-xs text-[#8c90a2] p-6 transition-all"
          style={{ minHeight }}
        >
          <span>Editor is open in fullscreen mode</span>
        </div>
      )}
      {isFullscreen ? createPortal(editorElement, document.body) : editorElement}
    </>
  );
}

export default RichMarkdownEditor;
