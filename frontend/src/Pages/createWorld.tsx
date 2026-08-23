import React, { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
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
} from "lucide-react";

import { useToast, useAuth } from "../Context";
import { Card } from "../Components/UI/Card";
import { Button } from "../Components/UI/Button";
import { FormField } from "../Components/Form/FormField";
import { TagInput } from "../Components/Form/TagInput";
import { ImagePicker } from "../Components/Form/ImagePicker";
import { VisibilitySelector } from "../Components/Form/VisibilitySelector";
import { RichMarkdownEditor } from "../Components/Markdown/RichMarkdownEditor";
import { WorldCard } from "../Components/World/WorldCard.tsx";

export interface PresetCover {
  id: string;
  name: string;
  genre: string;
  url: string;
}

export const PRESET_COVERS: PresetCover[] = [
  {
    id: "cosmic-nebula",
    name: "Aetheric Nebula",
    genre: "Sci-Fi",
    url: "https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "cyber-city",
    name: "Neo Neon Metropolis",
    genre: "Cyberpunk",
    url: "https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "fantasy-castle",
    name: "Citadel of Storms",
    genre: "Fantasy",
    url: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "mystic-forest",
    name: "Whispering Sylva",
    genre: "High Magic",
    url: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "apocalypse-ruins",
    name: "Sunken Monolith",
    genre: "Post-Apocalyptic",
    url: "https://images.unsplash.com/photo-1478760329108-5c3ed9d495a0?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "deep-void",
    name: "Abyssal Horizon",
    genre: "Cosmic",
    url: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80",
  },
];

const CATEGORIES = [
  "Fantasy",
  "Sci-Fi",
  "Cyberpunk",
  "High Magic",
  "Space Opera",
  "Post-Apocalyptic",
  "Steampunk",
  "Dark Fantasy",
  "Solarpunk",
  "Mystery & Noir",
  "Mythology",
  "Custom",
];

const NAME_INSPIRATIONS = [
  "Aethelgard: The Shattered Realm",
  "Neo-Babylon Orbital Arcology",
  "The Whispering Spires of Vael",
  "Chronos Rift: Sector 404",
  "Eldermoor: The Sunken Kingdom",
  "Solaria: Citadel of Glass",
  "The Abyssal Marches",
  "Hyperion Dawn: Frontier 9",
  "Valthera: Age of Ash & Iron",
  "Obsidian Void: The Silent Fleet",
  "Sylvanna: The Living Canopy",
  "Kryptos 7: The Cybernetic Wasteland",
];

const DEFAULT_LORE = `# Welcome to Your Realm

## Overview
Describe the core identity of this world. What makes its landscapes, civilizations, and stories unique?

## The World at a Glance
- **Climate & Environment**: Twin suns, floating archipelagos, or neon-drenched megacities.
- **Dominant Power**: The Sovereign Concordat or Guild of Navigators.
- **The Core Conflict**: A scarcity of aether crystals or an impending stellar convergence.
`;

const DRAFT_STORAGE_KEY = "openworld_create_world_draft";

export default function CreateWorldPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user } = useAuth();
  const creatorUsername = user?.username ?? (user?.user_id ? `User #${user.user_id}` : "You");

  // Form State
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Fantasy");
  const [tags, setTags] = useState<string[]>(["Fantasy", "High Magic", "Open World"]);
  const [imageUrl, setImageUrl] = useState(PRESET_COVERS[2].url);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [description, setDescription] = useState(DEFAULT_LORE);
  const [isPrivate, setIsPrivate] = useState(false);

  // UI / Submission State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hasDraft, setHasDraft] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  // Load draft on mount if available
  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (savedDraft) {
        setHasDraft(true);
      }
    } catch {
      // ignore localStorage error
    }
  }, []);

  // Auto-save draft changes after 1.5 seconds of inactivity
  useEffect(() => {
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
  }, [name, category, tags, imageUrl, description, isPrivate]);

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
    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

    let finalImageUrl: string | null = imageUrl.trim() || null;

    // Step 1: If a custom file was selected, upload and process it first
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

    // Step 2: Create the world with the processed image URL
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
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#8c91a0] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Explore</span>
          </Link>

          {lastSaved && (
            <div className="flex items-center gap-2 text-xs text-[#767b8b]">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Draft auto-saved at {lastSaved}</span>
            </div>
          )}
        </div>

        {/* Page Hero Header */}
        <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#8d74ff]/30 bg-[#8d74ff]/10 px-3 py-1 text-xs font-semibold text-[#c7abff] mb-3">
              <Sparkles className="h-3.5 w-3.5" />
              <span>WorldForge Architecture</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white md:text-4xl">
              Forge a New World
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#959aa9]">
              Define your world’s lore, geography, cosmology, and rules.
            </p>
          </div>

          {/* Draft Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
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
                      autoFocus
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
                            className={`group relative h-20 overflow-hidden rounded-xl border text-left transition-all duration-200 cursor-pointer ${
                              isSelected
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
                  </div>

                  <WorldCard
                    name={name}
                    category={category}
                    tags={tags}
                    description={description}
                    imageUrl={imageUrl}
                    isPrivate={isPrivate}
                    creatorName={creatorUsername}
                    version="Fresh"
                  />
                </div>

                {/* Readiness Checklist Card */}
                <div className="rounded-2xl border border-white/[0.08] bg-[#111520]/80 p-5 backdrop-blur-xl">
                  <h3 className="text-sm font-bold text-[#f1eff7] mb-3">
                    World Creation Readiness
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
                      leftIcon={<Sparkles className="h-4 w-4" />}
                    >
                      {isSubmitting ? "Forging Realm..." : "Create World"}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      onClick={() => navigate("/")}
                      disabled={isSubmitting}
                      className="w-full"
                    >
                      Cancel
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
