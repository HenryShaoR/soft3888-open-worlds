import { useCallback, useContext, useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Sparkles,
  Heart,
  Eye,
  Share2,
  Lock,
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
  Search,
  Maximize2,
  RefreshCw,
  Info,
  AlertCircle,
  Users,
  RotateCcw,
  MessageSquare,
  GitCompare,
} from "lucide-react";

import { useAuth, useToast } from "../Context";
import { ChatbotContext } from "../Context/Chatbot";
import { Badge } from "../Components/UI/Badge";
import { Button } from "../Components/UI/Button";
import { Modal } from "../Components/UI/Modal";
import { ActionMenu } from "../Components/UI/ActionMenu";
import { MarkdownEditor } from "../Components/Markdown/MarkdownEditor.tsx";
import { EntityCard, EntityCardSkeleton } from "../Components/World/EntityCard";
import { apiGet, invalidateApiCache } from "../utils/apiCache";
import { WorldKnowledgeGraph } from "../Components/World/WorldKnowledgeGraph";
import { VersionHistoryTimeline } from "../Components/World/VersionHistoryTimeline";
import { DetailPageTabBar } from "../Components/World/DetailPageTabBar";
import { HistoricalSnapshotBanner } from "../Components/World/HistoricalSnapshotBanner";
import { PendingVersionBanner } from "../Components/World/PendingVersionBanner";
import { DraftPreviewBanner } from "../Components/World/DraftPreviewBanner";
import { VersionTabHeader } from "../Components/World/VersionTabHeader";
import { SpecsCard, SpecsRow } from "../Components/World/SpecsCard";
import {
  ENTITY_TYPES,
  fetchWorldEntities,
  fetchWorldRelations,
  entityTypeLabel,
  type ApiEntity,
} from "../Components/World/entityConstants";
import { WorldCard, WorldCardSkeleton } from "../Components/World/WorldCard";
import { CommentsSection } from "../Components/World/CommentsSection";
import AccessSharingModal from "../Components/World/AccessSharingModal";
import RevertVersionModal from "../Components/World/RevertVersionModal";

import { worldRelationFromApi, type AIWorldRelation } from "../utils/aiChanges";
import type { VersionContext } from "../utils/versioning";

export interface ApiWorldDetails {
  version_context?: VersionContext;
  world_id: number;
  name: string;
  description: string;
  genre: string;
  tags: string[];
  image_hash?: string | null;
  image_url?: string | null;
  s3_key?: string | null;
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
  can_delete?: boolean;
  user_role?: "owner" | "collaborator" | "viewer" | "guest" | "none";
  version_edited_at: string;
  version_edited_by: number | null;
  has_pending_version?: boolean;
  pending_version?: {
    version: number;
    version_name: string;
    notes?: string | null;
    edited_at?: string;
    edited_by?: number | null;
  } | null;
  is_viewing_pending?: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiSimilarWorld {
  world_id: number;
  name: string;
  description: string;
  genre: string;
  tags: string[] | string;
  image_hash?: string | null;
  image_url?: string | null;
  is_private?: boolean;
  creator_id?: number;
  username?: string;
  views?: number;
  likes: number;
  is_liked?: boolean;
  version?: number;
  version_name?: string;
  similarity_score?: number;
}

export interface ApiWorldVersion {
  version: number;
  version_number?: number;
  version_name: string;
  notes: string | null;
  edited_at: string;
  edited_by: number | null;
  edited_by_username: string | null;
  snapshot_name?: string | null;
  snapshot_description?: string | null;
  snapshot_genre?: string | null;
  snapshot_tags?: string[] | null;
  is_approved?: boolean;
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

  useEffect(() => {
    const refreshChangedWorld = (event: Event) => {
      const changedWorldId = (event as CustomEvent<{ worldId?: string }>).detail?.worldId;
      if (changedWorldId === worldId) setRefreshTrigger((current) => current + 1);
    };
    window.addEventListener("openworld:world-content-changed", refreshChangedWorld);
    return () => window.removeEventListener("openworld:world-content-changed", refreshChangedWorld);
  }, [worldId]);

  // Versions state
  const [versionsList, setVersionsList] = useState<ApiWorldVersion[]>([]);
  const [isLoadingVersions, setIsLoadingVersions] = useState<boolean>(false);

