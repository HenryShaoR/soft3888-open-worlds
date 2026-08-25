import { useEffect, useMemo, useState, type SubmitEventHandler } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { ArrowLeft, ImagePlus, Plus, Trash2 } from "lucide-react";

import { useToast } from "../Context";
import { Button } from "../Components/UI/Button";
import { Card } from "../Components/UI/Card";
import { FormField } from "../Components/Form/FormField";
import { TagInput } from "../Components/Form/TagInput";
import {
  ENTITY_TYPES,
  MAX_ENTITY_IMAGES,
  MAX_ENTITY_TYPE_LENGTH,
  entityTypeLabel,
  normaliseEntityType,
  type ApiEntity,
} from "../Components/World/entityConstants";

const NAME_MAX = 120;
const DESCRIPTION_MAX = 4000;

const inputClassName =
  "w-full rounded-xl border border-white/10 bg-[#121622] px-4 py-2.5 text-sm text-white placeholder-[#686c7c] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff]";

export default function CreateEntityPage() {
  const { worldId, entityId } = useParams<{ worldId: string; entityId?: string }>();
  const isEditMode = Boolean(entityId);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  const [name, setName] = useState("");
  const [entityType, setEntityType] = useState<string>("character");
  const [customType, setCustomType] = useState("");
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [worldTypes, setWorldTypes] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [imageDraft, setImageDraft] = useState("");

  const [nameError, setNameError] = useState("");
  const [typeError, setTypeError] = useState("");
  const [imageError, setImageError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Surface the types this world already uses so a second "starship" does not
  // get invented alongside the existing "spaceship".
  useEffect(() => {
    let ignore = false;

    if (!worldId) return;

    fetch(`${API_URL}/worlds/${worldId}/entities`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (ignore) return;
        const used = ((data.entities as ApiEntity[]) ?? []).map((e) => e.entity_type);
        setWorldTypes(
          Array.from(new Set(used)).filter(
            (type) => !ENTITY_TYPES.includes(type as (typeof ENTITY_TYPES)[number]),
          ),
        );
      })
      .catch(() => {
        // The picker still works without them, so a failure here stays quiet
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId]);

  const typeOptions = useMemo(
    () => [...ENTITY_TYPES, ...worldTypes] as string[],
    [worldTypes],
  );

  const [isLoadingEntity, setIsLoadingEntity] = useState(isEditMode);

  useEffect(() => {
    let ignore = false;

    if (!isEditMode || !worldId || !entityId) return;

    fetch(`${API_URL}/worlds/${worldId}/entities/${entityId}`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (ignore) return;
        const entity = data.entity as ApiEntity;
        setName(entity.name);
        setEntityType(entity.entity_type);
        setDescription(entity.description ?? "");
        setTags(entity.tags ?? []);
        setImages((entity.images ?? []).map((image) => image.image_url));
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load entity:", err);
        showToast("Could not load that entry.", "error");
        navigate(`/worlds/${worldId}?tab=entities`);
      })
      .finally(() => {
        if (!ignore) setIsLoadingEntity(false);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, isEditMode, worldId, entityId, navigate, showToast]);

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

    const chosenType = isCustomOpen ? normaliseEntityType(customType) : entityType;
    if (!chosenType) {
      setTypeError("Name the type, or pick one above.");
      return;
    }

    setNameError("");
    setTypeError("");
    setIsSaving(true);

    const url = isEditMode
      ? `${API_URL}/worlds/${worldId}/entities/${entityId}`
      : `${API_URL}/worlds/${worldId}/entities`;

    try {
      const response = await fetch(url, {
        method: isEditMode ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: trimmedName,
          entity_type: chosenType,
          description: description.trim(),
          tags,
          images,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        showToast(
          data.error || `Failed to ${isEditMode ? "save" : "create"} the entry.`,
          "error",
        );
        return;
      }

      if (isEditMode) {
        showToast(`${trimmedName} updated`, "success");
        navigate(`/worlds/${worldId}/entities/${entityId}`);
      } else {
        showToast(`${trimmedName} added to the codex`, "success");
        navigate(`/worlds/${worldId}?tab=entities`);
      }
    } catch (error) {
      console.error("Save entity error:", error);
      showToast("Network error while saving. Please check your connection.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoadingEntity) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <div className="animate-pulse space-y-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6">
          <div className="h-5 w-48 rounded bg-white/10" />
          <div className="h-3 w-full rounded bg-white/5" />
          <div className="h-3 w-2/3 rounded bg-white/5" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        to={
          isEditMode
            ? `/worlds/${worldId}/entities/${entityId}`
            : `/worlds/${worldId}?tab=entities`
        }
        className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-[#8c909f] transition hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {isEditMode ? "Back to entry" : "Back to realm"}
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">
          {isEditMode ? "Edit codex entry" : "New codex entry"}
        </h1>
        <p className="mt-1 text-sm text-[#8c909f]">
          {isEditMode
            ? "Changes are recorded against the realm's current version."
            : "Entries are attached to the realm's current version."}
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

          <FormField
            id="entity-type"
            label="Type"
            description="Pick one, or name your own."
            required
            error={typeError}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {typeOptions.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setEntityType(type);
                      setIsCustomOpen(false);
                      setTypeError("");
                    }}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      !isCustomOpen && entityType === type
                        ? "border border-[#8d74ff]/40 bg-[#8d74ff]/20 text-[#cbb8ff]"
                        : "border border-white/[0.08] bg-white/[0.04] text-[#8c909f] hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    {entityTypeLabel(type)}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setIsCustomOpen(true);
                    setTypeError("");
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    isCustomOpen
                      ? "border border-[#8d74ff]/40 bg-[#8d74ff]/20 text-[#cbb8ff]"
                      : "border border-dashed border-white/[0.14] bg-transparent text-[#8c909f] hover:border-white/[0.25] hover:text-white"
                  }`}
                >
                  + Custom
                </button>
              </div>

              {isCustomOpen && (
                <input
                  value={customType}
                  autoFocus
                  maxLength={MAX_ENTITY_TYPE_LENGTH}
                  onChange={(event) => {
                    setCustomType(event.target.value);
                    setTypeError("");
                  }}
                  placeholder="starship, deity, language…"
                  className={inputClassName}
                />
              )}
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
              onClick={() =>
                navigate(
                  isEditMode
                    ? `/worlds/${worldId}/entities/${entityId}`
                    : `/worlds/${worldId}?tab=entities`,
                )
              }
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              {isEditMode ? "Save changes" : "Create entry"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
