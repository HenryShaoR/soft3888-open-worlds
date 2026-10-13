import React, { useCallback, useState, useEffect, useMemo, useRef } from "react";
import { apiMutate } from "../utils/apiCache";
import { useNavigate, useParams, Link } from "react-router-dom";
import confetti from "canvas-confetti";
import {
  BookOpen,
  Sparkles,
  ArrowLeft,
  ArrowUpRight,
  LoaderCircle,
  Image as ImageIcon,
  ShieldCheck,
  Dices,
  CheckCircle2,
  AlertCircle,
  Save,
  Clock,
} from "lucide-react";

import { useToast, useAuth } from "../Context";
import { useAIEditor } from "../Context/Chatbot";
import type { AIDocument } from "../utils/aiChanges";
import { Card } from "../Components/UI/Card";
import { Button } from "../Components/UI/Button";
import { Modal } from "../Components/UI/Modal";
import { FormField } from "../Components/Form/FormField";
import { TagInput } from "../Components/Form/TagInput";
import { ImagePicker } from "../Components/Form/ImagePicker";
import { VisibilitySelector } from "../Components/Form/VisibilitySelector";
import { MarkdownEditor } from "../Components/Markdown/MarkdownEditor.tsx";
import { TemplateSelectorModal } from "../Components/World/TemplateSelectorModal.tsx";
import { WorldCard } from "../Components/World/WorldCard";
import { VersionControlCard } from "../Components/World/VersionControlCard";
import {
  CATEGORIES,
  NAME_INSPIRATIONS,
  DEFAULT_LORE,
  isDefaultLore,
} from "../Components/World/worldConstants";
import type { ApiWorldDetails } from "./viewWorld";


