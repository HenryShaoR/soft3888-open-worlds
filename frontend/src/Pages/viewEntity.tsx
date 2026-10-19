import { useContext, useEffect, useState, useMemo, useRef } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { versionMutate, VersionConflictError, type VersionContext } from "../utils/versioning";
import { apiGet } from "../utils/apiCache";
import {
  ArrowLeft,
  Edit3,
  Layers,
  Share2,
  Maximize2,
  Sparkles,
  BookOpen,
  Compass,
  RefreshCw,
  GitBranch,
  Shield,
  Copy,
  ChevronLeft,
  ChevronRight,
  ImageIcon,
  AlertTriangle,
  Trash2,
  Link2,
  ArrowRight,
} from "lucide-react";

import { useToast } from "../Context";
import { ChatbotContext } from "../Context/Chatbot";
import { relationDraftFromApi } from "../utils/aiChanges";
import { Badge } from "../Components/UI/Badge";
import { Button } from "../Components/UI/Button";
import { Modal } from "../Components/UI/Modal";
import { ActionMenu } from "../Components/UI/ActionMenu";
import { MarkdownEditor } from "../Components/Markdown/MarkdownEditor.tsx";
import { EntityKnowledgeGraph } from "../Components/World/EntityKnowledgeGraph";
import { EntityTypeIcon } from "../Components/World/EntityTypeIcon";
import { VersionHistoryTimeline } from "../Components/World/VersionHistoryTimeline";
import { DetailPageTabBar } from "../Components/World/DetailPageTabBar";
import { HistoricalSnapshotBanner } from "../Components/World/HistoricalSnapshotBanner";
import { PendingVersionBanner } from "../Components/World/PendingVersionBanner";
import { DraftPreviewBanner } from "../Components/World/DraftPreviewBanner";
import { VersionTabHeader } from "../Components/World/VersionTabHeader";
import { SpecsCard, SpecsRow } from "../Components/World/SpecsCard";
import { WorldCard } from "../Components/World/WorldCard";
import {
  entityTypeLabel,
  fetchWorldEntities,
  entityTypeBadgeVariant,
  type ApiEntity,
  type ApiEntityRelation,
} from "../Components/World/entityConstants";
import type { ApiWorldDetails } from "./viewWorld";

export interface ApiEntityVersion {
  version: number;
  version_number?: number;
  version_name: string;
  notes?: string | null;
  edited_at: string;
  edited_by?: number | null;
  edited_by_username?: string | null;
  snapshot_name?: string | null;
  snapshot_description?: string | null;
  snapshot_tags?: string[] | null;
  snapshot_entity_type?: string | null;
  is_active?: boolean;
}

export default function ViewEntityPage() {
  const { worldId, entityId } = useParams();
  const { pathname, search, hash } = useLocation();

  // Keep bookmarked Wiki links working without a separate Wiki page.
  if (/\/wiki\/?$/.test(pathname)) {
    const params = new URLSearchParams(search);
    if (!params.has("tab")) params.set("tab", "graph");
    return <Navigate replace to={`/worlds/${worldId}/entities/${entityId}?${params}${hash}`} />;
  }

  return <EntityDetails />;
}

