import { useEffect, useState, useMemo } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Edit3,
  Layers,
  Share2,
  Check,
  Maximize2,
  Sparkles,
  BookOpen,
  Image as ImageIcon,
  Compass,
  RefreshCw,
  GitBranch,
  Shield,
  Copy,
} from "lucide-react";

import { useToast } from "../Context";
import { Badge } from "../Components/UI/Badge";
import { Button } from "../Components/UI/Button";
import { Card } from "../Components/UI/Card";
import { Modal } from "../Components/UI/Modal";
import { MarkdownPreview } from "../Components/Markdown/MarkdownPreview";
import { EntityTypeIcon } from "../Components/World/EntityTypeIcon";
import { VersionHistoryTimeline } from "../Components/World/VersionHistoryTimeline";
import { DetailPageTabBar } from "../Components/World/DetailPageTabBar";
import { HistoricalSnapshotBanner } from "../Components/World/HistoricalSnapshotBanner";
import { VersionTabHeader } from "../Components/World/VersionTabHeader";
import { SpecsCard, SpecsRow } from "../Components/World/SpecsCard";
import {
  entityTypeLabel,
  entityTypeBadgeVariant,
  type ApiEntity,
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
  const { worldId, entityId } = useParams<{ worldId: string; entityId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const versionQuery = searchParams.get("version");
  const tabQuery = searchParams.get("tab");

  const navigate = useNavigate();
  const { showToast } = useToast();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  // Navigation Tab State
  const [activeTab, setActiveTab] = useState<"lore" | "versions">(
    tabQuery === "versions" ? "versions" : "lore"
  );

  // Data states
  const [entity, setEntity] = useState<ApiEntity | null>(null);
  const [world, setWorld] = useState<ApiWorldDetails | null>(null);
  const [siblingEntities, setSiblingEntities] = useState<ApiEntity[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Entity Version History State
  const [entityVersions, setEntityVersions] = useState<ApiEntityVersion[]>([]);
  const [totalWorldVersions, setTotalWorldVersions] = useState<number>(0);
  const [isLoadingVersions, setIsLoadingVersions] = useState(false);

  // UI Interactive States
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string>("");
  const [isCopied, setIsCopied] = useState(false);

  const requestKey = `${worldId}/${entityId}/${versionQuery ?? ""}/${refreshTrigger}`;
  const isLoading = loadedFor !== requestKey;

  // Fetch Entity, World, and Sibling Entities
  useEffect(() => {
    let ignore = false;
    if (!worldId || !entityId) return;

    const entityUrl = versionQuery
      ? `${API_URL}/worlds/${worldId}/entities/${entityId}?version=${encodeURIComponent(versionQuery)}`
      : `${API_URL}/worlds/${worldId}/entities/${entityId}`;

    const worldUrl = versionQuery
      ? `${API_URL}/worlds/${worldId}?version=${encodeURIComponent(versionQuery)}`
      : `${API_URL}/worlds/${worldId}`;

    const siblingsUrl = versionQuery
      ? `${API_URL}/worlds/${worldId}/entities?version=${encodeURIComponent(versionQuery)}&limit=6`
      : `${API_URL}/worlds/${worldId}/entities?limit=6`;

    Promise.all([
      fetch(entityUrl, { credentials: "include" }),
      fetch(worldUrl, { credentials: "include" }),
      fetch(siblingsUrl, { credentials: "include" }),
    ])
      .then(async ([entityRes, worldRes, siblingsRes]) => {
        if (ignore) return;

        const entityData = await entityRes.json().catch(() => ({}));

        if (!entityRes.ok) {
          setEntity(null);
          setErrorMessage(entityData.error || "Unable to load this codex entry");
          return;
        }

        const loadedEntity = entityData.entity as ApiEntity;
        setEntity(loadedEntity);
        setActiveImageIndex(0);
        setErrorMessage(null);

        if (worldRes.ok) {
          const worldData = await worldRes.json().catch(() => ({}));
          const loadedWorld = worldData.world as ApiWorldDetails;
          setWorld(loadedWorld);
          setCanEdit(Boolean(loadedWorld?.can_edit) && !versionQuery);
        }

        if (siblingsRes.ok) {
          const siblingsData = await siblingsRes.json().catch(() => ({}));
          const list = (siblingsData.entities as ApiEntity[]) ?? [];
          setSiblingEntities(
            list.filter((item) => String(item.entity_id) !== String(entityId))
          );
        }
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load entity details:", err);
        setEntity(null);
        setErrorMessage("Network error while connecting to codex server");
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
        const res = await fetch(
          `${API_URL}/worlds/${worldId}/entities/${entityId}/versions`,
          { credentials: "include" }
        );
        if (ignore) return;
        if (res.ok) {
          const data = await res.json();
          setEntityVersions(data.versions || []);
          setTotalWorldVersions(data.total_world_versions || 0);
        }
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

  const activeImage = useMemo(() => {
    if (!entity?.images || entity.images.length === 0) return null;
    return entity.images[activeImageIndex] || entity.images[0];
  }, [entity?.images, activeImageIndex]);

  // Share action
  const handleShare = async () => {
    const shareUrl = new URL(window.location.href);
    try {
      if (navigator.clipboard) {
        if (versionQuery) {
          shareUrl.searchParams.set("version", versionQuery);
        }
        await navigator.clipboard.writeText(shareUrl.toString());
        setIsCopied(true);
        showToast("Codex entry link copied to clipboard! ✨", "success");
        setTimeout(() => setIsCopied(false), 2500);
      } else {
        showToast(`Entry link: ${shareUrl}`, "info");
      }
    } catch {
      showToast("Could not copy link to clipboard", "error");
    }
  };

  const handleOpenLightbox = (url: string) => {
    setLightboxImageUrl(url);
    setIsLightboxOpen(true);
  };

  // Loading Skeleton State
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
          <div className="lg:col-span-9 space-y-6">
            <div className="h-12 w-full rounded-2xl bg-white/[0.05] animate-pulse" />
            <div className="h-64 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
            <div className="h-48 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
          </div>
          <div className="lg:col-span-3 space-y-6">
            <div className="h-80 w-full rounded-2xl bg-white/[0.04] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  // Not Found or Error State
  if (!entity) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-[#191e30] to-[#0c0e17] text-[#8d74ff] shadow-[0_0_50px_rgba(141,116,255,0.2)]">
          <Layers className="h-12 w-12 animate-pulse" />
        </div>
        <Badge variant="purple" size="md" className="mb-3">
          Status 404 • Void Anomaly
        </Badge>
        <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
          Codex Entry Not Found
        </h1>
        <p className="mt-3 max-w-md text-sm text-[#8c909f] leading-relaxed">
          {errorMessage ||
            "The entity you are searching for might have drifted into another astral timeline, or the entity ID is incorrect."}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button
            variant="secondary"
            onClick={() => navigate(`/worlds/${worldId}?tab=entities`)}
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

  const badgeVariant = entityTypeBadgeVariant(entity.entity_type);
  const heroBackgroundImg = activeImage?.image_url || world?.image_url || null;

  return (
    <div className="min-h-screen bg-[#090c12] text-[#ececf2] pb-8">
      {/* ========================================================================= */}
      {/* 1. HERO SHOWCASE & AMBIENT HEADER                                         */}
      {/* ========================================================================= */}
      <div className="relative w-full overflow-hidden border-b border-white/[0.08] bg-[#0c0f17]">
        {/* Background Artwork Vignette */}
        {heroBackgroundImg ? (
          <div className="absolute inset-0 overflow-hidden">
            <img
              src={heroBackgroundImg}
              alt=""
              className="h-full w-full object-cover object-center scale-105 blur-[2px] opacity-35 brightness-75 transition-all duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090c12] via-[#090c12]/80 to-[#090c12]/40" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-[#25153f]/30 via-[#101322]/20 to-[#090c12]" />
        )}

        {/* Ambient Top Glow */}
        <div className="pointer-events-none absolute top-0 left-1/4 h-96 w-96 rounded-full bg-[#8d74ff]/10 blur-[100px]" />
        <div className="pointer-events-none absolute top-10 right-1/4 h-80 w-80 rounded-full bg-[#00b4d8]/10 blur-[90px]" />

        {/* Hero Content Container */}
        <div className="relative mx-auto max-w-[1500px] px-6 pt-6 pb-10 lg:px-10">
          {/* Breadcrumb & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
            <Link
              to={`/worlds/${worldId}?tab=entities`}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-[#c7c5d4] backdrop-blur-md hover:bg-white/[0.1] hover:text-white transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to {world?.name || "Realm"} Codex</span>
            </Link>

            {/* Action Buttons: Share, Edit */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-[#c7c5d4] backdrop-blur-md hover:bg-white/[0.08] hover:text-white transition-all cursor-pointer"
                title="Share entry link"
              >
                {isCopied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                <span>{isCopied ? "Copied!" : "Share"}</span>
              </button>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => navigate(`/worlds/${worldId}/entities/${entityId}/edit`)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#8d74ff]/40 bg-[#8d74ff]/20 px-3.5 py-1.5 text-xs font-semibold text-[#d4c7ff] backdrop-blur-md hover:bg-[#8d74ff]/30 hover:text-white transition-all cursor-pointer shadow-[0_0_14px_rgba(141,116,255,0.2)]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit Entry</span>
                </button>
              )}
            </div>
          </div>

          {/* Main Title & Cover Artwork Preview Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end pt-4">
            {/* Left Column: Title & Metadata */}
            <div className="lg:col-span-8 space-y-4">
              {/* Badges Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge
                  variant={badgeVariant}
                  size="md"
                  icon={<EntityTypeIcon type={entity.entity_type} className="h-3.5 w-3.5" />}
                  className="shadow-sm backdrop-blur-md"
                >
                  {entityTypeLabel(entity.entity_type)}
                </Badge>

                {world && (
                  <Link
                    to={`/worlds/${worldId}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-[#c0bcdc] backdrop-blur-sm hover:border-[#8d74ff]/40 hover:text-white transition-colors"
                  >
                    <Compass className="h-3.5 w-3.5 text-[#54d8e4]" />
                    <span>Realm: {world.name}</span>
                  </Link>
                )}

                <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-[#c0bcdc] backdrop-blur-sm">
                  <GitBranch className="h-3 w-3 text-[#8d74ff]" />
                  <span>
                    {versionQuery
                      ? `v${versionQuery}`
                      : (entityVersions[0]?.version_name || "Active Version")}
                  </span>
                </span>
              </div>

              {/* World Name Title */}
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-tight drop-shadow-lg">
                {entity.name}
              </h1>

              {world && (
                <div className="flex items-center gap-2 font-medium">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#8d74ff] to-[#00b4d8] text-[11px] font-bold text-white shadow-sm">
                    {world.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-[#e2deef]">
                    part of <Link to={`/worlds/${worldId}`} className="text-white hover:text-[#c7abff] font-semibold transition-colors">{world.name}</Link>
                  </span>
                </div>
              )}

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
                  onClick={() => handleOpenLightbox(activeImage.image_url)}
                  className="group relative h-48 sm:h-56 w-full lg:w-80 overflow-hidden rounded-2xl border border-white/15 bg-black/60 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur-md cursor-pointer transition-all duration-300 hover:scale-[1.02] hover:border-[#8d74ff]/50"
                  title="Click to expand artwork"
                >
                  <img
                    src={activeImage.image_url}
                    alt={activeImage.alt ?? entity.name}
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
        <DetailPageTabBar
          tabs={[
            { id: "lore", label: "Lore & Codex", icon: <BookOpen className="h-4 w-4" /> },
            {
              id: "versions",
              label: entityVersions.length > 0 ? `Versions (${entityVersions.length})` : "Versions",
              icon: <GitBranch className="h-4 w-4" />,
            },
          ]}
          activeTab={activeTab}
          onChangeTab={(tabId) => {
            setActiveTab(tabId as typeof activeTab);
            setSearchParams((prev) => {
              if (tabId === "lore") prev.delete("tab");
              else prev.set("tab", tabId);
              return prev;
            });
          }}
        />
      </div>

      {/* ========================================================================= */}
      {/* 2. MAIN CONTENT BODY (OVERVIEW OR VERSION TIMELINE)                        */}
      {/* ========================================================================= */}
      <main className="mx-auto max-w-[1500px] px-6 py-8 lg:px-10">
        {/* Historical Snapshot Alert Banner */}
        {versionQuery && entity && (
          <HistoricalSnapshotBanner
            versionIdentifier={versionQuery}
            versionName={versionQuery}
            targetType="character"
            onReturnToActive={() => {
              setSearchParams({});
              showToast("Returned to active version", "info");
            }}
          />
        )}

        {activeTab === "versions" ? (
          /* ========================================================================= */
          /* TAB: ENTITY VERSION HISTORY TIMELINE                                      */
          /* ========================================================================= */
          <div className="space-y-6">
            <VersionTabHeader
              title="Character Version History"
              subtitle={`Showing only versions with edits to ${entity.name}. Version numbers (#num) reflect checkpoint sequence across the entire realm.`}
              versionCount={entityVersions.length}
              onRefresh={() => setRefreshTrigger((prev) => prev + 1)}
            />

            <VersionHistoryTimeline
              versions={entityVersions}
              totalWorldVersions={totalWorldVersions}
              activeVersion={versionQuery}
              onSelectVersion={(ver) => {
                const isLatest = entityVersions[0]?.version === ver.version;
                if (isLatest) {
                  setSearchParams({});
                } else {
                  setSearchParams({ version: String(ver.version) });
                }
                setActiveTab("lore");
                showToast(`Switched view to version ${ver.version_name}`, "info");
              }}
              targetType="character"
              isLoading={isLoadingVersions}
              emptyMessage="No recorded version checkpoints have modified this character yet."
            />
          </div>
        ) : (
          /* ========================================================================= */
          /* TAB: OVERVIEW & CODEX LORE                                                */
          /* ========================================================================= */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 9 Columns: Codex Lore & Image Gallery */}
            <div className="lg:col-span-9 space-y-6">
              {/* Codex Lore Card */}
              <Card
                title="Codex Record & Lore"
                subtitle="Detailed background narrative, chronicle, and entity lore."
                icon={<BookOpen className="h-4 w-4 text-[#8d74ff]" />}
              >
                <div className="prose prose-invert max-w-none text-[#d6d2e6]">
                  {entity.description && entity.description.trim() ? (
                    <MarkdownPreview content={entity.description} />
                  ) : (
                    <p className="text-sm italic text-[#757a8a]">
                      No codex story or backstory has been written for this entity yet.
                    </p>
                  )}
                </div>
              </Card>

              {/* Visual Gallery Card */}
              {entity.images && entity.images.length > 0 && (
                <Card
                  title="Visual Gallery"
                  subtitle="Concept art, portraits, maps, and visual illustrations."
                  icon={<ImageIcon className="h-4 w-4 text-[#00b4d8]" />}
                  action={
                    <span className="text-xs font-semibold text-[#8b8f9e]">
                      {entity.images.length} {entity.images.length === 1 ? "Artwork" : "Artworks"}
                    </span>
                  }
                >
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {entity.images.map((img, idx) => (
                      <div
                        key={idx}
                        onClick={() => {
                          setActiveImageIndex(idx);
                          handleOpenLightbox(img.image_url);
                        }}
                        className={`group relative aspect-video overflow-hidden rounded-xl border ${activeImageIndex === idx
                            ? "border-[#8d74ff] ring-2 ring-[#8d74ff]/40"
                            : "border-white/10"
                          } bg-black/50 cursor-pointer transition-all duration-200 hover:scale-[1.03] hover:border-white/30`}
                      >
                        <img
                          src={img.image_url}
                          alt={img.alt ?? `Artwork ${idx + 1}`}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 transition-opacity duration-200 group-hover:opacity-100 flex items-center justify-center">
                          <Maximize2 className="h-4 w-4 text-white" />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* Sibling Entities in Same Realm */}
              {siblingEntities.length > 0 && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#10141e]/90 p-6 backdrop-blur-xl">
                  <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-[#54d8e4]" />
                      <h3 className="text-sm font-bold text-white">Highlighted Realm Entries</h3>
                    </div>
                    <button
                      onClick={() => navigate(`/worlds/${worldId}?tab=entities`)}
                      className="text-xs font-semibold text-[#8d74ff] hover:text-[#b4a2ff] transition-colors cursor-pointer"
                    >
                      Explore all {world?.name || "Realm"} entities →
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {siblingEntities.slice(0, 4).map((sibling) => {
                      const siblingVariant = entityTypeBadgeVariant(sibling.entity_type);

                      return (
                        <div
                          key={sibling.entity_id}
                          onClick={() => navigate(`/worlds/${worldId}/entities/${sibling.entity_id}`)}
                          className="group rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 hover:border-[#8d74ff]/30 hover:bg-white/[0.04] transition-all cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <h4 className="text-sm font-bold text-white group-hover:text-[#c7abff] transition-colors truncate">
                              {sibling.name}
                            </h4>
                            <Badge variant={siblingVariant} size="sm">
                              {entityTypeLabel(sibling.entity_type)}
                            </Badge>
                          </div>
                          <p className="text-xs text-[#a5a2b5] line-clamp-2 leading-relaxed">
                            {sibling.description}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right 3 Columns: Metadata Sidebar */}
            <div className="lg:col-span-3 space-y-6 lg:sticky lg:top-24">
              <SpecsCard
                title="Entry Specifications"
                icon={<Shield className="h-5 w-5 text-[#8d74ff]" />}
                footer={
                  world && (
                    <Link
                      to={`/worlds/${worldId}`}
                      className="flex items-center gap-3 group hover:opacity-90 transition-opacity"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#8d74ff] to-[#00b4d8] text-sm font-bold text-white shadow-md">
                        {world.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="truncate text-xs font-bold text-white group-hover:text-[#c7abff] transition-colors block">
                          {world.name}
                        </span>
                        <p className="text-[11px] text-[#848796]">Host Realm</p>
                      </div>
                    </Link>
                  )
                }
              >
                <SpecsRow
                  label="Entry ID"
                  value={
                    <button
                      type="button"
                      onClick={handleShare}
                      className="inline-flex items-center gap-1 font-mono font-bold text-[#b5a0ff] hover:underline cursor-pointer"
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
                {world && (
                  <SpecsRow
                    label="Host Realm"
                    value={
                      <Link
                        to={`/worlds/${worldId}`}
                        className="font-semibold text-white hover:underline truncate max-w-[140px] block"
                      >
                        {world.name}
                      </Link>
                    }
                  />
                )}
                {world?.genre && (
                  <SpecsRow label="Genre & Theme" value={world.genre} />
                )}
                <SpecsRow
                  label="Version"
                  value={
                    <button
                      type="button"
                      onClick={() => setActiveTab("versions")}
                      className="inline-flex items-center gap-1 font-mono font-semibold text-[#8d74ff] hover:underline cursor-pointer"
                    >
                      {versionQuery
                        ? `v${versionQuery}`
                        : entityVersions[0]?.version_name || "Active"}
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
            </div>
          </div>
        )}
      </main>

      {/* Lightbox Modal */}
      {isLightboxOpen && lightboxImageUrl && (
        <Modal
          isOpen={isLightboxOpen}
          onClose={() => setIsLightboxOpen(false)}
          title={`${entity.name} — Cover Artwork`}
          maxWidth="3xl"
        >
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-white/10 bg-black max-h-[70vh] flex items-center justify-center">
              <img
                src={lightboxImageUrl}
                alt={entity.name}
                className="w-full h-auto object-contain max-h-[70vh]"
              />
            </div>
            <div className="flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsLightboxOpen(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
