import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Sparkles,
  Heart,
  Eye,
  Share2,
  Lock,
  Globe,
  Edit3,
  Trash2,
  BookOpen,
  Compass,
  GitBranch,
  Copy,
  Check,
  Plus,
  Shield,
  Layers,
  MapPin,
  Search,
  Maximize2,
  RefreshCw,
  Info,
  AlertCircle,
  History,
  Calendar,
  FileText,
  CheckCircle2,
  Loader2,
} from "lucide-react";

import { useAuth, useToast } from "../Context";
import { Badge } from "../Components/UI/Badge";
import { Button } from "../Components/UI/Button";
import { Card } from "../Components/UI/Card";
import { Modal } from "../Components/UI/Modal";
import { MarkdownPreview } from "../Components/Markdown/MarkdownPreview";
import {
  ENTITY_TYPES,
  entityTypeLabel,
  type ApiEntity,
} from "../Components/World/entityConstants";

export interface ApiWorldDetails {
  world_id: number;
  name: string;
  description: string;
  genre: string;
  tags: string[];
  image_hash?: string | null;
  image_url?: string | null;
  is_private: boolean;
  creator_id: number;
  creator_username: string;
  views: number;
  likes: number;
  is_liked: boolean;
  version: number;
  version_name: string;
  version_notes: string | null;
  can_edit?: boolean;
  version_edited_at: string;
  version_edited_by: number | null;
  created_at: string;
  updated_at: string;
}

// Matches WORKING_VERSION_NAME in backend/endpoint/worlds.py
const WORKING_VERSION_NAME = "Working draft";

export interface ApiSimilarWorld {
  world_id: number;
  name: string;
  description: string;
  genre: string;
  tags: string[];
  likes: number;
  similarity_score: number;
}

export interface ApiWorldVersion {
  version: number;
  version_name: string;
  notes: string;
  edited_at: string;
  edited_by: number | null;
  edited_by_username: string | null;
  snapshot_name?: string | null;
  snapshot_description?: string | null;
  snapshot_genre?: string | null;
  snapshot_tags?: string[] | null;
  image_hash?: string | null;
  image_url?: string | null;
}

