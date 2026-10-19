import { useEffect, useRef, useState, type ReactNode } from "react";
import { Image as ImageIcon, Sparkles } from "lucide-react";
import { useToast } from "../../Context";
import { Button } from "../UI/Button";
import { Card } from "../UI/Card";
import { Modal } from "../UI/Modal";

export interface GeneratedCover {
  s3_key: string;
  image_url: string;
}

interface CoverArtCardProps {
  id: string;
  title: string;
  subtitle: string;
  action?: ReactNode;
  target: "world" | "entity";
  name: string;
  description: string;
  disabled?: boolean;
  generationDisabled?: boolean;
  onGeneratingChange?: (generating: boolean) => void;
  onAccept: (cover: GeneratedCover) => boolean | void;
  children: ReactNode;
}

/** Shared artwork section with generation, preview, and explicit approval. */
export function CoverArtCard({
  id, title, subtitle, action, target, name, description, disabled = false,
  generationDisabled = false, onGeneratingChange, onAccept, children,
}: CoverArtCardProps) {
  const { showToast } = useToast();
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const nameMin = target === "world" ? 3 : 1;
  const nameMax = target === "world" ? 80 : 120;
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [coverGenerationError, setCoverGenerationError] = useState<string | null>(null);
  const [coverAdditionalInput, setCoverAdditionalInput] = useState("");
  const [pendingCover, setPendingCover] = useState<GeneratedCover | null>(null);
  const [isCoverPreviewLoaded, setIsCoverPreviewLoaded] = useState(false);
  const [coverPreviewError, setCoverPreviewError] = useState(false);
  const coverGenerateButtonRef = useRef<HTMLButtonElement>(null);
  const coverRequestRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    coverRequestRef.current?.abort();
    coverRequestRef.current = null;
    onGeneratingChange?.(false);
  }, [onGeneratingChange]);

  const handleGenerateCover = async () => {
    if (coverRequestRef.current || disabled || generationDisabled || pendingCover) return;
    if (name.trim().length < nameMin || name.trim().length > nameMax) {
      showToast(`Give your ${target} a name between ${nameMin} and ${nameMax} characters first.`, "info");
      return;
    }
    if (!coverAdditionalInput.trim()) {
      setCoverGenerationError("Describe the image you want to generate first.");
      showToast("Add creative direction before generating an image.", "info");
      return;
    }
    const controller = new AbortController();
    coverRequestRef.current = controller;
    setIsGeneratingCover(true);
    onGeneratingChange?.(true);
    setCoverGenerationError(null);
    const timeout = window.setTimeout(() => controller.abort(), 195000);
    try {
      const response = await fetch(`${API_URL}/ai/images/generate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          target, title: name.trim(), additional_input: coverAdditionalInput.trim(),
          description: description.slice(0, 12000),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        const message = typeof result.error === "string" ? result.error : "Could not generate a cover. Please try again.";
        throw new Error(message);
      }
      if (typeof result.s3_key !== "string" || typeof result.image_url !== "string") {
        throw new Error("The generated cover could not be loaded. Please try again.");
      }
      if (coverRequestRef.current !== controller) return;
      setIsCoverPreviewLoaded(false);
      setCoverPreviewError(false);
      setPendingCover({ s3_key: result.s3_key, image_url: result.image_url });
    } catch (error) {
      if (coverRequestRef.current !== controller) return;
      const message = controller.signal.aborted
        ? "Cover generation timed out. Please try again."
        : error instanceof Error ? error.message : "Could not generate a cover. Please try again.";
      setCoverGenerationError(message);
      showToast(message, "error");
    } finally {
      window.clearTimeout(timeout);
      if (coverRequestRef.current === controller) {
        coverRequestRef.current = null;
        setIsGeneratingCover(false);
        onGeneratingChange?.(false);
      }
    }
  };
  const dismissCoverPreview = () => {
    setPendingCover(null);
    coverGenerateButtonRef.current?.focus();
  };

  const acceptCoverPreview = () => {
    if (!pendingCover || !isCoverPreviewLoaded) return;
    if (disabled || generationDisabled || onAccept(pendingCover) === false) return;
    dismissCoverPreview();
    showToast(`Cover accepted. Save your ${target} to keep it.`, "success");
  };

  return (
    <Card id={id} title={title} subtitle={subtitle} action={action} icon={<ImageIcon className="h-5 w-5" />}>
      <fieldset disabled={disabled || isGeneratingCover} className="min-w-0">
        {children}
      </fieldset>
      <div id={`${id}-ai-prompt`} className="mt-3 space-y-3 rounded-xl border border-brand-primary/20 bg-surface-card p-4">
        <label htmlFor={`${id}-additional-input`} className="block text-xs font-semibold text-brand-200">
          AI Generation:
        </label>
        <textarea
          id={`${id}-additional-input`}
          value={coverAdditionalInput}
          onChange={(event) => setCoverAdditionalInput(event.target.value)}
          disabled={isGeneratingCover || disabled || generationDisabled}
          required
          maxLength={2000}
          rows={3}
          placeholder="A misty skyline at dusk, watercolor textures, a soft violet palette…"
          aria-describedby={`${id}-prompt-help`}
          className="w-full resize-y rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-text-primary placeholder:text-text-subtle focus:border-brand-primary/60 focus:outline-none focus:ring-2 focus:ring-brand-primary/20 disabled:opacity-60"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p id={`${id}-prompt-help`} className="text-xs text-text-muted">Inspired by your {target}’s name and lore. Review before applying.</p>
          <Button ref={coverGenerateButtonRef} type="button" size="sm" onClick={handleGenerateCover}
            isLoading={isGeneratingCover} disabled={disabled || generationDisabled || Boolean(pendingCover)}
            leftIcon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}>
            {isGeneratingCover ? "Creating your cover…" : "Generate Cover"}
          </Button>
        </div>
        {isGeneratingCover && <p role="status" className="text-xs text-brand-300">Painting your {target}. This may take a few minutes.</p>}
        {coverGenerationError && (
          <div role="alert" className="rounded-lg border border-red-400/25 bg-red-400/5 p-3 text-xs text-red-200">
            <p>{coverGenerationError}</p>
          </div>
        )}
      </div>
      <Modal isOpen={Boolean(pendingCover)} onClose={dismissCoverPreview}
        title={`Your imagined ${target}`} description="Review your generated artwork before making it your cover." maxWidth="3xl">
        {pendingCover && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-white/10 bg-black/30">
              <img src={pendingCover.image_url} alt={`AI-generated ${target} cover awaiting your review`}
                onLoad={() => setIsCoverPreviewLoaded(true)}
                onError={() => { setCoverPreviewError(true); setIsCoverPreviewLoaded(false); }}
                className="max-h-[55vh] w-full object-contain" />
            </div>
            {coverPreviewError && <p role="alert" className="text-sm text-red-400">The preview could not load. Reject this image and try again.</p>}
            {!isCoverPreviewLoaded && !coverPreviewError && <p role="status" className="text-xs text-text-muted">Loading your preview…</p>}
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" autoFocus onClick={dismissCoverPreview}>Reject this Cover Image</Button>
              <Button type="button" onClick={acceptCoverPreview} disabled={disabled || generationDisabled || !isCoverPreviewLoaded || coverPreviewError}>Accept this Cover Image</Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
