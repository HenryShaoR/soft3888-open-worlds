import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  Edit3,
  ExternalLink,
  GitBranch,
  List,
  Maximize2,
  Network,
  Share2,
  Shield,
  Sparkles,
  UserRound,
} from "lucide-react";

import { useToast } from "../Context";
import { MarkdownPreview } from "../Components/Markdown/MarkdownPreview";
import { EntityTypeIcon } from "../Components/World/EntityTypeIcon";
import {
  entityTypeBadgeVariant,
  entityTypeLabel,
  type ApiEntity,
} from "../Components/World/entityConstants";
import { Badge } from "../Components/UI/Badge";
import { Button } from "../Components/UI/Button";
import { Modal } from "../Components/UI/Modal";
import type { ApiWorldDetails } from "./viewWorld";

interface WikiEntityVersion {
  version: number;
  version_name: string;
  notes?: string | null;
  edited_at: string;
  edited_by_username?: string | null;
  snapshot_name?: string | null;
  is_active?: boolean;
}

interface WikiEntityRelation {
  relation_id: number;
  entity_1: number;
  entity_2: number;
  related_entity_id: number;
  relation_type: string;
  directed: boolean;
  color: number;
  blob_version: number;
  related_entity_name: string;
  related_entity_type: string;
}

interface WikiHeading {
  index: number;
  level: number;
  label: string;
}

type GraphLayout = "tree" | "radar" | "ai";

interface GraphFilterOption {
  value: string;
  label: string;
}

interface GraphMultiFilterProps {
  label: string;
  options: GraphFilterOption[];
  selected: string[];
  draft: string[];
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelectAll: () => void;
  onToggleOption: (value: string) => void;
  onApply: () => void;
}

