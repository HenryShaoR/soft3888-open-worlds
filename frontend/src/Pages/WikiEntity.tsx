import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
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
  Minimize2,
  Network,
  Share2,
  Shield,
  UserRound,
} from "lucide-react";

import { useToast } from "../Context";
import { MarkdownPreview } from "../Components/Markdown/MarkdownPreview";
import { EntityTypeIcon } from "../Components/World/EntityTypeIcon";
import { EntityGlyph } from "../Components/World/EntityGlyph";
import {
  entityTypeBadgeVariant,
  entityTypeLabel,
  entityTypeVisual,
  entityVisual,
  type ApiEntity,
  type ApiEntityRelation,
} from "../Components/World/entityConstants";
import { Badge } from "../Components/UI/Badge";
import { DetailPageTabBar } from "../Components/World/DetailPageTabBar";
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

interface WikiEntityRelation extends ApiEntityRelation {
  related_entity_id: number;
  related_entity_name: string;
  related_entity_type: string;
}

interface RadarGraphNode {
  entity_id: number;
  name: string;
  entity_type: string;
  glyph_shape?: string | null;
  glyph_color?: number | null;
  color: number;
  relation_type: string;
  hop_distance: number;
}

interface WikiHeading {
  index: number;
  level: number;
  label: string;
}

type GraphLayout = "tree" | "radar";
type GraphScope = "direct" | "extended";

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
        className="flex h-9 min-w-40 items-center justify-between gap-3 rounded-lg border border-[#00b4d8]/30 bg-[#00b4d8]/10 px-3 text-left text-xs text-[#8de7f2] shadow-[0_2px_8px_rgba(0,180,216,0.1)] transition hover:border-[#00b4d8]/55 hover:bg-[#00b4d8]/15"
        aria-expanded={isOpen}
      >
        <span>
          <span className="text-[#78bfc9]">{label}:</span>{" "}
          <strong className="text-[#a7edf5]">{selectedLabel}</strong>
        </span>
        <ChevronRight className={`h-3.5 w-3.5 text-[#8de7f2] transition ${isOpen ? "-rotate-90" : "rotate-90"}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-11 z-30 w-64 overflow-hidden rounded-xl border border-white/10 bg-[#11151e] shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
          <div className="border-b border-white/[0.08] p-2">
            <button
              type="button"
              onClick={onSelectAll}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-bold text-[#e5e1ec] hover:bg-white/[0.06]"
            >
              <span className={`flex h-4 w-4 items-center justify-center rounded border ${draft.length === 0 ? "border-[#00b4d8] bg-[#00b4d8] text-white" : "border-white/20"}`}>
                {draft.length === 0 && <Check className="h-3 w-3" />}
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
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? "border-[#00b4d8] bg-[#00b4d8] text-white" : "border-white/20"}`}>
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
              className="rounded-md bg-[#00a8c8] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#00bddd] disabled:cursor-not-allowed disabled:opacity-40"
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

const GRAPH_CARD_WIDTH = 268;
const GRAPH_CARD_MIN_SPACE_ABOVE = 210;

function graphLabel(value: string, maxLength = 22) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function normaliseWikiRelations(
  rawRelations: ApiEntityRelation[],
  currentEntityId: number,
): WikiEntityRelation[] {
  return rawRelations.flatMap((relation) => {
    const currentIsSource = relation.entity_1 === currentEntityId;
    const derivedRelatedId = currentIsSource ? relation.entity_2 : relation.entity_1;
    const relatedEntityId = relation.related_entity_id ?? derivedRelatedId;

    if (!Number.isFinite(relatedEntityId) || relatedEntityId < 1) return [];

    const derivedName = currentIsSource
      ? relation.entity_2_name
      : relation.entity_1_name;
    const derivedType = currentIsSource
      ? relation.entity_2_type
      : relation.entity_1_type;

    return [{
      ...relation,
      related_entity_id: relatedEntityId,
      related_entity_name:
        relation.related_entity_name || derivedName || `Entity #${relatedEntityId}`,
      related_entity_type:
        relation.related_entity_type || derivedType || "entity",
    }];
  });
}