  const isLatestVersion = useMemo(() => {
    if (!versionQuery || versionsList.length === 0) return false;
    const latestApproved = versionsList.find((v) => v.is_approved !== false) || versionsList[0];
    return (
      String(latestApproved.version) === String(versionQuery) ||
      latestApproved.version_name === versionQuery
    );
  }, [versionQuery, versionsList]);

  const isHistoricalWorldPage = Boolean(versionQuery && versionQuery !== "pending" && world?.version_context?.is_approved !== false && !isLatestVersion);

  // Similar realms
  const [similarWorlds, setSimilarWorlds] = useState<ApiSimilarWorld[]>([]);
  const [loadedSimilarFor, setLoadedSimilarFor] = useState<string | null>(null);
  const isLoadingSimilar = loadedSimilarFor !== (worldId ?? null);

  // Interactive UI states
  const tabQuery = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<"lore" | "entities" | "versions" | "comments">(
    tabQuery === "entities" || tabQuery === "versions" || tabQuery === "comments" ? tabQuery : "lore"
  );
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [isLiking, setIsLiking] = useState(false);

  const commentsScope = `${worldId}:${user?.user_id ?? "guest"}`;
  const [commentCount, setCommentCount] = useState<{ scope: string; count: number | null } | null>(null);
  const handleCommentCountChange = useCallback((count: number | null) => {
    setCommentCount({ scope: commentsScope, count });
  }, [commentsScope]);
  const visibleCommentCount = commentCount?.scope === commentsScope ? commentCount.count : null;

  // Entities state
  const [entities, setEntities] = useState<ApiEntity[]>([]);
  const [aiWorldRelations, setAIWorldRelations] = useState<AIWorldRelation[]>([]);
  const [isLoadingEntities, setIsLoadingEntities] = useState(false);
  const [entitiesError, setEntitiesError] = useState<string | null>(null);
  const [entityChoicesFor, setEntityChoicesFor] = useState<string | null>(null);
  const [entitySearch, setEntitySearch] = useState("");
  const [selectedEntityType, setSelectedEntityType] = useState<string>("All");