export default function CreateWorldPage() {
  const navigate = useNavigate();
  const { worldId } = useParams<{ worldId?: string }>();
  const isEditMode = Boolean(worldId);
  const wasEditModeRef = useRef(isEditMode);

  // If navigated from edit mode to create mode via client-side routing, perform a full refresh
  useEffect(() => {
    if (wasEditModeRef.current && !isEditMode) {
      window.location.href = "/worlds/new";
      return;
    }
    wasEditModeRef.current = isEditMode;
  }, [isEditMode]);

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
  const [imageUrl, setImageUrl] = useState("");
  const [s3Key, setS3Key] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [description, setDescription] = useState(DEFAULT_LORE);
  const aiDocument = useMemo<AIDocument>(() => ({
    ...(worldId ? { id: worldId } : {}), title: name, genre: category, tags, description,
  }), [worldId, name, category, tags, description]);
  const applyAIDocument = useCallback((document: AIDocument) => {
    setName(document.title ?? "");
    setCategory(document.genre ?? "");
    setTags(document.tags);
    setDescription(document.description);
  }, []);
  useAIEditor("world", aiDocument, applyAIDocument, !isLoadingWorld);
  const [isPrivate, setIsPrivate] = useState(false);
  const [newVersionName, setNewVersionName] = useState("");
  const [versionNotes, setVersionNotes] = useState("");
  const [isUpdateCurrentMode, setIsUpdateCurrentMode] = useState(false);

  // UI / Submission State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [coverGenerationError, setCoverGenerationError] = useState<{ message: string; diagnostics?: unknown } | null>(null);
  const [isCoverPromptOpen, setIsCoverPromptOpen] = useState(false);
  const [coverAdditionalInput, setCoverAdditionalInput] = useState("");
  const [pendingCover, setPendingCover] = useState<{ s3_key: string; image_url: string } | null>(null);
  const [isCoverPreviewLoaded, setIsCoverPreviewLoaded] = useState(false);
  const [coverPreviewError, setCoverPreviewError] = useState(false);
  const coverGenerateButtonRef = useRef<HTMLButtonElement>(null);
  const coverRequestRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    coverRequestRef.current?.abort();
    coverRequestRef.current = null;
  }, [worldId]);

  const handleGenerateCover = async () => {
    if (coverRequestRef.current || isSubmitting || pendingCover) return;
    if (name.trim().length < 3 || name.trim().length > 80) {
      showToast("Give your world a name between 3 and 80 characters first.", "info");
      return;
    }
    const controller = new AbortController();
    coverRequestRef.current = controller;
    setIsGeneratingCover(true);
    setCoverGenerationError(null);
    const timeout = window.setTimeout(() => controller.abort(), 195000);
    try {
      const response = await fetch(`${API_URL}/ai/images/generate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          title: name.trim(), additional_input: coverAdditionalInput.trim(),
          description: isDefaultLore(description) ? "" : description.slice(0, 12000),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        const message = typeof result.error === "string" ? result.error : "Could not generate a cover. Please try again.";
        if (coverRequestRef.current === controller) {
          setCoverGenerationError({ message, diagnostics: result.diagnostics });
        }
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
      showToast(controller.signal.aborted
        ? "Cover generation timed out. Please try again."
        : error instanceof Error ? error.message : "Could not generate a cover. Please try again.", "error");
    } finally {
      window.clearTimeout(timeout);
      if (coverRequestRef.current === controller) {
        coverRequestRef.current = null;
        setIsGeneratingCover(false);
      }
    }
  };
  const dismissCoverPreview = () => {
    setPendingCover(null);
    coverGenerateButtonRef.current?.focus();
  };

  const acceptCoverPreview = () => {
    if (!pendingCover || !isCoverPreviewLoaded) return;
    setSelectedFile(null);
    setS3Key(pendingCover.s3_key);
    setImageUrl(pendingCover.image_url);
    dismissCoverPreview();
    showToast("Cover accepted. Save your world to keep it.", "success");
  };

  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const creatorUsername = useMemo(() => {
    if (isEditMode && originalWorld?.creator_username) {
      return originalWorld.creator_username;
    }
    return user?.username ?? (user?.user_id ? `User #${user.user_id}` : "You");
  }, [isEditMode, originalWorld, user]);

  // Load existing world details in Edit Mode
  useEffect(() => {
    if (!isEditMode || !worldId) return;

    let unmounted = false;
    async function loadWorld() {
      setIsLoadingWorld(true);
      try {
        const response = await fetch(`${API_URL}/worlds/${worldId}`, {
          credentials: "include",
          cache: "no-store",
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

        // Authorization check: world owner or collaborator (can_edit)
        if (!loaded.can_edit) {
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
        setS3Key(loaded.s3_key || null);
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

  const handleResetForm = () => {
    if (coverRequestRef.current) return;
    setName("");
    setCategory("Fantasy");
    setIsCoverPromptOpen(false);
    setCoverAdditionalInput("");
    setPendingCover(null);
    setTags(["Fantasy", "Lore"]);
    setImageUrl("");
    setS3Key(null);
    setSelectedFile(null);
    setDescription(DEFAULT_LORE);
    setIsPrivate(false);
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
    const currentKey = selectedFile ? "new_file" : (s3Key || imageUrl.trim());
    const originalKey = originalWorld.s3_key || (originalWorld.image_url || "").trim();
    if (currentKey !== originalKey) return true;
    if (isPrivate !== Boolean(originalWorld.is_private)) return true;

    const origTags = Array.isArray(originalWorld.tags)
      ? originalWorld.tags
      : typeof originalWorld.tags === "string"
        ? JSON.parse(originalWorld.tags || "[]")
        : [];
    if (JSON.stringify(tags) !== JSON.stringify(origTags)) return true;

    return false;
  }, [isEditMode, originalWorld, selectedFile, name, category, description, imageUrl, s3Key, isPrivate, tags]);

  const isVersionNameChanged = useMemo(() => {
    if (!hasContentChanges || isUpdateCurrentMode) return false;
    const trimmed = newVersionName.trim();
    if (!trimmed) return false;
    if (originalWorld?.version_name && trimmed === originalWorld.version_name.trim()) {
      return false;
    }
    return true;
  }, [hasContentChanges, isUpdateCurrentMode, newVersionName, originalWorld]);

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

  const executeSubmit = async (overrideVersionName?: string, overrideIsUpdateCurrent?: boolean) => {
    if (coverRequestRef.current) return;
    const effectiveUpdateCurrent = overrideIsUpdateCurrent !== undefined ? overrideIsUpdateCurrent : isUpdateCurrentMode;
    const effectiveVersionName = overrideVersionName !== undefined ? overrideVersionName : newVersionName;
    const effectiveIsVersionNameChanged =
      !effectiveUpdateCurrent &&
      Boolean(effectiveVersionName.trim()) &&
      (!originalWorld?.version_name || effectiveVersionName.trim() !== originalWorld.version_name.trim());

    setIsSubmitting(true);
    let finalImageUrl: string | null;

    // Step 1: Upload custom file directly to /images/upload if selected
    if (selectedFile) {
      try {
        const formData = new FormData();
        formData.append("file", selectedFile);
        const uploadRes = await apiMutate(`${API_URL}/images/upload`, {
          method: "POST",
          credentials: "include",
          body: formData,
        });
        const uploadData = await uploadRes.json();
        if (!uploadRes.ok) {
          showToast(uploadData.error || "Failed to upload image file.", "error");
          setIsSubmitting(false);
          return;
        }
        finalImageUrl = uploadData.s3_key;
        setS3Key(uploadData.s3_key);
        setImageUrl(uploadData.image_url);
      } catch (uploadErr) {
        console.error("Failed to upload image file:", uploadErr);
        showToast("Could not upload the selected image file. Please try again.", "error");
        setIsSubmitting(false);
        return;
      }
    } else {
      finalImageUrl = s3Key || (imageUrl.trim() || null);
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

      const origKey = originalWorld?.s3_key || (originalWorld?.image_url ?? null);
      if (finalImageUrl !== origKey) {
        patchPayload.image_url = finalImageUrl;
      }

      if (isPrivate !== Boolean(originalWorld?.is_private)) {
        patchPayload.is_private = isPrivate;
      }

      if (effectiveIsVersionNameChanged) {
        patchPayload.version_name = effectiveVersionName.trim();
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
        const response = await apiMutate(`${API_URL}/worlds/${worldId}`, {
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
    const payload: Record<string, unknown> = {
      name: name.trim(),
      description: description.trim(),
      genre: category,
      tags: tags,
      image_url: finalImageUrl,
      is_private: isPrivate,
    };
    if (effectiveVersionName.trim()) {
      payload.version_name = effectiveVersionName.trim();
    }
    if (versionNotes.trim()) {
      payload.notes = versionNotes.trim();
    }

    try {
      const response = await apiMutate(`${API_URL}/worlds/new`, {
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

    if (isEditMode) {
      if (!hasChanges && !selectedFile) {
        showToast("No changes were made.", "info");
        navigate(`/worlds/${worldId}`);
        return;
      }
      if (!isUpdateCurrentMode && !newVersionName.trim()) {
        const errorMsg = "Please provide a version name or choose to update the current version directly.";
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
        !isUpdateCurrentMode &&
        originalWorld?.version_name &&
        newVersionName.trim().toLowerCase() === originalWorld.version_name.trim().toLowerCase()
      ) {
        const errorMsg = `'${originalWorld.version_name}' is already the current version. Please choose a new version name or switch to 'Update Current'.`;
        setErrors((prev) => ({ ...prev, newVersionName: errorMsg }));
        showToast(errorMsg, "error");
        const el = document.getElementById("newVersionName");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus();
        }
        return;
      }
    }

    await executeSubmit();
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
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetForm}
                  disabled={isGeneratingCover || isSubmitting}
                >
                  Reset Form
                </Button>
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
                        {!CATEGORIES.includes(category) && (
                          <option value={category}>{category || "No genre"}</option>
                        )}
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

              {/* Section 2: Guided Rich Markdown Codex */}
              <Card
                id="description"
                title="2. World Lore & Codex"
                subtitle="Craft rich descriptions using the visual editor below with built-in styling buttons, tables, and lore templates."
                icon={<BookOpen className="h-5 w-5" />}
              >
                <FormField
                  id="description"
                  label="Codex Overview & Story Lore"
                  required
                  error={errors.description}
                  action={
                    <button
                      type="button"
                      onClick={() => setIsTemplateModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#8d74ff]/30 bg-[#8d74ff]/10 px-2.5 py-1 text-xs font-semibold text-[#cfc2ff] hover:bg-[#8d74ff]/20 hover:text-white transition-colors cursor-pointer"
                      title="Insert a lore template"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-[#b6a0ff]" />
                      <span>Insert Template</span>
                    </button>
                  }
                >
                  <MarkdownEditor
                    value={description}
                    onChange={(newMd) => {
                      setDescription(newMd);
                      if (errors.description) {
                        setErrors((prev) => ({ ...prev, description: "" }));
                      }
                    }}
                    placeholder="Describe the creation myth, key factions, geography, magic rules, or technological tiers..."
                    minHeight="320px"
                    className="max-h-screen"
                  />
                </FormField>

                <TemplateSelectorModal
                  isOpen={isTemplateModalOpen}
                  onClose={() => setIsTemplateModalOpen(false)}
                  onSelectTemplate={(templateContent, mode) => {
                    if (mode === "replace") {
                      setDescription(templateContent);
                    } else {
                      setDescription((prev) =>
                        prev.trim() ? `${prev}\n\n${templateContent}` : templateContent
                      );
                    }
                  }}
                />
              </Card>

              {/* Section 3: Cover Art */}
              <Card
                id="cover"
                title="3. Cover Banner & Visual Aesthetic"
                subtitle="Upload your custom cover image with drag and drop."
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
                      onChange={(url) => { setImageUrl(url); setS3Key(null); }}
                      disabled={isGeneratingCover || isSubmitting}
                      selectedFile={selectedFile}
                      onFileChange={(file) => setSelectedFile(file)}
                    />
                  </FormField>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-[#a78bfa]/20 bg-gradient-to-r from-[#8d74ff]/10 via-[#a78bfa]/5 to-transparent px-3 py-1.5">
                  <span className="inline-flex items-center gap-2 text-[11px] font-medium tracking-wide text-[#aaa3bd]">
                    <Sparkles className="h-3.5 w-3.5 text-[#b6a0ff]" aria-hidden="true" />
                    A little AI magic
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCoverPromptOpen((open) => !open)}
                    aria-expanded={isCoverPromptOpen}
                    aria-controls="cover-ai-prompt"
                    disabled={isGeneratingCover || isSubmitting}
                    aria-busy={isGeneratingCover}
                    className="group disabled:cursor-wait disabled:opacity-60 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#d5c7ff] transition-colors hover:bg-[#8d74ff]/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]/70 motion-reduce:transition-none"
                  >
                    <span aria-live="polite">{isGeneratingCover ? "Dreaming up your cover…" : "Dream up a Cover"}</span>
                    {isGeneratingCover ? <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none" aria-hidden="true" />}
                  </button>
                </div>
                {isCoverPromptOpen && (
                  <div id="cover-ai-prompt" className="mt-3 space-y-3 rounded-xl border border-[#a78bfa]/20 bg-[#111520] p-4">
                    <label htmlFor="cover-additional-input" className="block text-xs font-semibold text-[#d5c7ff]">
                      Add your creative direction <span className="font-normal text-[#8b909f]">(optional)</span>
                    </label>
                    <textarea
                      id="cover-additional-input"
                      autoFocus
                      value={coverAdditionalInput}
                      onChange={(event) => setCoverAdditionalInput(event.target.value)}
                      disabled={isGeneratingCover || isSubmitting}
                      maxLength={2000}
                      rows={3}
                      placeholder="A misty skyline at dusk, watercolor textures, a soft violet palette…"
                      aria-describedby="cover-prompt-help"
                      className="w-full resize-y rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-[#efedf4] placeholder:text-[#6c707e] focus:border-[#a78bfa]/60 focus:outline-none focus:ring-2 focus:ring-[#8d74ff]/20 disabled:opacity-60"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p id="cover-prompt-help" className="text-xs text-[#8b909f]">Inspired by your world’s title and lore. Review before applying.</p>
                      <Button ref={coverGenerateButtonRef} type="button" size="sm" onClick={handleGenerateCover}
                        isLoading={isGeneratingCover} disabled={isSubmitting || Boolean(pendingCover)}
                        leftIcon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}>
                        {isGeneratingCover ? "Creating your cover…" : "Generate Cover"}
                      </Button>
                    </div>
                    {isGeneratingCover && <p role="status" className="text-xs text-[#b6a0ff]">Painting your world. This may take a few minutes.</p>}
                    {coverGenerationError && (
                      <div role="alert" className="rounded-lg border border-red-400/25 bg-red-400/5 p-3 text-xs text-red-200">
                        <p>{coverGenerationError.message}</p>
                        {Boolean(coverGenerationError.diagnostics) && (
                          <details className="mt-2">
                            <summary className="cursor-pointer font-semibold">Error details for troubleshooting</summary>
                            <pre className="mt-2 max-h-64 select-text overflow-auto whitespace-pre-wrap break-words rounded bg-black/20 p-2 text-[11px] text-[#ccc6db]">{JSON.stringify(coverGenerationError.diagnostics, null, 2)}</pre>
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <Modal isOpen={Boolean(pendingCover)} onClose={dismissCoverPreview}
                  title="Your imagined world" description="Review your generated artwork before making it your cover." maxWidth="3xl">
                  {pendingCover && (
                    <div className="space-y-4">
                      <div className="overflow-hidden rounded-xl border border-white/10 bg-black/30">
                        <img src={pendingCover.image_url} alt="AI-generated world cover awaiting your review"
                          onLoad={() => setIsCoverPreviewLoaded(true)}
                          onError={() => { setCoverPreviewError(true); setIsCoverPreviewLoaded(false); }}
                          className="max-h-[55vh] w-full object-contain" />
                      </div>
                      {coverPreviewError && <p role="alert" className="text-sm text-red-400">The preview could not load. Reject this image and try again.</p>}
                      {!isCoverPreviewLoaded && !coverPreviewError && <p role="status" className="text-xs text-[#aaa3bd]">Loading your preview…</p>}
                      <div className="flex flex-wrap justify-end gap-3">
                        <Button type="button" variant="outline" autoFocus onClick={dismissCoverPreview}>Reject this Cover Image</Button>
                        <Button type="button" onClick={acceptCoverPreview} disabled={!isCoverPreviewLoaded || coverPreviewError}>Accept this Cover Image</Button>
                      </div>
                    </div>
                  )}
                </Modal>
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
                        ? isUpdateCurrentMode
                          ? originalWorld?.version_name || "v1.0"
                          : isVersionNameChanged
                            ? newVersionName.trim()
                            : originalWorld?.version_name || "Initial"
                        : newVersionName.trim() || "v1.0"
                    }
                    isLiked={false}
                    onToggleLike={() => { }}
                    isLiking={false}
                  />
                </div>

                {/* Version Management (Right Sidebar Above Save - Collapsible) */}
                {isEditMode &&
                  <VersionControlCard
                    currentVersionName={isEditMode ? (originalWorld?.version_name || "v1.0") : "v1.0"}
                    newVersionName={newVersionName}
                    onVersionNameChange={(val) => {
                      setNewVersionName(val);
                      if (errors.newVersionName) {
                        setErrors((prev) => ({ ...prev, newVersionName: "" }));
                      }
                    }}
                    versionNotes={versionNotes}
                    onVersionNotesChange={(val) => setVersionNotes(val)}
                    hasContentChanges={isEditMode ? hasContentChanges : true}
                    error={errors.newVersionName}
                    contentTypeName="world"
                    isUpdateCurrentMode={isUpdateCurrentMode}
                    onIsUpdateCurrentModeChange={setIsUpdateCurrentMode}
                    showUpdateCurrentOption={isEditMode}
                    isCreateMode={!isEditMode}
                  />
                }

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
                      disabled={isGeneratingCover}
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
