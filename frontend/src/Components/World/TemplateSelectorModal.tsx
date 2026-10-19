import { useState } from "react";
import { Modal } from "../UI/Modal.tsx";
import { Button } from "../UI/Button.tsx";
import { BookOpen, PlusCircle } from "lucide-react";
import { MarkdownEditor } from "../Markdown/MarkdownEditor.tsx";
import { LORE_TEMPLATES, type LoreTemplate } from "./markdownTemplates.tsx";

export interface TemplateSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTemplate: (content: string, mode: "replace" | "append") => void;
  zIndex?: string;
}

export function TemplateSelectorModal({
  isOpen,
  onClose,
  onSelectTemplate,
  zIndex,
}: TemplateSelectorModalProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<LoreTemplate>(
    LORE_TEMPLATES[0]
  );
  const [insertMode, setInsertMode] = useState<"replace" | "append">("replace");

  const handleApply = () => {
    onSelectTemplate(selectedTemplate.content, insertMode);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-brand-primary" />
          <span>World Lore Starter Templates</span>
        </div>
      }
      description="Select a guided framework to jumpstart your realm codex."
      maxWidth="3xl"
      zIndex={zIndex}
    >
      <div className="space-y-4">
        {/* Template Choice Cards */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2">
            1. Select Template Framework
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {LORE_TEMPLATES.map((tmpl) => {
              const isSelected = selectedTemplate.id === tmpl.id;
              return (
                <div
                  key={tmpl.id}
                  onClick={() => setSelectedTemplate(tmpl)}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-all duration-200 cursor-pointer select-none ${
                    isSelected
                      ? "border-brand-primary bg-brand-primary/15 ring-2 ring-brand-primary/40 shadow-brand-glow/20"
                      : "border-white/[0.08] bg-white/[0.03] hover:border-white/[0.18] hover:bg-white/[0.06]"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] border border-white/[0.08] mt-0.5">
                      {tmpl.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <h4 className="truncate text-xs font-bold text-white">
                          {tmpl.name}
                        </h4>
                        <span className="text-2xs font-medium text-brand-primary bg-brand-primary/10 px-1.5 py-0.5 rounded">
                          {tmpl.category}
                        </span>
                      </div>
                      <p className="text-xs text-text-muted leading-relaxed line-clamp-2">
                        {tmpl.description}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Preview of Selected Template */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2">
            2. Template Preview
          </label>
          <div className="max-h-56 overflow-y-auto rounded-xl border border-white/[0.08] bg-dark-950 p-4 text-xs">
            <MarkdownEditor value={selectedTemplate.content} readOnly minHeight="120px" />
          </div>
        </div>

        {/* Insertion Mode Choice */}
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-2">
            3. Insertion Option
          </label>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label
              className={`flex items-center gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-all ${
                insertMode === "replace"
                  ? "border-brand-primary bg-brand-primary/10 text-white font-semibold"
                  : "border-white/[0.06] text-text-muted hover:bg-white/[0.03]"
              }`}
            >
              <input
                type="radio"
                name="insertMode"
                value="replace"
                checked={insertMode === "replace"}
                onChange={() => setInsertMode("replace")}
                className="accent-brand-primary"
              />
              <span>Replace entire text</span>
            </label>

            <label
              className={`flex items-center gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-all ${
                insertMode === "append"
                  ? "border-brand-primary bg-brand-primary/10 text-white font-semibold"
                  : "border-white/[0.06] text-text-muted hover:bg-white/[0.03]"
              }`}
            >
              <input
                type="radio"
                name="insertMode"
                value="append"
                checked={insertMode === "append"}
                onChange={() => setInsertMode("append")}
                className="accent-brand-primary"
              />
              <span>Append to existing text</span>
            </label>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleApply}
            leftIcon={<PlusCircle className="h-4 w-4" />}
          >
            Insert {selectedTemplate.name}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