  // Modals
  const [isImageLightboxOpen, setIsImageLightboxOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [revertingVersion, setRevertingVersion] = useState<ApiWorldVersion | null>(null);
  const [isPendingActionLoading] = useState(false);

  const handleToggleDraftPreview = () => {
    if (versionQuery === "pending") {
      setSearchParams({});
    } else {
      setSearchParams({ version: "pending" });
    }
  };

  // Fetch world details and versions
  useEffect(() => {
    let ignore = false;
    let pending = false;
    const controller = new AbortController();

    async function load(background = false) {
      if (!worldId || pending) return;
      pending = true;
      if (!background) {
        setIsLoading(true);
        setErrorStatus(null);
        setErrorMessage(null);
      }

      try {
        const url = versionQuery
          ? `${API_URL}/worlds/${worldId}?version=${encodeURIComponent(versionQuery)}`
          : `${API_URL}/worlds/${worldId}`;

        // Membership can change in another session while this page is open.
        const data = await apiGet<{ world: ApiWorldDetails }>(url, {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (ignore) return;
        const loadedWorld: ApiWorldDetails = data.world;
        setWorld(loadedWorld);
        setErrorStatus(null);
        setErrorMessage(null);
        setLikeCount(Number(loadedWorld.likes));
        setIsLiked(Boolean(loadedWorld.is_liked));
      } catch (err) {
        if (ignore) return;
        console.error("Fetch world error:", err);
        const status = (err as { status?: number }).status;
        if (background && status !== 403 && status !== 404) return;
        setWorld(null);
        setErrorStatus(status ?? 500);
        setErrorMessage(
          status
            ? `Failed to fetch world (Status ${status})`
            : "Could not connect to the realm server. Please check your connection.",
        );
      } finally {
        pending = false;
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    async function loadVersions() {
      if (!worldId) return;
      setIsLoadingVersions(true);
      try {
        const data = await apiGet<{ versions?: ApiWorldVersion[] }>(
          `${API_URL}/worlds/${worldId}/versions`,
        );
        if (ignore) return;
        setVersionsList(data.versions || []);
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
    const refreshAccess = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    const interval = window.setInterval(refreshAccess, 30000);
    window.addEventListener("focus", refreshAccess);
    document.addEventListener("visibilitychange", refreshAccess);
    return () => {
      ignore = true;
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshAccess);
      document.removeEventListener("visibilitychange", refreshAccess);
    };
  }, [API_URL, worldId, versionQuery, refreshTrigger, user?.user_id]);

  // Fetch entities and relationships from the same displayed version.
  const entityChoiceVersion = world && String(world.world_id) === worldId ? world.version : undefined;
  useEffect(() => {
    let ignore = false;
    const controller = new AbortController();

    async function loadEntities() {
      if (!worldId || entityChoiceVersion == null) return;

      setIsLoadingEntities(true);
      setEntitiesError(null);

      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
        const snapshot = String(entityChoiceVersion);
        const [choices, graph] = await Promise.all([
          fetchWorldEntities(API_URL, worldId, signal, snapshot),
          fetchWorldRelations(API_URL, worldId, signal, snapshot).catch(() => []),
        ]);
        if (ignore) return;
        setEntities(choices);
        setAIWorldRelations(graph.map(worldRelationFromApi));
        setEntityChoicesFor(`${worldId}/${entityChoiceVersion}/${refreshTrigger}`);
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
      controller.abort();
    };
  }, [API_URL, worldId, entityChoiceVersion, refreshTrigger]);

  // Realms sharing this one's genre and tags
  useEffect(() => {
    let ignore = false;

    if (!worldId) return;

    apiGet<{ worlds?: ApiSimilarWorld[] }>(
      `${API_URL}/worlds?similar_to=${encodeURIComponent(worldId)}&max_results=6`,
    )
      .then((data) => {
        if (ignore) return;
        setSimilarWorlds(data.worlds ?? []);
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
  const configureChatbot = useContext(ChatbotContext);
  useEffect(() => {
    if (!world || String(world.world_id) !== worldId) return;
    configureChatbot({ versionContext: world.version_context, context: { world: {
      id: String(world.world_id), title: world.name, genre: world.genre,
      tags: world.tags ?? [], description: world.description ?? "",
    }, ...(entityChoicesFor === `${worldId}/${world.version}/${refreshTrigger}` && !isLoadingEntities && !entitiesError ? { relation: {
      world_id: String(world.world_id), entities: entities.map((item) => ({ id: item.entity_id, name: item.name, entity_type: item.entity_type })), relations: [], world_relations: aiWorldRelations,
    } } : {}) } });
    return () => configureChatbot(null);
  }, [configureChatbot, world, worldId, entityChoicesFor, versionQuery, refreshTrigger, isLoadingEntities, entitiesError, entities, aiWorldRelations]);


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
        showToast("World link copied to clipboard!", "success");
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
      invalidateApiCache(`${API_URL}/worlds`);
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
    if (!isCreator || world?.has_pending_version) {
      navigate(`/worlds/${worldId}/edit?version=pending`);
    } else {
      navigate(`/worlds/${worldId}/edit`);
    }
  };

  // Revert Historical Snapshot Action
  const handleOpenHistoricalRevert = () => {
    if (!versionQuery || versionQuery === "pending") return;
    if (!isCreator) {
      showToast("Only the world owner can revert versions.", "error");
      return;
    }
    if (world?.has_pending_version) {
      showToast("Cannot revert while a pending draft is awaiting approval. Please approve or discard the draft first.", "warning");
      return;
    }
    const target = versionsList.find(
      (v) =>
        (String(v.version) === String(versionQuery) ||
        v.version_name === versionQuery) &&
        v.is_approved !== false
    );
    if (target) {
      setRevertingVersion(target);
    } else if (world && versionQuery !== "pending") {
      setRevertingVersion({
        version: world.version ?? Number(versionQuery),
        version_name: world.version_name || String(versionQuery),
        notes: world.version_notes,
        edited_at: world.version_edited_at || new Date().toISOString(),
        edited_by: world.version_edited_by ?? null,
        edited_by_username: null,
        snapshot_name: world.name,
      });
    }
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

      invalidateApiCache(`${API_URL}/worlds`);
      showToast(`Realm "${world.name}" deleted`, "info");
      navigate("/home");
    } catch (err) {
      console.error("Delete world error:", err);
      showToast("Network error while deleting realm. Please check your connection.", "error");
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
      <div className="min-h-screen bg-surface-base text-text-primary">
        {/* Banner Skeleton */}
        <div className="relative h-80 sm:h-96 w-full overflow-hidden bg-gradient-to-b from-white/[0.04] to-transparent animate-pulse">
          <div className="absolute inset-0 bg-black/40" />
          <div className="mx-auto max-w-7xl 2xl:max-w-screen-2xl h-full px-6 lg:px-10 flex flex-col justify-end pb-8">
            <div className="h-4 w-32 rounded bg-white/10 mb-4" />
            <div className="h-10 w-2/3 max-w-lg rounded-xl bg-white/15 mb-3" />
            <div className="flex gap-3">
              <div className="h-6 w-20 rounded-full bg-white/10" />
              <div className="h-6 w-20 rounded-full bg-white/10" />
            </div>
          </div>
        </div>

        {/* Content Skeleton */}
        <div className="mx-auto max-w-7xl 2xl:max-w-screen-2xl px-6 py-10 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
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
        <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-dark-800 to-surface-card text-brand-primary shadow-brand-glow">
          <Compass className="h-12 w-12 animate-pulse" />
        </div>
        <Badge variant="purple" size="md" className="mb-3">
          Status 404 • Void Anomaly
        </Badge>
        <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
          Realm Not Found in This Dimension
        </h1>
        <p className="mt-3 max-w-md text-sm text-text-muted leading-relaxed">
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
        <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-amber-500/30 bg-gradient-to-b from-amber-950/40 to-surface-card text-amber-300 shadow-lg shadow-amber-500/20">
          <Lock className="h-12 w-12" />
        </div>
        <Badge variant="amber" size="md" className="mb-3">
          Status 403 • Private Realm
        </Badge>
        <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
          This Realm is Sealed and Confidential
        </h1>
        <p className="mt-3 max-w-md text-sm text-text-muted leading-relaxed">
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
        <p className="mt-2 text-sm text-text-muted max-w-md">{errorMessage || "Unable to fetch world details."}</p>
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
    <div className="min-h-screen bg-surface-base text-text-primary pb-8">
      {/* ========================================================================= */}
      {/* 1. HERO COVER ART & AMBIENT SHOWCASE                                    */}
      {/* ========================================================================= */}
      <div className="relative w-full overflow-hidden border-b border-white/[0.08] bg-surface-base">
        {/* Background Cover Image with Blur / Vignette */}
        {world.image_url ? (
          <div className="absolute inset-0 overflow-hidden">
            <img
              src={world.image_url}
              alt={world.name}
              className="h-full w-full object-cover object-center scale-105 blur-xs opacity-40 brightness-75 transition-all duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-surface-base via-surface-base/80 to-surface-base/40" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-cyan-900/30 via-blue-950/20 to-transparent to-surface-base" />
        )}

        {/* Ambient Top Glow */}
        <div className="pointer-events-none absolute top-0 left-1/4 h-96 w-96 rounded-full bg-brand-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute top-10 right-1/4 h-80 w-80 rounded-full bg-brand-cyan/10 blur-3xl" />

        {/* Hero Content Container */}
        <div className="relative mx-auto max-w-7xl 2xl:max-w-screen-2xl px-6 pt-6 pb-10 lg:px-10">
          {/* Banners: In preview mode, remove the yellow banner and only show the purple one */}
          {versionQuery === "pending" || world?.is_viewing_pending ? (
            <DraftPreviewBanner onExitPreview={handleToggleDraftPreview} />
          ) : (
            canEditWorld && world && Boolean(world.has_pending_version) && (
              <PendingVersionBanner
                worldId={world.world_id}
                isOwner={isCreator}
                onTogglePreview={handleToggleDraftPreview}
                onViewDiff={() => navigate(`/worlds/${world.world_id}/diff`)}
                isActionLoading={isPendingActionLoading}
              />
            )
          )}

          {/* Breadcrumb Navigation & Top Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
            <Link
              to="/home"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-text-secondary backdrop-blur-md hover:bg-white/[0.1] hover:text-white transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Explore Realms</span>
            </Link>

            {/* Action Buttons: View Diff (when in preview mode), Like, Action Menu */}
            <div className="flex items-center gap-2">
              {/* In preview mode: View Diff button at the left side of the world like icon */}
              {Boolean(versionQuery === "pending" || world?.is_viewing_pending) && (
                <Link
                  to={`/worlds/${worldId}/diff`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/20 px-3.5 py-1.5 text-xs font-semibold text-purple-200 backdrop-blur-md hover:bg-purple-500/30 hover:border-purple-500/60 hover:text-white transition-all shadow-[0_0_12px_rgba(168,85,247,0.15)] cursor-pointer"
                  title="View Version Diff"
                >
                  <GitCompare className="h-3.5 w-3.5 text-purple-300" />
                  <span>View Diff</span>
                </Link>
              )}

              {/* Like Button */}
              <button
                type="button"
                onClick={handleToggleLike}
                disabled={isLiking}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md transition-all cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${isLiked
                  ? "border-rose-500/40 bg-rose-500/20 text-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.3)]"
                  : "border-white/10 bg-black/40 text-text-secondary hover:bg-white/[0.08] hover:text-white"
                  }`}
                title="Favorite this realm"
              >
                <Heart
                  className={`h-3.5 w-3.5 ${isLiked ? "fill-rose-400 text-rose-400" : "text-rose-300"}`}
                />
                <span>{likeCount}</span>
              </button>

              {/* Action Menu: Share, Manage Access, Edit, Delete */}
              <ActionMenu
                items={[
                  {
                    label: "Share",
                    icon: <Share2 className="h-4 w-4" />,
                    onClick: handleShare,
                  },
                  ...(isCreator
                    ? [
                      {
                        label: "Manage Access",
                        icon: <Users className="h-4 w-4" />,
                        onClick: () => setIsAccessModalOpen(true),
                      },
                    ]
                    : []),
                  ...(canEditWorld
                    ? [
                      {
                        label: "Edit World",
                        icon: <Edit3 className="h-4 w-4" />,
                        onClick: handleEditWorld,
                      },
                    ]
                    : []),
                  ...(isCreator && isHistoricalWorldPage && !world?.has_pending_version
                    ? [
                      {
                        label: "Revert to this Version",
                        icon: <RotateCcw className="h-4 w-4 text-amber-400" />,
                        onClick: handleOpenHistoricalRevert,
                      },
                    ]
                    : []),
                  ...(isCreator
                    ? [
                      {
                        label: "Delete World",
                        icon: <Trash2 className="h-4 w-4" />,
                        onClick: handleOpenDeleteModal,
                        variant: "danger" as const,
                      },
                    ]
                    : []),
                ]}
              />
            </div>
          </div>

          {/* Main Title & Cover Artwork Preview Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end pt-4">
            {/* Left Column: Title & Metadata */}
            <div className="lg:col-span-8 space-y-4">
              {/* World Name Title */}
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-tight drop-shadow-lg">
                {world.name}
              </h1>

              <Link
                to={`/users/${world.creator_id}`}
                className="group/creator inline-flex w-fit items-center gap-2 rounded-full px-1 py-0.5 font-medium transition hover:bg-white/[0.06]"
                title={`View ${creatorDisplayName}'s profile`}
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand-primary to-brand-cyan text-xs font-bold text-white shadow-sm transition group-hover/creator:scale-110">
                  {creatorDisplayName.charAt(0).toUpperCase()}
                </div>
                <span className="text-text-secondary group-hover/creator:text-white group-hover/creator:underline">
                  by {creatorDisplayName}
                </span>
              </Link>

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
                  className="group relative h-48 sm:h-56 w-full lg:w-80 overflow-hidden rounded-2xl border border-white/15 bg-black/60 shadow-2xl backdrop-blur-md cursor-pointer transition-all duration-300 hover:scale-105 hover:border-brand-primary/50"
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
                    <Sparkles className="h-4 w-4 text-brand-primary" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* Navigation Tabs Bar                                                     */}
        {/* ========================================================================= */}
        <DetailPageTabBar
          tabs={[
            { id: "lore", label: "Lore & Codex", icon: <BookOpen className="h-4 w-4" /> },
            { id: "comments", label: visibleCommentCount !== null ? `Comments (${visibleCommentCount})` : "Comments", icon: <MessageSquare className="h-4 w-4" /> },
            { id: "entities", label: `Entities (${entities.length})`, icon: <Layers className="h-4 w-4" /> },
            {
              id: "versions",
              label: versionsList.length > 0 ? `Versions (${versionsList.length})` : "Versions",
              icon: <GitBranch className="h-4 w-4" />,
            },
          ]}
          activeTab={activeTab}
          onChangeTab={(tabId) => setActiveTab(tabId as typeof activeTab)}
        />
      </div>

      {/* ========================================================================= */}
      {/* 2. MAIN BODY CONTENT AREA (TAB SWITCHER)                                  */}
      {/* ========================================================================= */}
      <main className="mx-auto max-w-7xl 2xl:max-w-screen-2xl px-6 py-8 lg:px-10">
        {/* Historical Snapshot Alert Banner */}
        {versionQuery && versionQuery !== "pending" && world && (
          <HistoricalSnapshotBanner
            versionIdentifier={versionQuery}
            versionName={world.version_name || versionQuery}
            targetType="realm"
            canRevert={isCreator && isHistoricalWorldPage && !world?.has_pending_version}
            onRevert={handleOpenHistoricalRevert}
          />
        )}


        {/* ======================================================================= */}
        {/* TAB 1: LORE & OVERVIEW                                                  */}
        {/* ======================================================================= */}
        {activeTab === "lore" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Rich Markdown Lore Document & Knowledge Graph */}
            <div className="lg:col-span-9 space-y-10">
              {/* Section 1: Realm Lore / Description */}
              <section aria-label="Realm Chronicle & Lore">
                <div className="prose prose-invert max-w-none text-text-secondary">
                  {world.description ? (
                    <MarkdownEditor value={world.description} readOnly />
                  ) : (
                    <p className="text-sm italic text-text-subtle">
                      No lore has been written for this realm yet.
                    </p>
                  )}
                </div>
              </section>

              {/* Section 2: Knowledge Graph */}
              <section aria-label="Knowledge Graph" className="space-y-4 border-t border-white/[0.08] pt-8">
                <WorldKnowledgeGraph
                  worldId={String(worldId)}
                  entities={entities}
                  versionQuery={versionQuery}
                />
              </section>
            </div>

            {/* Right: Sidebar Infobox & World Specs Card */}
            <div className="lg:col-span-3 space-y-6 lg:sticky lg:top-24">
              <SpecsCard
                title="Realm Specifications"
                icon={<Shield className="h-5 w-5 text-brand-primary" />}
                footer={
                  <Link
                    to={`/users/${world.creator_id}`}
                    className="group/creator flex items-center gap-3 rounded-xl p-1 -m-1 transition hover:bg-white/[0.05]"
                    title={`View ${creatorDisplayName}'s profile`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-primary to-brand-cyan text-sm font-bold text-white shadow-md transition group-hover/creator:scale-105">
                      {creatorDisplayName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-white group-hover/creator:underline">{creatorDisplayName}</span>
                      </div>
                      <p className="text-xs text-text-muted">Realm Architect</p>
                    </div>
                  </Link>
                }
              >
                <SpecsRow
                  label="Realm ID"
                  value={
                    <button
                      type="button"
                      onClick={() => handleShare()}
                      className="inline-flex items-center gap-1 font-mono font-bold text-brand-300 hover:underline cursor-pointer"
                    >
                      <span>#{world.world_id}</span>
                      <Copy className="h-3 w-3 opacity-60" />
                    </button>
                  }
                />
                <SpecsRow label="Genre & Theme" value={world.genre} />
                <SpecsRow label="Visibility" value={world.is_private ? "Private" : "Public"} />
                <SpecsRow
                  label="Version"
                  value={
                    <button
                      type="button"
                      onClick={() => setActiveTab("versions")}
                      className="inline-flex items-center gap-1 font-mono font-semibold text-brand-primary hover:underline cursor-pointer"
                    >
                      {world.version_name || "Initial"}
                    </button>
                  }
                />
                <SpecsRow
                  label="Entities"
                  value={
                    <button
                      type="button"
                      onClick={() => setActiveTab("entities")}
                      className="font-semibold text-white hover:underline cursor-pointer"
                    >
                      {entities.length} Entries
                    </button>
                  }
                />
                <SpecsRow
                  label="Views"
                  value={
                    <span className="text-blue-300 flex items-center gap-1">
                      <Eye className="h-3 w-3 text-blue-400" />
                      <span>{Number(world.views).toLocaleString()}</span>
                    </span>
                  }
                />
                <SpecsRow
                  label="Likes"
                  value={
                    <button
                      type="button"
                      onClick={handleToggleLike}
                      className="inline-flex items-center gap-1 font-mono font-semibold cursor-pointer text-rose-400"
                    >
                      <Heart className={`h-3 w-3 ${isLiked ? "fill-rose-400 text-rose-400" : "text-rose-400"}`} />
                      <span>{Number(likeCount).toLocaleString()}</span>
                    </button>
                  }
                />
                <SpecsRow
                  label="Created at"
                  value={new Date(world.created_at).toLocaleDateString()}
                />
                <SpecsRow
                  label="Last Update"
                  value={new Date(world.updated_at || world.created_at).toLocaleDateString()}
                />
              </SpecsCard>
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
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-text-subtle" />
                <input
                  type="text"
                  value={entitySearch}
                  onChange={(e) => setEntitySearch(e.target.value)}
                  placeholder="Search characters, locations, relics, factions..."
                  className="w-full rounded-xl border border-white/10 bg-surface-card py-2.5 pl-10 pr-4 text-xs sm:text-sm text-white placeholder-text-subtle focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
                />
              </div>

              {/* Entity Type Filter Tabs + Add Button */}
              <div className="flex flex-wrap items-center gap-2">
                {entityTypeFilters.map((type) => (
                  <button
                    key={type}
                    onClick={() => setSelectedEntityType(type)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${selectedEntityType === type
                      ? "bg-brand-primary/20 text-brand-200 border border-brand-primary/40"
                      : "bg-white/[0.04] text-text-muted hover:bg-white/[0.08] hover:text-white border border-white/[0.08]"
                      }`}
                  >
                    {type === "All" ? "All" : entityTypeLabel(type)}
                  </button>
                ))}

                {canEditWorld && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const isDraft = versionQuery === "pending";
                      navigate(`/worlds/${worldId}/entities/new${isDraft ? "?version=pending" : ""}`);
                    }}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    New Entry
                  </Button>
                )}
              </div>
            </div>

            {/* Entities Grid */}
            {isLoadingEntities ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {[1, 2, 3, 4].map((i) => (
                  <EntityCardSkeleton key={i} />
                ))}
              </div>
            ) : entitiesError ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-red-400/20 bg-red-500/[0.04] py-16 text-center">
                <Layers className="h-10 w-10 text-red-300/60 mb-3" />
                <h3 className="text-base font-bold text-white">Could not load entries</h3>
                <p className="text-xs text-red-200/70 mt-1 max-w-sm">{entitiesError}</p>
              </div>
            ) : filteredEntities.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] py-16 text-center">
                <Layers className="h-10 w-10 text-text-subtle mb-3" />
                <h3 className="text-base font-bold text-white">
                  {entities.length === 0 ? "No Codex Entries Yet" : "No Codex Entries Found"}
                </h3>
                <p className="text-xs text-text-muted mt-1 max-w-sm">
                  {entities.length === 0
                    ? "This realm has no entities yet. Add the first character, location or faction."
                    : "No entities match your search criteria. Try modifying your search term or add a new entry."}
                </p>
                {canEditWorld && entities.length === 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="mt-4"
                    onClick={() => {
                      const isDraft = versionQuery === "pending";
                      navigate(`/worlds/${worldId}/entities/new${isDraft ? "?version=pending" : ""}`);
                    }}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    Create First Entry
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredEntities.map((entity) => (
                  <EntityCard
                    key={entity.entity_id}
                    name={entity.name}
                    entityType={entity.entity_type}
                    tags={entity.tags}
                    description={entity.description}
                    imageUrl={entity.images?.[0]?.image_url || null}
                    imageCount={entity.images?.length || 0}
                    onClick={() => {
                      navigate(
                        `/worlds/${worldId}/entities/${entity.entity_id}${
                          versionQuery ? `?version=${encodeURIComponent(versionQuery)}` : ""
                        }`
                      );
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}



        {/* ======================================================================= */}
        {/* TAB 3: VERSIONS TIMELINE                                                */}
        {/* ======================================================================= */}
        {activeTab === "versions" && (
          <div className="space-y-6">
            <VersionTabHeader
              title="World Version History"
              subtitle="Every version snapshot preserves world lore, metadata configuration, and markdown changelogs."
            />

            <VersionHistoryTimeline
              versions={versionsList}
              totalWorldVersions={versionsList.length}
              activeVersion={versionQuery}
              onSelectVersion={(ver) => {
                const latestApproved = versionsList.find((v) => v.is_approved !== false) || versionsList[0];
                const isLatest = latestApproved?.version === ver.version;
                if (isLatest) {
                  setSearchParams({});
                } else if (ver.is_approved === false) {
                  setSearchParams({ version: "pending" });
                } else {
                  setSearchParams({ version: String(ver.version) });
                }
                setActiveTab("lore");
                showToast(`Switched view to ${ver.is_approved === false ? "pending draft" : `version ${ver.version_name}`}`, "info");
              }}
              targetType="world"
              isLoading={isLoadingVersions}
            />
          </div>
        )}

        {/* Keep one comments load alive for the tab count, showing its UI only in Comments. */}
        <div hidden={activeTab !== "comments"}>
          <CommentsSection worldId={world.world_id} ownerId={world.creator_id}
            onCountChange={handleCommentCountChange} />
        </div>

        {/* ===================================================================== */}
        {/* SIMILAR REALMS                                                        */}
        {/* ===================================================================== */}
        {(isLoadingSimilar || similarWorlds.length > 0) && (
          <section className="mt-12 border-t border-white/[0.06] pt-8">
            <div className="mb-5 flex items-center gap-2.5">
              <Compass className="h-4 w-4 text-brand-cyan" />
              <h2 className="text-base font-bold text-white">Realms like this one</h2>
            </div>

            {isLoadingSimilar ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <WorldCardSkeleton key={idx} />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {similarWorlds.map((item) => {
                  const tags = Array.isArray(item.tags)
                    ? item.tags
                    : typeof item.tags === "string"
                      ? (() => {
                        try {
                          const parsed = JSON.parse(item.tags);
                          return Array.isArray(parsed) ? parsed : [item.tags];
                        } catch {
                          return [item.tags];
                        }
                      })()
                      : [];

                  return (
                    <WorldCard
                      key={item.world_id}
                      id={item.world_id}
                      name={item.name}
                      category={item.genre || "Fantasy"}
                      tags={tags}
                      description={item.description || ""}
                      imageUrl={item.image_url || undefined}
                      isPrivate={Boolean(item.is_private)}
                      creatorName={item.username || (item.creator_id ? `Creator #${item.creator_id}` : "Creator")}
                      likes={item.likes || 0}
                      views={item.views || 0}
                      version={item.version_name || (item.version ? `v${item.version}.0` : "v1.0")}
                      isLiked={Boolean(item.is_liked)}
                      onClick={() => navigate(`/worlds/${item.world_id}`)}
                    />
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* ========================================================================= */}
      {/* 3. MODALS (LIGHTBOX, DELETE, ADD ENTITY, ENTITY DETAIL)                   */}
      {/* ========================================================================= */}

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
                <p className="text-rose-200/80 text-xs">
                  All recorded lore, entity articles, chronicles, and community discussions for{" "}
                  <strong className="text-white font-bold">{world.name}</strong> will be permanently wiped from the multiverse.
                </p>
              </div>
            </div>

            {/* Total Views and Likes Stat Cards */}
            <div className="rounded-xl border border-white/[0.08] bg-black/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-text-muted">
                <span>Realm Legacy To Be Lost</span>
                <span className="text-2xs text-text-subtle">Cannot be recovered</span>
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
                    <div className="text-xs text-cyan-300/80 font-medium">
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
                    <div className="text-xs text-rose-300/80 font-medium">
                      Total Likes
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Type to Confirm Section */}
            <div className="space-y-2 pt-1">
              <label htmlFor="delete-confirm-input" className="block text-xs text-text-secondary">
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
                  className={`w-full rounded-xl border bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-text-subtle focus:outline-none transition-all ${isDeleteConfirmed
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

      {/* Access Sharing Modal */}
      {isCreator && world && (
        <AccessSharingModal
          isOpen={isAccessModalOpen}
          onClose={() => setIsAccessModalOpen(false)}
          worldId={world.world_id}
          worldName={world.name}
        />
      )}

      {/* Revert Version Modal */}
      {world && isCreator && !world?.has_pending_version && (
        <RevertVersionModal
          isOpen={Boolean(revertingVersion)}
          onClose={() => setRevertingVersion(null)}
          worldId={world.world_id}
          targetVersion={revertingVersion}
          onSuccess={() => {
            setSearchParams({});
            setRefreshTrigger((prev) => prev + 1);
            setRevertingVersion(null);
          }}
        />
      )}
    </div>
  );
}