function EntityDetails() {
  const { worldId, entityId } = useParams<{ worldId: string; entityId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const versionQuery = searchParams.get("version");
  const tabQuery = searchParams.get("tab");

  const navigate = useNavigate();
  const { showToast } = useToast();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  // Navigation Tab State
  type EntityTab = "lore" | "relations" | "versions";
  const activeTab: EntityTab =
    tabQuery === "versions" ? "versions" : tabQuery === "relations" ? "relations" : "lore";
  const articleRef = useRef<HTMLDivElement>(null);
  const selectTab = (tab: EntityTab) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (tab === "lore") next.delete("tab");
      else next.set("tab", tab);
      return next;
    });
    if (tab === "lore") {
      requestAnimationFrame(() => {
        document.getElementById("wiki-description")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  // Data states
  const [entityContext, setEntityContext] = useState<VersionContext | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [entity, setEntity] = useState<ApiEntity | null>(null);
  const [world, setWorld] = useState<ApiWorldDetails | null>(null);
  const configureChatbot = useContext(ChatbotContext);
  const [canEdit, setCanEdit] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    const refreshChangedWorld = (event: Event) => {
      const changedWorldId = (event as CustomEvent<{ worldId?: string }>).detail?.worldId;
      if (changedWorldId === worldId) setRefreshTrigger((current) => current + 1);
    };
    window.addEventListener("openworld:world-content-changed", refreshChangedWorld);
    return () => window.removeEventListener("openworld:world-content-changed", refreshChangedWorld);
  }, [worldId]);

  // Host Realm Like / Favorite State
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);

  // Entity Version History State
  const [entityVersions, setEntityVersions] = useState<ApiEntityVersion[]>([]);
  const [totalWorldVersions, setTotalWorldVersions] = useState<number>(0);
  const [isLoadingVersions, setIsLoadingVersions] = useState(false);

  // Relations touching this entity in the currently displayed world version.
  const [relations, setRelations] = useState<ApiEntityRelation[]>([]);
  const [isLoadingRelations, setIsLoadingRelations] = useState(false);
  const [relationsError, setRelationsError] = useState<string | null>(null);
  const [relationEntities, setRelationEntities] = useState<ApiEntity[]>([]);
  const [choicesFor, setChoicesFor] = useState<string | null>(null);
  const [relationsFor, setRelationsFor] = useState<string | null>(null);

  // UI Interactive States
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [modalImageIndex, setModalImageIndex] = useState(0);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Entity creator display name (author of the entity)
  const entityCreatorDisplayName = useMemo(() => {
    if (entity?.creator_username) return entity.creator_username;
    if (entity?.creator_id) return `Creator #${entity.creator_id}`;
    if (entityVersions[0]?.edited_by_username) return entityVersions[0].edited_by_username;
    if (world?.creator_username) return world.creator_username;
    return "Creator";
  }, [entity?.creator_username, entity?.creator_id, entityVersions, world?.creator_username]);

  // World creator display name (architect of the host realm)
  const worldCreatorDisplayName = useMemo(() => {
    if (!world) return "Creator";
    if (world.creator_username) return world.creator_username;
    if (world.creator_id) return `Creator #${world.creator_id}`;
    return "Creator";
  }, [world]);

  const parsedWorldTags = useMemo(() => {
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

  const badgeVariant = useMemo(() => {
    return entityTypeBadgeVariant(entity?.entity_type || "");
  }, [entity?.entity_type]);

  const activeImage = entity?.images?.[activeImageIndex] ?? entity?.images?.[0];
  const heroBackgroundImg = activeImage?.image_url || world?.image_url || null;

  const requestKey = `${worldId}/${entityId}/${versionQuery ?? ""}/${refreshTrigger}`;
  const isLoading = loadedFor !== requestKey;
  useEffect(() => {
    if (!world || !entity || isLoading || String(world.world_id) !== worldId) return;
    configureChatbot({
      versionContext: entityContext,
      context: {
        world: {
          id: String(world.world_id), title: world.name, genre: world.genre,
          tags: world.tags ?? [], description: world.description ?? ""
        },
        entity: {
          id: String(entity.entity_id), name: entity.name, entity_type: entity.entity_type,
          tags: entity.tags ?? [], description: entity.description ?? ""
        },
        ...(choicesFor === requestKey && relationsFor === requestKey && !relationsError ? {
          relation: {
            world_id: String(world.world_id), entity_id: String(entity.entity_id),
            entities: relationEntities.filter((item) => item.entity_id !== entity.entity_id)
              .map((item) => ({ id: item.entity_id, name: item.name, entity_type: item.entity_type })),
            relations: relations.map((item) => relationDraftFromApi(item, String(entity.entity_id))),
          }
        } : {}),
      }
    });
    return () => configureChatbot(null);
  }, [configureChatbot, world, worldId, entity, entityContext, isLoading, choicesFor, relationsFor, requestKey, relationsError, relationEntities, relations]);

  useEffect(() => {
    if (!worldId) return;
    const controller = new AbortController();
    const draftVersion = versionQuery ?? undefined;
    fetchWorldEntities(API_URL, worldId, AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]), draftVersion)
      .then((entities) => {
        if (controller.signal.aborted) return;
        setRelationEntities(entities);
        setChoicesFor(requestKey);
      })
      .catch(() => { /* Document chat remains available if relationship choices cannot load. */ });
    return () => controller.abort();
  }, [API_URL, worldId, versionQuery, requestKey]);
  const encodedVersion = versionQuery ? encodeURIComponent(versionQuery) : null;
  const worldVersionPath = encodedVersion
    ? `/worlds/${worldId}?version=${encodedVersion}`
    : `/worlds/${worldId}`;
  const worldEntitiesPath = encodedVersion
    ? `/worlds/${worldId}?tab=entities&version=${encodedVersion}`
    : `/worlds/${worldId}?tab=entities`;

  // Open graph links only after the entity and its content have mounted.
  useEffect(() => {
    if (isLoading || tabQuery !== "graph") return;
    document.getElementById("wiki-knowledge-graph")?.scrollIntoView({ block: "start" });
  }, [tabQuery, isLoading, requestKey]);

  // Fetch Entity and World
  useEffect(() => {
    let ignore = false;
    if (!worldId || !entityId) return;

    const entityUrl = versionQuery
      ? `${API_URL}/worlds/${worldId}/entities/${entityId}?version=${encodeURIComponent(versionQuery)}`
      : `${API_URL}/worlds/${worldId}/entities/${entityId}`;

    const worldUrl = versionQuery
      ? `${API_URL}/worlds/${worldId}?version=${encodeURIComponent(versionQuery)}`
      : `${API_URL}/worlds/${worldId}`;

    Promise.all([
      apiGet<{ entity: ApiEntity; can_delete?: boolean; version_context?: VersionContext }>(entityUrl),
      apiGet<{ world: ApiWorldDetails }>(worldUrl, { cache: "no-store" }).catch(() => null),
    ])
      .then(([entityData, worldData]) => {
        if (ignore) return;

        const loadedEntity = entityData.entity;
        setEntity(loadedEntity);
        setEntityContext(entityData.version_context ?? null);
        setDeleteError(null);
        const isHistorical = Boolean(versionQuery) && versionQuery !== "pending" && entityData.version_context?.is_approved !== false;
        setCanDelete(Boolean(entityData.can_delete) && !isHistorical);
        setActiveImageIndex(0);
        setErrorMessage(null);

        if (worldData) {
          const loadedWorld = worldData.world;
          setWorld(loadedWorld);
          setIsLiked(Boolean(loadedWorld?.is_liked));
          setLikeCount(Number(loadedWorld?.likes || 0));
          setCanEdit(Boolean(loadedWorld?.can_edit || (entityData as { can_edit?: boolean }).can_edit) && !isHistorical);
        }
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load entity details:", err);
        setEntity(null);
        setCanDelete(false);
        setErrorMessage(
          (err as { status?: number }).status
            ? "Unable to load this codex entry"
            : "Network error while connecting to codex server",
        );
      })
      .finally(() => {
        if (!ignore) setLoadedFor(requestKey);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId, entityId, versionQuery, requestKey, refreshTrigger]);

  // Fetch Entity Version History (only versions with modification to this character)
  useEffect(() => {
    let ignore = false;
    if (!worldId || !entityId) return;

    async function loadEntityVersions() {
      setIsLoadingVersions(true);
      try {
        const data = await apiGet<{ versions?: ApiEntityVersion[]; total_world_versions?: number }>(
          `${API_URL}/worlds/${worldId}/entities/${entityId}/versions`,
        );
        if (ignore) return;
        setEntityVersions(data.versions || []);
        setTotalWorldVersions(data.total_world_versions || 0);
      } catch (err) {
        if (ignore) return;
        console.error("Fetch entity versions error:", err);
      } finally {
        if (!ignore) setIsLoadingVersions(false);
      }
    }

    loadEntityVersions();

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId, entityId, refreshTrigger]);

  // Fetch active Relations for the same version as the Entity snapshot.
  useEffect(() => {
    let ignore = false;
    if (!worldId || !entityId) return;

    const relationsUrl = versionQuery
      ? `${API_URL}/worlds/${worldId}/entities/${entityId}/relations?version=${encodeURIComponent(versionQuery)}`
      : `${API_URL}/worlds/${worldId}/entities/${entityId}/relations`;

    async function loadRelations() {
      setIsLoadingRelations(true);
      setRelationsError(null);

      try {
        const data = await apiGet<{ relations?: ApiEntityRelation[] }>(relationsUrl);
        if (ignore) return;

        setRelations(data.relations || []);
        setRelationsFor(requestKey);
      } catch (error) {
        if (ignore) return;
        console.error("Fetch entity relations error:", error);
        setRelations([]);
        setRelationsError("Network error while loading relations");
      } finally {
        if (!ignore) setIsLoadingRelations(false);
      }
    }

    loadRelations();

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId, entityId, versionQuery, refreshTrigger, requestKey]);

  // Share action
  const handleShare = async () => {
    const shareUrl = new URL(window.location.href);
    try {
      if (navigator.clipboard) {
        if (versionQuery) {
          shareUrl.searchParams.set("version", versionQuery);
        }
        await navigator.clipboard.writeText(shareUrl.toString());
        showToast("Codex entry link copied to clipboard! ✨", "success");
      } else {
        showToast(`Entry link: ${shareUrl}`, "info");
      }
    } catch {
      showToast("Could not copy link to clipboard", "error");
    }
  };

  const handleOpenLightbox = (index = 0) => {
    setModalImageIndex(index);
    setIsLightboxOpen(true);
  };

  const mustPreviewDraftForDelete = Boolean(world?.has_pending_version && entityContext?.is_approved);

  const handleDeleteEntity = async () => {
    if (!worldId || !entityId || isDeleting || isLoading || deleteError || mustPreviewDraftForDelete || !entityContext) return;

    setIsDeleting(true);
    try {
      const response = await versionMutate(
        `${API_URL}/worlds/${worldId}/entities/${entityId}`,
        entityContext,
        {
          method: "DELETE",
          credentials: "include",
        }
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        showToast(data.error || "Unable to delete this codex entry", "error");
        return;
      }

      setIsDeleteModalOpen(false);
      showToast(
        data.version_context?.is_approved === false
          ? "Entry removed from the pending draft. The release is unchanged until approval."
          : "Entry removed from the current release. Previous versions are preserved.",
        "success"
      );
      navigate(`/worlds/${worldId}?tab=entities${data.version_context?.is_approved === false ? "&version=pending" : ""}`);
    } catch (err) {
      console.error("Failed to delete entity:", err);
      if (err instanceof VersionConflictError) setDeleteError(err.message);
      showToast(err instanceof Error ? err.message : "Could not delete this entry.", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  // Keyboard navigation for image modal
  useEffect(() => {
    if (!isLightboxOpen || !entity?.images || entity.images.length <= 1) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        setModalImageIndex((prev) =>
          prev === 0 ? (entity.images?.length || 1) - 1 : prev - 1
        );
      } else if (e.key === "ArrowRight") {
        setModalImageIndex((prev) =>
          prev === (entity.images?.length || 1) - 1 ? 0 : prev + 1
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isLightboxOpen, entity?.images]);

  // Loading Skeleton State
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
          <div className="lg:col-span-9 space-y-6">
            <div className="h-12 w-full rounded-2xl bg-white/[0.05] animate-pulse" />
            <div className="h-64 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
            <div className="h-48 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
          </div>
          <div className="lg:col-span-3 space-y-6">
            <div className="h-80 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
            <div className="space-y-2 pt-2">
              <div className="h-4 w-24 rounded bg-white/10 animate-pulse" />
              <div className="h-64 sm:h-72 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Not Found or Error State
  if (!entity) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-dark-800 to-surface-card text-brand-primary shadow-brand-glow">
          <Layers className="h-12 w-12 animate-pulse" />
        </div>
        <Badge variant="purple" size="md" className="mb-3">
          Status 404 • Void Anomaly
        </Badge>
        <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
          Codex Entry Not Found
        </h1>
        <p className="mt-3 max-w-md text-sm text-text-muted leading-relaxed">
          {errorMessage ||
            "The entity you are searching for might have drifted into another astral timeline, or the entity ID is incorrect."}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button
            variant="secondary"
            onClick={() => navigate(worldEntitiesPath)}
            leftIcon={<ArrowLeft className="h-4 w-4" />}
          >
            Back to Realm Codex
          </Button>
          <Button
            variant="outline"
            onClick={() => setRefreshTrigger((c) => c + 1)}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-base text-text-primary pb-8">
      {/* ========================================================================= */}
      {/* 1. HERO SHOWCASE & AMBIENT HEADER                                         */}
      {/* ========================================================================= */}
      <div className="relative w-full overflow-hidden border-b border-white/[0.08] bg-surface-base">
        {/* Background Artwork Vignette */}
        {heroBackgroundImg ? (
          <div className="absolute inset-0 overflow-hidden">
            <img
              src={heroBackgroundImg}
              alt=""
              className="h-full w-full object-cover object-center scale-105 blur-xs opacity-35 brightness-75 transition-all duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-surface-base via-surface-base/80 to-surface-base/40" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-dark-800/30 via-dark-900/20 to-surface-base" />
        )}

        {/* Ambient Top Glow */}
        <div className="pointer-events-none absolute top-0 left-1/4 h-96 w-96 rounded-full bg-brand-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute top-10 right-1/4 h-80 w-80 rounded-full bg-brand-cyan/10 blur-3xl" />

        {/* Hero Content Container */}
        <div className="relative mx-auto max-w-7xl 2xl:max-w-screen-2xl px-6 pt-6 pb-10 lg:px-10">
          {/* Breadcrumb & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
            <Link
              to={worldEntitiesPath}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-text-secondary backdrop-blur-md hover:bg-white/[0.1] hover:text-white transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to {world?.name || "Realm"} Codex</span>
            </Link>

            {/* Action Bar: Edit Entry button, Action Menu */}
            <div className="flex items-center gap-2">
              {canEdit && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const isDraft = versionQuery === "pending";
                    navigate(`/worlds/${worldId}/entities/${entityId}/edit${isDraft ? "?version=pending" : ""}`);
                  }}
                  leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-text-secondary backdrop-blur-md hover:bg-white/[0.1] hover:text-white transition-all cursor-pointer"
                >
                  Edit Entry
                </Button>
              )}
              <ActionMenu
                items={[
                  {
                    label: "Share",
                    icon: <Share2 className="h-4 w-4" />,
                    onClick: handleShare,
                  },
                  ...(canEdit
                    ? [
                      {
                        label: "Edit Entry",
                        icon: <Edit3 className="h-4 w-4" />,
                        onClick: () => {
                          const isDraft = versionQuery === "pending";
                          navigate(`/worlds/${worldId}/entities/${entityId}/edit${isDraft ? "?version=pending" : ""}`);
                        },
                      },
                    ]
                    : []),
                  ...(canDelete
                    ? [
                      {
                        label: "Delete Entry",
                        icon: <Trash2 className="h-4 w-4" />,
                        onClick: () => setIsDeleteModalOpen(true),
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
                {entity.name}
              </h1>

              {/* Creator & Host Realm Info */}

              <Link
                to={`/users/${entity.creator_id}`}
                className="group/creator inline-flex w-fit items-center gap-2 rounded-full px-1 py-0.5 font-medium transition hover:bg-white/[0.06]"
                title={`View ${entityCreatorDisplayName}'s profile`}
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand-primary to-brand-cyan text-xs font-bold text-white shadow-sm transition group-hover/creator:scale-110">
                  {entityCreatorDisplayName.charAt(0).toUpperCase()}
                </div>
                <span className="text-text-secondary group-hover/creator:text-white group-hover/creator:underline">
                  by {entityCreatorDisplayName}
                </span>
              </Link>

              {/* Tags Pills */}
              {entity.tags && entity.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {entity.tags.map((tag, idx) => (
                    <Badge key={idx} variant="purple" size="sm">
                      #{tag}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: High-Res Cover Thumbnail Card */}
            {activeImage && (
              <div className="lg:col-span-4 flex justify-end">
                <div
                  onClick={() => handleOpenLightbox(activeImageIndex)}
                  className="group relative h-48 sm:h-56 w-full lg:w-80 overflow-hidden rounded-2xl border border-white/15 bg-black/60 shadow-2xl backdrop-blur-md cursor-pointer transition-all duration-300 hover:scale-105 hover:border-brand-primary/50"
                  title="Click to view all artworks"
                >
                  <img
                    src={activeImage.image_url}
                    alt={activeImage.alt ?? entity.name}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {entity.images && entity.images.length > 1 && (
                    <div className="absolute top-3 right-3 flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-xs font-semibold text-white backdrop-blur-md border border-white/10 shadow-md">
                      <ImageIcon className="h-3 w-3 text-brand-cyan" />
                      <span>{entity.images.length} photos</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3.5">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Maximize2 className="h-3.5 w-3.5" />
                      View Gallery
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
        <DetailPageTabBar<EntityTab>
          tabs={[
            { id: "lore", label: "Lore & Codex", icon: <BookOpen className="h-4 w-4" /> },
            {
              id: "relations",
              label: `Relations (${relations.length})`,
              icon: <Link2 className="h-4 w-4" />,
            },
            {
              id: "versions",
              label: entityVersions.length > 0 ? `Versions (${entityVersions.length})` : "Versions",
              icon: <GitBranch className="h-4 w-4" />,
            },
          ]}
          activeTab={activeTab}
          onChangeTab={selectTab}
        />
      </div>

      {/* ========================================================================= */}
      {/* 2. MAIN CONTENT BODY (OVERVIEW OR VERSION TIMELINE)                        */}
      {/* ========================================================================= */}
      <main className="mx-auto max-w-7xl 2xl:max-w-screen-2xl px-6 py-8 lg:px-10">
        {/* Historical Snapshot Alert Banner */}
        {versionQuery && versionQuery !== "pending" && entity && (
          <HistoricalSnapshotBanner
            versionIdentifier={versionQuery}
            versionName={world?.version_name || versionQuery}
            targetType="character"
          />
        )}

        {/* Banners: In preview mode, show the purple DraftPreviewBanner. When not previewing and there is a pending draft, show the yellow PendingVersionBanner */}
        {versionQuery === "pending" ? (
          <DraftPreviewBanner
            onExitPreview={() => setSearchParams({})}
          />
        ) : (
          canEdit && world && Boolean(world.has_pending_version) && (
            <PendingVersionBanner
              worldId={world.world_id}
              onTogglePreview={() => setSearchParams({ version: "pending" })}
              onViewDiff={() => navigate(`/worlds/${world.world_id}/diff`)}
            />
          )
        )}

        {/* ======================================================================= */}
        {/* TAB 1: CODEX LORE & KNOWLEDGE GRAPH                                     */}
        {/* ======================================================================= */}
        {activeTab === "lore" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="min-w-0 lg:col-span-8 xl:col-span-9 space-y-10">
              {/* Section 1: Codex Description */}
              <section id="wiki-description" aria-label="Codex Lore" className="scroll-mt-24 space-y-4">
                <div ref={articleRef} className="prose prose-invert max-w-none text-text-secondary [&_h1]:scroll-mt-24 [&_h2]:scroll-mt-24 [&_h3]:scroll-mt-24">
                  {entity.description && entity.description.trim() ? (
                    <MarkdownEditor value={entity.description} readOnly />
                  ) : (
                    <p className="text-sm italic text-text-subtle">
                      No codex story or backstory has been written for this entity yet.
                    </p>
                  )}
                </div>
              </section>

              {/* Section 2: Knowledge Graph */}
              <section id="wiki-knowledge-graph" aria-label="Knowledge Graph" className="scroll-mt-24 space-y-4 border-t border-white/[0.08] pt-8">
                <EntityKnowledgeGraph
                  key={requestKey}
                  worldId={worldId!}
                  entity={entity}
                  relations={relations}
                  versionQuery={versionQuery}
                  currentVersionLabel={world?.version_name || (versionQuery ? `v${versionQuery}` : "Current")}
                  isLoadingRelations={isLoadingRelations}
                  relationsError={relationsError}
                />
              </section>
            </div>

            {/* Entry metadata and host realm */}
            <div className="min-w-0 lg:col-span-4 xl:col-span-3 space-y-6 lg:sticky lg:top-24">
              <SpecsCard
                title="Entry Specifications"
                icon={<Shield className="h-5 w-5 text-brand-primary" />}
                footer={
                  <Link
                    to={`/users/${entity.creator_id}`}
                    className="group/creator flex items-center gap-3 rounded-xl p-1 -m-1 transition hover:bg-white/[0.05]"
                    title={`View ${entityCreatorDisplayName}'s profile`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-primary to-brand-cyan text-sm font-bold text-white shadow-md transition group-hover/creator:scale-105">
                      {entityCreatorDisplayName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-white group-hover/creator:underline">{entityCreatorDisplayName}</span>
                      </div>
                      <p className="text-xs text-text-muted">Entity Creator</p>
                    </div>
                  </Link>
                }
              >
                <SpecsRow
                  label="Entry ID"
                  value={
                    <button
                      type="button"
                      onClick={handleShare}
                      className="inline-flex items-center gap-1 font-mono font-bold text-brand-300 hover:underline cursor-pointer"
                    >
                      <span>#{entity.entity_id}</span>
                      <Copy className="h-3 w-3 opacity-60" />
                    </button>
                  }
                />
                <SpecsRow
                  label="Classification"
                  value={
                    <Badge
                      variant={badgeVariant}
                      size="sm"
                      icon={<EntityTypeIcon type={entity.entity_type} className="h-3 w-3" />}
                    >
                      {entityTypeLabel(entity.entity_type)}
                    </Badge>
                  }
                />
                <SpecsRow
                  label="Version"
                  value={
                    <button
                      type="button"
                      onClick={() => selectTab("versions")}
                      className="inline-flex items-center gap-1 font-mono font-semibold text-brand-primary hover:underline cursor-pointer"
                    >
                      {world?.version_name ||
                        (versionQuery ? `v${versionQuery}` : "Active")}
                    </button>
                  }
                />
                <SpecsRow
                  label="Relations"
                  value={
                    <button
                      type="button"
                      onClick={() => selectTab("relations")}
                      className="font-semibold text-white hover:underline cursor-pointer"
                    >
                      {relations.length} Connections
                    </button>
                  }
                />
                <SpecsRow
                  label="Artworks"
                  value={<span>{entity.images?.length || 0} Images</span>}
                />
                {entity.created_at && (
                  <SpecsRow
                    label="Created at"
                    value={new Date(entity.created_at).toLocaleDateString()}
                  />
                )}
                <SpecsRow
                  label="Last Update"
                  value={new Date(entity.updated_at || entity.created_at || "").toLocaleDateString()}
                />
              </SpecsCard>

              {/* Host Realm World Card */}
              {world && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                      <Compass className="h-3.5 w-3.5 text-brand-cyan" />
                      <span>Host Realm</span>
                    </span>
                  </div>
                  <WorldCard
                    id={worldId}
                    name={world.name}
                    category={world.genre || "Fantasy"}
                    tags={parsedWorldTags}
                    description={world.description || ""}
                    imageUrl={world.image_url || undefined}
                    isPrivate={Boolean(world.is_private)}
                    creatorName={worldCreatorDisplayName}
                    likes={likeCount}
                    views={world.views || 0}
                    version={world.version_name || "v1.0"}
                    isLiked={isLiked}
                    onLikeChange={(liked, count) => {
                      setIsLiked(liked);
                      setLikeCount(count);
                      setWorld((prev) => (prev ? { ...prev, is_liked: liked, likes: count } : prev));
                    }}
                    onClick={() => navigate(worldVersionPath)}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================================================================= */}
        {/* TAB 2: RELATIONS                                                        */}
        {/* ======================================================================= */}
        {activeTab === "relations" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/[0.08] pb-5">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-text-primary flex items-center gap-2.5">
                  <Link2 className="h-5 w-5 text-brand-cyan" />
                  <span>Relations</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-text-muted">
                    {relations.length}
                  </span>
                </h2>
                <p className="mt-1 text-xs text-text-muted">
                  {versionQuery
                    ? `Connections recorded for ${entity.name} in world version ${versionQuery}.`
                    : `Active connections between ${entity.name} and other entities in this realm.`}
                </p>
              </div>
            </div>

            {isLoadingRelations ? (
              <div className="space-y-3" aria-label="Loading relations">
                {[0, 1, 2].map((item) => (
                  <div
                    key={item}
                    className="h-20 animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.03]"
                  />
                ))}
              </div>
            ) : relationsError ? (
              <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200">
                {relationsError}
              </div>
            ) : relations.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-16 text-center">
                <Link2 className="mb-3 h-8 w-8 text-text-subtle" />
                <p className="text-base font-semibold text-text-secondary">
                  No active relations in this version
                </p>
                <p className="mt-1 text-xs text-text-subtle">
                  Relations can be added while creating or editing this entity.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {relations.map((relation) => {
                  const currentEntityId = Number(entityId);
                  const currentIsSource = relation.entity_1 === currentEntityId;
                  const otherEntityId = currentIsSource
                    ? relation.entity_2
                    : relation.entity_1;
                  const otherEntityName = currentIsSource
                    ? relation.entity_2_name
                    : relation.entity_1_name;
                  const otherEntityType = currentIsSource
                    ? relation.entity_2_type
                    : relation.entity_1_type;
                  const relationColor = `#${Math.max(0, Math.min(0xffffff, relation.color))
                    .toString(16)
                    .padStart(6, "0")}`;
                  const isDirected = Boolean(relation.directed);
                  const isOutgoing = isDirected && currentIsSource;
                  const isIncoming = isDirected && !currentIsSource;
                  const otherEntityUrl = versionQuery
                    ? `/worlds/${worldId}/entities/${otherEntityId}?version=${encodeURIComponent(versionQuery)}`
                    : `/worlds/${worldId}/entities/${otherEntityId}`;

                  return (
                    <div
                      key={relation.relation_id}
                      className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 transition-all hover:border-white/[0.14] hover:bg-white/[0.035]"
                    >
                      <div className="grid grid-cols-1 items-center gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(76px,130px)_minmax(0,1fr)]">
                        {/* Left: Current Entity (Reduced visual emphasis, muted gray) */}
                        <div className="min-w-0 rounded-xl border border-white/[0.05] bg-white/[0.015] px-3 py-2.5">
                          <span
                            className="mt-0.5 block truncate text-xs sm:text-sm font-medium text-text-muted"
                            title={entity.name}
                          >
                            {entity.name}
                          </span>
                          <span className="block truncate text-xs text-text-subtle">
                            {entityTypeLabel(entity.entity_type)}
                          </span>
                        </div>

                        {/* Center: Directional Connection & Relation Type */}
                        <div className="flex flex-col items-center gap-1 py-0.5 min-w-20">
                          {/* Relation Type Badge */}
                          <span
                            className="max-w-full truncate rounded-full border px-2.5 py-0.5 text-xs font-bold shadow-sm text-center"
                            style={{
                              backgroundColor: `${relationColor}18`,
                              borderColor: `${relationColor}55`,
                              color: "var(--color-text-primary)",
                            }}
                            title={relation.relation_type}
                          >
                            {relation.relation_type}
                          </span>

                          {/* Directional SVG Connector Line with Arrowheads */}
                          <div
                            className="relative h-5 w-full text-brand-300"
                            style={{ color: relationColor }}
                            aria-hidden="true"
                          >
                            <span className="absolute left-1.5 right-1.5 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-current opacity-80" />

                            {/* Left Arrowhead (if mutual or incoming towards current entity) */}
                            {(!isDirected || isIncoming) && (
                              <span
                                className="absolute left-0 top-1/2 h-0 w-0 -translate-y-1/2"
                                style={{
                                  borderTop: "5px solid transparent",
                                  borderBottom: "5px solid transparent",
                                  borderRight: `10px solid ${relationColor}`,
                                }}
                              />
                            )}

                            {/* Right Arrowhead (if mutual or outgoing towards related entity) */}
                            {(!isDirected || isOutgoing) && (
                              <span
                                className="absolute right-0 top-1/2 h-0 w-0 -translate-y-1/2"
                                style={{
                                  borderTop: "5px solid transparent",
                                  borderBottom: "5px solid transparent",
                                  borderLeft: `10px solid ${relationColor}`,
                                }}
                              />
                            )}
                          </div>
                        </div>

                        {/* Right: Related Entity (Prominent white, interactive link) */}
                        <Link
                          to={otherEntityUrl}
                          className="group block min-w-0 rounded-xl border border-white/[0.1] bg-surface-card/90 p-3 shadow-sm transition-all hover:border-brand-primary/60 hover:bg-surface-card hover:shadow-brand-glow"
                        >
                          <div className="mt-0.5 flex items-center justify-between gap-1.5">
                            <span
                              className="truncate text-xs sm:text-sm font-bold text-white transition-colors group-hover:text-brand-300"
                              title={otherEntityName || `Entity #${otherEntityId}`}
                            >
                              {otherEntityName || `Entity #${otherEntityId}`}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-brand-primary transition-transform group-hover:translate-x-1" />
                          </div>
                          <span className="block truncate text-xs text-text-subtle">
                            {entityTypeLabel(otherEntityType || "")}
                          </span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ======================================================================= */}
        {/* TAB 3: ENTITY VERSION HISTORY TIMELINE                                  */}
        {/* ======================================================================= */}
        {activeTab === "versions" && (
          <div className="space-y-6">
            <VersionTabHeader
              title="Character Version History"
              subtitle={`Showing only versions with edits to ${entity.name}.`}
            />

            <VersionHistoryTimeline
              versions={entityVersions}
              totalWorldVersions={totalWorldVersions}
              activeVersion={versionQuery}
              onSelectVersion={(ver) => {
                setSearchParams({ version: String(ver.version) });
                showToast(`Switched view to ${ver.is_approved === false ? "pending draft" : `version ${ver.version_name}`}`, "info");
              }}
              targetType="character"
              isLoading={isLoadingVersions}
              emptyMessage="No recorded version checkpoints have modified this character yet."
            />
          </div>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          if (!isDeleting) setIsDeleteModalOpen(false);
        }}
        title="Delete entry"
        description="Remove this entry from the current version?"
        maxWidth="md"
        showCloseButton={!isDeleting}
      >
        {(deleteError || mustPreviewDraftForDelete) && <p role="alert" className="mb-4 text-amber-200">{deleteError || "A pending draft exists. Preview its entry before deleting it."} <a className="underline" href={`/worlds/${worldId}/entities/${entityId}${world?.has_pending_version ? "?version=pending" : ""}`}>Open the latest entry before deleting</a></p>}

        <div className="space-y-5">
          <div className="flex gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <p className="text-sm leading-relaxed text-text-secondary">
              <span className="font-semibold text-white">{entity.name}</span> will no
              longer appear in the current version. Saved previous versions will remain
              unchanged.
            </p>
          </div>
          <div className="flex justify-end gap-3">
            <Button
              variant="secondary"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleDeleteEntity}
              disabled={!entityContext || Boolean(deleteError) || mustPreviewDraftForDelete}
              isLoading={isDeleting}
              leftIcon={<Trash2 className="h-4 w-4" />}
            >
              Delete Entry
            </Button>
          </div>
        </div>
      </Modal>

      {/* Visual Gallery Lightbox Modal */}
      {isLightboxOpen && entity.images && entity.images.length > 0 && (
        <Modal
          isOpen={isLightboxOpen}
          onClose={() => setIsLightboxOpen(false)}
          title={
            <div className="flex items-center gap-2.5">
              <span>{entity.name} — Visual Gallery</span>
              {entity.images.length > 1 && (
                <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs font-normal text-text-muted">
                  {modalImageIndex + 1} of {entity.images.length}
                </span>
              )}
            </div>
          }
          maxWidth="4xl"
        >
          <div className="space-y-4">
            {/* Main Stage Image Display with Prev / Next Navigation Arrows */}
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/90 max-h-[65vh] flex items-center justify-center group min-h-64">
              <img
                src={entity.images[modalImageIndex]?.image_url}
                alt={entity.images[modalImageIndex]?.alt || entity.name}
                className="w-full h-auto object-contain max-h-[65vh] select-none"
              />

              {/* Prev / Next Arrows if multiple images */}
              {entity.images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setModalImageIndex((prev) =>
                        prev === 0 ? entity.images.length - 1 : prev - 1
                      );
                    }}
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-xl bg-black/70 border border-white/20 text-white backdrop-blur-md hover:bg-white/25 transition-all cursor-pointer shadow-lg"
                    title="Previous image (Left Arrow)"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setModalImageIndex((prev) =>
                        prev === entity.images.length - 1 ? 0 : prev + 1
                      );
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-xl bg-black/70 border border-white/20 text-white backdrop-blur-md hover:bg-white/25 transition-all cursor-pointer shadow-lg"
                    title="Next image (Right Arrow)"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              {/* Primary badge overlay on main stage if index 0 */}
              {modalImageIndex === 0 && (
                <div className="absolute top-3 left-3 rounded-lg bg-brand-primary/90 backdrop-blur-md px-2.5 py-1 text-xs font-bold text-white shadow-md">
                  Primary Cover
                </div>
              )}
            </div>

            {/* Caption / Alt info if present */}
            {(entity.images[modalImageIndex]?.caption || entity.images[modalImageIndex]?.alt) && (
              <p className="text-xs text-text-muted text-center italic">
                {entity.images[modalImageIndex]?.caption || entity.images[modalImageIndex]?.alt}
              </p>
            )}

            {/* Thumbnails Strip (if more than 1 image) */}
            {entity.images.length > 1 && (
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Attached Artworks ({entity.images.length})
                </span>
                <div className="flex flex-wrap gap-2.5 overflow-x-auto pb-1">
                  {entity.images.map((img, idx) => {
                    const isCurrent = modalImageIndex === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setModalImageIndex(idx)}
                        className={`group relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border transition-all cursor-pointer ${isCurrent
                          ? "border-brand-primary ring-2 ring-brand-primary/50 scale-105 shadow-brand-glow"
                          : "border-white/10 opacity-60 hover:opacity-100 hover:border-white/30"
                          }`}
                      >
                        <img
                          src={img.image_url}
                          alt={img.alt || `Artwork ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        {idx === 0 && (
                          <div className="absolute top-1 left-1 rounded bg-brand-primary px-1.5 py-0.5 text-2xs font-bold text-white">
                            Cover
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Close Button */}
            <div className="flex justify-end pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsLightboxOpen(false)}
              >
                Close Gallery
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
