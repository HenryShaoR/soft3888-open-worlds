import React, { useCallback, useState, useEffect, useMemo, useRef } from "react";
import { apiMutate } from "../utils/apiCache";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import confetti from "canvas-confetti";
import {
  Sparkles,
  ArrowLeft,
  BookOpen,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Save,
  Clock,
  Plus,
  Trash2,
  Upload,
  Link2,
  Compass,
  RefreshCw,
  ChevronDown,
} from "lucide-react";

import { useToast, useAuth } from "../Context";
import { useAIEditor } from "../Context/Chatbot";
import { relationDraftFromApi, type AIDocument, type AIRelationContext, type AIRelationDraft } from "../utils/aiChanges";
import { Card } from "../Components/UI/Card";
import { Button } from "../Components/UI/Button";
import { ColorPicker } from "../Components/World/ColorPicker";
import { EntityGlyph } from "../Components/World/EntityGlyph";
import { FormField } from "../Components/Form/FormField";
import { TagInput } from "../Components/Form/TagInput";
import { MarkdownEditor } from "../Components/Markdown/MarkdownEditor.tsx";
import { EntityCard } from "../Components/World/EntityCard";
import { EntityTypeIcon } from "../Components/World/EntityTypeIcon";
import { VersionControlCard } from "../Components/World/VersionControlCard";
import {
  ENTITY_TYPES,
  fetchWorldEntities,
  MAX_ENTITY_IMAGES,
  MAX_ENTITY_TYPE_LENGTH,
  entityTypeLabel,
  normaliseEntityType,
  type ApiEntity,
  type ApiEntityRelation,
  type EntityGlyphShape,
  ENTITY_GLYPH_SHAPES,
  ENTITY_GLYPH_SHAPE_LABELS,
  entityTypeVisual,
  hexFromRgbInt,
  isEntityGlyphShape,
  rgbIntFromHex,
  type PresetEntityType,
} from "../Components/World/entityConstants";
import type { ApiWorldDetails } from "./viewWorld";

const NAME_MAX = 120;
const DESCRIPTION_MAX = 4000;
const RELATION_TYPE_MAX = 80;
const DEFAULT_RELATION_COLOR = "#8d74ff";
const PRESET_ENTITY_TYPE_SET = new Set<string>(ENTITY_TYPES);

const RELATION_TYPE_TEMPLATES: Record<string, string[]> = {
  "character:character": ["ally of", "rival of", "mentor of", "family of", "serves with"],
  "character:location": ["born in", "lives in", "rules over", "travels to", "guards"],
  "character:faction": ["member of", "leads", "opposes", "allied with", "founded"],
  "character:item": ["owns", "created", "seeks", "wields", "protects"],
  "character:event": ["participated in", "caused", "witnessed", "remembered for", "was changed by"],
  "character:concept": ["embodies", "believes in", "is cursed by", "studies", "rejects"],
  "location:character": ["home of", "birthplace of", "ruled by", "visited by", "guarded by"],
  "location:location": ["connected to", "borders", "hidden within", "capital of", "trade route to"],
  "location:faction": ["controlled by", "home of", "contested by", "founded by", "protected by"],
  "location:item": ["contains", "hides", "produces", "was built with", "is marked by"],
  "location:event": ["site of", "destroyed during", "founded after", "changed by", "commemorates"],
  "location:concept": ["symbolizes", "is shaped by", "forbidden by", "dedicated to", "known for"],
  "faction:character": ["led by", "employs", "opposes", "recruited", "protects"],
  "faction:location": ["controls", "occupies", "was founded in", "protects", "contests"],
  "faction:faction": ["allied with", "at war with", "splintered from", "rules over", "trades with"],
  "faction:item": ["owns", "created", "seeks", "guards", "uses"],
  "faction:event": ["caused", "participated in", "formed during", "collapsed after", "commemorates"],
  "faction:concept": ["follows", "opposes", "founded on", "protects", "spreads"],
  "item:character": ["owned by", "created by", "sought by", "wielded by", "protected by"],
  "item:location": ["stored in", "hidden in", "made in", "marks", "opens"],
  "item:faction": ["owned by", "created by", "sought by", "guarded by", "used by"],
  "item:item": ["paired with", "crafted from", "key to", "contains", "counterpart of"],
  "item:event": ["created during", "lost in", "triggered", "recovered after", "commemorates"],
  "item:concept": ["represents", "channels", "counters", "requires", "reveals"],
  "event:character": ["involved", "was caused by", "was witnessed by", "changed", "is remembered by"],
  "event:location": ["happened in", "destroyed", "founded", "changed", "is commemorated at"],
  "event:faction": ["was caused by", "involved", "formed", "destroyed", "is commemorated by"],
  "event:item": ["created", "destroyed", "revealed", "lost", "recovered"],
  "event:event": ["preceded", "caused", "echoes", "happened alongside", "ended"],
  "event:concept": ["introduced", "challenged", "proved", "ended", "was driven by"],
  "concept:character": ["defines", "guides", "curses", "is studied by", "is rejected by"],
  "concept:location": ["defines", "shapes", "forbids", "sanctifies", "is known in"],
  "concept:faction": ["guides", "is opposed by", "founded", "is protected by", "is spread by"],
  "concept:item": ["is represented by", "is channeled by", "is countered by", "powers", "is revealed by"],
  "concept:event": ["was introduced by", "was challenged by", "was proven by", "ended with", "drove"],
  "concept:concept": ["related to", "opposes", "contains", "evolved from", "balances"],
};

type RelationDraft = AIRelationDraft;

function relationDraftKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `relation-${Date.now()}-${Math.random()}`;
}

function presetEntityType(value: string | null | undefined): PresetEntityType | null {
  const normalised = normaliseEntityType(value || "");
  return PRESET_ENTITY_TYPE_SET.has(normalised) ? normalised as PresetEntityType : null;
}

