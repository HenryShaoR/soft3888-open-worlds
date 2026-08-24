import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import confetti from "canvas-confetti";
import {
  Sparkles,
  ArrowLeft,
  BookOpen,
  Image as ImageIcon,
  ShieldCheck,
  Dices,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Check,
  Save,
  Clock,
  GitBranch,
  ChevronDown,
} from "lucide-react";

import { useToast, useAuth } from "../Context";
import { Card } from "../Components/UI/Card";
import { Button } from "../Components/UI/Button";
import { Badge } from "../Components/UI/Badge";
import { FormField } from "../Components/Form/FormField";
import { TagInput } from "../Components/Form/TagInput";
import { ImagePicker } from "../Components/Form/ImagePicker";
import { VisibilitySelector } from "../Components/Form/VisibilitySelector";
import { RichMarkdownEditor } from "../Components/Markdown/RichMarkdownEditor";
import { WorldCard } from "../Components/World/WorldCard";
import {
  PRESET_COVERS,
  CATEGORIES,
  NAME_INSPIRATIONS,
  DEFAULT_LORE,
} from "../Components/World/worldConstants";
import type { ApiWorldDetails } from "./viewWorld";

const DRAFT_STORAGE_KEY = "openworld_create_world_draft";

export default function CreateWorldPage() {
  const navigate = useNavigate();
  const { worldId } = useParams<{ worldId?: string }>();
  const isEditMode = Boolean(worldId);

  const { showToast } = useToast();
  const { user } = useAuth();
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  // Data / Loading State for Edit Mode
  const [originalWorld, setOriginalWorld] = useState<ApiWorldDetails | null>(null);
  const [isLoadingWorld, setIsLoadingWorld] = useState<boolean>(isEditMode);

  // Form State
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Fantasy");
  const [tags, setTags] = useState<string[]>(["Fantasy", "High Magic", "Open World"]);
  const [imageUrl, setImageUrl] = useState(PRESET_COVERS[2].url);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [description, setDescription] = useState(DEFAULT_LORE);
  const [isPrivate, setIsPrivate] = useState(false);
  const [newVersionName, setNewVersionName] = useState("");
  const [versionNotes, setVersionNotes] = useState("");
  const [isVersioningOpen, setIsVersioningOpen] = useState(true);

  // UI / Submission State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hasDraft, setHasDraft] = useState<boolean>(() => {
    if (isEditMode) return false;
    try {
      return Boolean(localStorage.getItem(DRAFT_STORAGE_KEY));
    } catch {
      return false;
    }
  });
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  const creatorUsername = useMemo(() => {
    if (isEditMode && originalWorld?.creator_username) {
      return originalWorld.creator_username;
    }
    return user?.username ?? (user?.user_id ? `User #${user.user_id}` : "You");
  }, [isEditMode, originalWorld?.creator_username, user]);

  // Load existing world details in Edit Mode
  useEffect(() => {
    if (!isEditMode || !worldId) return;

    let unmounted = false;
    async function loadWorld() {
      setIsLoadingWorld(true);
      try {
        const response = await fetch(`${API_URL}/worlds/${worldId}`, {
          credentials: "include",
        });

        if (unmounted) return;

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          showToast(data.error || "Failed to load realm details", "error");
          navigate("/home");
          return;
        }

        const data = await response.json();
        if (unmounted) return;
        const loaded: ApiWorldDetails = data.world;

        // Authorization check: creator only
        if (user?.user_id && Number(user.user_id) !== Number(loaded.creator_id)) {
          showToast("You are not authorized to edit this realm.", "error");
          navigate(`/worlds/${worldId}`);
          return;
        }

        setOriginalWorld(loaded);
        setName(loaded.name || "");
        setCategory(loaded.genre || "Fantasy");

        let parsedTags: string[] = [];
        if (Array.isArray(loaded.tags)) {
          parsedTags = loaded.tags;
        } else if (typeof loaded.tags === "string") {
          try {
            parsedTags = JSON.parse(loaded.tags);
          } catch {
            parsedTags = [loaded.tags];
          }
        }
        setTags(parsedTags);
        setImageUrl(loaded.image_url || "");
        setDescription(loaded.description || "");
        setIsPrivate(Boolean(loaded.is_private));
        setVersionNotes(loaded.version_notes || "");
      } catch (err) {
        if (unmounted) return;
        console.error("Failed to load world for editing:", err);
        showToast("Could not connect to realm server.", "error");
        navigate("/home");
      } finally {
        if (!unmounted) {
          setIsLoadingWorld(false);
        }
      }
    }

    loadWorld();
    return () => {
      unmounted = true;
    };
  }, [isEditMode, worldId, API_URL, user?.user_id, navigate, showToast]);

  // Auto-save draft changes after 1.5 seconds of inactivity (Create Mode only)
  useEffect(() => {
    if (isEditMode) return;
    const timer = setTimeout(() => {
      if (name.trim() || description.trim()) {
        try {
          const draftPayload = {
            name,
            category,
            tags,
            imageUrl,
            description,
            isPrivate,
            timestamp: new Date().toISOString(),
          };
          localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftPayload));
          setLastSaved(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
        } catch {
          // ignore localStorage error
        }
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [isEditMode, name, category, tags, imageUrl, description, isPrivate]);

  const handleRestoreDraft = () => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft.name !== undefined) setName(draft.name);
        if (draft.category !== undefined) setCategory(draft.category);
        if (draft.tags !== undefined) setTags(draft.tags);
        if (draft.imageUrl !== undefined) setImageUrl(draft.imageUrl);
        if (draft.description !== undefined) setDescription(draft.description);
        if (draft.isPrivate !== undefined) setIsPrivate(draft.isPrivate);
        setSelectedFile(null);
        showToast("Draft restored successfully!", "success");
      }
    } catch {
      showToast("Failed to restore draft", "error");
    }
  };

  const handleClearDraft = () => {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    setName("");
    setCategory("Fantasy");
    setTags(["Fantasy", "Lore"]);
    setImageUrl(PRESET_COVERS[0].url);
    setSelectedFile(null);
    setDescription(DEFAULT_LORE);
    setIsPrivate(false);
    setHasDraft(false);
    setErrors({});
    showToast("Form reset to blank state", "info");
  };

  const handleRollName = () => {
    const randomIndex = Math.floor(Math.random() * NAME_INSPIRATIONS.length);
    const chosenName = NAME_INSPIRATIONS[randomIndex];
    setName(chosenName);
    if (errors.name) {
      setErrors((prev) => ({ ...prev, name: "" }));
    }
  };

  // Content change detection for Edit mode
  const hasContentChanges = useMemo(() => {
    if (!isEditMode || !originalWorld) return true;
    if (selectedFile) return true;
    if (name.trim() !== (originalWorld.name || "").trim()) return true;
    if (category !== (originalWorld.genre || "")) return true;
    if (description.trim() !== (originalWorld.description || "").trim()) return true;
    if (imageUrl.trim() !== (originalWorld.image_url || "").trim()) return true;
    if (isPrivate !== Boolean(originalWorld.is_private)) return true;

    const origTags = Array.isArray(originalWorld.tags)
      ? originalWorld.tags
      : typeof originalWorld.tags === "string"
        ? JSON.parse(originalWorld.tags || "[]")
        : [];
    if (JSON.stringify(tags) !== JSON.stringify(origTags)) return true;

    return false;
  }, [isEditMode, originalWorld, selectedFile, name, category, description, imageUrl, isPrivate, tags]);

  const isVersionNameChanged = useMemo(() => {
    if (!hasContentChanges) return false;
    const trimmed = newVersionName.trim();
    if (!trimmed) return false;
    if (originalWorld?.version_name && trimmed === originalWorld.version_name.trim()) {
      return false;
    }
    return true;
  }, [hasContentChanges, newVersionName, originalWorld]);

  // Overall change detection for Edit mode
  const hasChanges = useMemo(() => {
    if (!isEditMode || !originalWorld) return true;
    return hasContentChanges;
  }, [isEditMode, originalWorld, hasContentChanges]);

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!name.trim()) {
      newErrors.name = "World name is required.";
    } else if (name.trim().length < 3) {
      newErrors.name = "World name must be at least 3 characters.";
    } else if (name.trim().length > 80) {
      newErrors.name = "World name must be 80 characters or less.";
    }

    if (!description.trim() || description.trim().length < 10) {
      newErrors.description = "Please provide at least a short description or lore overview (minimum 10 characters).";
    }

    if (tags.length === 0) {
      newErrors.tags = "Please add at least 1 genre or theme tag.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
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

    setIsSubmitting(true);
    let finalImageUrl: string | null = imageUrl.trim() || null;

    // Step 1: Upload custom file if selected
    if (selectedFile) {
      try {
        const formData = new FormData();
        formData.append("file", selectedFile);

        const uploadResponse = await fetch(`${API_URL}/images/upload`, {
          method: "POST",
          credentials: "include",
          body: formData,
        });

        const uploadData = await uploadResponse.json();

        if (!uploadResponse.ok) {
          const errMsg = uploadData?.error || "Failed to upload and compress image.";
          showToast(errMsg, "error");
          setIsSubmitting(false);
          return;
        }

        finalImageUrl = uploadData.image_url || uploadData.url;
      } catch (uploadErr) {
        console.error("Image upload request failed:", uploadErr);
        showToast("Could not process image on the server. Please try again.", "error");
        setIsSubmitting(false);
        return;
      }
    }

    // Step 2: Handle Edit Mode via PATCH (Only send modified fields)
    if (isEditMode && worldId) {
      const patchPayload: Record<string, unknown> = {};

      if (name.trim() !== (originalWorld?.name || "").trim()) {
        patchPayload.name = name.trim();
      }
      if (category !== (originalWorld?.genre || "")) {
        patchPayload.genre = category;
      }

      const origTags = Array.isArray(originalWorld?.tags)
        ? originalWorld.tags
        : typeof originalWorld?.tags === "string"
          ? JSON.parse(originalWorld.tags || "[]")
          : [];
      if (JSON.stringify(tags) !== JSON.stringify(origTags)) {
        patchPayload.tags = tags;
      }

      if (description.trim() !== (originalWorld?.description || "").trim()) {
        patchPayload.description = description.trim();
      }

      if (finalImageUrl !== (originalWorld?.image_url ?? null)) {
        patchPayload.image_url = finalImageUrl;
      }

      if (isPrivate !== Boolean(originalWorld?.is_private)) {
        patchPayload.is_private = isPrivate;
      }

      if (isVersionNameChanged) {
        patchPayload.version_name = newVersionName.trim();
      }

      if (versionNotes.trim() !== (originalWorld?.version_notes || "").trim()) {
        patchPayload.notes = versionNotes.trim();
      }

      // If no fields changed at all
      if (Object.keys(patchPayload).length === 0 && !selectedFile) {
        showToast("No changes were made.", "info");
        navigate(`/worlds/${worldId}`);
        return;
      }

      try {
        const response = await fetch(`${API_URL}/worlds/${worldId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify(patchPayload),
        });

        const data = await response.json();

        if (!response.ok) {
          const errorMsg = data?.error || data?.detail || "Failed to update world.";
          if (response.status === 409 || data?.field === "version_name" || errorMsg.toLowerCase().includes("version name")) {
            setErrors((prev) => ({ ...prev, newVersionName: errorMsg }));
          }
          showToast(errorMsg, "error");
          setIsSubmitting(false);
          return;
        }

        try {
          confetti({
            particleCount: 80,
            spread: 70,
            origin: { y: 0.6 },
            colors: ["#8d74ff", "#54d8e4", "#f59e0b", "#10b981", "#ff7b92"],
          });
        } catch {
          // ignore confetti error
        }

        showToast("Realm updated successfully! ✨", "success");
        navigate(`/worlds/${worldId}`);
      } catch (err) {
        console.error("Update world request failed:", err);
        showToast("Could not connect to the server. Please verify backend status.", "error");
        setIsSubmitting(false);
      }
      return;
    }

    // Step 3: Handle Create Mode via POST
    const payload = {
      name: name.trim(),
      description: description.trim(),
      genre: category,
      tags: tags,
      image_url: finalImageUrl,
      is_private: isPrivate,
    };

    try {
      const response = await fetch(`${API_URL}/worlds/new`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        const errorMsg = data?.error || data?.detail || "Failed to create world.";
        showToast(errorMsg, "error");
        setIsSubmitting(false);
        return;
      }

      // Success Celebration!
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ["#8d74ff", "#54d8e4", "#f59e0b", "#10b981", "#ff7b92"],
        });
      } catch {
        // ignore confetti error
      }

      showToast("World created successfully! Welcome to your new realm.", "success");
      localStorage.removeItem(DRAFT_STORAGE_KEY);

      // Redirect directly to the newly created world page
      const createdWorldId = data?.world?.world_id;
      setTimeout(() => {
        if (createdWorldId) {
          navigate(`/worlds/${createdWorldId}`);
        } else {
          navigate("/home");
        }
      }, 900);
    } catch (err) {
      console.error("Create world request failed:", err);
      showToast("Could not connect to the server. Please verify backend status.", "error");
      setIsSubmitting(false);
    }
  };

  // Checklist items
  const isNameValid = name.trim().length >= 3;
  const isLoreValid = description.trim().length >= 10;
  const isTagsValid = tags.length > 0;
  const isCoverSelected = Boolean(imageUrl.trim());

  // Loading skeleton for Edit Mode
  if (isEditMode && isLoadingWorld) {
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
    <div className="min-h-screen bg-[#090c12] text-[#ececf2] pb-24">
      {/* Background ambient lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-[10%] top-[8%] h-96 w-96 rounded-full bg-[#8a52ff]/[0.08] blur-[120px]" />
        <div className="absolute right-[12%] top-[30%] h-[420px] w-[420px] rounded-full bg-[#00b4d8]/[0.06] blur-[140px]" />
      </div>

      <div className="relative mx-auto max-w-[1500px] px-6 pt-8 lg:px-10">
        {/* Navigation Breadcrumb / Back Link */}
        <div className="mb-6 flex items-center justify-between">
          <Link
            to={isEditMode && worldId ? `/worlds/${worldId}` : "/home"}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#8c91a0] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isEditMode ? "Back to Realm" : "Back to Explore"}</span>
          </Link>

          {!isEditMode && lastSaved && (
            <div className="flex items-center gap-2 text-xs text-[#767b8b]">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Draft auto-saved at {lastSaved}</span>
            </div>
          )}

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
              <span>{isEditMode ? "WorldForge Editor" : "WorldForge Architecture"}</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white md:text-4xl">
              {isEditMode ? `Edit Realm: ${originalWorld?.name || name}` : "Forge a New World"}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#959aa9]">
              {isEditMode
                ? "Update your realm's lore, geography, cosmology, and visibility settings."
                : "Define your world’s lore, geography, cosmology, and rules."}
            </p>
          </div>

          {/* Actions Bar */}
          <div className="flex items-center gap-2.5 shrink-0">
            {isEditMode && worldId ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate(`/worlds/${worldId}`)}
              >
                View Realm
              </Button>
            ) : (
              <>
                {hasDraft && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRestoreDraft}
                    leftIcon={<RotateCcw className="h-3.5 w-3.5 text-[#b6a0ff]" />}
                  >
                    Restore Saved Draft
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearDraft}
                >
                  Reset Form
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Main Content: 2-Column Grid */}
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left 8 Columns: Form Fields */}
            <div className="space-y-8 lg:col-span-8">
              {/* Section 1: Core Identity */}
              <Card
                id="identity"
                title="1. Core Realm Identity"
                subtitle="Give your universe a memorable name, primary genre, and descriptive tags."
                icon={<Sparkles className="h-5 w-5" />}
                glow
              >
                <div className="space-y-6">
                  {/* World Name Field */}
                  <FormField
                    id="name"
                    label="World Title / Realm Name"
                    required
                    counter={{ current: name.length, max: 80 }}
                    error={errors.name}
                    action={
                      <button
                        type="button"
                        onClick={handleRollName}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#8d74ff]/30 bg-[#8d74ff]/10 px-2.5 py-1 text-xs font-semibold text-[#cfc2ff] hover:bg-[#8d74ff]/20 hover:text-white transition-colors cursor-pointer"
                        title="Generate random name suggestion"
                      >
                        <Dices className="h-3.5 w-3.5 text-[#b6a0ff]" />
                        <span>Name Ideas</span>
                      </button>
                    }
                  >
                    <input
                      id="name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
                      }}
                      placeholder="e.g. Aethelgard: The Shattered Realm"
                      maxLength={80}
                      autoFocus={!isEditMode}
                      className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-3.5 text-base font-semibold text-[#efedf4] placeholder-[#6e727e] outline-none transition duration-200 hover:bg-white/[0.06] focus:border-[#8d74ff]/60 focus:bg-white/[0.08] focus:ring-2 focus:ring-[#8d74ff]/20"
                    />
                  </FormField>

                  {/* Category & Tags Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* Primary Genre / Category */}
                    <FormField
                      id="category"
                      label="Primary Genre / Theme"
                      description="Helps travelers and collaborators discover your universe."
                    >
                      <select
                        id="category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.1] bg-[#111520] px-4 py-3.5 text-sm text-[#efedf4] outline-none transition duration-200 hover:bg-white/[0.06] focus:border-[#8d74ff]/60 focus:ring-2 focus:ring-[#8d74ff]/20 cursor-pointer"
                      >
                        {CATEGORIES.map((cat) => (
                          <option key={cat} value={cat} className="bg-[#121620]">
                            {cat}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    {/* Tags Input */}
                    <FormField
                      id="tags"
                      label="Discovery Tags"
                      description="Add up to 10 tags (e.g. Magic, Cyberpunk, Factions, RPG)."
                      error={errors.tags}
                    >
                      <TagInput
                        tags={tags}
                        onChange={(newTags) => {
                          setTags(newTags);
                          if (errors.tags) setErrors((prev) => ({ ...prev, tags: "" }));
                        }}
                        maxTags={10}
                        placeholder="Add tag and press Enter..."
                      />
                    </FormField>
                  </div>
                </div>
              </Card>

              {/* Section 2: Cover Art */}
              <Card
                id="cover"
                title="2. Cover Banner & Visual Aesthetic"
                subtitle="Upload your custom cover image with drag and drop, or pick a curated atmospheric theme banner."
                icon={<ImageIcon className="h-5 w-5" />}
              >
                <div className="space-y-5">
                  <FormField
                    id="imageUrl"
                    label="World Cover Image"
                    description="Supports JPG, PNG, WEBP, GIF up to 10MB."
                  >
                    <ImagePicker
                      value={imageUrl}
                      onChange={(url) => setImageUrl(url)}
                      selectedFile={selectedFile}
                      onFileChange={(file) => setSelectedFile(file)}
                    />
                  </FormField>

                  {/* Preset Banner Selector */}
                  <div>
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#8b909f]">
                        <Sparkles className="h-3.5 w-3.5 text-[#b6a0ff]" />
                        <span>Or Pick Atmospheric Theme Banner</span>
                      </span>
                      <span className="text-[11px] text-[#6c707e]">6 Curated Presets</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {PRESET_COVERS.map((preset) => {
                        const isSelected = imageUrl === preset.url && !selectedFile;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setSelectedFile(null);
                              setImageUrl(preset.url);
                            }}
                            className={`group relative h-20 overflow-hidden rounded-xl border text-left transition-all duration-200 cursor-pointer ${isSelected
                              ? "border-[#8d74ff] ring-2 ring-[#8d74ff]/40 scale-[1.02] shadow-[0_4px_20px_rgba(141,116,255,0.3)]"
                              : "border-white/[0.08] hover:border-white/[0.22] hover:scale-[1.01]"
                              }`}
                          >
                            <img
                              src={preset.url}
                              alt={preset.name}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                              loading="lazy"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                            <div className="absolute inset-x-2 bottom-1.5 flex items-end justify-between">
                              <div className="min-w-0 pr-1">
                                <p className="truncate text-xs font-bold text-white">
                                  {preset.name}
                                </p>
                                <p className="text-[10px] text-[#b6a0ff] font-medium">
                                  {preset.genre}
                                </p>
                              </div>
                              {isSelected && (
                                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#8d74ff] text-white shadow">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </Card>

              {/* Section 3: Guided Rich Markdown Codex */}
              <Card
                id="description"
                title="3. World Lore & Codex"
                subtitle="Craft rich descriptions using the visual editor below with built-in styling buttons, tables, and lore templates."
                icon={<BookOpen className="h-5 w-5" />}
              >
                <FormField
                  id="description"
                  label="Codex Overview & Story Lore"
                  required
                  error={errors.description}
                >
                  <RichMarkdownEditor
                    value={description}
                    onChange={(newMd) => {
                      setDescription(newMd);
                      if (errors.description) {
                        setErrors((prev) => ({ ...prev, description: "" }));
                      }
                    }}
                    placeholder="Describe the creation myth, key factions, geography, magic rules, or technological tiers..."
                    minHeight="320px"
                  />
                </FormField>
              </Card>

              {/* Section 4: Privacy & Permissions */}
              <Card
                id="privacy"
                title="4. World Visibility & Access"
                subtitle="Decide whether your realm is public to the entire community or kept private."
                icon={<ShieldCheck className="h-5 w-5" />}
              >
                <VisibilitySelector
                  isPrivate={isPrivate}
                  onChange={(val) => setIsPrivate(val)}
                />
              </Card>
            </div>

            {/* Right 4 Columns: Sticky Live Preview & Summary Card */}
            <div className="space-y-6 lg:col-span-4">
              <div className="sticky top-28 space-y-6">
                {/* Live Card Preview */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#a4a0b5] flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#b6a0ff]" />
                      <span>Live Explore Preview</span>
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

                  <WorldCard
                    name={name}
                    category={category}
                    tags={tags}
                    description={description}
                    imageUrl={imageUrl}
                    isPrivate={isPrivate}
                    creatorName={creatorUsername}
                    likes={isEditMode ? (originalWorld?.likes ?? 0) : 0}
                    views={isEditMode ? (originalWorld?.views ?? 0) : 0}
                    version={
                      isEditMode
                        ? isVersionNameChanged
                          ? newVersionName.trim()
                          : originalWorld?.version_name || "Initial"
                        : "Initial"
                    }
                    isLiked={false}
                    onToggleLike={() => {}}
                    isLiking={false}
                  />
                </div>

                {/* Version Management (Edit Mode Only - Right Sidebar Above Save - Collapsible) */}
                {isEditMode && (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#111520]/90 p-5 shadow-lg backdrop-blur-xl transition-all duration-200 space-y-4">
                    <div
                      onClick={() => setIsVersioningOpen((prev) => !prev)}
                      className="flex items-center justify-between border-b border-white/[0.08] pb-3 cursor-pointer select-none group"
                      title={isVersioningOpen ? "Click to collapse" : "Click to expand"}
                    >
                      <div className="flex items-center gap-2">
                        <GitBranch className="h-4 w-4 text-[#8d74ff]" />
                        <h3 className="text-sm font-bold text-white group-hover:text-[#c7abff] transition-colors">
                          Version Control
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#787c8d]">Current:</span>
                          <Badge variant="purple" size="sm">
                            {originalWorld?.version_name || "v1.0"}
                          </Badge>
                          {isVersionNameChanged && (
                            <span className="text-[10px] text-emerald-400 font-bold">
                              → {newVersionName.trim()}
                            </span>
                          )}
                        </div>
                        <div className="rounded-lg p-1 text-[#8b90a0] hover:bg-white/[0.06] hover:text-white transition-colors">
                          <ChevronDown
                            className={`h-4 w-4 text-[#8d74ff] transition-transform duration-200 ${
                              isVersioningOpen ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </div>
                    </div>

                    {isVersioningOpen ? (
                      <>
                        {!hasContentChanges && (
                          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-xs text-[#8e93a4] flex items-center gap-2">
                            <AlertCircle className="h-4 w-4 text-[#8d74ff] shrink-0" />
                            <span>Modify world lore, details, cover, or settings to unlock versioning.</span>
                          </div>
                        )}

                        <FormField
                          id="newVersionName"
                          label="New Version Name (Optional)"
                          error={errors.newVersionName}
                          description={
                            hasContentChanges
                              ? "Leave empty to append to the current version."
                              : "Disabled: no changes made to world content."
                          }
                        >
                          <input
                            id="newVersionName"
                            type="text"
                            value={newVersionName}
                            onChange={(e) => {
                              setNewVersionName(e.target.value);
                              if (errors.newVersionName) {
                                setErrors((prev) => ({ ...prev, newVersionName: "" }));
                              }
                            }}
                            disabled={!hasContentChanges}
                            placeholder={
                              hasContentChanges
                                ? "e.g. v1.5.2 or beta-13.2.7"
                                : "Make changes to world content to enable"
                            }
                            className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-[#efedf4] placeholder-[#6e727e] outline-none transition duration-200 hover:bg-white/[0.06] focus:border-[#8d74ff]/60 focus:bg-white/[0.08] focus:ring-2 focus:ring-[#8d74ff]/20 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white/[0.04]"
                          />
                        </FormField>

                        <FormField
                          id="versionNotes"
                          label={
                            isVersionNameChanged
                              ? `New Changelog for ${newVersionName.trim()}`
                              : `Changelog for ${originalWorld?.version_name || "v1.0"}`
                          }
                          description={
                            hasContentChanges
                              ? isVersionNameChanged
                                ? "Write release notes for this new version checkpoint."
                                : "Update the changelog notes for this active version."
                              : "Disabled: no changes made to world content."
                          }
                        >
                          <div className={!hasContentChanges ? "opacity-40 pointer-events-none cursor-not-allowed select-none transition-opacity duration-200" : ""}>
                            <RichMarkdownEditor
                              value={versionNotes}
                              onChange={(newMd) => setVersionNotes(newMd)}
                              disabled={!hasContentChanges}
                              showTemplates={false}
                              placeholder="List key updates, lore additions, or balance changes..."
                              minHeight="120px"
                            />
                          </div>
                        </FormField>
                      </>
                    ) : (
                      <div className="pt-1 text-xs text-[#808494] flex items-center justify-between">
                        <span>
                          {!hasContentChanges
                            ? "No changes made yet"
                            : isVersionNameChanged
                              ? `Will checkpoint as "${newVersionName.trim()}"`
                              : `Updating in-place (${originalWorld?.version_name || "v1.0"})`}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Readiness Checklist Card */}
                <div className="rounded-2xl border border-white/[0.08] bg-[#111520]/80 p-5 backdrop-blur-xl">
                  <h3 className="text-sm font-bold text-[#f1eff7] mb-3">
                    {isEditMode ? "Realm Update Checklist" : "World Creation Readiness"}
                  </h3>

                  <ul className="space-y-2.5 text-xs text-[#8c91a0]">
                    <li className="flex items-center gap-2.5">
                      {isNameValid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isNameValid ? "text-[#dfdce8] font-medium" : ""}>
                        Realm Name ({name.trim().length >= 3 ? "Complete" : "Min 3 chars"})
                      </span>
                    </li>

                    <li className="flex items-center gap-2.5">
                      {isTagsValid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isTagsValid ? "text-[#dfdce8] font-medium" : ""}>
                        Genre & Tags ({tags.length} added)
                      </span>
                    </li>

                    <li className="flex items-center gap-2.5">
                      {isLoreValid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isLoreValid ? "text-[#dfdce8] font-medium" : ""}>
                        Lore Overview Written
                      </span>
                    </li>

                    <li className="flex items-center gap-2.5">
                      {isCoverSelected ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#5e6270] shrink-0" />
                      )}
                      <span className={isCoverSelected ? "text-[#dfdce8] font-medium" : ""}>
                        Cover Art Selected
                      </span>
                    </li>
                  </ul>

                  {/* Primary Submit Button */}
                  <div className="mt-6 space-y-2.5 border-t border-white/[0.08] pt-5">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      isLoading={isSubmitting}
                      className="w-full"
                      leftIcon={isEditMode ? <Save className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                    >
                      {isSubmitting
                        ? isEditMode
                          ? "Saving Changes..."
                          : "Forging Realm..."
                        : isEditMode
                          ? "Save Changes"
                          : "Create World"}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      onClick={() =>
                        isEditMode && worldId
                          ? navigate(`/worlds/${worldId}`)
                          : navigate("/home")
                      }
                      disabled={isSubmitting}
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
