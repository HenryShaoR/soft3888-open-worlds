import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Check, ChevronRight, GitBranch, Maximize2, Minimize2, Network } from "lucide-react";
import { EntityGlyph } from "./EntityGlyph";
import { Badge } from "../UI/Badge";
import { entityTypeLabel, entityTypeVisual, entityVisual, type ApiEntity, type ApiEntityRelation } from "./entityConstants";

interface GraphEntityRelation extends ApiEntityRelation {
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

type GraphLayout = "tree" | "radar";
type GraphScope = "direct" | "extended";

const TREE_RELATION_COLORS = [
  "#5dd9e8", "#f5bc62", "#f5829c", "#7cdda5",
  "#83aaff", "#d79bf2", "#f4976b", "#c8d96f",
];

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

function normaliseGraphRelations(
  rawRelations: ApiEntityRelation[],
  currentEntityId: number,
): GraphEntityRelation[] {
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

interface EntityKnowledgeGraphProps {
  worldId: string;
  entity: ApiEntity;
  relations: ApiEntityRelation[];
  versionQuery: string | null;
  currentVersionLabel: string;
  isLoadingRelations: boolean;
  relationsError: string | null;
}

export function EntityKnowledgeGraph({
  worldId, entity, relations: rawRelations, versionQuery, currentVersionLabel,
  isLoadingRelations, relationsError,
}: EntityKnowledgeGraphProps) {
  const navigate = useNavigate();
  const entityId = entity.entity_id;
  const relations = normaliseGraphRelations(rawRelations, entityId);
  const graphWrapperRef = useRef<HTMLDivElement>(null);
  const graphSvgRef = useRef<SVGSVGElement>(null);
  const [hoveredGraphNode, setHoveredGraphNode] = useState<{
    entityId: number;
    x: number;
    y: number;
    placeBelow: boolean;
  } | null>(null);

  const [worldRelations, setWorldRelations] = useState<ApiEntityRelation[]>([]);
  const [worldEntities, setWorldEntities] = useState<ApiEntity[]>([]);
  const [graphLayout, setGraphLayout] = useState<GraphLayout>("radar");
  const [graphScope, setGraphScope] = useState<GraphScope>("direct");
  const [openGraphMenu, setOpenGraphMenu] = useState<"layout" | "scope" | "relation" | "entity" | null>(null);
  const [selectedRelationTypes, setSelectedRelationTypes] = useState<string[]>([]);
  const [draftRelationTypes, setDraftRelationTypes] = useState<string[]>([]);
  const [selectedEntityTypes, setSelectedEntityTypes] = useState<string[]>([]);
  const [draftEntityTypes, setDraftEntityTypes] = useState<string[]>([]);
  const [isGraphExpanded, setIsGraphExpanded] = useState(false);
  const [isLoadingGraph, setIsLoadingGraph] = useState(true);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (versionQuery) params.set("version", versionQuery);

    async function loadGraph() {
      setIsLoadingGraph(true);
      setGraphError(null);
      try {
        const relationParams = params.toString();
        const entityParams = new URLSearchParams(params);
        entityParams.set("limit", "200");
        const options = { credentials: "include" as const, signal: controller.signal };
        const [relationsResponse, entitiesResponse] = await Promise.all([
          fetch(`${API_URL}/worlds/${worldId}/relations?${relationParams}`, options),
          fetch(`${API_URL}/worlds/${worldId}/entities?${entityParams}`, options),
        ]);
        if (!relationsResponse.ok || !entitiesResponse.ok) {
          throw new Error("Unable to load the full graph. Available direct connections are shown below.");
        }
        const [relationsData, entitiesData] = await Promise.all([
          relationsResponse.json(), entitiesResponse.json(),
        ]);
        if (controller.signal.aborted) return;
        setWorldRelations(relationsData.relations || []);
        setWorldEntities(entitiesData.entities || []);
      } catch (error) {
        if (controller.signal.aborted) return;
        setGraphError(error instanceof Error ? error.message : "Unable to load the graph.");
      } finally {
        if (!controller.signal.aborted) setIsLoadingGraph(false);
      }
    }
    void loadGraph();
    return () => controller.abort();
  }, [API_URL, worldId, versionQuery, retryKey]);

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
    filteredGraphRelations.reduce<Map<string, GraphEntityRelation[]>>((groups, relation) => {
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
  const treeRelationLegend = Array.from(
    [...filteredGraphRelations, ...treeCrossEdges].reduce<Map<string, Set<number>>>((types, relation) => {
      const ids = types.get(relation.relation_type) || new Set<number>();
      ids.add(relation.relation_id);
      types.set(relation.relation_type, ids);
      return types;
    }, new Map()),
  )
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([label, ids]) => ({ label, count: ids.size }));
  // Use all available types so filtering or changing scope does not change their colors.
  const treeRelationColors = new Map(
    Array.from(new Set(allGraphEdges.map((relation) => relation.relation_type)))
      .sort((first, second) => first.localeCompare(second))
      .map((type, index) => [
        type,
        TREE_RELATION_COLORS[index] || `hsl(${(index * 137.508) % 360} 70% 72%)`,
      ]),
  );
  const treeCanvasWidth = treeCrossEdges.length > 0 ? 1200 : 1120;

  return (
    <section
      id="wiki-knowledge-graph"
      className={`scroll-mt-24 rounded-xl border border-white/[0.08] bg-[#0e121a] p-5 shadow-[0_22px_70px_rgba(0,0,0,0.35)] sm:p-7 ${
        isGraphExpanded
          ? "fixed inset-3 z-50 mt-0 overflow-y-auto sm:inset-6"
          : ""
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

      {(graphError || relationsError) && (
        <div role="alert" className="mb-4 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] p-4 text-sm text-rose-200">
          {relationsError || graphError}
          {graphError && <button type="button" onClick={() => setRetryKey((key) => key + 1)} className="ml-3 font-semibold underline">Retry</button>}
        </div>
      )}
      {isLoadingGraph || isLoadingRelations ? (
        <div role="status" className="flex h-64 items-center justify-center rounded-lg border border-white/10 bg-[#090c12] text-sm text-[#a6aaba]">
          Loading knowledge graph…
        </div>
      ) : (
        <>
          {graphLayout === "radar" && (radarNodes.length > 0 ? (
            <div ref={graphWrapperRef} className="relative rounded-lg border border-white/[0.08] bg-[#090c12]">
              <div className="overflow-x-auto">
              <svg
                ref={graphSvgRef}
                viewBox={`0 0 ${radarCanvasSize} ${radarCanvasSize}`}
                className="min-w-[480px] w-full"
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
                        </>
          )}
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
                  const relatedUrl = `/worlds/${worldId}/entities/${node.entity_id}${
                    versionQuery ? `?tab=graph&version=${encodeURIComponent(versionQuery)}` : "?tab=graph"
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
            <div className="rounded-lg border border-white/[0.08] bg-[#090c12]">
              <div className="border-b border-white/[0.07] bg-white/[0.025] p-4">
                <h3 className="text-xs font-bold text-[#d6d3df]">Relation types</h3>
                <p className="mt-1 text-xs leading-5 text-[#858a9b]">
                  Colored dots label each relation type. Arrows show direction; dashed lines connect related entities.
                </p>
                <ul aria-label="Relation type legend" className="mt-3 flex flex-wrap gap-2">
                  {treeRelationLegend.map((item) => (
                    <li key={item.label} className="flex max-w-full items-start gap-2 px-1 py-1 text-xs">
                      <span
                        aria-hidden="true"
                        className="mt-1 h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: treeRelationColors.get(item.label) }}
                      />
                      <span className="min-w-0 break-words leading-5 text-[#e5e1ec]">{item.label}</span>
                      <span className="shrink-0 leading-5 text-[#858a9b]" aria-label={`${item.count} connections`}>×{item.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${treeCanvasWidth} ${relationTreeHeight}`}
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
                      const color = treeRelationColors.get(relation.relation_type);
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
                <rect width={treeCanvasWidth} height={relationTreeHeight} fill="url(#wiki-relation-tree-background)" />

                {relationTreeLayout.map((group) => {
                  const groupColor = treeRelationColors.get(group.relationType);
                  return (
                    <g key={`tree-lines-${group.relationType}`}>
                      <polyline
                        points={`215,${relationTreeRootY} 284,${relationTreeRootY} 284,${group.relationY} 616,${group.relationY}`}
                        fill="none"
                        stroke={groupColor}
                        strokeOpacity="0.55"
                        strokeWidth="2"
                      />
                      {group.relations.map((relation, index) => {
                        const entityY = group.entityPositions[index];
                        const color = treeRelationColors.get(relation.relation_type);
                        const isOutgoing = relation.entity_1 === entity.entity_id;
                        const arrowMarker = `url(#wiki-tree-arrow-${relation.relation_id})`;
                        return (
                          <g key={`tree-line-${relation.relation_id}`}>
                            <title>{`${relation.entity_1_name || `Entity #${relation.entity_1}`} ${relation.directed ? "→" : "↔"} ${relation.entity_2_name || `Entity #${relation.entity_2}`}: ${relation.relation_type}`}</title>
                            <polyline
                              points={`616,${group.relationY} 616,${entityY}`}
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

                  const color = treeRelationColors.get(relation.relation_type);
                  const routeX = 930 + (index % 5) * 18;
                  const label = graphLabel(relation.relation_type, 18);
                  const dotX = 885 * 0.25 + routeX * 0.75;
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
                      <circle
                        cx={dotX}
                        cy={labelY}
                        r="6"
                        fill={color}
                        stroke="#090c12"
                        strokeWidth="3"
                      />
                      <text
                        x={dotX + 13}
                        y={labelY + 4}
                        fill={color}
                        stroke="#090c12"
                        strokeWidth="5"
                        strokeLinejoin="round"
                        paintOrder="stroke"
                        fontSize="11"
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
                  const color = treeRelationColors.get(group.relationType);
                  return (
                    <g key={`tree-type-${group.relationType}`}>
                      <title>{`${group.relationType} · ${group.relations.length} connections`}</title>
                      <circle
                        cx="350"
                        cy={group.relationY}
                        r="8"
                        fill={color}
                        stroke="#090c12"
                        strokeWidth="3"
                      />
                      <text
                        x="368"
                        y={group.relationY + 4}
                        fill={color}
                        stroke="#090c12"
                        strokeWidth="6"
                        strokeLinejoin="round"
                        paintOrder="stroke"
                        fontSize="12"
                        fontWeight="700"
                      >
                        {graphLabel(group.relationType, 30)}
                      </text>
                    </g>
                  );
                })}

                {relationTreeLayout.flatMap((group) =>
                  group.relations.map((relation, index) => {
                    const y = group.entityPositions[index];
                    const color = treeRelationColors.get(relation.relation_type);
                    const isOutgoing = relation.directed && relation.entity_1 === entity.entity_id;
                    const directionLabel = relation.directed
                      ? isOutgoing ? "Outgoing →" : "← Incoming"
                      : "Undirected";
                    const relatedUrl = `/worlds/${worldId}/entities/${relation.related_entity_id}${
                      versionQuery ? `?tab=graph&version=${encodeURIComponent(versionQuery)}` : "?tab=graph"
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
                        <title>{`${relation.related_entity_name} · ${relation.relation_type} · ${directionLabel}`}</title>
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
        </>
      )}
    </section>
  );
}
