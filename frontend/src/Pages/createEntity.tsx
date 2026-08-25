import { useState, type SubmitEventHandler } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { ArrowLeft, ImagePlus, Plus, Trash2 } from "lucide-react";

import { useToast } from "../Context";
import { Button } from "../Components/UI/Button";
import { Card } from "../Components/UI/Card";
import { FormField } from "../Components/Form/FormField";
import { TagInput } from "../Components/Form/TagInput";
import {
  ENTITY_TYPES,
  ENTITY_TYPE_LABELS,
  MAX_ENTITY_IMAGES,
  type EntityType,
} from "../Components/World/entityConstants";

const NAME_MAX = 120;
const DESCRIPTION_MAX = 4000;

const inputClassName =
  "w-full rounded-xl border border-white/10 bg-[#121622] px-4 py-2.5 text-sm text-white placeholder-[#686c7c] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff]";

export default function CreateEntityPage() {
  const { worldId } = useParams<{ worldId: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  const [name, setName] = useState("");
  const [entityType, setEntityType] = useState<EntityType>("character");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [imageDraft, setImageDraft] = useState("");

  const [nameError, setNameError] = useState("");
  const [imageError, setImageError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const addImage = () => {
    const url = imageDraft.trim();

    if (!url) {
      return;
    }

    if (images.length >= MAX_ENTITY_IMAGES) {
      setImageError(`You can attach at most ${MAX_ENTITY_IMAGES} images.`);
      return;
    }

    if (images.includes(url)) {
      setImageError("That image is already attached.");
      return;
    }

    setImages([...images, url]);
    setImageDraft("");
    setImageError("");
  };

  const removeImage = (url: string) => {
    setImages(images.filter((image) => image !== url));
    setImageError("");
  };

  const handleSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Give this entry a name.");
      return;
    }

    setNameError("");
    setIsSaving(true);

    try {
      const response = await fetch(`${API_URL}/worlds/${worldId}/entities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: trimmedName,
          entity_type: entityType,
          description: description.trim(),
          tags,
          images,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        showToast(data.error || "Failed to create the entry.", "error");
        return;
      }

      showToast(`${trimmedName} added to the codex`, "success");
      navigate(`/worlds/${worldId}?tab=entities`);
    } catch (error) {
      console.error("Create entity error:", error);
      showToast("Network error while saving. Please check your connection.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        to={`/worlds/${worldId}?tab=entities`}
        className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-[#8c909f] transition hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to realm
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">New codex entry</h1>
        <p className="mt-1 text-sm text-[#8c909f]">
          Entries are attached to the realm's current version.
        </p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-6 p-5 sm:p-6">
          <FormField
            id="entity-name"
            label="Name"
            required
            error={nameError}
            counter={{ current: name.length, max: NAME_MAX }}
          >
            <input
              id="entity-name"
              value={name}
              maxLength={NAME_MAX}
              onChange={(event) => {
                setName(event.target.value);
                setNameError("");
              }}
              placeholder="The Obsidian Citadel"
              className={inputClassName}
            />
          </FormField>

          <FormField id="entity-type" label="Type" required>
            <div className="flex flex-wrap gap-2">
              {ENTITY_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setEntityType(type)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    entityType === type
                      ? "border border-[#8d74ff]/40 bg-[#8d74ff]/20 text-[#cbb8ff]"
                      : "border border-white/[0.08] bg-white/[0.04] text-[#8c909f] hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  {ENTITY_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
          </FormField>

          <FormField
            id="entity-description"
            label="Description"
            description="Markdown is supported."
            counter={{ current: description.length, max: DESCRIPTION_MAX }}
          >
            <textarea
              id="entity-description"
              value={description}
              maxLength={DESCRIPTION_MAX}
              onChange={(event) => setDescription(event.target.value)}
              rows={8}
              placeholder="An ancient floating fortress forged from volcanic glass…"
              className={`${inputClassName} resize-y`}
            />
          </FormField>

          <FormField label="Tags" description="Used for search and filtering.">
            <TagInput tags={tags} onChange={setTags} />
          </FormField>

          <FormField
            label="Images"
            description={`Paste an image URL and press Add. Up to ${MAX_ENTITY_IMAGES}.`}
            error={imageError}
          >
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  value={imageDraft}
                  onChange={(event) => {
                    setImageDraft(event.target.value);
                    setImageError("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addImage();
                    }
                  }}
                  placeholder="https://example.com/citadel.png"
                  className={inputClassName}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={addImage}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Add
                </Button>
              </div>

              {images.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-3 text-xs text-[#7d8294]">
                  <ImagePlus className="h-4 w-4" />
                  No images attached yet.
                </div>
              ) : (
                <ul className="space-y-2">
                  {images.map((url) => (
                    <li
                      key={url}
                      className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2"
                    >
                      <img
                        src={url}
                        alt=""
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                      <span className="min-w-0 flex-1 truncate text-xs text-[#b8b5c8]">
                        {url}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeImage(url)}
                        aria-label={`Remove ${url}`}
                        className="shrink-0 rounded-lg p-1.5 text-[#8c909f] transition hover:bg-white/[0.06] hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </FormField>

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.06] pt-5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => navigate(`/worlds/${worldId}?tab=entities`)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              Create entry
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