function GraphMultiFilter({
  label,
  options,
  selected,
  draft,
  isOpen,
  onOpen,
  onClose,
  onSelectAll,
  onToggleOption,
  onApply,
}: GraphMultiFilterProps) {
  const selectedLabel = selected.length === 0
    ? "ALL"
    : selected.length === 1
      ? options.find((option) => option.value === selected[0])?.label || selected[0]
      : `${selected.length} selected`;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={isOpen ? onClose : onOpen}
        className="flex h-9 min-w-40 items-center justify-between gap-3 rounded-lg border border-[#8a52ff]/30 bg-[#8a52ff]/15 px-3 text-left text-xs text-[#c7abff] shadow-[0_2px_8px_rgba(138,82,255,0.15)] transition hover:border-[#8a52ff]/55 hover:bg-[#8a52ff]/25"
        aria-expanded={isOpen}
      >
        <span>
          <span className="text-[#aa8ee0]">{label}:</span>{" "}
          <strong className="text-[#c7abff]">{selectedLabel}</strong>
        </span>
        <ChevronRight className={`h-3.5 w-3.5 text-[#c7abff] transition ${isOpen ? "-rotate-90" : "rotate-90"}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-11 z-30 w-64 overflow-hidden rounded-xl border border-white/10 bg-[#11151e] shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
          <div className="border-b border-white/[0.08] p-2">
            <button
              type="button"
              onClick={onSelectAll}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-bold text-[#e5e1ec] hover:bg-white/[0.06]"
            >
              <span className={`flex h-4 w-4 items-center justify-center rounded border ${selected.length === 0 ? "border-[#8d74ff] bg-[#8d74ff] text-white" : "border-white/20"}`}>
                {selected.length === 0 && <Check className="h-3 w-3" />}
              </span>
              ALL
            </button>
          </div>

          <div className="max-h-56 space-y-0.5 overflow-y-auto p-2">
            {options.map((option) => {
              const checked = draft.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onToggleOption(option.value)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-[#c3bfcc] hover:bg-white/[0.06] hover:text-white"
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? "border-[#8d74ff] bg-[#8d74ff] text-white" : "border-white/20"}`}>
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <span className="truncate">{option.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] p-2.5">
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-xs font-semibold text-[#8d92a2] hover:bg-white/[0.05] hover:text-white">
              Cancel
            </button>
            <button
              type="button"
              onClick={onApply}
              disabled={draft.length === 0}
              className="rounded-md bg-[#8d74ff] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#9d88ff] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function formatDate(value?: string | null) {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function stripMarkdown(value: string) {
  return value
    .replace(/^#{1,6}\s+/, "")
    .replace(/\*\*|__|`|\*/g, "")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .trim();
}

function relationColor(value: number) {
  if (!Number.isFinite(value)) return "#8d74ff";
  const safeValue = Math.max(0, Math.min(0xffffff, Math.trunc(value)));
  return `#${safeValue.toString(16).padStart(6, "0")}`;
}

function graphLabel(value: string, maxLength = 22) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function WikiInfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-t border-white/[0.07] px-4 py-3 text-xs">
      <dt className="font-semibold text-[#8f94a5]">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-[#e4e1ec]">{children}</dd>
    </div>
  );
}

export default function WikiEntity() {
  const { worldId, entityId } = useParams<{ worldId: string; entityId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const versionQuery = searchParams.get("version");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const articleRef = useRef<HTMLDivElement>(null);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  const [entity, setEntity] = useState<ApiEntity | null>(null);
  const [world, setWorld] = useState<ApiWorldDetails | null>(null);
  const [versions, setVersions] = useState<WikiEntityVersion[]>([]);
  const [relations, setRelations] = useState<WikiEntityRelation[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [graphLayout, setGraphLayout] = useState<GraphLayout>("radar");
  const [openGraphMenu, setOpenGraphMenu] = useState<"layout" | "relation" | "entity" | null>(null);
  const [selectedRelationTypes, setSelectedRelationTypes] = useState<string[]>([]);
  const [draftRelationTypes, setDraftRelationTypes] = useState<string[]>([]);
  const [selectedEntityTypes, setSelectedEntityTypes] = useState<string[]>([]);
  const [draftEntityTypes, setDraftEntityTypes] = useState<string[]>([]);
  const [aiGraphPrompt, setAiGraphPrompt] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const requestKey = `${worldId}/${entityId}/${versionQuery || "current"}/${refreshKey}`;
  const isLoading = loadedFor !== requestKey;

  useEffect(() => {
    let ignore = false;
    if (!worldId || !entityId) return;

    const versionSuffix = versionQuery
      ? `?version=${encodeURIComponent(versionQuery)}`
      : "";

    Promise.all([
      fetch(`${API_URL}/worlds/${worldId}/entities/${entityId}${versionSuffix}`, {
        credentials: "include",
      }),
      fetch(`${API_URL}/worlds/${worldId}${versionSuffix}`, {
        credentials: "include",
      }),
      fetch(`${API_URL}/worlds/${worldId}/entities/${entityId}/versions`, {
        credentials: "include",
      }),
      fetch(`${API_URL}/worlds/${worldId}/entities/${entityId}/relations${versionSuffix}`, {
        credentials: "include",
      }),
    ])
      .then(async ([entityResponse, worldResponse, versionsResponse, relationsResponse]) => {
        const entityData = await entityResponse.json().catch(() => ({}));
        if (!entityResponse.ok) {
          throw new Error(entityData.error || "Unable to load this wiki entry");
        }

        const [worldData, versionsData, relationsData] = await Promise.all([
          worldResponse.json().catch(() => ({})),
          versionsResponse.json().catch(() => ({})),
          relationsResponse.json().catch(() => ({})),
        ]);
        if (ignore) return;

        setEntity(entityData.entity as ApiEntity);
        setWorld(worldResponse.ok ? (worldData.world as ApiWorldDetails) : null);
        setVersions(versionsResponse.ok ? versionsData.versions || [] : []);
        setRelations(relationsResponse.ok ? relationsData.relations || [] : []);
        setSelectedRelationTypes([]);
        setDraftRelationTypes([]);
        setSelectedEntityTypes([]);
        setDraftEntityTypes([]);
        setAiGraphPrompt("");
        setOpenGraphMenu(null);
        setCanEdit(Boolean(worldData.world?.can_edit) && !versionQuery);
        setActiveImageIndex(0);
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        setEntity(null);
        setError(requestError instanceof Error ? requestError.message : "Unable to load this wiki entry");
      })
      .finally(() => {
        if (!ignore) setLoadedFor(requestKey);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, entityId, requestKey, versionQuery, worldId]);

  const description = entity?.description || "";
  const headings: WikiHeading[] = description
      ? description
      .split("\n")
      .map((line) => line.match(/^(#{1,3})\s+(.+)$/))
      .filter((match): match is RegExpMatchArray => Boolean(match))
      .map((match, index) => ({
        index,
        level: match[1].length,
        label: stripMarkdown(match[2]),
      }))
      : [];

  const currentVersionLabel = !versionQuery
    ? versions[0]?.version_name || "Current"
    : versions.find((version) => String(version.version) === versionQuery)?.version_name || `#${versionQuery}`;

  const creatorName =
    entity?.creator_username ||
    (entity?.creator_id ? `Creator #${entity.creator_id}` : null) ||
    versions[versions.length - 1]?.edited_by_username ||
    "Unknown author";

  const activeImage = entity?.images?.[activeImageIndex] || entity?.images?.[0];
  const badgeVariant = entityTypeBadgeVariant(entity?.entity_type || "");
  const graphEntityTypes = Array.from(
    new Set(relations.map((relation) => relation.related_entity_type).filter(Boolean)),
  ).sort((first, second) => entityTypeLabel(first).localeCompare(entityTypeLabel(second)));
  const graphRelationTypes = Array.from(
    new Set(relations.map((relation) => relation.relation_type).filter(Boolean)),
  ).sort((first, second) => first.localeCompare(second));
  const relationTypeOptions = graphRelationTypes.map((relationType) => ({
    value: relationType,
    label: relationType,
  }));
  const entityTypeOptions = graphEntityTypes.map((entityType) => ({
    value: entityType,
    label: entityTypeLabel(entityType),
  }));
  const filteredGraphRelations = relations.filter((relation) => (
    (selectedRelationTypes.length === 0 || selectedRelationTypes.includes(relation.relation_type)) &&
    (selectedEntityTypes.length === 0 || selectedEntityTypes.includes(relation.related_entity_type))
  ));
  const graphRelations = filteredGraphRelations.slice(0, 10);
  const relationTreeGroups = Array.from(
    filteredGraphRelations.reduce<Map<string, WikiEntityRelation[]>>((groups, relation) => {
      const existingRelations = groups.get(relation.relation_type) || [];
      groups.set(relation.relation_type, [...existingRelations, relation]);
      return groups;
    }, new Map()),
  )
    .map(([relationType, groupedRelations]) => ({ relationType, relations: groupedRelations }))
    .sort((first, second) => first.relationType.localeCompare(second.relationType));
  const relationTreeLayout = relationTreeGroups.map((group, groupIndex) => {
    const groupStartY = 52 + relationTreeGroups
      .slice(0, groupIndex)
      .reduce((offset, previousGroup) => offset + previousGroup.relations.length * 68 + 30, 0);
    const entityPositions = group.relations.map((_, index) => groupStartY + index * 68);
    const relationY = (entityPositions[0] + entityPositions[entityPositions.length - 1]) / 2;
    return { ...group, entityPositions, relationY };
  });
  const relationTreeHeight = Math.max(
    240,
    74 + relationTreeGroups.reduce(
      (height, group) => height + group.relations.length * 68 + 30,
      0,
    ),
  );
  const relationTreeRootY = relationTreeHeight / 2;

  const scrollToArticleHeading = (index: number) => {
    const nodes = articleRef.current?.querySelectorAll("h1, h2, h3");
    nodes?.[index]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToId = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setIsCopied(true);
      showToast("Wiki entry link copied to clipboard", "success");
      window.setTimeout(() => setIsCopied(false), 2200);
    } catch {
      showToast("Could not copy this page link", "error");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#090c12] px-5 py-12 text-[#ececf2]">
        <div className="mx-auto max-w-[1480px] animate-pulse space-y-6">
          <div className="h-5 w-64 rounded bg-white/10" />
          <div className="h-16 max-w-2xl rounded-xl bg-white/[0.08]" />
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[13rem_minmax(0,1fr)_20rem]">
            <div className="hidden h-72 rounded-xl bg-white/[0.04] xl:block" />
            <div className="h-[34rem] rounded-xl bg-white/[0.05]" />
            <div className="h-[30rem] rounded-xl bg-white/[0.05]" />
          </div>
        </div>
      </div>
    );
  }

  if (!entity) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center bg-[#090c12] px-6 text-center text-white">
        <div className="max-w-md">
          <BookOpen className="mx-auto h-12 w-12 text-[#8d74ff]" />
          <h1 className="mt-5 text-3xl font-black">Wiki entry not found</h1>
          <p className="mt-3 text-sm leading-6 text-[#9398a8]">{error}</p>
          <div className="mt-7 flex justify-center gap-3">
            <Button variant="secondary" onClick={() => navigate(`/worlds/${worldId}?tab=entities`)}>
              Back to codex
            </Button>
            <Button variant="outline" onClick={() => setRefreshKey((value) => value + 1)}>
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090c12] pb-16 text-[#ececf2]">
      <header className="relative overflow-hidden border-b border-white/[0.08] bg-[#0c1018]">
        {activeImage && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={activeImage.image_url}
              alt=""
              className="h-full w-full scale-105 object-cover opacity-[0.12] blur-xl"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090c12] via-[#090c12]/95 to-[#090c12]/70" />
          </div>
        )}

        <div className="relative mx-auto max-w-[1480px] px-5 py-7 sm:px-7 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <nav className="flex min-w-0 items-center gap-2 text-[#9095a6]" aria-label="Breadcrumb">
              <Link to={`/worlds/${worldId}`} className="truncate hover:text-white">
                {world?.name || "Realm"}
              </Link>
              <span className="text-white/25">/</span>
              <Link to={`/worlds/${worldId}?tab=entities`} className="hover:text-white">Codex</Link>
              <span className="text-white/25">/</span>
              <span className="truncate text-[#d8d5e1]">{entity.name}</span>
            </nav>

            <div className="flex items-center gap-2">
              <Link
                to={`/worlds/${worldId}/entities/${entityId}`}
                className="hidden items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 font-semibold text-[#aeb3c2] transition hover:bg-white/[0.08] hover:text-white sm:inline-flex"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Classic view
              </Link>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 font-semibold text-[#aeb3c2] transition hover:bg-white/[0.08] hover:text-white"
              >
                {isCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                {isCopied ? "Copied" : "Share"}
              </button>
              {canEdit && (
                <Link
                  to={`/worlds/${worldId}/entities/${entityId}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#8d74ff]/40 bg-[#8d74ff]/15 px-3 py-2 font-semibold text-[#d3c8ff] transition hover:bg-[#8d74ff]/25 hover:text-white"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </Link>
              )}
            </div>
          </div>

          <div className="mt-8 max-w-4xl">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge
                variant={badgeVariant}
                size="md"
                icon={<EntityTypeIcon type={entity.entity_type} className="h-3.5 w-3.5" />}
              >
                {entityTypeLabel(entity.entity_type)}
              </Badge>
              {versionQuery && <Badge variant="amber">Historical snapshot</Badge>}
            </div>
            <h1 className="font-serif text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
              {entity.name}
            </h1>
            {entity.tags?.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2" aria-label="Entity tags">
                {entity.tags.map((tag) => (
                  <Badge key={tag} variant="purple" size="sm">
                    {tag.startsWith("#") ? tag : `#${tag}`}
                  </Badge>
                ))}
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#8d92a2]">
              <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5" /> Written by {creatorName}</span>
              <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" /> Updated {formatDate(entity.updated_at || entity.created_at)}</span>
              <span className="inline-flex items-center gap-1.5"><GitBranch className="h-3.5 w-3.5" /> {currentVersionLabel}</span>
            </div>
          </div>
        </div>
      </header>

      {versionQuery && (
        <div className="border-b border-amber-400/20 bg-amber-400/[0.08]">
          <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs sm:px-7 lg:px-10">
            <span className="font-medium text-amber-200">
              You are reading version {currentVersionLabel}. Later edits are not shown.
            </span>
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="font-bold text-amber-300 underline decoration-amber-300/40 underline-offset-4 hover:text-white"
            >
              Return to current version
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1480px] px-5 py-8 sm:px-7 lg:px-10">
        <div className="grid items-start gap-7 lg:grid-cols-12 xl:grid-cols-[13rem_minmax(0,1fr)_20rem]">
          <aside className="hidden xl:sticky xl:top-24 xl:block">
            <div className="border-l border-white/10 pl-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#d6d3df]">
                <List className="h-3.5 w-3.5 text-[#8d74ff]" /> Contents
              </div>
              <nav className="space-y-0.5 text-xs" aria-label="Table of contents">
                <button type="button" onClick={() => scrollToId("wiki-description")} className="block w-full rounded-md px-2 py-1.5 text-left text-[#a6aaba] hover:bg-white/[0.05] hover:text-white">
                  Description
                </button>
                {headings.map((heading) => (
                  <button
                    key={`${heading.index}-${heading.label}`}
                    type="button"
                    onClick={() => scrollToArticleHeading(heading.index)}
                    className={`block w-full rounded-md py-1.5 pr-2 text-left text-[#8f94a5] hover:bg-white/[0.05] hover:text-white ${
                      heading.level === 1 ? "pl-2" : heading.level === 2 ? "pl-5" : "pl-8"
                    }`}
                  >
                    {heading.label}
                  </button>
                ))}
                <button type="button" onClick={() => scrollToId("wiki-knowledge-graph")} className="block w-full rounded-md px-2 py-1.5 text-left text-[#a6aaba] hover:bg-white/[0.05] hover:text-white">
                  Knowledge graph
                </button>
              </nav>
            </div>
          </aside>

          <article className="order-2 min-w-0 lg:order-1 lg:col-span-8 xl:col-auto">
            <section id="wiki-description" className="scroll-mt-24 rounded-xl border border-white/[0.08] bg-[#0e121a] px-5 py-6 shadow-[0_18px_50px_rgba(0,0,0,0.2)] sm:px-8 sm:py-8">
              <div className="border-b border-white/[0.1] pb-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <h2 className="font-serif text-3xl font-bold text-white">Description</h2>
                </div>
              </div>

              <div ref={articleRef} className="wiki-article pt-5 [&_h1]:scroll-mt-24 [&_h1]:!border-white/10 [&_h1]:!font-serif [&_h1]:!text-2xl [&_h2]:scroll-mt-24 [&_h2]:!mt-7 [&_h2]:!text-lg [&_h3]:scroll-mt-24 [&_h3]:!mt-5 [&_h3]:!text-base [&_li]:!text-[15px] [&_li]:!leading-7 [&_p]:!my-3 [&_p]:!text-[15px] [&_p]:!leading-7 [&_table]:!text-sm">
                {entity.description?.trim() ? (
                  <MarkdownPreview content={entity.description} />
                ) : (
                  <div className="rounded-lg border border-dashed border-white/10 bg-white/[0.02] px-5 py-10 text-center">
                    <BookOpen className="mx-auto h-8 w-8 text-[#666b7d]" />
                    <p className="mt-3 text-sm italic text-[#7f8494]">This entry has not been documented yet.</p>
                  </div>
                )}
              </div>
            </section>

            <section id="wiki-knowledge-graph" className="scroll-mt-24 mt-7 rounded-xl border border-white/[0.08] bg-[#0e121a] p-5 sm:p-7">
              <div className="mb-5 border-b border-white/[0.08] pb-4">
                <div>
                  <h2 className="font-serif text-2xl font-bold text-white">Knowledge Graph</h2>
                  <p className="mt-1 text-xs text-[#858a9b]">
                    A visual map of connections active at {currentVersionLabel}.
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenGraphMenu((current) => current === "layout" ? null : "layout")}
                      className="flex h-9 min-w-40 items-center justify-between gap-3 rounded-lg border border-[#8a52ff]/30 bg-[#8a52ff]/15 px-3 text-left text-xs text-[#c7abff] shadow-[0_2px_8px_rgba(138,82,255,0.15)] transition hover:border-[#8a52ff]/55 hover:bg-[#8a52ff]/25"
                      aria-expanded={openGraphMenu === "layout"}
                    >
                      <span>
                        <span className="text-[#aa8ee0]">Graph Type:</span>{" "}
                        <strong className="text-[#c7abff]">
                          {graphLayout === "ai" ? "AI generated" : graphLayout === "tree" ? "Tree" : "Radar"}
                        </strong>
                      </span>
                      <ChevronRight className={`h-3.5 w-3.5 text-[#c7abff] transition ${openGraphMenu === "layout" ? "-rotate-90" : "rotate-90"}`} />
                    </button>
                    {openGraphMenu === "layout" && (
                      <div className="absolute left-0 top-11 z-30 w-52 rounded-xl border border-white/10 bg-[#11151e] p-2 shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
                        {([
                          ["tree", "Tree"],
                          ["radar", "Radar"],
                          ["ai", "AI generated"],
                        ] as const).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => {
                              setGraphLayout(value);
                              setOpenGraphMenu(null);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#c3bfcc] hover:bg-white/[0.06] hover:text-white"
                          >
                            {label}
                            {graphLayout === value && <Check className="h-3.5 w-3.5 text-[#9d86ff]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {graphLayout !== "ai" && (
                    <>
                      <GraphMultiFilter
                        label="Relation Type"
                        options={relationTypeOptions}
                        selected={selectedRelationTypes}
                        draft={draftRelationTypes}
                        isOpen={openGraphMenu === "relation"}
                        onOpen={() => {
                          setDraftRelationTypes([...selectedRelationTypes]);
                          setOpenGraphMenu("relation");
                        }}
                        onClose={() => setOpenGraphMenu(null)}
                        onSelectAll={() => {
                          setSelectedRelationTypes([]);
                          setDraftRelationTypes([]);
                          setOpenGraphMenu(null);
                        }}
                        onToggleOption={(value) => setDraftRelationTypes((current) => (
                          current.includes(value)
                            ? current.filter((type) => type !== value)
                            : [...current, value]
                        ))}
                        onApply={() => {
                          setSelectedRelationTypes([...draftRelationTypes]);
                          setOpenGraphMenu(null);
                        }}
                      />

                      <GraphMultiFilter
                        label="Entity Type"
                        options={entityTypeOptions}
                        selected={selectedEntityTypes}
                        draft={draftEntityTypes}
                        isOpen={openGraphMenu === "entity"}
                        onOpen={() => {
                          setDraftEntityTypes([...selectedEntityTypes]);
                          setOpenGraphMenu("entity");
                        }}
                        onClose={() => setOpenGraphMenu(null)}
                        onSelectAll={() => {
                          setSelectedEntityTypes([]);
                          setDraftEntityTypes([]);
                          setOpenGraphMenu(null);
                        }}
                        onToggleOption={(value) => setDraftEntityTypes((current) => (
                          current.includes(value)
                            ? current.filter((type) => type !== value)
                            : [...current, value]
                        ))}
                        onApply={() => {
                          setSelectedEntityTypes([...draftEntityTypes]);
                          setOpenGraphMenu(null);
                        }}
                      />

                      <Badge variant="slate" icon={<Network className="h-3 w-3" />}>
                        {filteredGraphRelations.length}
                      </Badge>
                    </>
                  )}
                </div>

                {graphLayout === "ai" && (
                  <div className="mt-3 flex overflow-hidden rounded-lg border border-[#8a52ff]/30 bg-[#090c12] shadow-[0_2px_8px_rgba(138,82,255,0.12)] focus-within:border-[#8a52ff]/65">
                    <Sparkles className="ml-3 mt-2.5 h-4 w-4 shrink-0 text-[#b99cff]" />
                    <input
                      type="text"
                      value={aiGraphPrompt}
                      onChange={(event) => setAiGraphPrompt(event.target.value)}
                      placeholder="Describe the knowledge graph you want AI to generate..."
                      className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-[#e8e3f0] outline-none placeholder:text-[#666c7d]"
                      aria-label="AI graph prompt"
                    />
                    <button
                      type="button"
                      disabled={!aiGraphPrompt.trim()}
                      className="m-1 rounded-md bg-[#8a52ff] px-4 text-xs font-bold text-white transition hover:bg-[#9a68ff] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Generate
                    </button>
                  </div>
                )}
              </div>

              {graphLayout === "radar" && (graphRelations.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#090c12]">
                  <svg
                    viewBox="0 0 780 480"
                    className="min-w-[680px] w-full"
                    role="img"
                    aria-label={`Knowledge graph for ${entity.name}`}
                  >
                    <defs>
                      <radialGradient id="wiki-graph-background" cx="50%" cy="50%" r="70%">
                        <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.09" />
                        <stop offset="100%" stopColor="#090c12" stopOpacity="0" />
                      </radialGradient>
                      {graphRelations.map((relation) => {
                        const color = relationColor(relation.color);
                        return (
                          <marker
                            key={`marker-${relation.relation_id}`}
                            id={`wiki-graph-arrow-${relation.relation_id}`}
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="7"
                            markerHeight="7"
                            orient="auto-start-reverse"
                          >
                            <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
                          </marker>
                        );
                      })}
                    </defs>

                    <rect width="780" height="480" fill="url(#wiki-graph-background)" />

                    {graphRelations.map((relation, index) => {
                      const angle = -Math.PI / 2 + (index * Math.PI * 2) / graphRelations.length;
                      const relatedX = 390 + Math.cos(angle) * 270;
                      const relatedY = 240 + Math.sin(angle) * 165;
                      const isOutgoing = relation.entity_1 === entity.entity_id;
                      const lineStartX = relation.directed && !isOutgoing ? relatedX : 390;
                      const lineStartY = relation.directed && !isOutgoing ? relatedY : 240;
                      const lineEndX = relation.directed && !isOutgoing ? 390 : relatedX;
                      const lineEndY = relation.directed && !isOutgoing ? 240 : relatedY;
                      const color = relationColor(relation.color);
                      const label = graphLabel(relation.relation_type, 18);
                      const labelWidth = Math.max(54, label.length * 6.5 + 16);
                      const labelX = (390 + relatedX) / 2;
                      const labelY = (240 + relatedY) / 2;

                      return (
                        <g key={`edge-${relation.relation_id}`}>
                          <line
                            x1={lineStartX}
                            y1={lineStartY}
                            x2={lineEndX}
                            y2={lineEndY}
                            stroke={color}
                            strokeOpacity="0.72"
                            strokeWidth="2"
                            strokeDasharray={relation.directed ? undefined : "6 5"}
                            markerEnd={relation.directed ? `url(#wiki-graph-arrow-${relation.relation_id})` : undefined}
                          />
                          <rect
                            x={labelX - labelWidth / 2}
                            y={labelY - 10}
                            width={labelWidth}
                            height="20"
                            rx="10"
                            fill="#11151e"
                            stroke={color}
                            strokeOpacity="0.45"
                          />
                          <text
                            x={labelX}
                            y={labelY + 3.5}
                            textAnchor="middle"
                            fill={color}
                            fontSize="10"
                            fontWeight="700"
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })}

                    {graphRelations.map((relation, index) => {
                      const angle = -Math.PI / 2 + (index * Math.PI * 2) / graphRelations.length;
                      const x = 390 + Math.cos(angle) * 270;
                      const y = 240 + Math.sin(angle) * 165;
                      const color = relationColor(relation.color);
                      const relatedUrl = `/worlds/${worldId}/entities/${relation.related_entity_id}/wiki${
                        versionQuery ? `?version=${encodeURIComponent(versionQuery)}` : ""
                      }`;

                      return (
                        <g
                          key={`node-${relation.relation_id}`}
                          role="link"
                          tabIndex={0}
                          aria-label={`Open ${relation.related_entity_name}`}
                          className="cursor-pointer outline-none"
                          onClick={() => navigate(relatedUrl)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              navigate(relatedUrl);
                            }
                          }}
                        >
                          <title>{relation.related_entity_name}</title>
                          <rect
                            x={x - 76}
                            y={y - 29}
                            width="152"
                            height="58"
                            rx="12"
                            fill="#151a24"
                            stroke={color}
                            strokeWidth="1.5"
                          />
                          <circle cx={x - 53} cy={y} r="13" fill={color} fillOpacity="0.18" stroke={color} />
                          <text x={x - 53} y={y + 4} textAnchor="middle" fill={color} fontSize="11" fontWeight="800">
                            {relation.related_entity_name.charAt(0).toUpperCase()}
                          </text>
                          <text x={x - 33} y={y - 2} fill="#f0edf5" fontSize="12" fontWeight="700">
                            {graphLabel(relation.related_entity_name, 17)}
                          </text>
                          <text x={x - 33} y={y + 14} fill="#858a9b" fontSize="9.5">
                            {graphLabel(entityTypeLabel(relation.related_entity_type), 18)}
                          </text>
                        </g>
                      );
                    })}

                    <g>
                      <rect x="302" y="205" width="176" height="70" rx="15" fill="#211b39" stroke="#9d86ff" strokeWidth="2" />
                      <circle cx="330" cy="240" r="16" fill="#8d74ff" fillOpacity="0.24" stroke="#a995ff" />
                      <text x="330" y="245" textAnchor="middle" fill="#d8ceff" fontSize="13" fontWeight="800">
                        {entity.name.charAt(0).toUpperCase()}
                      </text>
                      <text x="354" y="237" fill="#ffffff" fontSize="13" fontWeight="800">
                        {graphLabel(entity.name, 17)}
                      </text>
                      <text x="354" y="254" fill="#aaa0c8" fontSize="10">
                        {graphLabel(entityTypeLabel(entity.entity_type), 18)}
                      </text>
                    </g>
                  </svg>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-white/10 bg-[#090c12] px-5 py-10 text-center">
                  <Network className="mx-auto h-9 w-9 text-[#626879]" />
                  <p className="mt-3 text-sm font-semibold text-[#a6aaba]">No graph connections yet</p>
                  <p className="mt-1 text-xs text-[#707687]">Add relations to build this entity&apos;s knowledge graph.</p>
                </div>
              ))}

              {graphLayout === "radar" && filteredGraphRelations.length > graphRelations.length && (
                <p className="mt-3 text-center text-[11px] text-[#74798a]">
                  Showing 10 of {filteredGraphRelations.length} connections for readability.
                </p>
              )}

              {graphLayout === "ai" && (
                <div className="flex min-h-80 items-center justify-center rounded-lg border border-dashed border-[#8d74ff]/25 bg-[#090c12] px-6 text-center">
                  <div className="max-w-md">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#8d74ff]/12 text-[#a995ff]">
                      <Sparkles className="h-6 w-6" />
                    </span>
                    <h3 className="mt-4 text-base font-bold text-[#e5e1ec]">AI-generated graph</h3>
                    <p className="mt-2 text-xs leading-5 text-[#7f8494]">
                      Your AI graph is generating, it may cost some times, please wait.
                    </p>
                  </div>
                </div>
              )}

              {graphLayout === "tree" && (relationTreeLayout.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#090c12]">
                  <div className="grid min-w-[760px] grid-cols-3 border-b border-white/[0.07] bg-white/[0.025] px-8 py-2.5 text-center text-[10px] font-bold uppercase tracking-[0.16em] text-[#74798a]">
                    <span>Current entity</span>
                    <span>Relation type</span>
                    <span>Related entity</span>
                  </div>
                  <svg
                    viewBox={`0 0 920 ${relationTreeHeight}`}
                    className="min-w-[760px] w-full"
                    role="img"
                    aria-label={`Relation tree for ${entity.name}`}
                  >
                    <defs>
                      <linearGradient id="wiki-relation-tree-background" x1="0" x2="1">
                        <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.06" />
                        <stop offset="50%" stopColor="#00b4d8" stopOpacity="0.025" />
                        <stop offset="100%" stopColor="#090c12" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <rect width="920" height={relationTreeHeight} fill="url(#wiki-relation-tree-background)" />

                    {relationTreeLayout.map((group) => {
                      const groupColor = relationColor(group.relations[0].color);
                      return (
                        <g key={`tree-lines-${group.relationType}`}>
                          <polyline
                            points={`215,${relationTreeRootY} 284,${relationTreeRootY} 284,${group.relationY} 355,${group.relationY}`}
                            fill="none"
                            stroke={groupColor}
                            strokeOpacity="0.55"
                            strokeWidth="2"
                          />
                          {group.relations.map((relation, index) => {
                            const entityY = group.entityPositions[index];
                            const color = relationColor(relation.color);
                            return (
                              <polyline
                                key={`tree-line-${relation.relation_id}`}
                                points={`545,${group.relationY} 616,${group.relationY} 616,${entityY} 685,${entityY}`}
                                fill="none"
                                stroke={color}
                                strokeOpacity="0.62"
                                strokeWidth="2"
                              />
                            );
                          })}
                        </g>
                      );
                    })}

                    <g>
                      <rect
                        x="35"
                        y={relationTreeRootY - 34}
                        width="180"
                        height="68"
                        rx="14"
                        fill="#211b39"
                        stroke="#9d86ff"
                        strokeWidth="2"
                      />
                      <circle cx="64" cy={relationTreeRootY} r="16" fill="#8d74ff" fillOpacity="0.24" stroke="#a995ff" />
                      <text x="64" y={relationTreeRootY + 5} textAnchor="middle" fill="#d8ceff" fontSize="13" fontWeight="800">
                        {entity.name.charAt(0).toUpperCase()}
                      </text>
                      <text x="89" y={relationTreeRootY - 3} fill="#ffffff" fontSize="13" fontWeight="800">
                        {graphLabel(entity.name, 18)}
                      </text>
                      <text x="89" y={relationTreeRootY + 15} fill="#aaa0c8" fontSize="10">
                        {graphLabel(entityTypeLabel(entity.entity_type), 20)}
                      </text>
                    </g>

                    {relationTreeLayout.map((group) => {
                      const color = relationColor(group.relations[0].color);
                      return (
                        <g key={`tree-type-${group.relationType}`}>
                          <rect
                            x="355"
                            y={group.relationY - 27}
                            width="190"
                            height="54"
                            rx="12"
                            fill="#141923"
                            stroke={color}
                            strokeWidth="1.5"
                          />
                          <circle cx="380" cy={group.relationY} r="7" fill={color} />
                          <text x="397" y={group.relationY + 4} fill="#ece9f2" fontSize="12" fontWeight="700">
                            {graphLabel(group.relationType, 21)}
                          </text>
                          <text x="526" y={group.relationY + 4} textAnchor="end" fill="#7f8494" fontSize="10">
                            {group.relations.length}
                          </text>
                        </g>
                      );
                    })}

                    {relationTreeLayout.flatMap((group) =>
                      group.relations.map((relation, index) => {
                        const y = group.entityPositions[index];
                        const color = relationColor(relation.color);
                        const isOutgoing = relation.directed && relation.entity_1 === entity.entity_id;
                        const directionLabel = relation.directed
                          ? isOutgoing ? "Outgoing →" : "← Incoming"
                          : "Undirected";
                        const relatedUrl = `/worlds/${worldId}/entities/${relation.related_entity_id}/wiki${
                          versionQuery ? `?version=${encodeURIComponent(versionQuery)}` : ""
                        }`;

                        return (
                          <g
                            key={`tree-entity-${relation.relation_id}`}
                            role="link"
                            tabIndex={0}
                            aria-label={`Open ${relation.related_entity_name}`}
                            className="cursor-pointer outline-none"
                            onClick={() => navigate(relatedUrl)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                navigate(relatedUrl);
                              }
                            }}
                          >
                            <title>{relation.related_entity_name}</title>
                            <rect
                              x="685"
                              y={y - 27}
                              width="200"
                              height="54"
                              rx="12"
                              fill="#151a24"
                              stroke={color}
                              strokeWidth="1.5"
                            />
                            <circle cx="710" cy={y} r="13" fill={color} fillOpacity="0.18" stroke={color} />
                            <text x="710" y={y + 4} textAnchor="middle" fill={color} fontSize="11" fontWeight="800">
                              {relation.related_entity_name.charAt(0).toUpperCase()}
                            </text>
                            <text x="731" y={y - 2} fill="#f0edf5" fontSize="12" fontWeight="700">
                              {graphLabel(relation.related_entity_name, 19)}
                            </text>
                            <text x="731" y={y + 14} fill="#858a9b" fontSize="9.5">
                              {graphLabel(entityTypeLabel(relation.related_entity_type), 14)} · {directionLabel}
                            </text>
                          </g>
                        );
                      }),
                    )}
                  </svg>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-white/10 bg-[#090c12] px-5 py-10 text-center">
                  <GitBranch className="mx-auto h-9 w-9 text-[#626879]" />
                  <p className="mt-3 text-sm font-semibold text-[#a6aaba]">No documented relations</p>
                  <p className="mt-1 text-xs text-[#707687]">New relationships will appear here as tree branches.</p>
                </div>
              ))}
            </section>

          </article>

          <aside className="order-1 lg:order-2 lg:col-span-4 lg:sticky lg:top-24 xl:col-auto">
            <div className="mb-4 rounded-xl border border-[#8d74ff]/25 bg-[#0e121a] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.2)]">
              <div className="mb-3 flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[#a995ff]" />
                <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#d8d4e4]">
                  Version control
                </h2>
              </div>
              <p className="mb-3 text-xs leading-5 text-[#9297a8]">
                Click on the button to change the version.
              </p>
              <label className="relative block">
                <span className="sr-only">Select entity version</span>
                <GitBranch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#b9a7ff]" />
                <select
                  value={versionQuery || ""}
                  onChange={(event) => {
                    const selectedVersion = event.target.value;
                    setSearchParams(selectedVersion ? { version: selectedVersion } : {});
                  }}
                  className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#8d74ff]/35 bg-[#8d74ff]/10 py-2 pl-10 pr-8 text-sm font-semibold text-[#d4caff] outline-none transition hover:border-[#8d74ff]/60 hover:bg-[#8d74ff]/15 focus:border-[#8d74ff]"
                >
                  <option value="" className="bg-[#11151e] text-white">
                    Current · {versions[0]?.version_name || "latest"}
                  </option>
                  {versions.map((version) => (
                    <option key={version.version} value={String(version.version)} className="bg-[#11151e] text-white">
                      {version.version_name}
                    </option>
                  ))}
                </select>
                <ChevronRight className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 rotate-90 text-[#8f94a5]" />
              </label>
            </div>

            <div className="overflow-hidden rounded-xl border border-white/[0.1] bg-[#10141d] shadow-[0_20px_60px_rgba(0,0,0,0.35)]">
              <div className="border-b border-[#8d74ff]/30 bg-gradient-to-r from-[#8d74ff]/25 to-[#00b4d8]/10 px-4 py-4 text-center">
                <h2 className="font-serif text-xl font-bold text-white">{entity.name}</h2>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#bbb1dc]">{entityTypeLabel(entity.entity_type)}</p>
              </div>

              {activeImage ? (
                <button type="button" onClick={() => setIsGalleryOpen(true)} className="group relative block aspect-[4/3] w-full overflow-hidden border-b border-white/[0.08] bg-black/40">
                  <img src={activeImage.image_url} alt={activeImage.alt || entity.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                  <span className="absolute bottom-3 right-3 rounded-md bg-black/75 p-2 text-white opacity-0 backdrop-blur transition group-hover:opacity-100"><Maximize2 className="h-4 w-4" /></span>
                </button>
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center border-b border-white/[0.08] bg-gradient-to-br from-[#171c29] to-[#0c0f16] text-[#606678]">
                  <EntityTypeIcon type={entity.entity_type} className="h-16 w-16" />
                </div>
              )}

              {entity.images?.length > 1 && (
                <div className="flex gap-2 overflow-x-auto border-b border-white/[0.08] p-2">
                  {entity.images.map((image, index) => (
                    <button
                      key={`${image.image_hash}-thumb-${index}`}
                      type="button"
                      onClick={() => setActiveImageIndex(index)}
                      className={`h-12 w-16 shrink-0 overflow-hidden rounded-md border ${activeImageIndex === index ? "border-[#8d74ff] ring-1 ring-[#8d74ff]/50" : "border-white/10 opacity-60 hover:opacity-100"}`}
                    >
                      <img src={image.image_url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              <dl>
                <WikiInfoRow label="Type"><span className="inline-flex items-center justify-end gap-1.5"><EntityTypeIcon type={entity.entity_type} className="h-3.5 w-3.5 text-[#b9a7ff]" />{entityTypeLabel(entity.entity_type)}</span></WikiInfoRow>
                <WikiInfoRow label="Realm"><Link to={`/worlds/${worldId}`} className="text-[#75ddec] hover:underline">{world?.name || `World #${worldId}`}</Link></WikiInfoRow>
                <WikiInfoRow label="Author">{creatorName}</WikiInfoRow>
                <WikiInfoRow label="Version"><span className="font-mono text-[#b9a7ff]">{currentVersionLabel}</span></WikiInfoRow>
                <WikiInfoRow label="Created">{formatDate(entity.created_at)}</WikiInfoRow>
                <WikiInfoRow label="Updated">{formatDate(entity.updated_at || entity.created_at)}</WikiInfoRow>
                <WikiInfoRow label="Images">{entity.images?.length || 0}</WikiInfoRow>
                <WikiInfoRow label="Relations">{relations.length}</WikiInfoRow>
              </dl>

              <div className="border-t border-white/[0.08] p-4">
                <Link to={`/worlds/${worldId}`} className="flex items-center gap-3 rounded-lg bg-white/[0.035] p-3 transition hover:bg-white/[0.065]">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#00b4d8]/10 text-[#65ddeb]"><Compass className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#727889]">Host realm</span>
                    <span className="mt-0.5 block truncate text-xs font-bold text-white">{world?.name || `World #${worldId}`}</span>
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 text-[#686e7f]" />
                </Link>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#0e121a] p-4 text-xs text-[#898e9e]">
              <div className="flex items-start gap-2.5">
                <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#8d74ff]" />
                <p className="leading-5">This article belongs to the <strong className="text-[#cbc8d4]">{world?.name || "realm"}</strong> collaborative codex.</p>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <Modal
        isOpen={isGalleryOpen && Boolean(activeImage)}
        onClose={() => setIsGalleryOpen(false)}
        title={`${entity.name} — Gallery`}
        maxWidth="4xl"
      >
        {activeImage && (
          <div className="space-y-4">
            <div className="group relative flex min-h-72 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/60">
              <img src={activeImage.image_url} alt={activeImage.alt || entity.name} className="max-h-[65vh] w-full object-contain" />
              {entity.images.length > 1 && (
                <>
                  <button type="button" onClick={() => setActiveImageIndex((index) => index === 0 ? entity.images.length - 1 : index - 1)} className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-white hover:bg-white/20" aria-label="Previous image"><ChevronLeft className="h-5 w-5" /></button>
                  <button type="button" onClick={() => setActiveImageIndex((index) => index === entity.images.length - 1 ? 0 : index + 1)} className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-white hover:bg-white/20" aria-label="Next image"><ChevronRight className="h-5 w-5" /></button>
                </>
              )}
            </div>
            {(activeImage.caption || activeImage.alt) && <p className="text-center text-xs italic text-[#9da1b0]">{activeImage.caption || activeImage.alt}</p>}
            {entity.images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto border-t border-white/[0.08] pt-4">
                {entity.images.map((image, index) => (
                  <button key={`${image.image_hash}-modal-${index}`} type="button" onClick={() => setActiveImageIndex(index)} className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border ${activeImageIndex === index ? "border-[#8d74ff] ring-2 ring-[#8d74ff]/30" : "border-white/10 opacity-60 hover:opacity-100"}`}>
                    <img src={image.image_url} alt={image.alt || `Artwork ${index + 1}`} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