function pointOnCircleEdge(
  fromX: number,
  fromY: number,
  towardX: number,
  towardY: number,
  radius: number,
) {
  const deltaX = towardX - fromX;
  const deltaY = towardY - fromY;
  const distance = Math.hypot(deltaX, deltaY) || 1;

  return {
    x: fromX + (deltaX / distance) * radius,
    y: fromY + (deltaY / distance) * radius,
  };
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
  const graphWrapperRef = useRef<HTMLDivElement>(null);
  const graphSvgRef = useRef<SVGSVGElement>(null);
  const [hoveredGraphNode, setHoveredGraphNode] = useState<{
    entityId: number;
    x: number;
    y: number;
    placeBelow: boolean;
  } | null>(null);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  const [entity, setEntity] = useState<ApiEntity | null>(null);
  const [world, setWorld] = useState<ApiWorldDetails | null>(null);
  const [versions, setVersions] = useState<WikiEntityVersion[]>([]);
  const [relations, setRelations] = useState<WikiEntityRelation[]>([]);
  const [worldRelations, setWorldRelations] = useState<ApiEntityRelation[]>([]);
  const [worldEntities, setWorldEntities] = useState<ApiEntity[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [graphLayout, setGraphLayout] = useState<GraphLayout>("radar");
  const [graphScope, setGraphScope] = useState<GraphScope>("direct");
  const [openGraphMenu, setOpenGraphMenu] = useState<"layout" | "scope" | "relation" | "entity" | null>(null);
  const [selectedRelationTypes, setSelectedRelationTypes] = useState<string[]>([]);
  const [draftRelationTypes, setDraftRelationTypes] = useState<string[]>([]);
  const [selectedEntityTypes, setSelectedEntityTypes] = useState<string[]>([]);
  const [draftEntityTypes, setDraftEntityTypes] = useState<string[]>([]);
  const [isGraphExpanded, setIsGraphExpanded] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const requestKey = `${worldId}/${entityId}/${versionQuery || "current"}/${refreshKey}`;
  const isLoading = loadedFor !== requestKey;

  useEffect(() => {
    let ignore = false;
    if (!worldId || !entityId) return;

    const versionSuffix = versionQuery
      ? `?version=${encodeURIComponent(versionQuery)}`
      : "";
    const worldEntitiesSuffix = versionQuery
      ? `?version=${encodeURIComponent(versionQuery)}&limit=200`
      : "?limit=200";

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
      fetch(`${API_URL}/worlds/${worldId}/relations${versionSuffix}`, {
        credentials: "include",
      }).catch(() => null),
      fetch(`${API_URL}/worlds/${worldId}/entities${worldEntitiesSuffix}`, {
        credentials: "include",
      }).catch(() => null),
    ])
      .then(async ([
        entityResponse,
        worldResponse,
        versionsResponse,
        relationsResponse,
        worldRelationsResponse,
        worldEntitiesResponse,
      ]) => {
        const entityData = await entityResponse.json().catch(() => ({}));
        if (!entityResponse.ok) {
          throw new Error(entityData.error || "Unable to load this wiki entry");
        }

        const [
          worldData,
          versionsData,
          relationsData,
          worldRelationsData,
          worldEntitiesData,
        ] = await Promise.all([
          worldResponse.json().catch(() => ({})),
          versionsResponse.json().catch(() => ({})),
          relationsResponse.json().catch(() => ({})),
          worldRelationsResponse?.json().catch(() => ({})) ?? Promise.resolve({}),
          worldEntitiesResponse?.json().catch(() => ({})) ?? Promise.resolve({}),
        ]);
        if (ignore) return;

        setEntity(entityData.entity as ApiEntity);
        setWorld(worldResponse.ok ? (worldData.world as ApiWorldDetails) : null);
        setVersions(versionsResponse.ok ? versionsData.versions || [] : []);
        setRelations(
          relationsResponse.ok
            ? normaliseWikiRelations(
                (relationsData.relations as ApiEntityRelation[]) || [],
                Number(entityId),
              )
            : [],
        );
        setWorldRelations(
          worldRelationsResponse?.ok
            ? (worldRelationsData.relations as ApiEntityRelation[]) || []
            : [],
        );
        setWorldEntities(
          worldEntitiesResponse?.ok
            ? (worldEntitiesData.entities as ApiEntity[]) || []
            : [],
        );
        setSelectedRelationTypes([]);
        setDraftRelationTypes([]);
        setSelectedEntityTypes([]);
        setDraftEntityTypes([]);
        setGraphScope("direct");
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

  useEffect(() => {
    if (!isGraphExpanded) return;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsGraphExpanded(false);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [isGraphExpanded]);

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
  const currentEntityId = Number(entityId);
  const allGraphEdges = worldRelations.length > 0 ? worldRelations : relations;
  const relationFilteredWorldEdges = allGraphEdges.filter((relation) => (
    selectedRelationTypes.length === 0 || selectedRelationTypes.includes(relation.relation_type)
  ));
  const maxRadarDistance = graphScope === "extended" ? 2 : 1;
  const graphAdjacency = new Map<number, ApiEntityRelation[]>();
  relationFilteredWorldEdges.forEach((relation) => {
    const firstNeighbours = graphAdjacency.get(relation.entity_1) || [];
    const secondNeighbours = graphAdjacency.get(relation.entity_2) || [];
    firstNeighbours.push(relation);
    secondNeighbours.push(relation);
    graphAdjacency.set(relation.entity_1, firstNeighbours);
    graphAdjacency.set(relation.entity_2, secondNeighbours);
  });
  graphAdjacency.forEach((adjacentRelations) => {
    adjacentRelations.sort((first, second) => (
      first.relation_type.localeCompare(second.relation_type) || first.relation_id - second.relation_id
    ));
  });
  const radarDistances = new Map<number, number>([[currentEntityId, 0]]);
  const radarDiscoveryRelations = new Map<number, ApiEntityRelation>();
  let radarFrontier = [currentEntityId];
  for (let distance = 1; distance <= maxRadarDistance; distance += 1) {
    const nextFrontier: number[] = [];
    radarFrontier.forEach((nodeId) => {
      graphAdjacency.get(nodeId)?.forEach((relation) => {
        const neighbourId = relation.entity_1 === nodeId ? relation.entity_2 : relation.entity_1;
        if (radarDistances.has(neighbourId)) return;
        radarDistances.set(neighbourId, distance);
        radarDiscoveryRelations.set(neighbourId, relation);
        nextFrontier.push(neighbourId);
      });
    });
    radarFrontier = nextFrontier;
  }
  const directNodeMetadata = new Map(
    relations.map((relation) => [relation.related_entity_id, relation]),
  );
  const worldEntityMetadata = new Map(
    worldEntities.map((worldEntity) => [worldEntity.entity_id, worldEntity]),
  );
  const unfilteredRadarNodes: RadarGraphNode[] = Array.from(radarDistances.entries())
    .filter(([nodeId, distance]) => nodeId !== currentEntityId && distance <= maxRadarDistance)
    .map(([nodeId, distance]) => {
      const directMetadata = directNodeMetadata.get(nodeId);
      const worldEntityMetadataRow = worldEntityMetadata.get(nodeId);
      const discoveryRelation = radarDiscoveryRelations.get(nodeId);
      return {
        entity_id: nodeId,
        name: worldEntityMetadataRow?.name || directMetadata?.related_entity_name || `Entity #${nodeId}`,
        entity_type: worldEntityMetadataRow?.entity_type || directMetadata?.related_entity_type || "entity",
        glyph_shape: worldEntityMetadataRow?.glyph_shape,
        glyph_color: worldEntityMetadataRow?.glyph_color,
        color: discoveryRelation?.color ?? directMetadata?.color ?? 0x8D74FF,
        relation_type: discoveryRelation?.relation_type || directMetadata?.relation_type || "related",
        hop_distance: distance,
      };
    });
  const graphEntityTypes = Array.from(
    new Set(unfilteredRadarNodes.map((node) => node.entity_type).filter(Boolean)),
  ).sort((first, second) => entityTypeLabel(first).localeCompare(entityTypeLabel(second)));

  const entityTypeOptions = graphEntityTypes.map((entityType) => ({
    value: entityType,
    label: entityTypeLabel(entityType),
  }));
  const radarNodes = unfilteredRadarNodes.filter((node) => (
    selectedEntityTypes.length === 0 || selectedEntityTypes.includes(node.entity_type)
  ));
  const entityFilteredGraphRelations = relations.filter((relation) => (
    selectedEntityTypes.length === 0 || selectedEntityTypes.includes(relation.related_entity_type)
  ));
  const displayedGraphNodeIds = new Set([
    currentEntityId,
    ...radarNodes.map((node) => node.entity_id),
  ]);
  const graphEdgeCandidates = relationFilteredWorldEdges.filter((relation) => (
    displayedGraphNodeIds.has(relation.entity_1) &&
    displayedGraphNodeIds.has(relation.entity_2)
  ));
  const graphRelationTypes = Array.from(
    new Set(
      allGraphEdges
        .filter((relation) => (
          graphScope === "extended" ||
          relation.entity_1 === currentEntityId ||
          relation.entity_2 === currentEntityId
        ))
        .map((relation) => relation.relation_type)
        .filter(Boolean),
    ),
  ).sort((first, second) => first.localeCompare(second));
  const relationTypeOptions = graphRelationTypes.map((relationType) => ({
    value: relationType,
    label: relationType,
  }));
  const radarEdges = graphEdgeCandidates.filter((relation) => (
    graphScope === "extended" || relation.entity_1 === currentEntityId || relation.entity_2 === currentEntityId
  ));
  const filteredGraphRelations = entityFilteredGraphRelations.filter((relation) => (
    selectedRelationTypes.length === 0 || selectedRelationTypes.includes(relation.relation_type)
  ));
  const hasActiveGraphFilters =
    selectedRelationTypes.length > 0 || selectedEntityTypes.length > 0;
  const radarRingTypes = Array.from(
    new Set(radarNodes.map((node) => node.relation_type)),
  ).sort((first, second) => first.localeCompare(second));
  const radarFirstRingRadius = radarRingTypes.length === 1 ? 220 : 135;
  const radarRingGap = 95;
  const radarRingRadius = new Map(
    radarRingTypes.map((relationType, index) => [
      relationType,
      radarFirstRingRadius + index * radarRingGap,
    ]),
  );
  const radarOuterRadius = Math.max(
    220,
    radarFirstRingRadius + Math.max(0, radarRingTypes.length - 1) * radarRingGap,
  );
  const radarCanvasSize = Math.max(670, (radarOuterRadius + 115) * 2);
  const radarCenter = { x: radarCanvasSize / 2, y: radarCanvasSize / 2 };
  const graphDegree = new Map<number, number>();
  allGraphEdges.forEach((relation) => {
    graphDegree.set(relation.entity_1, (graphDegree.get(relation.entity_1) || 0) + 1);
    graphDegree.set(relation.entity_2, (graphDegree.get(relation.entity_2) || 0) + 1);
  });
  const radarMaxDegree = Math.max(
    1,
    graphDegree.get(currentEntityId) || 0,
    ...radarNodes.map((node) => graphDegree.get(node.entity_id) || 0),
  );
  // Area tracks the relation count, so an entity with four times the connections
  // reads as twice as wide rather than four times as wide.
  const nodeRadiusFor = (entityId: number) => (
    15 + 15 * Math.sqrt((graphDegree.get(entityId) || 0) / radarMaxDegree)
  );
  const radarRootRadius = nodeRadiusFor(currentEntityId) + 10;
  // The SVG scales to its container, so a node's on-screen position is its
  // viewBox coordinate times the rendered scale. Measuring at hover time rather
  // than on every render keeps this off the paint path.
  const showGraphNodeCard = (
    nodeEntityId: number,
    svgX: number,
    svgTopY: number,
    svgBottomY: number,
  ) => {
    const svg = graphSvgRef.current;
    const wrapper = graphWrapperRef.current;
    if (!svg || !wrapper) return;

    const svgRect = svg.getBoundingClientRect();
    const wrapperRect = wrapper.getBoundingClientRect();
    const scale = svgRect.width / radarCanvasSize || 1;
    const offsetX = svgRect.left - wrapperRect.left;
    const offsetY = svgRect.top - wrapperRect.top;
    const topY = offsetY + svgTopY * scale;
    const halfCard = GRAPH_CARD_WIDTH / 2;
    const minX = halfCard + 8;
    const maxX = Math.max(minX, wrapperRect.width - halfCard - 8);
    // Near the top edge there is no room above the node, so the card flips under
    // it - and then it has to hang off the node's bottom, clear of its labels,
    // rather than off the same anchor it would have grown upwards from.
    const placeBelow = topY < GRAPH_CARD_MIN_SPACE_ABOVE;

    setHoveredGraphNode({
      entityId: nodeEntityId,
      x: Math.min(Math.max(offsetX + svgX * scale, minX), maxX),
      y: placeBelow ? offsetY + svgBottomY * scale : topY,
      placeBelow,
    });
  };

  const usesTypeDefaults = (candidate: { glyph_shape?: string | null; glyph_color?: number | null }) => (
    !candidate.glyph_shape && (candidate.glyph_color === null || candidate.glyph_color === undefined)
  );
  // The legend explains what a type's colour and shape mean, so a type is only
  // worth a row while something on screen is still drawn that way. An entity
  // given a custom look is identified by its own label instead.
  const graphLegendTypes = Array.from(
    new Set(
      [...(entity ? [entity] : []), ...radarNodes]
        .filter(usesTypeDefaults)
        .map((node) => node.entity_type)
        .filter(Boolean),
    ),
  ).sort((first, second) => entityTypeLabel(first).localeCompare(entityTypeLabel(second)));
  const radarNodePositions = new Map<number, { x: number; y: number }>([
    [currentEntityId, radarCenter],
  ]);
  const radarGoldenAngle = Math.PI * (3 - Math.sqrt(5));
  let radarAngularIndex = 0;
  radarRingTypes.forEach((relationType) => {
    const ringNodes = radarNodes
      .filter((node) => node.relation_type === relationType)
      .sort((first, second) => first.entity_id - second.entity_id);
    const radius = radarRingRadius.get(relationType) || radarFirstRingRadius;
    ringNodes.forEach((node) => {
      const angle = -Math.PI / 2 + radarAngularIndex * radarGoldenAngle;
      radarAngularIndex += 1;
      radarNodePositions.set(node.entity_id, {
        x: radarCenter.x + Math.cos(angle) * radius,
        y: radarCenter.y + Math.sin(angle) * radius,
      });
    });
  });

  // Edge labels are laid out up front rather than inside the render map: a short
  // edge cannot hold a pill between its two nodes, and whether a label fits also
  // depends on the labels already placed. Both need to be resolved in one pass.
  const radarEdgeLayout = (() => {
    const labelHeight = 20;
    const keepOut: { x: number; y: number; width: number; height: number }[] = [];

    radarNodePositions.forEach((position, nodeEntityId) => {
      const radius = nodeEntityId === currentEntityId
        ? radarRootRadius
        : nodeRadiusFor(nodeEntityId);
      // Node plus the name and relation lines printed under it.
      keepOut.push({
        x: position.x,
        y: position.y + 14,
        width: Math.max(radius * 2, 86),
        height: radius * 2 + 56,
      });
    });

    const collides = (
      first: { x: number; y: number; width: number; height: number },
      second: { x: number; y: number; width: number; height: number },
    ) => (
      Math.abs(first.x - second.x) * 2 < first.width + second.width &&
      Math.abs(first.y - second.y) * 2 < first.height + second.height
    );

    return radarEdges.map((relation) => {
      const sourcePosition = radarNodePositions.get(relation.entity_1);
      const targetPosition = radarNodePositions.get(relation.entity_2);
      if (!sourcePosition || !targetPosition) return null;

      const sourceIsRoot = relation.entity_1 === currentEntityId;
      const targetIsRoot = relation.entity_2 === currentEntityId;
      const isExtendedRelation = !sourceIsRoot && !targetIsRoot;
      const connectionX = targetPosition.x - sourcePosition.x;
      const connectionY = targetPosition.y - sourcePosition.y;
      const connectionLength = Math.hypot(connectionX, connectionY) || 1;
      const perpendicularX = -connectionY / connectionLength;
      const perpendicularY = connectionX / connectionLength;
      const midpointX = (sourcePosition.x + targetPosition.x) / 2;
      const midpointY = (sourcePosition.y + targetPosition.y) / 2;
      const sameEndpointEdges = radarEdges.filter((candidate) => (
        Math.min(candidate.entity_1, candidate.entity_2) ===
          Math.min(relation.entity_1, relation.entity_2) &&
        Math.max(candidate.entity_1, candidate.entity_2) ===
          Math.max(relation.entity_1, relation.entity_2)
      ));
      const parallelIndex = sameEndpointEdges.findIndex(
        (candidate) => candidate.relation_id === relation.relation_id,
      );
      const parallelOffset =
        (parallelIndex - (sameEndpointEdges.length - 1) / 2) * 34;

      let curveOffsetX = perpendicularX * parallelOffset;
      let curveOffsetY = perpendicularY * parallelOffset;
      if (isExtendedRelation) {
        const awayFromRootX = midpointX - radarCenter.x;
        const awayFromRootY = midpointY - radarCenter.y;
        const awayLength = Math.hypot(awayFromRootX, awayFromRootY);

        if (awayLength > 1) {
          curveOffsetX += (awayFromRootX / awayLength) * 72;
          curveOffsetY += (awayFromRootY / awayLength) * 72;
        } else {
          const outwardSign = perpendicularX < 0 ? -1 : 1;
          curveOffsetX += perpendicularX * outwardSign * 82;
          curveOffsetY += perpendicularY * outwardSign * 82;
        }
      }

      const controlPoint = {
        x: midpointX + curveOffsetX,
        y: midpointY + curveOffsetY,
      };
      const lineStart = pointOnCircleEdge(
        sourcePosition.x,
        sourcePosition.y,
        controlPoint.x,
        controlPoint.y,
        sourceIsRoot ? radarRootRadius : nodeRadiusFor(relation.entity_1),
      );
      const lineEnd = pointOnCircleEdge(
        targetPosition.x,
        targetPosition.y,
        controlPoint.x,
        controlPoint.y,
        targetIsRoot ? radarRootRadius : nodeRadiusFor(relation.entity_2),
      );

      // Every ring node already prints its relation to the root under its name,
      // so a pill on the root's own edges would repeat that word once per spoke -
      // which is what crowded the middle of the graph. The exception is a pair
      // joined by several relations, where the node subtitle can only show one.
      const showLabel = isExtendedRelation || sameEndpointEdges.length > 1;
      const label = showLabel ? graphLabel(relation.relation_type, 18) : "";
      const labelWidth = Math.max(46, label.length * 6.5 + 12);
      const pointAt = (t: number) => ({
        x: (1 - t) ** 2 * lineStart.x + 2 * (1 - t) * t * controlPoint.x + t ** 2 * lineEnd.x,
        y: (1 - t) ** 2 * lineStart.y + 2 * (1 - t) * t * controlPoint.y + t ** 2 * lineEnd.y,
      });
      const boxAt = (point: { x: number; y: number }) => ({
        x: point.x,
        y: point.y,
        width: labelWidth,
        height: labelHeight,
      });
      const isFree = (candidate: { x: number; y: number; width: number; height: number }) => (
        !keepOut.some((placed) => collides(candidate, placed))
      );

      // Sliding along the edge is tried before stepping off it. Edges fan out
      // from their shared endpoint, so a label that moves away from the midpoint
      // also moves into a wider gap between its neighbours - which the purely
      // perpendicular nudge could not do, since it kept every label on the same
      // crowded radius.
      const midpoint = pointAt(0.5);
      let box = boxAt(midpoint);
      let leader: { x: number; y: number } | null = null;

      if (showLabel && !isFree(box)) {
        const slid = [0.62, 0.38, 0.72, 0.28, 0.82, 0.2]
          .map((t) => boxAt(pointAt(t)))
          .find(isFree);

        if (slid) {
          box = slid;
        } else {
          // Nothing on the edge is clear, so step off it and draw a leader back.
          // Past the last step the pill stays put rather than being dropped.
          for (let step = 1; step <= 6; step += 1) {
            const shift = Math.ceil(step / 2) * 24 * (step % 2 === 0 ? -1 : 1);
            box = {
              ...box,
              x: midpoint.x + perpendicularX * shift,
              y: midpoint.y + perpendicularY * shift,
            };
            leader = midpoint;
            if (isFree(box)) break;
          }
        }
      }
      if (showLabel) keepOut.push(box);

      return {
        relation,
        color: relationColor(relation.color),
        isExtendedRelation,
        lineStart,
        lineEnd,
        controlPoint,
        label,
        showLabel,
        labelWidth,
        labelX: box.x,
        labelY: box.y,
        leader,
      };
    }).filter((edge) => edge !== null);
  })();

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
  const treeNodePositions = new Map<number, number>();
  relationTreeLayout.forEach((group) => {
    group.relations.forEach((relation, index) => {
      if (!treeNodePositions.has(relation.related_entity_id)) {
        treeNodePositions.set(relation.related_entity_id, group.entityPositions[index]);
      }
    });
  });
  const treeNodeIds = new Set([Number(entityId), ...treeNodePositions.keys()]);
  const treeCrossEdges = (worldRelations.length > 0 ? worldRelations : relations)
    .filter((relation) => (
      graphScope === "extended" &&
      relation.entity_1 !== Number(entityId) &&
      relation.entity_2 !== Number(entityId) &&
      treeNodeIds.has(relation.entity_1) &&
      treeNodeIds.has(relation.entity_2) &&
      (selectedRelationTypes.length === 0 || selectedRelationTypes.includes(relation.relation_type))
    ));
  const treeDirectedEdges = Array.from(
    [...filteredGraphRelations, ...treeCrossEdges]
      .filter((relation) => relation.directed)
      .reduce<Map<number, ApiEntityRelation>>((edges, relation) => {
        edges.set(relation.relation_id, relation);
        return edges;
      }, new Map())
      .values(),
  );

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

      <DetailPageTabBar<"lore" | "versions" | "graph">
        tabs={[
          { id: "lore", label: "Lore & Codex", icon: <BookOpen className="h-4 w-4" /> },
          { id: "versions", label: "Versions", icon: <GitBranch className="h-4 w-4" /> },
          { id: "graph", label: "Knowledge Graph", icon: <Share2 className="h-4 w-4" /> },
        ]}
        activeTab="graph"
        onChangeTab={(tabId) => {
          if (tabId === "graph") return;
          const suffix = tabId === "versions" ? "?tab=versions" : "";
          navigate(`/worlds/${worldId}/entities/${entityId}${suffix}`);
        }}
      />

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

            <section
              id="wiki-knowledge-graph"
              className={`scroll-mt-24 rounded-xl border border-white/[0.08] bg-[#0e121a] p-5 shadow-[0_22px_70px_rgba(0,0,0,0.35)] sm:p-7 ${
                isGraphExpanded
                  ? "fixed inset-3 z-50 mt-0 overflow-y-auto sm:inset-6"
                  : "mt-7"
              }`}
            >
              <div className="mb-5 border-b border-white/[0.08] pb-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-serif text-2xl font-bold text-white">Knowledge Graph</h2>
                    <p className="mt-1 text-xs text-[#858a9b]">
                      A visual map of connections active at {currentVersionLabel}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenGraphMenu(null);
                      setIsGraphExpanded((current) => !current);
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#aeb3c3] transition hover:border-[#8d74ff]/50 hover:bg-[#8d74ff]/10 hover:text-white"
                    aria-label={isGraphExpanded ? "Exit expanded graph" : "Expand knowledge graph"}
                    title={isGraphExpanded ? "Exit expanded view (Esc)" : "Expand graph"}
                  >
                    {isGraphExpanded
                      ? <Minimize2 className="h-4 w-4" />
                      : <Maximize2 className="h-4 w-4" />}
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenGraphMenu((current) => current === "layout" ? null : "layout")}
                      className="flex h-9 min-w-40 items-center justify-between gap-3 rounded-lg border border-[#00b4d8]/30 bg-[#00b4d8]/10 px-3 text-left text-xs text-[#8de7f2] shadow-[0_2px_8px_rgba(0,180,216,0.1)] transition hover:border-[#00b4d8]/55 hover:bg-[#00b4d8]/15"
                      aria-expanded={openGraphMenu === "layout"}
                    >
                      <span>
                        <span className="text-[#78bfc9]">Graph Type:</span>{" "}
                        <strong className="text-[#a7edf5]">
                          {graphLayout === "tree" ? "Tree" : "Radar"}
                        </strong>
                      </span>
                      <ChevronRight className={`h-3.5 w-3.5 text-[#8de7f2] transition ${openGraphMenu === "layout" ? "-rotate-90" : "rotate-90"}`} />
                    </button>
                    {openGraphMenu === "layout" && (
                      <div className="absolute left-0 top-11 z-30 w-52 rounded-xl border border-white/10 bg-[#11151e] p-2 shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
                        {([
                          ["tree", "Tree"],
                          ["radar", "Radar"],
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
                            {graphLayout === value && <Check className="h-3.5 w-3.5 text-[#65ddeb]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenGraphMenu((current) => current === "scope" ? null : "scope")}
                      className="flex h-9 min-w-44 items-center justify-between gap-3 rounded-lg border border-[#00b4d8]/30 bg-[#00b4d8]/10 px-3 text-left text-xs text-[#8de7f2] shadow-[0_2px_8px_rgba(0,180,216,0.1)] transition hover:border-[#00b4d8]/55 hover:bg-[#00b4d8]/15"
                      aria-expanded={openGraphMenu === "scope"}
                    >
                      <span>
                        <span className="text-[#78bfc9]">Scope:</span>{" "}
                        <strong className="text-[#a7edf5]">
                          {graphScope === "direct" ? "Direct only" : "Extended"}
                        </strong>
                      </span>
                      <ChevronRight className={`h-3.5 w-3.5 text-[#8de7f2] transition ${openGraphMenu === "scope" ? "-rotate-90" : "rotate-90"}`} />
                    </button>
                    {openGraphMenu === "scope" && (
                      <div className="absolute left-0 top-11 z-30 w-64 rounded-xl border border-white/10 bg-[#11151e] p-2 shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
                        {([
                          ["direct", "Direct only", "Relations touching this entity"],
                          ["extended", "Extended", "Also show relations between visible nodes"],
                        ] as const).map(([value, label, description]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => {
                              setGraphScope(value);
                              setOpenGraphMenu(null);
                            }}
                            className="flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-white/[0.06]"
                          >
                            <span>
                              <span className="block text-xs font-semibold text-[#d4d1dc]">{label}</span>
                              <span className="mt-0.5 block text-[10px] leading-4 text-[#777d8e]">{description}</span>
                            </span>
                            {graphScope === value && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#65ddeb]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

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
                        {graphLayout === "radar"
                          ? `${radarRingTypes.length} relation rings · ${radarNodes.length} nodes · ${radarEdges.length} edges`
                          : `${filteredGraphRelations.length} branches · ${treeCrossEdges.length} cross-links`}
                      </Badge>
                  </>
                </div>
              </div>

              {graphLayout === "radar" && (radarNodes.length > 0 ? (
                <div ref={graphWrapperRef} className="relative rounded-lg border border-white/[0.08] bg-[#090c12]">
                  <div className="overflow-x-auto">
                  <svg
                    ref={graphSvgRef}
                    viewBox={`0 0 ${radarCanvasSize} ${radarCanvasSize}`}
                    className="min-w-[720px] w-full"
                    role="img"
                    aria-label={`Knowledge graph for ${entity.name}`}
                  >
                    <defs>
                      <radialGradient id="wiki-graph-background" cx="50%" cy="50%" r="70%">
                        <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.09" />
                        <stop offset="100%" stopColor="#090c12" stopOpacity="0" />
                      </radialGradient>
                      {radarEdges.filter((relation) => relation.directed).map((relation) => {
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

                    <rect width={radarCanvasSize} height={radarCanvasSize} fill="url(#wiki-graph-background)" />
                    {radarRingTypes.map((relationType) => {
                      const radius = radarRingRadius.get(relationType) || radarFirstRingRadius;
                      const ringNode = radarNodes.find((node) => node.relation_type === relationType);
                      const color = relationColor(ringNode?.color ?? 0x8D74FF);

                      return (
                        <circle
                          key={`radar-ring-${relationType}`}
                          aria-hidden="true"
                          cx={radarCenter.x}
                          cy={radarCenter.y}
                          r={radius}
                          fill="none"
                          stroke={color}
                          strokeOpacity="0.34"
                          strokeWidth="1.5"
                          strokeDasharray="4 7"
                        />
                      );
                    })}

                    {radarEdgeLayout.map((edge) => {
                      const {
                        relation,
                        color,
                        isExtendedRelation,
                        lineStart,
                        lineEnd,
                        controlPoint,
                        label,
                        showLabel,
                        labelWidth,
                        labelX,
                        labelY,
                        leader,
                      } = edge;

                      return (
                        <g key={`edge-${relation.relation_id}`}>
                          <title>{`${relation.relation_type}${relation.directed ? " · directed" : ""}`}</title>
                          <path
                            d={`M ${lineStart.x} ${lineStart.y} Q ${controlPoint.x} ${controlPoint.y} ${lineEnd.x} ${lineEnd.y}`}
                            fill="none"
                            stroke={color}
                            strokeOpacity="0.72"
                            strokeWidth="2"
                            strokeDasharray={isExtendedRelation ? "6 5" : undefined}
                            markerEnd={relation.directed ? `url(#wiki-graph-arrow-${relation.relation_id})` : undefined}
                          />
                          {showLabel && (<>
                          {leader && (
                            <line
                              x1={leader.x}
                              y1={leader.y}
                              x2={labelX}
                              y2={labelY}
                              stroke={color}
                              strokeOpacity="0.4"
                              strokeWidth="1"
                            />
                          )}
                          <rect
                            x={labelX - labelWidth / 2}
                            y={labelY - 10}
                            width={labelWidth}
                            height="20"
                            rx="10"
                            fill="#0d1119"
                            fillOpacity="0.94"
                            stroke={color}
                            strokeOpacity="0.62"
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
                          </>)}
                        </g>
                      );
                    })}

                    {radarNodes.map((node) => {
                      const position = radarNodePositions.get(node.entity_id);
                      if (!position) return null;
                      const { x, y } = position;
                      const visual = entityVisual(node);
                      const radius = nodeRadiusFor(node.entity_id);
                      const degree = graphDegree.get(node.entity_id) || 0;
                      const relatedUrl = `/worlds/${worldId}/entities/${node.entity_id}/wiki${
                        versionQuery ? `?version=${encodeURIComponent(versionQuery)}` : ""
                      }`;

                      return (
                        <g
                          key={`node-${node.entity_id}`}
                          role="link"
                          tabIndex={0}
                          aria-label={`Open ${node.name}, ${entityTypeLabel(node.entity_type)}, ${degree} relation${degree === 1 ? "" : "s"}, ${node.relation_type} ring`}
                          className="cursor-pointer outline-none"
                          onClick={() => navigate(relatedUrl)}
                          onMouseEnter={() => showGraphNodeCard(node.entity_id, x, y - radius, y + radius + 32)}
                          onMouseLeave={() => setHoveredGraphNode(null)}
                          onFocus={() => showGraphNodeCard(node.entity_id, x, y - radius, y + radius + 32)}
                          onBlur={() => setHoveredGraphNode(null)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              navigate(relatedUrl);
                            }
                          }}
                        >
                          <EntityGlyph
                            shape={visual.shape}
                            x={x}
                            y={y}
                            radius={radius + 3}
                            color="#090c12"
                            strokeWidth={4}
                            fillOpacity={0.9}
                          />
                          <EntityGlyph
                            shape={visual.shape}
                            x={x}
                            y={y}
                            radius={radius}
                            color={visual.color}
                          />
                          <text
                            x={x}
                            y={y + radius + 15}
                            textAnchor="middle"
                            fill="#f0edf5"
                            fontSize="11"
                            fontWeight="700"
                          >
                            {graphLabel(node.name, 14)}
                          </text>
                          <text
                            x={x}
                            y={y + radius + 28}
                            textAnchor="middle"
                            fill="#858a9b"
                            fontSize="9"
                          >
                            {graphLabel(node.relation_type, 14)}
                          </text>
                        </g>
                      );
                    })}

                    <g>
                      <title>{`${entity.name} · ${entityTypeLabel(entity.entity_type)} · ${graphDegree.get(currentEntityId) || 0} relations · you are here`}</title>
                      <circle
                        cx={radarCenter.x}
                        cy={radarCenter.y}
                        r={radarRootRadius + 9}
                        fill="none"
                        stroke="#8d74ff"
                        strokeOpacity="0.55"
                        strokeWidth="1.5"
                        strokeDasharray="4 5"
                      />
                      <EntityGlyph
                        shape={entityVisual(entity).shape}
                        x={radarCenter.x}
                        y={radarCenter.y}
                        radius={radarRootRadius + 3}
                        color="#090c12"
                        strokeWidth={4}
                        fillOpacity={0.9}
                      />
                      <EntityGlyph
                        shape={entityVisual(entity).shape}
                        x={radarCenter.x}
                        y={radarCenter.y}
                        radius={radarRootRadius}
                        color={entityVisual(entity).color}
                        strokeWidth={2.5}
                        fillOpacity={0.42}
                      />
                      <text
                        x={radarCenter.x}
                        y={radarCenter.y + radarRootRadius + 26}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="12.5"
                        fontWeight="800"
                      >
                        {graphLabel(entity.name, 16)}
                      </text>
                      <text
                        x={radarCenter.x}
                        y={radarCenter.y + radarRootRadius + 40}
                        textAnchor="middle"
                        fill="#aaa0c8"
                        fontSize="9.5"
                        fontWeight="600"
                      >
                        You are here
                      </text>
                    </g>
                  </svg>
                  </div>

                  {(() => {
                    if (!hoveredGraphNode) return null;

                    const hovered = worldEntityMetadata.get(hoveredGraphNode.entityId);
                    const node = radarNodes.find((candidate) => candidate.entity_id === hoveredGraphNode.entityId);
                    if (!hovered || !node) return null;

                    const thumbnail = hovered.images?.[0];
                    const visual = entityVisual(node);
                    const summary = stripMarkdown(hovered.description || "").slice(0, 180);

                    return (
                      <div
                        className="pointer-events-none absolute z-20 rounded-xl border border-white/[0.12] bg-[#11151e]/97 p-3 shadow-xl shadow-black/60 backdrop-blur-sm"
                        style={{
                          width: GRAPH_CARD_WIDTH,
                          left: hoveredGraphNode.x,
                          top: hoveredGraphNode.y,
                          transform: hoveredGraphNode.placeBelow
                            ? "translate(-50%, 14px)"
                            : "translate(-50%, calc(-100% - 14px))",
                        }}
                      >
                        <div className="flex gap-3">
                          {thumbnail ? (
                            <img
                              src={thumbnail.image_url}
                              alt={thumbnail.alt || hovered.name}
                              className="h-16 w-16 shrink-0 rounded-lg border border-white/10 object-cover"
                            />
                          ) : (
                            <div
                              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-white/10"
                              style={{ backgroundColor: `${visual.color}1f` }}
                            >
                              <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
                                <EntityGlyph
                                  shape={visual.shape}
                                  x={17}
                                  y={17}
                                  radius={12}
                                  color={visual.color}
                                  strokeWidth={2}
                                />
                              </svg>
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-white">{hovered.name}</p>
                            <div className="mt-1 flex items-center gap-1.5">
                              <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true" className="shrink-0">
                                <EntityGlyph
                                  shape={visual.shape}
                                  x={5.5}
                                  y={5.5}
                                  radius={4}
                                  color={visual.color}
                                  strokeWidth={1.3}
                                />
                              </svg>
                              <span className="truncate text-[11px] font-semibold text-[#a2a7b8]">
                                {entityTypeLabel(hovered.entity_type)}
                              </span>
                              <span className="text-[11px] text-[#5d6377]">·</span>
                              <span className="shrink-0 text-[11px] text-[#858a9b]">
                                {node.relation_type}
                              </span>
                            </div>
                          </div>
                        </div>

                        <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#b6bac9]">
                          {summary
                            ? `${summary}${(hovered.description || "").length > 180 ? "…" : ""}`
                            : "No description yet."}
                        </p>

                        <div className="mt-2.5 flex items-center gap-1.5 border-t border-white/[0.08] pt-2">
                          <ArrowUpRight className="h-3 w-3 text-[#8d74ff]" />
                          <span className="text-[10.5px] font-semibold text-[#8d74ff]">
                            Click to open this entry
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="pointer-events-none absolute right-3 top-3 w-[176px] rounded-lg border border-white/[0.09] bg-[#0d1119]/90 p-3 shadow-lg shadow-black/40 backdrop-blur-sm">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7d8395]">
                      Entity type
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {graphLegendTypes.map((entityType) => {
                        const visual = entityTypeVisual(entityType);

                        return (
                          <li key={`legend-${entityType}`} className="flex items-center gap-2">
                            <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true" className="shrink-0">
                              <EntityGlyph
                                shape={visual.shape}
                                x={7.5}
                                y={7.5}
                                radius={5.6}
                                color={visual.color}
                                strokeWidth={1.5}
                              />
                            </svg>
                            <span className="truncate text-[11px] font-semibold text-[#d6d9e3]">
                              {entityTypeLabel(entityType)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="mt-2.5 flex items-center gap-2 border-t border-white/[0.07] pt-2">
                      <svg width="32" height="16" viewBox="0 0 32 16" aria-hidden="true" className="shrink-0">
                        <circle cx="5" cy="8" r="3" fill="#8b93a7" fillOpacity="0.22" stroke="#8b93a7" strokeWidth="1.3" />
                        <circle cx="21" cy="8" r="6.5" fill="#8b93a7" fillOpacity="0.22" stroke="#8b93a7" strokeWidth="1.3" />
                      </svg>
                      <span className="text-[10px] leading-tight text-[#7d8395]">More relations</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-white/10 bg-[#090c12] px-5 py-10 text-center">
                  <Network className="mx-auto h-9 w-9 text-[#626879]" />
                  <p className="mt-3 text-sm font-semibold text-[#a6aaba]">
                    {hasActiveGraphFilters ? "No connections match these filters" : "No graph connections yet"}
                  </p>
                  <p className="mt-1 text-xs text-[#707687]">
                    {hasActiveGraphFilters
                      ? "Reset the filters to show every documented connection."
                      : "Add relations to build this entity's knowledge graph."}
                  </p>
                  {hasActiveGraphFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRelationTypes([]);
                        setSelectedEntityTypes([]);
                      }}
                      className="mt-4 rounded-lg border border-[#8d74ff]/35 bg-[#8d74ff]/10 px-3 py-2 text-xs font-bold text-[#cfc5ff] hover:bg-[#8d74ff]/20"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ))}

              {graphLayout === "tree" && (relationTreeLayout.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#090c12]">
                  <div className="grid min-w-[880px] grid-cols-3 border-b border-white/[0.07] bg-white/[0.025] px-8 py-2.5 text-center text-[10px] font-bold uppercase tracking-[0.16em] text-[#74798a]">
                    <span>Current entity</span>
                    <span>Relation type</span>
                    <span>Related entity</span>
                  </div>
                  <svg
                    viewBox={`0 0 1120 ${relationTreeHeight}`}
                    className="min-w-[880px] w-full"
                    role="img"
                    aria-label={`Relation tree for ${entity.name}`}
                  >
                    <defs>
                      <linearGradient id="wiki-relation-tree-background" x1="0" x2="1">
                        <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.06" />
                        <stop offset="50%" stopColor="#00b4d8" stopOpacity="0.025" />
                        <stop offset="100%" stopColor="#090c12" stopOpacity="0" />
                      </linearGradient>
                      {treeDirectedEdges.map((relation) => {
                          const color = relationColor(relation.color);
                          return (
                            <marker
                              key={`tree-marker-${relation.relation_id}`}
                              id={`wiki-tree-arrow-${relation.relation_id}`}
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
                    <rect width="1120" height={relationTreeHeight} fill="url(#wiki-relation-tree-background)" />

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
                            const isOutgoing = relation.entity_1 === entity.entity_id;
                            const arrowMarker = `url(#wiki-tree-arrow-${relation.relation_id})`;
                            return (
                              <g key={`tree-line-${relation.relation_id}`}>
                                <polyline
                                  points={`545,${group.relationY} 616,${group.relationY} 616,${entityY}`}
                                  fill="none"
                                  stroke={color}
                                  strokeOpacity="0.62"
                                  strokeWidth="2"
                                />
                                <line
                                  x1={isOutgoing || !relation.directed ? 616 : 685}
                                  y1={entityY}
                                  x2={isOutgoing || !relation.directed ? 685 : 616}
                                  y2={entityY}
                                  stroke={color}
                                  strokeOpacity="0.62"
                                  strokeWidth="2"
                                  markerEnd={relation.directed ? arrowMarker : undefined}
                                />
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}

                    {treeCrossEdges.map((relation, index) => {
                      const sourceY = treeNodePositions.get(relation.entity_1);
                      const targetY = treeNodePositions.get(relation.entity_2);
                      if (sourceY === undefined || targetY === undefined) return null;

                      const color = relationColor(relation.color);
                      const routeX = 930 + (index % 5) * 18;
                      const label = graphLabel(relation.relation_type, 14);
                      const labelWidth = Math.max(52, label.length * 6 + 14);
                      const labelX = routeX + 10 + labelWidth / 2;
                      const labelY = (sourceY + targetY) / 2;

                      return (
                        <g key={`tree-cross-edge-${relation.relation_id}`}>
                          <title>{relation.relation_type}</title>
                          <path
                            d={`M 885 ${sourceY} C ${routeX} ${sourceY}, ${routeX} ${targetY}, 885 ${targetY}`}
                            fill="none"
                            stroke={color}
                            strokeOpacity="0.72"
                            strokeWidth="2"
                            strokeDasharray="6 5"
                            markerEnd={relation.directed
                              ? `url(#wiki-tree-arrow-${relation.relation_id})`
                              : undefined}
                          />
                          <rect
                            x={labelX - labelWidth / 2}
                            y={labelY - 9}
                            width={labelWidth}
                            height="18"
                            rx="9"
                            fill="#11151e"
                            stroke={color}
                            strokeOpacity="0.5"
                          />
                          <text
                            x={labelX}
                            y={labelY + 3}
                            textAnchor="middle"
                            fill={color}
                            fontSize="9"
                            fontWeight="700"
                          >
                            {label}
                          </text>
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
                  <p className="mt-3 text-sm font-semibold text-[#a6aaba]">
                    {hasActiveGraphFilters ? "No connections match these filters" : "No documented relations"}
                  </p>
                  <p className="mt-1 text-xs text-[#707687]">
                    {hasActiveGraphFilters
                      ? "Reset the filters to show every documented connection."
                      : "New relationships will appear here as tree branches."}
                  </p>
                  {hasActiveGraphFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRelationTypes([]);
                        setSelectedEntityTypes([]);
                      }}
                      className="mt-4 rounded-lg border border-[#8d74ff]/35 bg-[#8d74ff]/10 px-3 py-2 text-xs font-bold text-[#cfc5ff] hover:bg-[#8d74ff]/20"
                    >
                      Reset filters
                    </button>
                  )}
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
