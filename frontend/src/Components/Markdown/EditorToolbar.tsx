import type { Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  List,
  ListOrdered,
  Quote,
  Minus,
  Table as TableIcon,
  Link2,
  Image as ImageIcon,
  Undo2,
  Redo2,
  RemoveFormatting,
  Maximize2,
  Minimize2,
  Code2,
  Sparkles,
} from "lucide-react";

export interface EditorToolbarProps {
  editor: Editor | null;
  onOpenLinkModal: () => void;
  onOpenImageModal: () => void;
  onOpenTemplateModal: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isRawMode: boolean;
  onToggleRawMode: () => void;
  showTemplates?: boolean;
}

export function EditorToolbar({
  editor,
  onOpenLinkModal,
  onOpenImageModal,
  onOpenTemplateModal,
  isFullscreen,
  onToggleFullscreen,
  isRawMode,
  onToggleRawMode,
  showTemplates = true,
}: EditorToolbarProps) {
  if (!editor) return null;

  const getCurrentHeadingValue = () => {
    if (editor.isActive("heading", { level: 1 })) return "h1";
    if (editor.isActive("heading", { level: 2 })) return "h2";
    if (editor.isActive("heading", { level: 3 })) return "h3";
    return "p";
  };

  const handleHeadingChange = (value: string) => {
    if (value === "p") {
      editor.chain().focus().setParagraph().run();
    } else if (value === "h1") {
      editor.chain().focus().toggleHeading({ level: 1 }).run();
    } else if (value === "h2") {
      editor.chain().focus().toggleHeading({ level: 2 }).run();
    } else if (value === "h3") {
      editor.chain().focus().toggleHeading({ level: 3 }).run();
    }
  };

  const buttonClass = (isActive: boolean = false, isDisabled: boolean = false) =>
    `flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer select-none ${isDisabled
      ? "opacity-30 cursor-not-allowed pointer-events-none text-[#717684]"
      : isActive
        ? "bg-[#8d74ff]/25 text-[#d8cbff] border border-[#8d74ff]/40 shadow-sm"
        : "text-[#a2a6b5] hover:bg-white/[0.08] hover:text-white border border-transparent"
    }`;

  const isInTable = editor.isActive("table");

  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.08] bg-[#0e121b] px-3 py-2 text-xs">
      {/* Left Formatting Cluster */}
      <div className="flex flex-wrap items-center gap-1">
        {/* Headings Dropdown */}
        <select
          value={getCurrentHeadingValue()}
          onChange={(e) => handleHeadingChange(e.target.value)}
          disabled={isRawMode}
          className="h-8 rounded-lg border border-white/[0.1] bg-white/[0.05] px-2.5 text-xs font-semibold text-[#e1def0] outline-none hover:bg-white/[0.08] focus:border-[#8d74ff]/60 disabled:opacity-40 cursor-pointer"
          aria-label="Text style"
        >
          <option value="p" className="bg-[#121620]">Normal Text</option>
          <option value="h1" className="bg-[#121620]">Heading 1 (Title)</option>
          <option value="h2" className="bg-[#121620]">Heading 2 (Section)</option>
          <option value="h3" className="bg-[#121620]">Heading 3 (Sub-section)</option>
        </select>

        <div className="mx-1 h-5 w-px bg-white/[0.08]" />

        {/* Inline Formatting Buttons */}
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("bold"))}
          title="Bold (Ctrl+B)"
          aria-label="Bold"
        >
          <Bold className="h-4 w-4 stroke-[2.5]" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("italic"))}
          title="Italic (Ctrl+I)"
          aria-label="Italic"
        >
          <Italic className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("underline"))}
          title="Underline (Ctrl+U)"
          aria-label="Underline"
        >
          <Underline className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("strike"))}
          title="Strikethrough"
          aria-label="Strikethrough"
        >
          <Strikethrough className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleCode().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("code"))}
          title="Inline Code"
          aria-label="Inline Code"
        >
          <Code className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          disabled={isRawMode}
          className={buttonClass(false)}
          title="Clear Formatting"
          aria-label="Clear formatting"
        >
          <RemoveFormatting className="h-4 w-4 text-[#8a8d9a]" />
        </button>

        <div className="mx-1 h-5 w-px bg-white/[0.08]" />

        {/* Lists & Block Elements */}
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("bulletList"))}
          title="Bulleted List"
          aria-label="Bulleted List"
        >
          <List className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("orderedList"))}
          title="Numbered List"
          aria-label="Numbered List"
        >
          <ListOrdered className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("blockquote"))}
          title="Quote / Lore Excerpt"
          aria-label="Blockquote"
        >
          <Quote className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          disabled={isRawMode}
          className={buttonClass(false)}
          title="Horizontal Divider"
          aria-label="Horizontal Rule"
        >
          <Minus className="h-4 w-4" />
        </button>

        {/* Table Operations */}
        <button
          type="button"
          onClick={() => {
            if (isInTable) {
              editor.chain().focus().deleteTable().run();
            } else {
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run();
            }
          }}
          disabled={isRawMode}
          className={buttonClass(isInTable)}
          title={isInTable ? "Delete Table" : "Insert 3x3 Table"}
          aria-label="Table"
        >
          <TableIcon className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px bg-white/[0.08]" />

        {/* GUI Dialog Triggers (Links & Media) */}
        <button
          type="button"
          onClick={onOpenLinkModal}
          disabled={isRawMode}
          className={buttonClass(editor.isActive("link"))}
          title="Insert Hyperlink"
          aria-label="Insert Link"
        >
          <Link2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onOpenImageModal}
          disabled={isRawMode}
          className={buttonClass(false)}
          title="Embed Image URL"
          aria-label="Embed Image"
        >
          <ImageIcon className="h-4 w-4" />
        </button>

        {/* World Lore Template Helper */}
        {showTemplates && (
          <button
            type="button"
            onClick={onOpenTemplateModal}
            disabled={isRawMode}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#8d74ff]/30 bg-[#8d74ff]/10 px-2.5 text-xs font-semibold text-[#cbbfff] hover:bg-[#8d74ff]/20 hover:text-white transition-colors cursor-pointer"
            title="Choose Lore Starter Template"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#b6a0ff]" />
            <span>Lore Templates</span>
          </button>
        )}
      </div>

      {/* Right Controls: History & View Modes */}
      <div className="flex items-center gap-1 ml-auto">
        <button
          type="button"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo() || isRawMode}
          className={buttonClass(false, !editor.can().undo() || isRawMode)}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo() || isRawMode}
          className={buttonClass(false, !editor.can().redo() || isRawMode)}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
        >
          <Redo2 className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px bg-white/[0.08]" />

        {onToggleRawMode && (
          <button
            type="button"
            onClick={onToggleRawMode}
            className={buttonClass(isRawMode)}
            title={isRawMode ? "Switch to Rich GUI Editor" : "View Raw Markdown Source"}
            aria-label="Toggle Markdown View"
          >
            <Code2 className="h-4 w-4" />
          </button>
        )}

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            className={buttonClass(isFullscreen)}
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Editor"}
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

export default EditorToolbar;
