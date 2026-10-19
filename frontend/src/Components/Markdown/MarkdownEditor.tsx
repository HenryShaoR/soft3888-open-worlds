import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  MDXEditor,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  linkPlugin,
  linkDialogPlugin,
  imagePlugin,
  tablePlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  toolbarPlugin,
  UndoRedo,
  BoldItalicUnderlineToggles,
  StrikeThroughSupSubToggles,
  CodeToggle,
  ListsToggle,
  BlockTypeSelect,
  CreateLink,
  InsertImage,
  InsertTable,
  InsertThematicBreak,
  InsertCodeBlock,
  DiffSourceToggleWrapper,
  Separator,
  type MDXEditorMethods,
} from "@mdxeditor/editor";
import { Clock, Hash, FileText, Maximize2, Minimize2 } from "lucide-react";

export interface RichMarkdownEditorProps {
  value?: string;
  markdown?: string;
  content?: string;
  onChange?: (markdown: string) => void;
  placeholder?: string;
  minHeight?: string;
  disabled?: boolean;
  readOnly?: boolean;

  className?: string;
  contentEditableClassName?: string;
}

const ALL_LANGUAGES = {
  js: "JavaScript",
  ts: "TypeScript",
  css: "CSS",
  html: "HTML",
  python: "Python",
  json: "JSON",
  sql: "SQL",
  markdown: "Markdown",
  txt: "Plain Text",
};

export function MarkdownEditor({
  value,
  markdown,
  content,
  onChange,
  placeholder = "Write your world overview, history, magic rules, or faction lore...",
  minHeight = "280px",
  disabled = false,
  readOnly = false,

  className = "",
  contentEditableClassName = "",
}: RichMarkdownEditorProps) {
  const text = value ?? markdown ?? content ?? "";
  const isReadOnly = readOnly || disabled;

  if (readOnly) {
    if (!text.trim()) return null;
    return <ReadOnlyMarkdown key={text} text={text} className={className} contentEditableClassName={contentEditableClassName} />;
  }

  return (
    <EditableMDXEditor
      text={text}
      onChange={onChange}
      placeholder={placeholder}
      minHeight={minHeight}
      isReadOnly={isReadOnly}
      className={className}
      contentEditableClassName={contentEditableClassName}
    />
  );
}

function ReadOnlyMarkdown({ text, className, contentEditableClassName }: {
  text: string;
  className: string;
  contentEditableClassName: string;
}) {
  const [failed, setFailed] = useState(false);
  // ReadOnly plugins: lightweight, non-interactive rendering
  const readOnlyPlugins = useMemo(
    () => [
      headingsPlugin(),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      linkPlugin(),
      imagePlugin(),
      tablePlugin(),
      codeBlockPlugin({ defaultCodeBlockLanguage: "txt" }),
      codeMirrorPlugin({ codeBlockLanguages: ALL_LANGUAGES }),
    ],
    []
  );

  return (
    <div className={`mdxeditor-readOnly dark-theme ${className}`.trim()}>
      {failed ? (
        <div className={`whitespace-pre-wrap break-words text-sm text-[#dcd8ea] ${contentEditableClassName}`.trim()}>{text}</div>
      ) : (
        <MDXEditor
          markdown={text}
          readOnly={true}
          onError={() => setFailed(true)}
          plugins={readOnlyPlugins}
          contentEditableClassName={`prose prose-invert max-w-none text-sm text-text-secondary leading-relaxed ${contentEditableClassName}`.trim()}
        />
      )}
    </div>
  );
}

interface EditableMDXEditorProps {
  text: string;
  onChange?: (markdown: string) => void;
  placeholder: string;
  minHeight: string;
  isReadOnly: boolean;
  className: string;
  contentEditableClassName: string;
}

