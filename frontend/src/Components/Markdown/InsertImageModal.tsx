import React, { useState } from "react";
import { Modal } from "../UI/Modal";
import { Button } from "../UI/Button";
import { Image as ImageIcon, CheckCircle2, AlertCircle } from "lucide-react";

export interface InsertImageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (url: string, alt?: string, title?: string) => void;
  zIndex?: string;
}

export function InsertImageModal({
  isOpen,
  onClose,
  onInsert,
  zIndex,
}: InsertImageModalProps) {
  const [url, setUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [previewError, setPreviewError] = useState(false);

  const resetForm = () => {
    setUrl("");
    setAlt("");
    setTitle("");
    setError("");
    setPreviewLoaded(false);
    setPreviewError(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleUrlChange = (newUrl: string) => {
    setUrl(newUrl);
    setError("");
    setPreviewLoaded(false);
    setPreviewError(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError("Please enter an image URL.");
      return;
    }

    onInsert(trimmedUrl, alt.trim() || undefined, title.trim() || undefined);
    resetForm();
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={
        <div className="flex items-center gap-2">
          <ImageIcon className="h-5 w-5 text-[#8d74ff]" />
          <span>Insert Image</span>
        </div>
      }
      description="Embed world maps, character portraits, faction crests, or landscape art."
      maxWidth="lg"
      zIndex={zIndex}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#aaa7b8] mb-1.5">
            Image URL <span className="text-[#ff7b92]">*</span>
          </label>
          <input
            type="url"
            value={url}
            onChange={(e) => handleUrlChange(e.target.value)}
            placeholder="https://example.com/map.jpg"
            autoFocus
            className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-[#efedf4] placeholder-[#6e727e] outline-none transition focus:border-[#8d74ff]/60 focus:bg-white/[0.08]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#aaa7b8] mb-1.5">
              Alt Text (Accessibility)
            </label>
            <input
              type="text"
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              placeholder="e.g. Map of Northern Realms"
              className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-[#efedf4] placeholder-[#6e727e] outline-none transition focus:border-[#8d74ff]/60 focus:bg-white/[0.08]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#aaa7b8] mb-1.5">
              Caption / Title (Optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Cartography by Master Eldon"
              className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-[#efedf4] placeholder-[#6e727e] outline-none transition focus:border-[#8d74ff]/60 focus:bg-white/[0.08]"
            />
          </div>
        </div>

        {error && <p className="text-xs font-medium text-red-400">{error}</p>}

        {/* Live Preview */}
        {url && (
          <div className="mt-3 rounded-xl border border-white/[0.08] bg-black/40 p-3">
            <p className="text-[11px] font-semibold text-[#8c909e] uppercase tracking-wider mb-2">
              Preview
            </p>
            <div className="relative max-h-48 overflow-hidden rounded-lg bg-[#0a0d14] flex items-center justify-center">
              <img
                src={url}
                alt={alt || "Preview"}
                onLoad={() => {
                  setPreviewLoaded(true);
                  setPreviewError(false);
                }}
                onError={() => {
                  setPreviewLoaded(false);
                  setPreviewError(true);
                }}
                className={`max-h-48 w-full object-contain ${
                  previewLoaded ? "opacity-100" : "opacity-30"
                }`}
              />
              {previewError && (
                <div className="absolute inset-0 flex items-center justify-center gap-1.5 text-xs text-red-400 bg-red-950/40">
                  <AlertCircle className="h-4 w-4" />
                  <span>Image failed to load. Check URL validity.</span>
                </div>
              )}
              {previewLoaded && (
                <div className="absolute top-2 right-2 flex items-center gap-1 rounded-md bg-emerald-950/80 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> Valid Image
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            leftIcon={<ImageIcon className="h-4 w-4" />}
          >
            Insert Image
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default InsertImageModal;