export default function CreateEntityPage() {
  const { worldId, entityId } = useParams<{ worldId: string; entityId?: string }>();
  const isEditMode = Boolean(entityId);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user } = useAuth();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  // World Context
  const [world, setWorld] = useState<ApiWorldDetails | null>(null);

  const isOwner = useMemo(() => {
    if (!user?.user_id || !world) return true;
    return Number(user.user_id) === Number(world.creator_id);
  }, [user?.user_id, world]);

  const isCollaborator = Boolean(world && !isOwner);
  const [searchParams] = useSearchParams();
  const versionQuery = searchParams.get("version");
  const isDraftMode = Boolean(versionQuery === "pending" || world?.user_role === "collaborator" || isCollaborator || world?.has_pending_version);
  const targetVersion = isDraftMode ? "pending" : (versionQuery || undefined);

  // Data / Loading State for Edit Mode
  const [originalEntity, setOriginalEntity] = useState<ApiEntity | null>(null);
  const [loadedEntityId, setLoadedEntityId] = useState<string | null>(null);
  const [loadedRelationsEntityId, setLoadedRelationsEntityId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState("");
  const [entityType, setEntityType] = useState<string>("character");
  const [customType, setCustomType] = useState("");
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [worldTypes, setWorldTypes] = useState<string[]>([]);
  const [availableEntities, setAvailableEntities] = useState<ApiEntity[]>([]);
  const [choicesLoadedFor, setChoicesLoadedFor] = useState<string | null>(null);
  const [relations, setRelations] = useState<RelationDraft[]>([]);
  const [originalRelations, setOriginalRelations] = useState<RelationDraft[]>([]);
  const [openRelationTemplates, setOpenRelationTemplates] = useState<string | null>(null);
  const [glyphShape, setGlyphShape] = useState<EntityGlyphShape | null>(null);
  const [glyphColor, setGlyphColor] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [s3KeyMap, setS3KeyMap] = useState<Record<string, string>>({});
  const [imageDraft, setImageDraft] = useState("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Versioning State
  const [newVersionName, setNewVersionName] = useState("");
  const [versionNotes, setVersionNotes] = useState("");
  const [isUpdateCurrentMode, setIsUpdateCurrentMode] = useState(false);

  // UI / Submission State
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isLoadingEntity =
    isEditMode &&
    (loadedEntityId !== (entityId ?? null) ||
      loadedRelationsEntityId !== (entityId ?? null));

  const aiDocument = useMemo<AIDocument>(() => ({
    ...(entityId ? { id: entityId } : {}), name,
    entity_type: isCustomOpen ? customType : entityType, tags, description,
  }), [entityId, name, isCustomOpen, customType, entityType, tags, description]);
  const aiWorld = useMemo<AIDocument | undefined>(() => world ? ({
    id: String(world.world_id), title: world.name, genre: world.genre,
    tags: world.tags ?? [], description: world.description ?? "",
  }) : undefined, [world]);
  const applyAIDocument = useCallback((document: AIDocument) => {
    setName(document.name ?? "");
    const type = normaliseEntityType(document.entity_type ?? "character");
    if (PRESET_ENTITY_TYPE_SET.has(type)) {
      setEntityType(type);
      setIsCustomOpen(false);
    } else {
      setCustomType(document.entity_type ?? "");
      setIsCustomOpen(true);
    }
    setTags(document.tags);
    setDescription(document.description);
  }, []);
  const aiRelations = useMemo<AIRelationContext | undefined>(() => worldId && choicesLoadedFor?.startsWith(worldId) && !isLoadingEntity ? ({
    world_id: worldId, ...(entityId ? { entity_id: entityId } : {}),
    entities: availableEntities.filter((item) => String(item.entity_id) !== entityId)
      .map((item) => ({ id: item.entity_id, name: item.name, entity_type: item.entity_type })),
    relations,
  }) : undefined, [worldId, entityId, choicesLoadedFor, isLoadingEntity, availableEntities, relations]);
  useAIEditor("entity", aiDocument, applyAIDocument, Boolean(world?.can_edit) && !isLoadingEntity && !isSaving, aiWorld, aiRelations, setRelations);

  // Fetch host world info to display realm context and current version
  useEffect(() => {
    let ignore = false;
    if (!worldId) return;

    const hostUrl = targetVersion ? `${API_URL}/worlds/${worldId}?version=${encodeURIComponent(targetVersion)}` : `${API_URL}/worlds/${worldId}`;
    fetch(hostUrl, { credentials: "include", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (ignore) return;
        const loadedWorld = data.world as ApiWorldDetails;
        if (!loadedWorld?.can_edit) {
          showToast("You do not have permission to add or edit codex entries in this realm", "error");
          navigate(`/worlds/${worldId}`);
          return;
        }
        setWorld(loadedWorld);
      })
      .catch(() => {
        // quiet failure
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId, targetVersion, navigate, showToast]);

  // Surface the types this world already uses so custom types are easily reusable
  useEffect(() => {
    let ignore = false;
    if (!worldId) return;
    const controller = new AbortController();

    fetchWorldEntities(
      API_URL,
      worldId,
      AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      targetVersion
    )
      .then((entities) => {
        if (ignore) return;
        setAvailableEntities(entities);
        setChoicesLoadedFor(`${worldId}-${targetVersion || "live"}`);
        const used = entities.map((e) => e.entity_type);
        setWorldTypes(
          Array.from(new Set(used)).filter(
            (type) => !ENTITY_TYPES.includes(type as (typeof ENTITY_TYPES)[number])
          )
        );
      })
      .catch(() => {
        if (!ignore) showToast("Could not load relationship choices. Reload the page to try again.", "error");
      });

    return () => {
      ignore = true;
      controller.abort();
    };
  }, [API_URL, worldId, targetVersion, showToast]);

  const typeOptions = useMemo(
    () => [...ENTITY_TYPES, ...worldTypes] as string[],
    [worldTypes]
  );

  // Load existing entity details in Edit Mode
  useEffect(() => {
    let ignore = false;
    if (!isEditMode || !worldId || !entityId) return;

    const entityUrl = targetVersion
      ? `${API_URL}/worlds/${worldId}/entities/${entityId}?version=${encodeURIComponent(targetVersion)}`
      : `${API_URL}/worlds/${worldId}/entities/${entityId}`;

    fetch(entityUrl, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (ignore) return;
        const entity = data.entity as ApiEntity;
        setOriginalEntity(entity);
        setName(entity.name || "");

        const normalizedType = normaliseEntityType(entity.entity_type);
        const isStandard = typeOptions.includes(normalizedType);

        if (isStandard) {
          setEntityType(normalizedType);
          setIsCustomOpen(false);
        } else {
          setIsCustomOpen(true);
          setCustomType(entity.entity_type);
        }

        setGlyphShape(isEntityGlyphShape(entity.glyph_shape) ? entity.glyph_shape : null);
        setGlyphColor(hexFromRgbInt(entity.glyph_color));
        setDescription(entity.description ?? "");
        setTags(entity.tags ?? []);
        const keyMap: Record<string, string> = {};
        const imgUrls: string[] = [];
        for (const img of entity.images ?? []) {
          if (img.image_url) {
            imgUrls.push(img.image_url);
            if (img.s3_key) {
              keyMap[img.image_url] = img.s3_key;
            }
          }
        }
        setImages(imgUrls);
        setS3KeyMap(keyMap);
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load entity:", err);
        showToast("Could not load that entry.", "error");
        navigate(`/worlds/${worldId}?tab=entities`);
      })
      .finally(() => {
        if (!ignore) setLoadedEntityId(entityId);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, isEditMode, worldId, entityId, navigate, showToast, typeOptions]);

  // Relations are edited with the entity and saved in the same backend transaction.
  useEffect(() => {
    let ignore = false;
    if (!isEditMode || !worldId || !entityId) return;

    const relationsUrl = targetVersion
      ? `${API_URL}/worlds/${worldId}/entities/${entityId}/relations?version=${encodeURIComponent(targetVersion)}`
      : `${API_URL}/worlds/${worldId}/entities/${entityId}/relations`;

    fetch(relationsUrl, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (ignore) return;
        const drafts = ((data.relations as ApiEntityRelation[]) ?? []).map((relation) => relationDraftFromApi(relation, entityId));
        setRelations(drafts);
        setOriginalRelations(drafts);
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load entity relations:", err);
        showToast("Could not load this entry's relations.", "error");
        navigate(`/worlds/${worldId}/entities/${entityId}`);
      })
      .finally(() => {
        if (!ignore) setLoadedRelationsEntityId(entityId);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, isEditMode, worldId, entityId, navigate, showToast]);

  const relationsHaveChanges = useMemo(
    () => JSON.stringify(relations) !== JSON.stringify(originalRelations),
    [relations, originalRelations]
  );

  const typeDefaultVisual = entityTypeVisual(
    isCustomOpen ? normaliseEntityType(customType) : entityType,
  );

  // Change detection for Edit mode
  const hasChanges = useMemo(() => {
    if (!isEditMode || !originalEntity) return true;
    if (name.trim() !== (originalEntity.name || "").trim()) return true;

    const currentType = isCustomOpen ? normaliseEntityType(customType) : entityType;
    if (currentType !== normaliseEntityType(originalEntity.entity_type)) return true;

    if (description.trim() !== (originalEntity.description || "").trim()) return true;
    if (JSON.stringify(tags) !== JSON.stringify(originalEntity.tags || [])) return true;

    const originalKeys = (originalEntity.images || []).map((img) => img.s3_key || img.image_url);
    const currentKeys = images.map((url) => s3KeyMap[url] || url);
    if (JSON.stringify(currentKeys) !== JSON.stringify(originalKeys)) return true;
    if (relationsHaveChanges) return true;

    const originalShape = isEntityGlyphShape(originalEntity.glyph_shape)
      ? originalEntity.glyph_shape
      : null;
    if (glyphShape !== originalShape) return true;
    if (glyphColor !== hexFromRgbInt(originalEntity.glyph_color)) return true;

    return false;
  }, [isEditMode, originalEntity, name, isCustomOpen, customType, entityType, description, tags, images, s3KeyMap, relationsHaveChanges, glyphShape, glyphColor]);

  const relatedEntityOptions = useMemo(
    () => availableEntities.filter((entity) => entity.entity_id !== Number(entityId)),
    [availableEntities, entityId]
  );

  const addRelation = () => {
    const firstEntity = relatedEntityOptions[0];
    if (!firstEntity) {
      showToast("Create another entity before adding a relation.", "info");
      return;
    }
    setRelations((current) => [
      ...current,
      {
        key: relationDraftKey(),
        other_entity_id: firstEntity.entity_id,
        relation_type: "related to",
        directed: false,
        direction: "outgoing",
        color: DEFAULT_RELATION_COLOR,
      },
    ]);
  };

  const updateRelation = (key: string, changes: Partial<RelationDraft>) => {
    setRelations((current) =>
      current.map((relation) =>
        relation.key === key ? { ...relation, ...changes } : relation
      )
    );
    setErrors((current) => ({ ...current, relations: "" }));
  };

  const removeRelation = (key: string) => {
    setRelations((current) => current.filter((relation) => relation.key !== key));
    setErrors((current) => ({ ...current, relations: "" }));
  };

  // Image addition via URL
  const handleAddImageUrl = () => {
    const url = imageDraft.trim();
    if (!url) return;

    if (images.length >= MAX_ENTITY_IMAGES) {
      setErrors((prev) => ({
        ...prev,
        images: `You can attach at most ${MAX_ENTITY_IMAGES} images.`,
      }));
      return;
    }

    if (images.includes(url)) {
      setErrors((prev) => ({
        ...prev,
        images: "That image is already attached.",
      }));
      return;
    }

    setImages([...images, url]);
    setImageDraft("");
    setErrors((prev) => ({ ...prev, images: "" }));
  };

  // Image Upload handler - uploads directly to backend /images/upload and stores s3_key
  const handleUploadFile = async (file: File) => {
    if (images.length >= MAX_ENTITY_IMAGES) {
      showToast(`Maximum limit of ${MAX_ENTITY_IMAGES} images reached.`, "error");
      return;
    }

    if (!file.type.startsWith("image/")) {
      showToast("Only image files (JPG, PNG, WEBP, GIF) are supported.", "error");
      return;
    }

    setIsUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await apiMutate(`${API_URL}/images/upload`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Failed to upload image.", "error");
        return;
      }

      if (data.image_url && data.s3_key) {
        setImages((prev) => [...prev, data.image_url]);
        setS3KeyMap((prev) => ({ ...prev, [data.image_url]: data.s3_key }));
        setErrors((prev) => ({ ...prev, images: "" }));
        showToast("Image uploaded to gallery!", "success");
      }
    } catch (err) {
      console.error("Image upload failed:", err);
      showToast("Could not upload image file.", "error");
    } finally {
      setIsUploadingImage(false);
    }
  };


  const handleRemoveImage = (urlToRemove: string) => {
    setImages(images.filter((url) => url !== urlToRemove));
    setErrors((prev) => ({ ...prev, images: "" }));
  };

  const handleSetPrimaryImage = (index: number) => {
    if (index === 0 || index >= images.length) return;
    const nextImages = [...images];
    const [selected] = nextImages.splice(index, 1);
    nextImages.unshift(selected);
    setImages(nextImages);
    showToast("Set as primary entry cover", "info");
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!name.trim()) {
      newErrors.name = "Codex entry name is required.";
    } else if (name.trim().length > NAME_MAX) {
      newErrors.name = `Name must be ${NAME_MAX} characters or less.`;
    }

    const chosenType = isCustomOpen ? normaliseEntityType(customType) : entityType;
    if (!chosenType) {
      newErrors.type = "Please select or name an entity type.";
    } else if (chosenType.length > MAX_ENTITY_TYPE_LENGTH) {
      newErrors.type = `Type name must be ${MAX_ENTITY_TYPE_LENGTH} characters or less.`;
    }

    if (description.length > DESCRIPTION_MAX) {
      newErrors.description = `Description must be ${DESCRIPTION_MAX} characters or less.`;
    }

    if (images.length > MAX_ENTITY_IMAGES) {
      newErrors.images = `At most ${MAX_ENTITY_IMAGES} images are allowed.`;
    }

    for (const relation of relations) {
      if (!relation.relation_id && !relation.other_entity_id) {
        newErrors.relations = "Every relation must select another entity.";
        break;
      }
      if (!relation.relation_type.trim()) {
        newErrors.relations = "Every relation needs a type.";
        break;
      }
      if (relation.relation_type.trim().length > RELATION_TYPE_MAX) {
        newErrors.relations = `Relation types must be ${RELATION_TYPE_MAX} characters or less.`;
        break;
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const executeSave = async (overrideVersionName?: string, overrideIsUpdateCurrent?: boolean) => {
    const effectiveUpdateCurrent = overrideIsUpdateCurrent !== undefined ? overrideIsUpdateCurrent : isUpdateCurrentMode;
    const effectiveVersionName = overrideVersionName !== undefined ? overrideVersionName : newVersionName;

    const chosenType = isCustomOpen ? normaliseEntityType(customType) : entityType;
    const trimmedName = name.trim();
    const currentWorldVersion = world?.version_name || "v1.0";
    const isVersionNameChanged =
      !effectiveUpdateCurrent &&
      Boolean(effectiveVersionName.trim()) &&
      effectiveVersionName.trim() !== currentWorldVersion;

    setIsSaving(true);

    try {
      // 1. If a new version checkpoint is requested (owner only and not in draft mode), patch world first
      if (!isCollaborator && !isDraftMode && isVersionNameChanged) {
        const patchRes = await apiMutate(`${API_URL}/worlds/${worldId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            version_name: effectiveVersionName.trim(),
            notes: versionNotes.trim(),
          }),
        });

        const patchData = await patchRes.json().catch(() => ({}));
        if (!patchRes.ok) {
          showToast(
            patchData.error || "Failed to create new version checkpoint.",
            "error"
          );
          if (patchData.field === "version_name") {
            setErrors((prev) => ({
              ...prev,
              newVersionName: patchData.error || "Version name conflict",
            }));
          }
          setIsSaving(false);
          return;
        }
      } else if (!isCollaborator && versionNotes.trim() && (isEditMode ? hasChanges : true)) {
        // Update active version notes if notes were modified
        await apiMutate(`${API_URL}/worlds/${worldId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            notes: versionNotes.trim(),
          }),
        }).catch(() => { });
      }

      // 2. Save or create the entity attached to the active version
      const url = isEditMode
        ? `${API_URL}/worlds/${worldId}/entities/${entityId}`
        : `${API_URL}/worlds/${worldId}/entities`;

      const response = await apiMutate(url, {
        method: isEditMode ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: trimmedName,
          entity_type: chosenType,
          description: description.trim(),
          tags,
          images: images.map((url) => s3KeyMap[url] || url),
          glyph_shape: glyphShape,
          glyph_color: glyphColor === null ? null : rgbIntFromHex(glyphColor),
          ...(!isEditMode || relationsHaveChanges
            ? {
              relations: relations.map((relation) => ({
                ...(relation.relation_id
                  ? { relation_id: relation.relation_id }
                  : {
                    other_entity_id: relation.other_entity_id,
                    direction: relation.direction,
                  }),
                relation_type: relation.relation_type.trim(),
                directed: relation.directed,
                color: Number.parseInt(relation.color.slice(1), 16),
              })),
            }
            : {}),
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        showToast(
          data.error || `Failed to ${isEditMode ? "save" : "create"} the entry.`,
          "error"
        );
        setIsSaving(false);
        return;
      }

      try {
        confetti({
          particleCount: 70,
          spread: 60,
          origin: { y: 0.6 },
          colors: ["#8d74ff", "#54d8e4", "#f59e0b", "#10b981", "#ff7b92"],
        });
      } catch {
        // ignore confetti error
      }

      const suffix = targetVersion ? `?version=${encodeURIComponent(targetVersion)}` : "";
      if (isEditMode) {
        showToast(`"${trimmedName}" updated successfully! ✨`, "success");
        navigate(`/worlds/${worldId}/entities/${entityId}${suffix}`);
      } else {
        showToast(`"${trimmedName}" added to the codex! ✨`, "success");
        const createdEntityId = data?.entity?.entity_id;
        setTimeout(() => {
          if (createdEntityId) {
            navigate(`/worlds/${worldId}/entities/${createdEntityId}${suffix}`);
          } else {
            navigate(`/worlds/${worldId}?tab=entities${suffix ? `&${suffix.slice(1)}` : ""}`);
          }
        }, 300);
      }
    } catch (err) {
      console.error("Save entity failed:", err);
      showToast("Network error while saving entry.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      showToast("Please check the form for missing or invalid fields.", "error");
      const firstErrorKey = Object.keys(errors)[0];
      const el = document.getElementById(firstErrorKey);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    if (isEditMode && !hasChanges) {
      showToast("No changes to save.", "info");
      navigate(`/worlds/${worldId}/entities/${entityId}`);
      return;
    }

    if (!isCollaborator && !isUpdateCurrentMode && !newVersionName.trim()) {
      const errorMsg = isEditMode
        ? "Please provide a version name or choose to update the current version directly."
        : "Please provide a version name or choose to append to the current version directly.";
      setErrors((prev) => ({ ...prev, newVersionName: errorMsg }));
      showToast(errorMsg, "error");
      const el = document.getElementById("newVersionName");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
      }
      return;
    }

    if (
      !isCollaborator &&
      !isUpdateCurrentMode &&
      world?.version_name &&
      newVersionName.trim().toLowerCase() === world.version_name.trim().toLowerCase()
    ) {
      const errorMsg = `'${world.version_name}' is already the current realm version. Please choose a new version name or switch to '${isEditMode ? "Update Current" : "Append to Current"}'.`;
      setErrors((prev) => ({ ...prev, newVersionName: errorMsg }));
      showToast(errorMsg, "error");
      const el = document.getElementById("newVersionName");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
      }
      return;
    }

    await executeSave();
  };

  // Readiness Checklist Helpers
  const isNameValid = name.trim().length > 0 && name.trim().length <= NAME_MAX;
  const currentComputedType = isCustomOpen ? normaliseEntityType(customType) : entityType;
  const isTypeValid =
    currentComputedType.length > 0 && currentComputedType.length <= MAX_ENTITY_TYPE_LENGTH;
  const isLoreValid = description.trim().length > 0;
  const isImageSelected = images.length > 0;
  const currentEntityDisplayName = name.trim() || originalEntity?.name || "Current entity";
  const currentPresetEntityType = presetEntityType(currentComputedType);

  // Loading skeleton for Edit Mode
  if (isEditMode && isLoadingEntity) {
    return (
      <div className="min-h-screen bg-[#090c12] text-[#ececf2] pb-24">
        <div className="mx-auto max-w-[1500px] px-6 pt-10 lg:px-10 animate-pulse space-y-8">
          <div className="h-4 w-32 rounded bg-white/10" />
          <div className="space-y-3">
            <div className="h-8 w-64 rounded bg-white/10" />
            <div className="h-4 w-96 rounded bg-white/5" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-4">
            <div className="lg:col-span-8 space-y-6">
              <div className="h-56 rounded-2xl bg-white/5 border border-white/10" />
              <div className="h-64 rounded-2xl bg-white/5 border border-white/10" />
              <div className="h-96 rounded-2xl bg-white/5 border border-white/10" />
            </div>
            <div className="lg:col-span-4 space-y-6">
              <div className="h-80 rounded-2xl bg-white/5 border border-white/10" />
              <div className="h-64 rounded-2xl bg-white/5 border border-white/10" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090c12] text-[#ececf2] pb-24 selection:bg-[#8d74ff]/30 selection:text-white">
      {/* Background ambient lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-[10%] top-[8%] h-96 w-96 rounded-full bg-[#8a52ff]/[0.08] blur-[120px]" />
        <div className="absolute right-[12%] top-[30%] h-[420px] w-[420px] rounded-full bg-[#00b4d8]/[0.06] blur-[140px]" />
      </div>

      <div className="relative mx-auto max-w-[1500px] px-6 pt-8 lg:px-10">
        {/* Navigation Breadcrumb / Back Link */}
        <div className="mb-6 flex items-center justify-between">
          <Link
            to={
              isEditMode && entityId
                ? `/worlds/${worldId}/entities/${entityId}${targetVersion ? `?version=${encodeURIComponent(targetVersion)}` : ""}`
                : `/worlds/${worldId}?tab=entities${targetVersion ? `&version=${encodeURIComponent(targetVersion)}` : ""}`
            }
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#8c91a0] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isEditMode ? "Back to Entry" : "Back to Codex"}</span>
          </Link>

          {isEditMode && (
            <div className="flex items-center gap-2 text-xs text-[#767b8b]">
              <Clock className="h-3.5 w-3.5 text-[#8d74ff]" />
              <span>
                {hasChanges ? "Unsaved changes detected" : "All changes up to date"}
              </span>
            </div>
          )}
        </div>

        {/* Page Hero Header */}
        <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#8d74ff]/30 bg-[#8d74ff]/10 px-3 py-1 text-xs font-semibold text-[#c7abff] mb-3">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isEditMode ? "Codex Entry Editor" : "Codex Architecture"}</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white md:text-4xl">
              {isEditMode ? `Edit Entry: ${originalEntity?.name || name}` : "Create Codex Entry"}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#959aa9]">
              {isEditMode
                ? "Update lore, imagery, and classifications for this entity in the realm."
                : "Add characters, factions, locations, artifacts, or concepts to your realm's codex."}
            </p>
          </div>

          {/* Actions Bar */}
          <div className="flex items-center gap-2.5 shrink-0">
            {world && (
              <Link
                to={`/worlds/${worldId}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-[#c0bcdc] hover:bg-white/[0.08] hover:text-white transition-all"
              >
                <Compass className="h-3.5 w-3.5 text-[#54d8e4]" />
                <span>Realm: {world.name}</span>
              </Link>
            )}

            {isEditMode && entityId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate(`/worlds/${worldId}/entities/${entityId}${targetVersion ? `?version=${encodeURIComponent(targetVersion)}` : ""}`)}
              >
                View Entry
              </Button>
            )}
          </div>
        </div>

        {/* 12-Column Responsive Layout */}
        <form onSubmit={handleSubmit} noValidate>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left 8 Columns: Form Sections */}
            <div className="space-y-8 lg:col-span-8">
              {/* ------------------------------------------------------------- */}
              {/* SECTION 1: Core Identity                                      */}
              {/* ------------------------------------------------------------- */}
              <Card
                id="identity"
                title="1. Core Entry Identity"
                subtitle="Classification and primary designation in the realm codex."
                icon={<BookOpen className="h-5 w-5" />}
                glow
              >
                <div className="space-y-6">
                  {/* Entry Name */}
                  <FormField
                    id="name"
                    label="Entry Name"
                    description="Give this entity a distinct, evocative title."
                    required
                    counter={{ current: name.length, max: NAME_MAX }}
                    error={errors.name}
                  >
                    <input
                      id="name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
                      }}
                      placeholder="e.g. Grand Magus Kimberly, Citadel of the Void, Solaris Blade..."
                      maxLength={NAME_MAX}
                      className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-3 text-sm font-semibold text-white placeholder-[#5c606e] outline-none transition duration-200 hover:bg-white/[0.06] focus:border-[#8d74ff] focus:bg-white/[0.08] focus:ring-2 focus:ring-[#8d74ff]/20"
                    />
                  </FormField>

                  {/* Entity Type Picker */}
                  <FormField
                    id="type"
                    label="Entity Classification Type"
                    description="Select a core category or define a unique custom type."
                    required
                    error={errors.type}
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        {typeOptions.map((type) => {
                          const isSelected = !isCustomOpen && entityType === type;

                          return (
                            <button
                              key={type}
                              type="button"
                              onClick={() => {
                                setEntityType(type);
                                setIsCustomOpen(false);
                                if (errors.type) setErrors((prev) => ({ ...prev, type: "" }));
                              }}
                              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-200 cursor-pointer ${isSelected
                                ? "border border-[#8d74ff] bg-[#8d74ff]/20 text-[#cbb8ff] shadow-[0_2px_12px_rgba(141,116,255,0.25)] scale-[1.02]"
                                : "border border-white/[0.08] bg-white/[0.03] text-[#8c909f] hover:bg-white/[0.08] hover:text-white"
                                }`}
                            >
                              <span className={isSelected ? "text-[#b6a0ff]" : "text-[#7a7e8e]"}>
                                <EntityTypeIcon type={type} className="h-3.5 w-3.5" />
                              </span>
                              <span>{entityTypeLabel(type)}</span>
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => {
                            setIsCustomOpen(true);
                            if (errors.type) setErrors((prev) => ({ ...prev, type: "" }));
                          }}
                          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-200 cursor-pointer ${isCustomOpen
                            ? "border border-[#8d74ff] bg-[#8d74ff]/20 text-[#cbb8ff] shadow-[0_2px_12px_rgba(141,116,255,0.25)] scale-[1.02]"
                            : "border border-dashed border-white/[0.15] bg-white/[0.02] text-[#8c909f] hover:border-white/30 hover:text-white"
                            }`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Custom Type</span>
                        </button>
                      </div>

                      {isCustomOpen && (
                        <div className="pt-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={customType}
                              onChange={(e) => {
                                setCustomType(e.target.value);
                                if (errors.type) setErrors((prev) => ({ ...prev, type: "" }));
                              }}
                              placeholder="e.g. Starship, Deity, Spell, Guild, Era..."
                              maxLength={MAX_ENTITY_TYPE_LENGTH}
                              className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3.5 py-2.5 text-xs text-white placeholder-[#676c7c] outline-none focus:border-[#8d74ff] focus:ring-2 focus:ring-[#8d74ff]/20"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setIsCustomOpen(false);
                                setCustomType("");
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </FormField>

                  {/* Tags Input */}
                  <FormField
                    id="tags"
                    label="Search & Discovery Tags"
                    description="Add tags like #boss, #arcane, #northern-wastes, #royal."
                  >
                    <TagInput
                      tags={tags}
                      onChange={(next) => setTags(next)}
                      maxTags={15}
                      placeholder="Type a tag and press enter or comma..."
                    />
                  </FormField>
                </div>
              </Card>

              {/* ------------------------------------------------------------- */}
              {/* SECTION 2: Codex Lore & Detailed Narrative                    */}
              {/* ------------------------------------------------------------- */}
              <Card
                id="lore"
                title="2. Codex Lore & Narrative"
                subtitle="Write background history, stats, physical features, or secrets using rich markdown."
                icon={<Sparkles className="h-5 w-5" />}
              >
                <FormField
                  id="description"
                  label="Description & Narrative Lore"
                  counter={{ current: description.length, max: DESCRIPTION_MAX }}
                  error={errors.description}
                >
                  <MarkdownEditor
                    value={description}
                    onChange={(newMd) => {
                      setDescription(newMd);
                      if (errors.description) {
                        setErrors((prev) => ({ ...prev, description: "" }));
                      }
                    }}
                    placeholder="Describe origins, powers, location features, faction alignments, or key lore moments..."
                    minHeight="320px"
                    className="max-h-screen"
                  />
                </FormField>
              </Card>

              {/* ------------------------------------------------------------- */}
              {/* SECTION 3: Visual Imagery & Gallery                           */}
              {/* ------------------------------------------------------------- */}
              <Card
                id="imagery"
                title="3. Visual Imagery & Gallery"
                subtitle={`Attach concept art, portraits, maps, or sketches (up to ${MAX_ENTITY_IMAGES}).`}
                icon={<ImageIcon className="h-5 w-5" />}
                action={
                  <span className="text-xs font-semibold text-[#8c91a0]">
                    {images.length}/{MAX_ENTITY_IMAGES}
                  </span>
                }
              >
                {/* Upload Zone & URL Input */}
                <div className="space-y-4">
                  {/* Drag & Drop File Zone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(true);
                    }}
                    onDragLeave={() => setIsDraggingFile(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleUploadFile(file);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all duration-200 ${isDraggingFile
                      ? "border-[#8d74ff] bg-[#8d74ff]/10 scale-[1.01]"
                      : "border-white/[0.12] bg-white/[0.02] hover:border-[#8d74ff]/50 hover:bg-white/[0.04]"
                      }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadFile(file);
                        e.target.value = "";
                      }}
                    />
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-[#8d74ff] mb-2">
                      <Upload className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-bold text-white">
                      {isUploadingImage
                        ? "Uploading artwork to storage..."
                        : "Click to browse or drop an image file"}
                    </span>
                    <span className="text-[11px] text-[#7d8294] mt-0.5">
                      Supports JPG, PNG, WebP, GIF (Max 10MB)
                    </span>
                  </div>

                  {/* URL Paste Option */}
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[#6f7384]">
                        <Link2 className="h-4 w-4" />
                      </div>
                      <input
                        type="url"
                        value={imageDraft}
                        onChange={(e) => setImageDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddImageUrl();
                          }
                        }}
                        placeholder="...or paste an external artwork image URL and press Enter"
                        className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-[#5c606e] outline-none hover:bg-white/[0.06] focus:border-[#8d74ff] focus:ring-2 focus:ring-[#8d74ff]/20"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleAddImageUrl}
                      disabled={!imageDraft.trim() || images.length >= MAX_ENTITY_IMAGES}
                    >
                      Attach
                    </Button>
                  </div>

                  {errors.images && (
                    <p className="text-xs text-rose-400 font-medium">{errors.images}</p>
                  )}

                  {/* Image Thumbnails Gallery */}
                  {images.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <span className="text-xs font-semibold text-[#8b8f9e]">
                        Attached Imagery (First image is the primary cover):
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {images.map((url, idx) => (
                          <div
                            key={idx}
                            className={`group relative aspect-video overflow-hidden rounded-xl border ${idx === 0
                              ? "border-[#8d74ff] ring-2 ring-[#8d74ff]/30"
                              : "border-white/10"
                              } bg-black/40`}
                          >
                            <img
                              src={url}
                              alt={`Thumbnail ${idx + 1}`}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />

                            {/* Primary Badge */}
                            {idx === 0 && (
                              <div className="absolute top-1.5 left-1.5 rounded-md bg-[#8d74ff] px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
                                Primary Cover
                              </div>
                            )}

                            {/* Hover Actions Overlay */}
                            <div className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/60 opacity-0 transition-opacity duration-200 group-hover:opacity-100 backdrop-blur-[2px]">
                              {idx !== 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleSetPrimaryImage(idx)}
                                  className="rounded-lg bg-white/20 px-2 py-1 text-[10px] font-semibold text-white hover:bg-white/30 transition cursor-pointer"
                                >
                                  Make Primary
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveImage(url)}
                                className="rounded-lg bg-rose-500/80 p-1 text-white hover:bg-rose-600 transition cursor-pointer"
                                title="Remove image"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </Card>

              {/* ------------------------------------------------------------- */}

              {/* SECTION 4: Entity Relations                                  */}
              {/* ------------------------------------------------------------- */}
              <Card
                id="relations"
                title="4. Entity Relations"
                subtitle="Optionally connect this entry to entities that already exist in the realm."
                icon={<Link2 className="h-5 w-5" />}
                action={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={addRelation}
                    disabled={relatedEntityOptions.length === 0}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    Add Relation
                  </Button>
                }
              >
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-[#c9cddb]">
                          Graph appearance
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#7d8294]">
                          How this entry is drawn in the knowledge graph.
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
                          <EntityGlyph
                            shape={glyphShape ?? typeDefaultVisual.shape}
                            x={26}
                            y={26}
                            radius={18}
                            color={glyphColor ?? typeDefaultVisual.color}
                            strokeWidth={2.5}
                          />
                        </svg>
                        {(glyphShape !== null || glyphColor !== null) && (
                          <button
                            type="button"
                            onClick={() => {
                              setGlyphShape(null);
                              setGlyphColor(null);
                            }}
                            className="text-[11px] font-semibold text-[#8c91a0] transition-colors hover:text-white"
                          >
                            Reset to type
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <span className="text-[10px] font-bold uppercase text-[#777d91]">
                          Shape
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {ENTITY_GLYPH_SHAPES.map((shape) => {
                            const isSelected = (glyphShape ?? typeDefaultVisual.shape) === shape;

                            return (
                              <button
                                key={shape}
                                type="button"
                                onClick={() => setGlyphShape(shape)}
                                title={ENTITY_GLYPH_SHAPE_LABELS[shape]}
                                aria-label={ENTITY_GLYPH_SHAPE_LABELS[shape]}
                                aria-pressed={isSelected}
                                className={`rounded-lg border p-1 transition-colors ${isSelected
                                  ? "border-[#8d74ff]/60 bg-[#8d74ff]/15"
                                  : "border-white/10 hover:border-white/25"
                                  }`}
                              >
                                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
                                  <EntityGlyph
                                    shape={shape}
                                    x={11}
                                    y={11}
                                    radius={8}
                                    color={glyphColor ?? typeDefaultVisual.color}
                                    strokeWidth={1.6}
                                  />
                                </svg>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="text-[10px] font-bold uppercase text-[#777d91]">
                          Colour
                        </span>
                        <ColorPicker
                          label="Graph node colour"
                          value={glyphColor ?? typeDefaultVisual.color}
                          onChange={setGlyphColor}
                        />
                      </div>
                    </div>
                  </div>

                  {relations.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-5 text-center text-xs text-[#7d8294]">
                      {relatedEntityOptions.length > 0
                        ? "No relations yet. This section is optional."
                        : "Create another entity in this realm before adding a relation."}
                    </div>
                  ) : (
                    relations.map((relation, index) => {
                      const relatedEntity = relatedEntityOptions.find(
                        (entity) => entity.entity_id === relation.other_entity_id
                      );
                      const relatedPresetEntityType = presetEntityType(relatedEntity?.entity_type);
                      const templateRelations =
                        currentPresetEntityType && relatedPresetEntityType
                          ? RELATION_TYPE_TEMPLATES[
                          `${currentPresetEntityType}:${relatedPresetEntityType}`
                          ] ?? []
                          : [];
                      const triangleNode = (position: "left" | "right") => (
                        <span
                          className={`absolute top-1/2 h-0 w-0 -translate-y-1/2 ${position === "left" ? "-left-1.5" : "-right-1.5"
                            }`}
                          style={
                            position === "left"
                              ? {
                                borderTop: "8px solid transparent",
                                borderBottom: "8px solid transparent",
                                borderRight: `14px solid ${relation.color}`,
                              }
                              : {
                                borderTop: "8px solid transparent",
                                borderBottom: "8px solid transparent",
                                borderLeft: `14px solid ${relation.color}`,
                              }
                          }
                        />
                      );

                      return (
                        <div
                          key={relation.key}
                          className="space-y-4 rounded-2xl border border-white/[0.09] bg-white/[0.03] p-4"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white">
                              Relation {index + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeRelation(relation.key)}
                              className="rounded-lg p-1.5 text-[#8c91a0] transition hover:bg-rose-500/15 hover:text-rose-300"
                              title="Remove relation"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(180px,240px)_minmax(0,1fr)]">
                            <div className="min-w-0 rounded-xl border border-white/[0.05] bg-white/[0.015] px-3.5 py-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#616677]">
                                  Current Entity
                                </span>
                                <span className="text-[10px] text-[#555a6a]">This Entry</span>
                              </div>
                              <span
                                className="mt-1 block truncate text-sm font-medium text-[#8f95a6]"
                                title={currentEntityDisplayName}
                              >
                                {currentEntityDisplayName}
                              </span>
                            </div>

                            <div className="flex flex-col items-center gap-2">
                              <div className="relative w-full">
                                <input
                                  type="text"
                                  value={relation.relation_type}
                                  maxLength={RELATION_TYPE_MAX}
                                  onChange={(event) =>
                                    updateRelation(relation.key, {
                                      relation_type: event.target.value,
                                    })
                                  }
                                  placeholder={
                                    templateRelations.length > 0
                                      ? "Choose or type relation"
                                      : "Enter custom relation"
                                  }
                                  aria-label={`Relation ${index + 1} type`}
                                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 pr-9 text-center text-xs font-semibold text-white outline-none transition focus:border-[#8d74ff] focus:ring-2 focus:ring-[#8d74ff]/20"
                                />

                                {templateRelations.length > 0 && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenRelationTemplates((current) =>
                                          current === relation.key ? null : relation.key
                                        )
                                      }
                                      className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-xl text-[#9aa0b3] transition hover:text-white"
                                      aria-label={`Show relation ${index + 1} templates`}
                                    >
                                      <ChevronDown className="h-4 w-4" />
                                    </button>

                                    {openRelationTemplates === relation.key && (
                                      <div className="absolute left-0 right-0 top-[calc(100%+0.35rem)] z-20 overflow-hidden rounded-xl border border-white/10 bg-[#111520] shadow-2xl shadow-black/40">
                                        {templateRelations.map((template) => (
                                          <button
                                            key={template}
                                            type="button"
                                            onClick={() => {
                                              updateRelation(relation.key, {
                                                relation_type: template,
                                              });
                                              setOpenRelationTemplates(null);
                                            }}
                                            className="block w-full px-3 py-2 text-left text-xs font-semibold text-[#d8dbe7] transition hover:bg-[#8d74ff]/20 hover:text-white"
                                          >
                                            {template}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>

                              <div
                                className="relative h-9 w-full text-[#c8c0ff]"
                                style={{ color: relation.color }}
                                aria-hidden="true"
                              >
                                <span className="absolute left-0 right-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-current" />
                                {!relation.directed && (
                                  <>
                                    {triangleNode("left")}
                                    {triangleNode("right")}
                                  </>
                                )}
                                {relation.directed && relation.direction === "incoming" &&
                                  triangleNode("left")}
                                {relation.directed && relation.direction === "outgoing" &&
                                  triangleNode("right")}
                              </div>

                              <ColorPicker
                                label={`Relation ${index + 1} arrow colour`}
                                value={relation.color}
                                onChange={(color) =>
                                  updateRelation(relation.key, { color })
                                }
                              />
                            </div>

                            <label className="min-w-0 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8d74ff]">
                                  Related Entity
                                </span>
                                {relatedEntity && (
                                  <span className="text-[10px] font-semibold text-[#a78bfa]">
                                    {entityTypeLabel(relatedEntity.entity_type)}
                                  </span>
                                )}
                              </div>
                              <select
                                value={relation.other_entity_id ?? ""}
                                disabled={Boolean(relation.relation_id)}
                                onChange={(event) =>
                                  updateRelation(relation.key, {
                                    other_entity_id: Number(event.target.value),
                                  })
                                }
                                className="w-full rounded-xl border border-white/15 bg-[#111520] px-3 py-3 text-sm font-bold text-white outline-none transition focus:border-[#8d74ff] focus:ring-2 focus:ring-[#8d74ff]/25 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {relatedEntityOptions.map((entity) => (
                                  <option key={entity.entity_id} value={entity.entity_id}>
                                    {entity.name} ({entityTypeLabel(entity.entity_type)})
                                  </option>
                                ))}
                              </select>
                              {relatedEntity && (
                                <span className="block truncate text-[11px] text-[#9ca3b5]">
                                  {entityTypeLabel(relatedEntity.entity_type)}
                                </span>
                              )}
                            </label>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                            <label className="inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 text-xs font-semibold text-[#c4c8d6]">
                              <input
                                type="checkbox"
                                checked={!relation.directed}
                                onChange={(event) =>
                                  updateRelation(relation.key, {
                                    directed: !event.target.checked,
                                  })
                                }
                                className="h-4 w-4 accent-[#8d74ff]"
                              />
                              Bi-directional
                            </label>

                            <button
                              type="button"
                              onClick={() =>
                                updateRelation(relation.key, {
                                  relation_id: undefined,
                                  directed: true,
                                  direction:
                                    relation.direction === "outgoing" ? "incoming" : "outgoing",
                                })
                              }
                              disabled={!relation.directed}
                              className="inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 text-xs font-semibold text-[#c4c8d6] transition hover:border-[#8d74ff]/40 hover:bg-[#8d74ff]/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                              title={
                                !relation.directed
                                  ? "Reverse is only available for one-way relations."
                                  : "Reverse direction"
                              }
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Reverse
                            </button>
                          </div>

                          {relation.relation_id && (
                            <p className="text-[11px] text-[#6f7484]">
                              To change the linked entity or arrow direction, remove this relation and add a new one.
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}

                  {errors.relations && (
                    <p className="text-xs font-medium text-rose-400">{errors.relations}</p>
                  )}
                </div>
              </Card>
            </div>

            {/* Right 4 Columns: Sticky Live Preview & Version Control */}
            <div className="space-y-6 lg:col-span-4">
              <div className="sticky top-28 space-y-6">
                {/* Live Codex Preview */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#a4a0b5] flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#b6a0ff]" />
                      <span>Live Codex Preview</span>
                    </span>
                    {isEditMode && (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${hasChanges
                          ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          }`}
                      >
                        {hasChanges ? "Unsaved Changes" : "Saved"}
                      </span>
                    )}
                  </div>

                  <EntityCard
                    name={name}
                    entityType={currentComputedType}
                    tags={tags}
                    description={description}
                    imageUrl={images[0] || null}
                    imageCount={images.length}
                  />
                </div>

                {/* Version Management (Right Sidebar Above Save - Collapsible) */}
                <VersionControlCard
                  currentVersionName={world?.version_name || "v1.0"}
                  newVersionName={newVersionName}
                  onVersionNameChange={(val) => {
                    setNewVersionName(val);
                    if (errors.newVersionName) {
                      setErrors((prev) => ({ ...prev, newVersionName: "" }));
                    }
                  }}
                  versionNotes={versionNotes}
                  onVersionNotesChange={(val) => setVersionNotes(val)}
                  hasContentChanges={isEditMode ? hasChanges : true}
                  error={errors.newVersionName}
                  contentTypeName={entityType || "character"}
                  isUpdateCurrentMode={isUpdateCurrentMode}
                  onIsUpdateCurrentModeChange={setIsUpdateCurrentMode}
                  showUpdateCurrentOption={!isCollaborator && !isDraftMode}
                  isCreateMode={!isEditMode}
                  isCollaborator={isCollaborator}
                  hasPendingDraft={isDraftMode}
                />

                {/* Readiness Checklist Card */}
                <div className="rounded-2xl border border-white/[0.08] bg-[#111520]/80 p-5 backdrop-blur-xl">
                  <h3 className="text-sm font-bold text-[#f1eff7] mb-3">
                    {isEditMode ? "Entry Update Checklist" : "Entry Creation Readiness"}
                  </h3>

                  <ul className="space-y-2.5 text-xs text-[#8c91a0]">
                    <li className="flex items-center gap-2.5">
                      {isNameValid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isNameValid ? "text-[#dfdce8] font-medium" : ""}>
                        Entry Name ({name.trim().length >= 1 ? "Complete" : "Required"})
                      </span>
                    </li>

                    <li className="flex items-center gap-2.5">
                      {isTypeValid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isTypeValid ? "text-[#dfdce8] font-medium" : ""}>
                        Classification Type ({entityTypeLabel(currentComputedType)})
                      </span>
                    </li>

                    <li className="flex items-center gap-2.5">
                      {isLoreValid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isLoreValid ? "text-[#dfdce8] font-medium" : ""}>
                        Narrative Lore ({description.trim().length > 0 ? "Written" : "Optional"})
                      </span>
                    </li>

                    <li className="flex items-center gap-2.5">
                      {isImageSelected ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isImageSelected ? "text-[#dfdce8] font-medium" : ""}>
                        Artwork Attached ({images.length} {images.length === 1 ? "image" : "images"})
                      </span>
                    </li>
                  </ul>

                  {/* Primary Submit Button */}
                  <div className="mt-6 space-y-2.5 border-t border-white/[0.08] pt-5">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      isLoading={isSaving}
                      className="w-full"
                      leftIcon={isEditMode ? (isCollaborator ? <Clock className="h-4 w-4" /> : <Save className="h-4 w-4" />) : <Sparkles className="h-4 w-4" />}
                    >
                      {isSaving
                        ? isEditMode
                          ? (isCollaborator ? "Submitting for Approval..." : "Saving Changes...")
                          : (isCollaborator ? "Submitting for Approval..." : "Adding Entry...")
                        : isEditMode
                          ? (isCollaborator ? "Push for Approval" : "Save Changes")
                          : (isCollaborator ? "Push Entry for Approval" : "Create Codex Entry")}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      onClick={() =>
                        isEditMode && entityId
                          ? navigate(`/worlds/${worldId}/entities/${entityId}`)
                          : navigate(`/worlds/${worldId}?tab=entities`)
                      }
                      disabled={isSaving}
                      className="w-full"
                    >
                      {isEditMode ? "Cancel & Discard" : "Cancel"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