function FullscreenButton({
  isFullscreen,
  onToggle,
}: {
  isFullscreen: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
      title={isFullscreen ? "Exit Fullscreen (Esc)" : "Toggle Fullscreen"}
      aria-label="Toggle Fullscreen"
    >
      {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
    </button>
  );
}

function EditableMDXEditor({
  text,
  onChange,
  placeholder,
  minHeight,
  isReadOnly,
  className,
  contentEditableClassName,
}: EditableMDXEditorProps) {
  const [internalText, setInternalText] = useState(text);

  const [isFullscreen, setIsFullscreen] = useState(false);

  const editorRef = useRef<MDXEditorMethods>(null);
  const lastEmittedValueRef = useRef(text);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync external text prop changes into editor
  useEffect(() => {
    if (text !== lastEmittedValueRef.current) {
      lastEmittedValueRef.current = text;
      setInternalText(text);
      editorRef.current?.setMarkdown(text);
    }
  }, [text]);

  const handleChange = (newMarkdown: string) => {
    lastEmittedValueRef.current = newMarkdown;
    setInternalText(newMarkdown);
    onChange?.(newMarkdown);
  };

  // Fullscreen handlers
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



  // Metrics
  const wordCount = internalText.trim() ? internalText.trim().split(/\s+/).length : 0;
  const charCount = internalText.length;
  const readTimeMin = Math.max(1, Math.ceil(wordCount / 200));

  const editablePlugins = useMemo(
    () => [
      headingsPlugin(),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      markdownShortcutPlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      imagePlugin(),
      tablePlugin(),
      codeBlockPlugin({ defaultCodeBlockLanguage: "txt" }),
      codeMirrorPlugin({ codeBlockLanguages: ALL_LANGUAGES }),
      diffSourcePlugin({ viewMode: "rich-text" }),
      toolbarPlugin({
        toolbarContents: () => (
          <>
            <DiffSourceToggleWrapper options={["rich-text", "source"]}>
            <UndoRedo />
            <Separator />
            <BoldItalicUnderlineToggles />
            <StrikeThroughSupSubToggles options={["Strikethrough"]} />
            <CodeToggle />
            <Separator />
            <ListsToggle />
            <Separator />
            <BlockTypeSelect />
            <Separator />
            <CreateLink />
            <InsertImage />
            <InsertTable />
            <InsertThematicBreak />
            <InsertCodeBlock />
            </DiffSourceToggleWrapper>
            <Separator />
            <FullscreenButton isFullscreen={isFullscreen} onToggle={handleToggleFullscreen} />
          </>
        ),
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isFullscreen]
  );

  const editorElement = (
    <div
      ref={containerRef}
      className={`dark-theme dark-editor flex flex-col bg-dark-900 transition-all duration-200 ${isFullscreen
        ? "fixed inset-0 z-[60] h-screen w-screen rounded-none border-0 overflow-hidden shadow-2xl"
        : `relative rounded-2xl border border-white/[0.1] hover:border-white/[0.18] focus-within:border-brand-primary/60 focus-within:ring-2 focus-within:ring-brand-primary/20 ${className}`
        }`.trim()}
    >
      {/* Editor Content Area */}
      <div
        className="flex-1 min-h-0 overflow-y-auto w-full"
        style={{ minHeight: isFullscreen ? "100%" : minHeight }}
      >
        <MDXEditor
          ref={editorRef}
          markdown={text}
          onChange={handleChange}
          readOnly={isReadOnly}
          placeholder={placeholder}
          plugins={editablePlugins}
          contentEditableClassName={`p-5 prose prose-invert max-w-none text-sm leading-relaxed text-text-primary ${isFullscreen ? "max-w-5xl mx-auto p-8 text-base" : ""
            } ${contentEditableClassName}`.trim()}
          className="dark-theme"
        />
      </div>

      {/* Bottom Status Bar with Metrics & Inspiration Template Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] bg-dark-950 px-4 py-2 text-xs text-text-muted shrink-0">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 font-medium">
            <FileText className="h-3 w-3 text-brand-300" />
            <strong className="text-text-secondary">{wordCount}</strong> words
          </span>
          <span className="flex items-center gap-1.5 font-medium">
            <Hash className="h-3 w-3 text-cyan-400" />
            <strong className="text-text-secondary">{charCount}</strong> chars
          </span>
          <span className="flex items-center gap-1.5 font-medium hidden sm:flex">
            <Clock className="h-3 w-3 text-amber-400" />
            ~{readTimeMin} min read
          </span>
        </div>

      </div>
    </div>
  );

  return (
    <>
      {isFullscreen && (
        <div
          className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] flex items-center justify-center text-xs text-text-muted p-6 transition-all"
          style={{ minHeight }}
        >
          <span>Editor is open in fullscreen mode</span>
        </div>
      )}
      {isFullscreen ? createPortal(editorElement, document.body) : editorElement}
    </>
  );
}

export default MarkdownEditor;