export default function ViewWorldPage() {
  const { worldId } = useParams<{ worldId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const versionQuery = searchParams.get("version");

  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  // Data states
  const [world, setWorld] = useState<ApiWorldDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Versions state
  const [versionsList, setVersionsList] = useState<ApiWorldVersion[]>([]);
  const [isLoadingVersions, setIsLoadingVersions] = useState<boolean>(false);

  // Similar realms
  const [similarWorlds, setSimilarWorlds] = useState<ApiSimilarWorld[]>([]);
  const [loadedSimilarFor, setLoadedSimilarFor] = useState<string | null>(null);
  const isLoadingSimilar = loadedSimilarFor !== (worldId ?? null);

  // Interactive UI states
  const tabQuery = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<"lore" | "entities" | "versions">(
    tabQuery === "entities" || tabQuery === "versions" ? tabQuery : "lore"
  );
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [isLiking, setIsLiking] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  // Entities state
  const [entities, setEntities] = useState<ApiEntity[]>([]);
  const [isLoadingEntities, setIsLoadingEntities] = useState(false);
  const [entitiesError, setEntitiesError] = useState<string | null>(null);
  const [entitySearch, setEntitySearch] = useState("");
  const [selectedEntityType, setSelectedEntityType] = useState<string>("All");

  // Version control
  const [isNewVersionOpen, setIsNewVersionOpen] = useState(false);
  const [isEditNotesOpen, setIsEditNotesOpen] = useState(false);
  const [versionNameDraft, setVersionNameDraft] = useState("");
  const [versionNotesDraft, setVersionNotesDraft] = useState("");
  const [versionNameError, setVersionNameError] = useState("");
  const [isSavingVersion, setIsSavingVersion] = useState(false);

  // Modals
  const [isImageLightboxOpen, setIsImageLightboxOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  // Fetch world details and versions
  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!worldId) return;
      setIsLoading(true);
      setErrorStatus(null);
      setErrorMessage(null);

      try {
        const url = versionQuery
          ? `${API_URL}/worlds/${worldId}?version=${encodeURIComponent(versionQuery)}`
          : `${API_URL}/worlds/${worldId}`;

        const response = await fetch(url, {
          credentials: "include",
        });

        if (ignore) return;

        if (!response.ok) {
          setErrorStatus(response.status);
          const data = await response.json().catch(() => ({}));
          setErrorMessage(data.error || `Failed to fetch world (Status ${response.status})`);
          return;
        }

        const data = await response.json();
        if (ignore) return;
        const loadedWorld: ApiWorldDetails = data.world;
        setWorld(loadedWorld);
        setLikeCount(Number(loadedWorld.likes));
        setIsLiked(Boolean(loadedWorld.is_liked));
      } catch (err) {
        if (ignore) return;
        console.error("Fetch world error:", err);
        setErrorStatus(500);
        setErrorMessage("Could not connect to the realm server. Please check your connection.");
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    async function loadVersions() {
      if (!worldId) return;
      setIsLoadingVersions(true);
      try {
        const res = await fetch(`${API_URL}/worlds/${worldId}/versions`, {
          credentials: "include",
        });
        if (ignore) return;
        if (res.ok) {
          const data = await res.json();
          setVersionsList(data.versions || []);
        }
      } catch (err) {
        if (ignore) return;
        console.error("Fetch versions error:", err);
      } finally {
        if (!ignore) {
          setIsLoadingVersions(false);
        }
      }
    }

    load();
    loadVersions();
    return () => {
      ignore = true;
    };
  }, [API_URL, worldId, versionQuery, refreshTrigger]);

  // Fetch the entities of whichever version is being viewed
  useEffect(() => {
    let ignore = false;

    async function loadEntities() {
      if (!worldId) return;

      setIsLoadingEntities(true);
      setEntitiesError(null);

      try {
        const url = versionQuery
          ? `${API_URL}/worlds/${worldId}/entities?version=${encodeURIComponent(versionQuery)}`
          : `${API_URL}/worlds/${worldId}/entities`;

        const response = await fetch(url, { credentials: "include" });
        if (ignore) return;

        const data = await response.json().catch(() => ({}));
        if (ignore) return;

        if (!response.ok) {
          setEntities([]);
          setEntitiesError(data.error || "Failed to load codex entries");
          return;
        }

        setEntities(data.entities ?? []);
      } catch (err) {
        if (ignore) return;
        console.error("Fetch entities error:", err);
        setEntities([]);
        setEntitiesError("Network error while loading codex entries");
      } finally {
        if (!ignore) setIsLoadingEntities(false);
      }
    }

    loadEntities();

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId, versionQuery, refreshTrigger]);

  // Realms sharing this one's genre and tags
  useEffect(() => {
    let ignore = false;

    if (!worldId) return;

    fetch(`${API_URL}/worlds/?similar_to=${encodeURIComponent(worldId)}&max_results=6`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (ignore) return;
        setSimilarWorlds((data.worlds as ApiSimilarWorld[]) ?? []);
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load similar worlds:", err);
        setSimilarWorlds([]);
      })
      .finally(() => {
        if (!ignore) setLoadedSimilarFor(worldId);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId]);

  // Is current logged in user the creator
  const isCreator = useMemo(() => {
    if (!user?.user_id || !world) return false;
    return Number(user.user_id) === Number(world.creator_id);
  }, [user?.user_id, world]);

  // Comes from can_edit on the API, so collaborators get the same controls the
  // creator does, and a removed collaborator loses them.
  const canEditWorld = Boolean(world?.can_edit);

  // Creator display name
  const creatorDisplayName = useMemo(() => {
    if (!world) return "Creator";
    if (world.creator_username) return world.creator_username;
    return `Creator #${world.creator_id}`;
  }, [world]);

  // Tags list
  const tagsList = useMemo(() => {
    if (!world) return [];
    if (Array.isArray(world.tags)) return world.tags;
    if (typeof world.tags === "string") {
      try {
        return JSON.parse(world.tags);
      } catch {
        return [world.tags];
      }
    }
    return [];
  }, [world]);

  // Share action
  const handleShare = async (version?: string) => {
    const shareUrl = new URL(window.location.href);
    try {
      if (navigator.clipboard) {
        if (version !== undefined) {
          shareUrl.searchParams.set("version", version);
        }
        await navigator.clipboard.writeText(shareUrl.toString());
        setIsCopied(true);
        showToast("World link copied to clipboard!", "success");
        setTimeout(() => setIsCopied(false), 2500);
      } else {
        showToast(`World link: ${shareUrl}`, "info");
      }
    } catch {
      showToast("Could not copy link to clipboard", "error");
    }
  };

  // Like action
  const handleToggleLike = async () => {
    if (!user || user.is_guest) {
      showToast("Please log in to favorite this realm", "info");
      return;
    }

    if (isLiking || !worldId) return;

    const previousLiked = isLiked;
    const previousLikeCount = likeCount;
    const nextLiked = !previousLiked;
    const nextLikeCount = nextLiked
      ? previousLikeCount + 1
      : Math.max(0, previousLikeCount - 1);

    setIsLiked(nextLiked);
    setLikeCount(nextLikeCount);
    showToast(
      nextLiked ? "Realm added to your favorites! ✨" : "Removed from liked realms",
      nextLiked ? "success" : "info"
    );

    setIsLiking(true);

    try {
      const response = await fetch(`${API_URL}/worlds/${worldId}/like`, {
        method: "POST",
        credentials: "include",
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Server responded with status ${response.status}`);
      }

      const data = await response.json();
      setIsLiked(Boolean(data.liked));
      setLikeCount(Number(data.likes));
    } catch (err) {
      console.error("Like world error:", err);
      setIsLiked(previousLiked);
      setLikeCount(previousLikeCount);
      showToast(`Failed to ${previousLiked ? "unlike" : "like"} realm`, "error");
    } finally {
      setIsLiking(false);
    }
  };

  // Edit World Action
  const handleEditWorld = () => {
    navigate(`/worlds/${worldId}/edit`);
  };

  // Delete confirmation check
  const isDeleteConfirmed = useMemo(() => {
    if (!world) return false;
    return deleteConfirmText.trim() === "delete " + world.name.trim();
  }, [world, deleteConfirmText]);

  const handleOpenDeleteModal = () => {
    setDeleteConfirmText("");
    setIsDeleteModalOpen(true);
  };

  const handleCloseDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setDeleteConfirmText("");
  };

  // Delete World Action
  const handleDeleteWorld = async () => {
    if (!world || !isDeleteConfirmed) return;
    setIsDeleteModalOpen(false);
    setDeleteConfirmText("");
    try {
      const response = await fetch(`${API_URL}/worlds/${world.world_id}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        showToast(data.error || `Failed to delete realm (Status ${response.status})`, "error");
        return;
      }

      showToast(`Realm "${world.name}" deleted`, "info");
      navigate("/home");
    } catch (err) {
      console.error("Delete world error:", err);
      showToast("Network error while deleting realm. Please check your connection.", "error");
    }
  };


  // Edits always land in the newest version, so that one is the working copy.
  const workingVersion = versionsList[0] ?? null;
  const savedVersions = versionsList.slice(1);

  // Bump the trailing number: v1.1 -> v1.2, chapter-3 -> chapter-4
  const bumpVersionName = (name: string) => {
    const match = name.match(/^(.*?)(\d+)(\D*)$/);
    if (!match) return `${name}.1`;
    return `${match[1]}${Number(match[2]) + 1}${match[3]}`;
  };

  // Name the work just done, not the work to come: carry on from the last
  // checkpoint, or start at v1.0 when nothing has been saved yet.
  const suggestVersionName = () => {
    const lastSaved = savedVersions[0]?.version_name;
    if (lastSaved) return bumpVersionName(lastSaved);
    const current = workingVersion?.version_name;
    return current && current !== WORKING_VERSION_NAME ? current : "v1.0";
  };

  const openSaveVersion = () => {
    setVersionNameDraft(suggestVersionName());
    setVersionNotesDraft(workingVersion?.notes ?? "");
    setVersionNameError("");
    setIsNewVersionOpen(true);
  };

  const submitSaveVersion = async () => {
    const name = versionNameDraft.trim();

    if (!name) {
      setVersionNameError("Give this version a name.");
      return;
    }

    if (!worldId) return;

    setIsSavingVersion(true);
    setVersionNameError("");

    try {
      const response = await fetch(`${API_URL}/worlds/${worldId}/versions/current`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ version_name: name, notes: versionNotesDraft.trim() }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data.field === "version_name") {
          setVersionNameError(data.error || "That version name cannot be used.");
          return;
        }
        showToast(data.error || "Failed to save the version.", "error");
        return;
      }

      setRefreshTrigger((prev) => prev + 1);
      setIsNewVersionOpen(false);
      showToast(`Saved as ${name}`, "success");
    } catch (err) {
      console.error("Save version error:", err);
      showToast("Network error while saving the version.", "error");
    } finally {
      setIsSavingVersion(false);
    }
  };

  const openEditNotes = () => {
    setVersionNotesDraft(workingVersion?.notes ?? "");
    setVersionNameError("");
    setIsEditNotesOpen(true);
  };

  const submitEditNotes = async () => {
    if (!worldId) return;

    setIsSavingVersion(true);

    try {
      const response = await fetch(`${API_URL}/worlds/${worldId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ notes: versionNotesDraft.trim() }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        showToast(data.error || "Failed to save the notes.", "error");
        return;
      }

      setRefreshTrigger((prev) => prev + 1);
      setIsEditNotesOpen(false);
      showToast("Notes updated", "success");
    } catch (err) {
      console.error("Save notes error:", err);
      showToast("Network error while saving the notes.", "error");
    } finally {
      setIsSavingVersion(false);
    }
  };

  // Presets first, then whatever custom types this world actually uses, so a
  // one-off type is still reachable from the filter bar.
  const entityTypeFilters = useMemo(() => {
    const used = new Set(entities.map((entity) => entity.entity_type));
    ENTITY_TYPES.forEach((type) => used.delete(type));
    return ["All", ...ENTITY_TYPES, ...Array.from(used).sort()];
  }, [entities]);

  // Filtered Entities
  const filteredEntities = useMemo(() => {
    return entities.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(entitySearch.toLowerCase()) ||
        item.description.toLowerCase().includes(entitySearch.toLowerCase()) ||
        item.tags.some((t) => t.toLowerCase().includes(entitySearch.toLowerCase()));

      const matchesType =
        selectedEntityType === "All" || item.entity_type === selectedEntityType;

      return matchesSearch && matchesType;
    });
  }, [entities, entitySearch, selectedEntityType]);

  // Loading State
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#090c12] text-[#ececf2]">
        {/* Banner Skeleton */}
        <div className="relative h-80 sm:h-96 w-full overflow-hidden bg-gradient-to-b from-white/[0.04] to-transparent animate-pulse">
          <div className="absolute inset-0 bg-black/40" />
          <div className="mx-auto max-w-[1500px] h-full px-6 lg:px-10 flex flex-col justify-end pb-8">
            <div className="h-4 w-32 rounded bg-white/10 mb-4" />
            <div className="h-10 w-2/3 max-w-lg rounded-xl bg-white/15 mb-3" />
            <div className="flex gap-3">
              <div className="h-6 w-20 rounded-full bg-white/10" />
              <div className="h-6 w-20 rounded-full bg-white/10" />
            </div>
          </div>
        </div>

        {/* Content Skeleton */}
        <div className="mx-auto max-w-[1500px] px-6 py-10 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-6">
            <div className="h-12 w-full rounded-2xl bg-white/[0.05] animate-pulse" />
            <div className="h-64 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
            <div className="h-48 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
          </div>
          <div className="lg:col-span-4 space-y-6">
            <div className="h-80 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  // 404 Not Found State
  if (errorStatus === 404) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-[#191e30] to-[#0c0e17] text-[#8d74ff] shadow-[0_0_50px_rgba(141,116,255,0.2)]">
          <Compass className="h-12 w-12 animate-pulse" />
        </div>
        <Badge variant="purple" size="md" className="mb-3">
          Status 404 • Void Anomaly
        </Badge>
        <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
          Realm Not Found in This Dimension
        </h1>
        <p className="mt-3 max-w-md text-sm text-[#8c909f] leading-relaxed">
          The world you are searching for might have drifted into another astral timeline, or the world ID is incorrect.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button variant="secondary" onClick={() => navigate("/home")} leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Return to Explore
          </Button>
          <Button variant="primary" onClick={() => navigate("/worlds/new")} leftIcon={<Plus className="h-4 w-4" />}>
            Forge a New Realm
          </Button>
        </div>
      </div>
    );
  }

  // 403 Forbidden State (Private world)
  if (errorStatus === 403) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-amber-500/30 bg-gradient-to-b from-amber-950/40 to-[#0c0e17] text-amber-300 shadow-[0_0_50px_rgba(245,158,11,0.2)]">
          <Lock className="h-12 w-12" />
        </div>
        <Badge variant="amber" size="md" className="mb-3">
          Status 403 • Private Realm
        </Badge>
        <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
          This Realm is Sealed and Confidential
        </h1>
        <p className="mt-3 max-w-md text-sm text-[#8c909f] leading-relaxed">
          The creator has marked this world as private. Only the author and authorized collaborators have entry passage.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button variant="secondary" onClick={() => navigate("/home")} leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to Public Worlds
          </Button>
          {!user && (
            <Button variant="primary" onClick={() => navigate("/login")}>
              Log In to Check Permissions
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Generic Error State
  if (errorStatus || !world) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="relative mb-6 flex h-20 w-20 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-950/30 text-rose-400">
          <Info className="h-10 w-10" />
        </div>
        <h2 className="text-2xl font-bold text-white">Encountered an Astral Disruption</h2>
        <p className="mt-2 text-sm text-[#8c909f] max-w-md">{errorMessage || "Unable to fetch world details."}</p>
        <Button
          variant="secondary"
          onClick={() => setRefreshTrigger((c) => c + 1)}
          leftIcon={<RefreshCw className="h-4 w-4" />}
          className="mt-6"
        >
          Try Again
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090c12] text-[#ececf2] pb-8">
      {/* ========================================================================= */}
      {/* 1. HERO COVER ART & AMBIENT SHOWCASE                                    */}
      {/* ========================================================================= */}
      <div className="relative w-full overflow-hidden border-b border-white/[0.08] bg-[#0c0f17]">
        {/* Background Cover Image with Blur / Vignette */}
        {world.image_url ? (
          <div className="absolute inset-0 overflow-hidden">
            <img
              src={world.image_url}
              alt={world.name}
              className="h-full w-full object-cover object-center scale-105 blur-[2px] opacity-40 brightness-75 transition-all duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090c12] via-[#090c12]/80 to-[#090c12]/40" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-cyan-900/30 via-blue-950/20 to-transparent to-[#090c12]" />
        )}

        {/* Ambient Top Glow */}
        <div className="pointer-events-none absolute top-0 left-1/4 h-96 w-96 rounded-full bg-[#8d74ff]/10 blur-[100px]" />
        <div className="pointer-events-none absolute top-10 right-1/4 h-80 w-80 rounded-full bg-[#00b4d8]/10 blur-[90px]" />

        {/* Hero Content Container */}
        <div className="relative mx-auto max-w-[1500px] px-6 pt-6 pb-10 lg:px-10">
          {/* Breadcrumb Navigation & Top Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
            <Link
              to="/home"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-[#c7c5d4] backdrop-blur-md hover:bg-white/[0.1] hover:text-white transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Explore Realms</span>
            </Link>

            {/* Action Buttons: Like, Share, Edit, Delete */}
            <div className="flex items-center gap-2">
              {/* Like Button */}
              <button
                type="button"
                onClick={handleToggleLike}
                disabled={isLiking}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md transition-all cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${isLiked
                  ? "border-rose-500/40 bg-rose-500/20 text-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.3)]"
                  : "border-white/10 bg-black/40 text-[#c7c5d4] hover:bg-white/[0.08] hover:text-white"
                  }`}
                title="Favorite this realm"
              >
                <Heart
                  className={`h-3.5 w-3.5 ${isLiked ? "fill-rose-400 text-rose-400" : "text-rose-300"}`}
                />
                <span>{likeCount}</span>
              </button>

              {/* Share Button */}
              <button
                type="button"
                onClick={() => handleShare()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-[#c7c5d4] backdrop-blur-md hover:bg-white/[0.08] hover:text-white transition-all cursor-pointer"
                title="Share realm link"
              >
                {isCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                <span>{isCopied ? "Copied!" : "Share"}</span>
              </button>

              {/* Creator Controls */}
              {isCreator && (
                <>
                  <button
                    type="button"
                    onClick={handleEditWorld}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#8d74ff]/40 bg-[#8d74ff]/20 px-3.5 py-1.5 text-xs font-semibold text-[#d4c7ff] backdrop-blur-md hover:bg-[#8d74ff]/30 hover:text-white transition-all cursor-pointer shadow-[0_0_14px_rgba(141,116,255,0.2)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit World</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenDeleteModal}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 p-1.5 text-xs font-semibold text-red-300 backdrop-blur-md hover:bg-red-500/20 hover:text-red-100 transition-all cursor-pointer"
                    title="Delete realm"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Main Title & Cover Artwork Preview Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end pt-4">
            {/* Left Column: Title & Metadata */}
            <div className="lg:col-span-8 space-y-4">
              {/* Badges Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge variant="cyan" size="md">
                  {world.genre || "Fantasy"}
                </Badge>

                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border backdrop-blur-md shadow-sm ${world.is_private
                    ? "bg-amber-500/15 text-amber-200 border-amber-500/30"
                    : "bg-emerald-500/15 text-emerald-200 border-emerald-500/30"
                    }`}
                >
                  {world.is_private ? (
                    <>
                      <Lock className="h-3 w-3" />
                      <span>Private Realm</span>
                    </>
                  ) : (
                    <>
                      <Globe className="h-3 w-3" />
                      <span>Public Realm</span>
                    </>
                  )}
                </span>

                {world.version_name && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-[#c0bcdc] backdrop-blur-sm">
                    <GitBranch className="h-3 w-3 text-[#8d74ff]" />
                    <span>{world.version_name}</span>
                  </span>
                )}
              </div>

              {/* World Name Title */}
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-tight drop-shadow-lg">
                {world.name}
              </h1>

              <div className="flex items-center gap-2 font-medium">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#8d74ff] to-[#00b4d8] text-[11px] font-bold text-white shadow-sm">
                  {creatorDisplayName.charAt(0).toUpperCase()}
                </div>
                <span className="text-[#e2deef]">by {creatorDisplayName}</span>
              </div>

              {/* Tags Pills */}
              {tagsList.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {tagsList.map((tag: string, idx: number) => (
                    <Badge key={idx} variant="purple" size="sm">
                      #{tag}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: High-Res Cover Thumbnail Card */}
            {world.image_url && (
              <div className="lg:col-span-4 flex justify-end">
                <div
                  onClick={() => setIsImageLightboxOpen(true)}
                  className="group relative h-48 sm:h-56 w-full lg:w-80 overflow-hidden rounded-2xl border border-white/15 bg-black/60 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur-md cursor-pointer transition-all duration-300 hover:scale-[1.02] hover:border-[#8d74ff]/50"
                  title="Click to expand cover image"
                >
                  <img
                    src={world.image_url}
                    alt={world.name}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3.5">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Maximize2 className="h-3.5 w-3.5" />
                      Expand Artwork
                    </span>
                    <Sparkles className="h-4 w-4 text-[#8d74ff]" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* Navigation Tabs Bar                                                     */}
        {/* ========================================================================= */}
        <div className="border-t border-white/[0.08] bg-[#07090e]/80 backdrop-blur-md">
          <div className="mx-auto max-w-[1500px] px-6 lg:px-10 flex overflow-x-auto custom-scrollbar gap-2 sm:gap-4 py-2">
            {[
              { id: "lore", label: "Lore & Codex", icon: <BookOpen className="h-4 w-4" /> },
              { id: "entities", label: `Entities (${entities.length})`, icon: <Layers className="h-4 w-4" /> },
              {
                id: "versions",
                label: versionsList.length > 0 ? `Versions (${versionsList.length})` : "Versions",
                icon: <GitBranch className="h-4 w-4" />,
              },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${isActive
                    ? "bg-[#8d74ff]/20 text-[#cbb8ff] border border-[#8d74ff]/40 shadow-[0_2px_12px_rgba(141,116,255,0.2)]"
                    : "text-[#8c909f] hover:bg-white/[0.04] hover:text-white border border-transparent"
                    }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. MAIN BODY CONTENT AREA (TAB SWITCHER)                                  */}
      {/* ========================================================================= */}
      <main className="mx-auto max-w-[1500px] px-6 py-8 lg:px-10">
        {/* Historical Snapshot Alert Banner */}
        {versionQuery && world && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:p-5 backdrop-blur-md shadow-[0_0_24px_rgba(245,158,11,0.1)]">
            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                <History className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                    Historical Snapshot Mode
                  </span>
                  <Badge variant="amber" size="sm">
                    {world.version_name}
                  </Badge>
                </div>
                <p className="text-xs text-amber-200/80 mt-0.5">
                  You are previewing how this realm existed on{" "}
                  <strong>
                    {new Date(world.version_edited_at || world.updated_at).toLocaleString()}
                  </strong>
                  .
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearchParams({});
                showToast("Returned to latest version", "info");
              }}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Return to Latest Version
            </Button>
          </div>
        )}
        {/* ======================================================================= */}
        {/* TAB 1: LORE & OVERVIEW                                                  */}
        {/* ======================================================================= */}
        {activeTab === "lore" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Rich Markdown Lore Document */}
            <div className="lg:col-span-9 space-y-6">
              <Card
                title="Realm Chronicle & Lore"
                subtitle="Comprehensive historical lore and overview of this world."
                icon={<BookOpen className="h-4 w-4 text-[#8d74ff]" />}
              >
                <div className="prose prose-invert max-w-none text-[#d6d2e6]">
                  {world.description ? (
                    <MarkdownPreview content={world.description} />
                  ) : (
                    <p className="text-sm italic text-[#757a8a]">
                      No lore has been written for this realm yet.
                    </p>
                  )}
                </div>
              </Card>

              {/* Quick Entities Snippet within Lore */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#10141e]/90 p-6 backdrop-blur-xl">
                <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#54d8e4]" />
                    <h3 className="text-sm font-bold text-white">Highlighted Lore Entries</h3>
                  </div>
                  <button
                    onClick={() => setActiveTab("entities")}
                    className="text-xs font-semibold text-[#8d74ff] hover:text-[#b4a2ff] transition-colors cursor-pointer"
                  >
                    Explore all {entities.length} entities →
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {entities.slice(0, 2).map((entity) => (
                    <div
                      key={entity.entity_id}
                      onClick={() => navigate(`/worlds/${worldId}/entities/${entity.entity_id}`)}
                      className="group rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 hover:border-[#8d74ff]/30 hover:bg-white/[0.04] transition-all cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <h4 className="text-sm font-bold text-white group-hover:text-[#c7abff] transition-colors truncate">
                          {entity.name}
                        </h4>
                        <Badge variant="purple" size="sm">
                          {entityTypeLabel(entity.entity_type)}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#a5a2b5] line-clamp-2 leading-relaxed">
                        {entity.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Knowledge Graph Card at end of Lore & Codex */}
              <Card
                title="Knowledge Graph"
                subtitle="Visual node mapping of entities, relationships, and multiverse connections."
                icon={<Sparkles className="h-4 w-4 text-[#8d74ff]" />}
              >
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-gradient-to-b from-[#141824]/60 to-[#0c0e17]/80 px-6 py-16 text-center backdrop-blur-md">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#8d74ff]/30 bg-[#8d74ff]/10 text-[#a78bfa] shadow-[0_0_30px_rgba(141,116,255,0.2)] animate-pulse">
                    <Sparkles className="h-7 w-7" />
                  </div>
                  <h3 className="text-base font-bold text-white">Knowledge Graph Coming Soon</h3>
                  <p className="mt-2 max-w-md text-xs text-[#8c909f] leading-relaxed">
                    Interactive visual entity mapping and relational knowledge graph for{" "}
                    <strong className="text-white font-semibold">{world.name}</strong> will be charted here as the realm expands.
                  </p>
                </div>
              </Card>
            </div>

            {/* Right: Sidebar Infobox & World Specs Card */}
            <div className="lg:col-span-3 space-y-6 lg:sticky lg:top-24">
              {/* Realm Quick Specs Card */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#10141e]/90 p-6 shadow-[0_16px_50px_rgba(0,0,0,0.35)] backdrop-blur-xl space-y-5">
                <div className="flex items-center gap-2.5 pb-4 border-b border-white/[0.08]">
                  <Shield className="h-5 w-5 text-[#8d74ff]" />
                  <h3 className="text-base font-bold text-white">Realm Specifications</h3>
                </div>

                <div className="space-y-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Realm ID</span>
                    <button
                      type="button"
                      onClick={() => handleShare()}
                      className="inline-flex items-center gap-1 font-mono font-bold text-[#b5a0ff] hover:underline cursor-pointer"
                    >
                      <span>#{world.world_id}</span>
                      <Copy className="h-3 w-3 opacity-60" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Genre & Theme</span>
                    <span className="font-semibold text-white">{world.genre}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Visibility</span>
                    <span className="font-semibold text-white">
                      {world.is_private ? "Private" : "Public"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Version</span>
                    <button
                        type="button"
                        onClick={() => setActiveTab("versions")}
                        className="inline-flex items-center gap-1 font-mono font-semibold text-[#8d74ff] hover:underline cursor-pointer"
                    >
                      {world.version_name || "Initial"}
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Entities</span>
                    <button
                        type="button"
                        onClick={() => setActiveTab("entities")}
                        className="font-semibold text-white hover:underline cursor-pointer"
                    >
                      {entities.length} Entities
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Views</span>
                    <span className="font-semibold text-blue-300 flex items-center gap-1">
                      <Eye className="h-3 w-3 text-blue-400" />
                      <span>{world.views}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Likes</span>
                    <button
                      type="button"
                      onClick={handleToggleLike}
                      className="inline-flex items-center gap-1 font-mono font-semibold cursor-pointer"
                    >
                      <Heart className={`h-3 w-3 ${isLiked ? "fill-rose-400 text-rose-400" : "text-rose-400"}`} />
                      <span className="text-rose-400">{likeCount}</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Created at</span>
                    <span className="font-semibold text-white">
                      {new Date(world.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#848796]">Last Update</span>
                    <span className="font-semibold text-white">
                      {new Date(world.updated_at || world.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* Creator Profile Chip */}
                <div className="mt-4 pt-4 border-t border-white/[0.08]">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#8d74ff] to-[#00b4d8] text-sm font-bold text-white shadow-md">
                      {creatorDisplayName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-white">{creatorDisplayName}</span>
                      </div>
                      <p className="text-[11px] text-[#848796]">Realm Architect</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================================= */}
        {/* TAB 2: ENTITIES                                                         */}
        {/* ======================================================================= */}
        {activeTab === "entities" && (
          <div className="space-y-6">
            {/* Filter and Search Controls */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              {/* Search Bar */}
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7d8294]" />
                <input
                  type="text"
                  value={entitySearch}
                  onChange={(e) => setEntitySearch(e.target.value)}
                  placeholder="Search characters, locations, relics, factions..."
                  className="w-full rounded-xl border border-white/10 bg-[#121622] py-2.5 pl-10 pr-4 text-xs sm:text-sm text-white placeholder-[#686c7c] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff]"
                />
              </div>

              {/* Entity Type Filter Tabs + Add Button */}
              <div className="flex flex-wrap items-center gap-2">
                {entityTypeFilters.map((type) => (
                  <button
                    key={type}
                    onClick={() => setSelectedEntityType(type)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${selectedEntityType === type
                      ? "bg-[#8d74ff]/20 text-[#cbb8ff] border border-[#8d74ff]/40"
                      : "bg-white/[0.04] text-[#8c909f] hover:bg-white/[0.08] hover:text-white border border-white/[0.08]"
                      }`}
                  >
                    {type === "All" ? "All" : entityTypeLabel(type)}
                  </button>
                ))}

                {canEditWorld && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => navigate(`/worlds/${worldId}/entities/new`)}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    New Entry
                  </Button>
                )}
              </div>
            </div>

            {/* Entities Grid */}
            {isLoadingEntities ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] py-16 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-[#8d74ff] mb-3" />
                <p className="text-xs text-[#8c909f]">Loading codex entries…</p>
              </div>
            ) : entitiesError ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-red-400/20 bg-red-500/[0.04] py-16 text-center">
                <Layers className="h-10 w-10 text-red-300/60 mb-3" />
                <h3 className="text-base font-bold text-white">Could not load entries</h3>
                <p className="text-xs text-red-200/70 mt-1 max-w-sm">{entitiesError}</p>
              </div>
            ) : filteredEntities.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] py-16 text-center">
                <Layers className="h-10 w-10 text-[#7d8294] mb-3" />
                <h3 className="text-base font-bold text-white">
                  {entities.length === 0 ? "No Codex Entries Yet" : "No Codex Entries Found"}
                </h3>
                <p className="text-xs text-[#8c909f] mt-1 max-w-sm">
                  {entities.length === 0
                    ? "This realm has no entities yet. Add the first character, location or faction."
                    : "No entities match your search criteria. Try modifying your search term or add a new entry."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredEntities.map((entity) => (
                  <div
                    key={entity.entity_id}
                    onClick={() => navigate(`/worlds/${worldId}/entities/${entity.entity_id}`)}
                    className="group relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#121622]/90 p-5 shadow-lg backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-[#8d74ff]/40 hover:shadow-[0_16px_40px_rgba(141,116,255,0.15)] cursor-pointer"
                  >
                    {entity.images.length > 0 && (
                      <img
                        src={entity.images[0].image_url}
                        alt={entity.images[0].alt ?? ""}
                        className="mb-4 h-32 w-full rounded-xl object-cover"
                      />
                    )}

                    {/* Entity Card Header */}
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-white text-base group-hover:text-[#c7abff] transition-colors truncate">
                          {entity.name}
                        </h4>
                        <span className="text-[11px] text-[#8e92a2] flex items-center gap-1 mt-0.5">
                          <MapPin className="h-3 w-3 text-[#8d74ff]" />
                          <span>{entityTypeLabel(entity.entity_type)}</span>
                        </span>
                      </div>
                      <Badge variant="purple" size="sm">
                        {entityTypeLabel(entity.entity_type)}
                      </Badge>
                    </div>

                    {/* Description */}
                    <p className="text-xs text-[#b8b5c8] leading-relaxed line-clamp-3 mb-4">
                      {entity.description}
                    </p>

                    {/* Entity Tags */}
                    <div className="flex flex-wrap gap-1 border-t border-white/[0.06] pt-3">
                      {entity.tags.map((t, idx) => (
                        <span
                          key={idx}
                          className="rounded bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-[#a5a2b5]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}



        {/* ======================================================================= */}
        {/* TAB 3: TIMELINE & VERSIONS                                             */}
        {/* ======================================================================= */}
        {activeTab === "versions" && (
          <div className="space-y-6">
            {/* Header / Stats Card */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0c1017]/80 p-6 backdrop-blur-xl shadow-xl">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#8d74ff]/20 to-[#54d8e4]/20 border border-[#8d74ff]/30 text-[#8d74ff] shadow-[0_0_20px_rgba(141,116,255,0.15)]">
                    <History className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-lg font-bold text-white tracking-tight">World Version History</h2>
                      <Badge variant="purple" size="sm">
                        {versionsList.length} {versionsList.length === 1 ? "Version" : "Versions"} Recorded
                      </Badge>
                    </div>
                    <p className="text-xs text-[#9c99ad] mt-0.5">
                      Every version snapshot preserves world lore, metadata configuration, and markdown changelogs.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 self-stretch sm:self-auto justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRefreshTrigger((prev) => prev + 1)}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    title="Refresh version timeline"
                  >
                    Refresh
                  </Button>
                </div>
              </div>

              {/* Working version panel */}
              {canEditWorld && workingVersion && (
                <div className="mt-5 flex flex-col gap-4 rounded-xl border border-[#8d74ff]/20 bg-[#8d74ff]/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-3.5 w-3.5 text-[#8d74ff]" />
                      <span className="text-xs font-semibold text-white">
                        Unsaved changes
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#9c99ad]">
                      {workingVersion.notes ||
                        "Edits to lore, metadata and codex entries are collected here."}
                    </p>
                    <p className="mt-1.5 text-[11px] text-[#7d8294]">
                      Save them as a version to turn them into a checkpoint you can return to.
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={openEditNotes}
                      leftIcon={<FileText className="h-3.5 w-3.5" />}
                    >
                      Edit notes
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={openSaveVersion}
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                    >
                      Save as version
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Loading Skeleton */}
            {isLoadingVersions ? (
              <div className="space-y-4">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6 space-y-3"
                  >
                    <div className="h-4 w-48 rounded bg-white/10" />
                    <div className="h-3 w-full rounded bg-white/5" />
                    <div className="h-3 w-3/4 rounded bg-white/5" />
                  </div>
                ))}
              </div>
            ) : versionsList.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] py-16 text-center">
                <GitBranch className="h-10 w-10 text-[#7d8294] mb-3" />
                <h3 className="text-base font-bold text-white">No Version History</h3>
                <p className="text-xs text-[#8c909f] mt-1 max-w-sm">
                  This world has not recorded any version checkpoints yet.
                </p>
              </div>
            ) : (
              <div className="relative pl-6 sm:pl-8 border-l-2 border-[#8d74ff]/25 space-y-8 my-6">
                {versionsList.map((ver, index) => {
                  const isLatest = index === 0;
                  const version_count = versionsList.length - index;
                  const isCurrentlyViewed = versionQuery
                    ? String(ver.version) === String(versionQuery) || ver.version_name === versionQuery
                    : isLatest;

                  return (
                    <div key={ver.version} className="relative group">
                      {/* Timeline Node Icon */}
                      <div
                        className={`absolute -left-[31px] sm:-left-[39px] top-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold transition-all ${
                          isCurrentlyViewed
                            ? "border-[#8d74ff] bg-[#8d74ff] text-white shadow-[0_0_16px_rgba(141,116,255,0.7)]"
                            : isLatest
                            ? "border-[#54d8e4] bg-[#090c13] text-[#54d8e4]"
                            : "border-white/20 bg-[#090c13] text-[#8e92a4]"
                        }`}
                      >
                        {isCurrentlyViewed ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <GitBranch className="h-3.5 w-3.5" />
                        )}
                      </div>

                      {/* Version Card Container */}
                      <div
                        className={`rounded-2xl border p-5 sm:p-6 transition-all duration-300 backdrop-blur-xl ${
                          isCurrentlyViewed
                            ? "border-[#8d74ff]/50 bg-gradient-to-br from-[#8d74ff]/10 via-[#0d111a] to-[#090c13] shadow-[0_8px_30px_rgba(141,116,255,0.15)] ring-1 ring-[#8d74ff]/30"
                            : "border-white/[0.08] bg-[#0d111a]/80 hover:border-white/[0.16] hover:bg-[#0d111a]"
                        }`}
                      >
                        {/* Top Bar: Badges, Version Tag, Date & Author */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5 mb-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-extrabold text-white tracking-tight flex items-center gap-1.5">
                              <span>{ver.version_name}</span>
                              <span className="text-xs font-mono font-normal text-[#8c90a2]">
                                (Version #{version_count})
                              </span>
                            </span>

                            {isLatest && (
                              <Badge variant="purple" size="sm">
                                Latest Version
                              </Badge>
                            )}

                            {isCurrentlyViewed && (
                              <Badge variant="cyan" size="sm">
                                Currently Viewing
                              </Badge>
                            )}

                            {version_count == 1 && (
                              <Badge variant="emerald" size="sm">
                                Initial Creation
                              </Badge>
                            )}
                          </div>

                          <div className="flex items-center gap-3 text-xs text-[#8c90a2]">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-[#8d74ff]" />
                              <span>
                                {new Date(ver.edited_at).toLocaleDateString(undefined, {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>

                            {ver.edited_by_username && (
                              <div className="flex items-center gap-1">
                                <span className="text-[#686c7d]">by</span>
                                <span className="font-semibold text-white">
                                  @{ver.edited_by_username}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Changelog Notes */}
                        <div className="space-y-1.5 mb-4">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#aaa7b8] flex items-center gap-1.5">
                            <FileText className="h-3.5 w-3.5 text-[#8d74ff]" />
                            <span>Version Changelog</span>
                          </span>
                          <div className="rounded-xl border border-white/[0.06] bg-[#080a0f] p-3.5 text-xs text-[#c8c5d8] leading-relaxed max-h-48 overflow-y-auto">
                            {ver.notes ? (
                              <MarkdownPreview content={ver.notes} />
                            ) : (
                              <em className="text-[#6e7284]">No changelog provided for this version.</em>
                            )}
                          </div>
                        </div>

                        {/* Actions Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => handleShare(ver.version_name)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8c90a2] hover:text-white transition cursor-pointer"
                          >
                            <Copy className="h-3 w-3" />
                            <span>Copy Link</span>
                          </button>

                          <div className="flex items-center gap-2">
                            {!isCurrentlyViewed && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  if (isLatest) {
                                    setSearchParams({});
                                  } else {
                                    setSearchParams({ version: String(ver.version) });
                                  }
                                  setActiveTab("lore");
                                  showToast(`Switched view to version ${ver.version_name}`, "info");
                                }}
                                leftIcon={<History className="h-3.5 w-3.5" />}
                              >
                                Checkout this Version
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* SIMILAR REALMS                                                        */}
        {/* ===================================================================== */}
        {(isLoadingSimilar || similarWorlds.length > 0) && (
          <section className="mt-12 border-t border-white/[0.06] pt-8">
            <div className="mb-5 flex items-center gap-2.5">
              <Compass className="h-4 w-4 text-[#54d8e4]" />
              <h2 className="text-base font-bold text-white">Realms like this one</h2>
            </div>

            {isLoadingSimilar ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="animate-pulse space-y-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5"
                  >
                    <div className="h-4 w-40 rounded bg-white/10" />
                    <div className="h-3 w-full rounded bg-white/5" />
                    <div className="h-3 w-2/3 rounded bg-white/5" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {similarWorlds.map((item) => (
                  <div
                    key={item.world_id}
                    onClick={() => navigate(`/worlds/${item.world_id}`)}
                    className="group cursor-pointer rounded-2xl border border-white/[0.08] bg-[#121622]/80 p-5 transition-all hover:-translate-y-0.5 hover:border-[#8d74ff]/40 hover:bg-[#141a29]/90"
                  >
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <h3 className="truncate text-sm font-bold text-white transition-colors group-hover:text-[#c7abff]">
                        {item.name}
                      </h3>
                      <Badge variant="purple" size="sm">
                        {item.genre}
                      </Badge>
                    </div>

                    <p className="line-clamp-2 text-xs leading-relaxed text-[#a5a2b5]">
                      {item.description}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
                      {(item.tags ?? []).slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-[#a5a2b5]"
                        >
                          #{tag}
                        </span>
                      ))}
                      <span className="ml-auto flex items-center gap-1 text-[11px] text-[#8e92a2]">
                        <Heart className="h-3 w-3 text-[#ff6b8b]" />
                        {item.likes}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* ========================================================================= */}
      {/* 3. MODALS (LIGHTBOX, DELETE, ADD ENTITY, ENTITY DETAIL)                   */}
      {/* ========================================================================= */}

      {/* Version Control Modals */}
      <>
        <Modal
          isOpen={isNewVersionOpen}
          onClose={() => setIsNewVersionOpen(false)}
          title="Save as version"
          maxWidth="md"
        >
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[#9c99ad]">
              Everything you have changed so far is recorded under this name. Edits you
              make afterwards start collecting again, ready for the next version.
            </p>

            <div>
              <label
                htmlFor="new-version-name"
                className="mb-2 block text-xs font-semibold text-white"
              >
                Version name
              </label>
              <input
                id="new-version-name"
                value={versionNameDraft}
                onChange={(event) => {
                  setVersionNameDraft(event.target.value);
                  setVersionNameError("");
                }}
                placeholder="v1.1"
                className="w-full rounded-xl border border-white/10 bg-[#121622] px-4 py-2.5 text-sm text-white placeholder-[#686c7c] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff]"
              />
              {versionNameError && (
                <p className="mt-2 text-xs text-rose-300">{versionNameError}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="new-version-notes"
                className="mb-2 block text-xs font-semibold text-white"
              >
                Notes
              </label>
              <textarea
                id="new-version-notes"
                value={versionNotesDraft}
                onChange={(event) => setVersionNotesDraft(event.target.value)}
                rows={4}
                placeholder="What changed in this version?"
                className="w-full resize-y rounded-xl border border-white/10 bg-[#121622] px-4 py-2.5 text-sm text-white placeholder-[#686c7c] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff]"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-white/[0.06] pt-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsNewVersionOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={submitSaveVersion}
                isLoading={isSavingVersion}
              >
                Save version
              </Button>
            </div>
          </div>
        </Modal>

        <Modal
          isOpen={isEditNotesOpen}
          onClose={() => setIsEditNotesOpen(false)}
          title="Notes for the unsaved changes"
          maxWidth="md"
        >
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[#9c99ad]">
              Only the notes change. To turn these changes into a checkpoint, use
              Save as version instead.
            </p>

            <textarea
              value={versionNotesDraft}
              onChange={(event) => setVersionNotesDraft(event.target.value)}
              rows={5}
              placeholder="What changed in this version?"
              className="w-full resize-y rounded-xl border border-white/10 bg-[#121622] px-4 py-2.5 text-sm text-white placeholder-[#686c7c] focus:border-[#8d74ff] focus:outline-none focus:ring-1 focus:ring-[#8d74ff]"
            />

            <div className="flex justify-end gap-2 border-t border-white/[0.06] pt-4">
              <Button variant="ghost" size="sm" onClick={() => setIsEditNotesOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={submitEditNotes}
                isLoading={isSavingVersion}
              >
                Save notes
              </Button>
            </div>
          </div>
        </Modal>
      </>

      {/* Lightbox Cover Art Modal */}
      {isImageLightboxOpen && world.image_url && (
        <Modal
          isOpen={isImageLightboxOpen}
          onClose={() => setIsImageLightboxOpen(false)}
          title={`${world.name} — Cover Artwork`}
          maxWidth="3xl"
        >
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-white/10 bg-black max-h-[70vh] flex items-center justify-center">
              <img src={world.image_url} alt={world.name} className="w-full h-auto object-contain" />
            </div>
            <div className="flex justify-end">
              <Button variant="secondary" size="sm" onClick={() => setIsImageLightboxOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete World Modal */}
      {isDeleteModalOpen && world && (
        <Modal
          isOpen={isDeleteModalOpen}
          onClose={handleCloseDeleteModal}
          title={
            <div className="flex items-center gap-2 text-rose-400 font-bold">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400 border border-rose-500/20">
                <Trash2 className="h-4 w-4" />
              </div>
              <span>Extinguish Realm</span>
            </div>
          }
          description="Are you absolutely certain you want to destroy this world?"
          maxWidth="md"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isDeleteConfirmed) {
                handleDeleteWorld();
              }
            }}
            className="space-y-4 text-left"
          >
            {/* Destructive Warning Box */}
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3.5 text-xs text-rose-200 leading-relaxed flex items-start gap-3 shadow-[0_0_15px_rgba(244,63,94,0.08)]">
              <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-rose-300 mb-0.5">Permanent & Irreversible Action</p>
                <p className="text-[#d8b8b8] text-xs">
                  All recorded lore, entity articles, chronicles, and community discussions for{" "}
                  <strong className="text-white font-bold">{world.name}</strong> will be permanently wiped from the multiverse.
                </p>
              </div>
            </div>

            {/* Total Views and Likes Stat Cards */}
            <div className="rounded-xl border border-white/[0.08] bg-black/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#9599a6]">
                <span>Realm Legacy To Be Lost</span>
                <span className="text-[10px] text-[#717584]">Cannot be recovered</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {/* Views Stat */}
                <div className="flex items-center gap-3 rounded-lg border border-cyan-500/20 bg-cyan-950/20 px-3.5 py-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400 shrink-0">
                    <Eye className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-white tracking-tight truncate">
                      {Number(world.views || 0).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-cyan-300/80 font-medium">
                      Total Views
                    </div>
                  </div>
                </div>

                {/* Likes Stat */}
                <div className="flex items-center gap-3 rounded-lg border border-rose-500/20 bg-rose-950/20 px-3.5 py-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400 shrink-0">
                    <Heart className="h-4 w-4 fill-rose-400/20" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-white tracking-tight truncate">
                      {Number(likeCount || 0).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-rose-300/80 font-medium">
                      Total Likes
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Type to Confirm Section */}
            <div className="space-y-2 pt-1">
              <label htmlFor="delete-confirm-input" className="block text-xs text-[#cfcbdc]">
                To verify, type <span className="font-semibold text-white select-all bg-white/10 px-1.5 py-0.5 rounded border border-white/10 font-mono">delete {world.name}</span> in the box below:
              </label>
              <div className="relative">
                <input
                  id="delete-confirm-input"
                  type="text"
                  autoComplete="off"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={`Type "delete ${world.name}" to confirm`}
                  className={`w-full rounded-xl border bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-[#5e6270] focus:outline-none transition-all ${isDeleteConfirmed
                    ? "border-rose-500/60 ring-2 ring-rose-500/20 focus:border-rose-500 focus:ring-rose-500/30"
                    : "border-white/15 focus:border-white/30 focus:ring-2 focus:ring-white/10"
                    }`}
                  autoFocus
                />
                {isDeleteConfirmed && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-xs font-semibold text-rose-400">
                    <Check className="h-4 w-4" />
                    <span>Matched</span>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
              <Button
                type="button"
                variant="secondary"
                onClick={handleCloseDeleteModal}
              >
                Keep Realm
              </Button>
              <Button
                type="submit"
                variant="danger"
                disabled={!isDeleteConfirmed}
                leftIcon={<Trash2 className="h-4 w-4" />}
              >
                Confirm Delete
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
