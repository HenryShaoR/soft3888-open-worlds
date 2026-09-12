import React, { useState } from "react";
import { Modal } from "../UI/Modal";
import { Button } from "../UI/Button";
import { Link2, ExternalLink } from "lucide-react";

export interface InsertLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (url: string, text: string) => void;
  initialText?: string;
  initialUrl?: string;
  zIndex?: string;
}

export function InsertLinkModal({
  isOpen,
  onClose,
  onInsert,
  initialText = "",
  initialUrl = "",
  zIndex,
}: InsertLinkModalProps) {
  const [url, setUrl] = useState(initialUrl);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState("");

  const resetForm = () => {
    setUrl(initialUrl);
    setText(initialText);
    setError("");
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError("Please enter a destination URL.");
      return;
    }

    // Auto prepend https:// if missing
    let formattedUrl = trimmedUrl;
    if (!/^https?:\/\//i.test(formattedUrl) && !formattedUrl.startsWith("/") && !formattedUrl.startsWith("#")) {
      formattedUrl = `https://${formattedUrl}`;
    }

    onInsert(formattedUrl, text.trim() || formattedUrl);
    resetForm();
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={
        <div className="flex items-center gap-2">
          <Link2 className="h-5 w-5 text-[#8d74ff]" />
          <span>Insert Hyperlink</span>
        </div>
      }
      description="Add a web link or wiki reference without needing markdown syntax."
      maxWidth="md"
      zIndex={zIndex}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#aaa7b8] mb-1.5">
            Display Text
          </label>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. The Imperial Archive"
            className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-[#efedf4] placeholder-[#6e727e] outline-none transition focus:border-[#8d74ff]/60 focus:bg-white/[0.08]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#aaa7b8] mb-1.5">
            Destination URL <span className="text-[#ff7b92]">*</span>
          </label>
          <input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError("");
            }}
            placeholder="https://example.com/lore"
            autoFocus
            className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-[#efedf4] placeholder-[#6e727e] outline-none transition focus:border-[#8d74ff]/60 focus:bg-white/[0.08]"
          />
        </div>

        {error && <p className="text-xs font-medium text-red-400">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            leftIcon={<ExternalLink className="h-4 w-4" />}
          >
            Insert Link
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default InsertLinkModal;
