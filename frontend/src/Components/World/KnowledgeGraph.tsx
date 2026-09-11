import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  GitBranch,
  Maximize2,
  Minus,
  Network,
  Plus,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { EntityGlyph } from "./EntityGlyph";
import {
  entityTypeLabel,
  entityTypeVisual,
  entityVisual,
  hexFromRgbInt,
  type ApiEntity,
  type ApiEntityRelation,
} from "./entityConstants";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const WIDTH = 900;
const HEIGHT = 520;
const ITERATIONS = 340;
const REPULSION = 65000;
const SPRING = 0.0009;
const IDEAL_EDGE = 175;
const MARGIN = 60;
const LEGEND_WIDTH = 260;
const LEGEND_HEIGHT = 230;
const LABEL_SPREAD = 1.55;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3.2;
const CARD_WIDTH = 268;
const CARD_HEIGHT = 172;

// Node sizing constants - entities with more relations are significantly bigger
const MIN_NODE_RADIUS = 14;
const MAX_NODE_RADIUS = 34;

interface Placed {
  entity: ApiEntity;
  x: number;
  y: number;
  radius: number;
  degree: number;
}

interface View {
  x: number;
  y: number;
  k: number;
}

const IDENTITY: View = { x: 0, y: 0, k: 1 };

function forceLayout(
  entities: ApiEntity[],
  edges: ApiEntityRelation[],
  degrees: Map<number, number>,
  reserveLegend: boolean,
  focusEntityId?: number,
): Placed[] {
  const count = entities.length;
  const index = new Map(entities.map((entity, position) => [entity.entity_id, position]));
  const maxDegree = Math.max(1, ...entities.map((entity) => degrees.get(entity.entity_id) || 0));

  const xs = new Array<number>(count);
  const ys = new Array<number>(count);
  const focusIndex = focusEntityId !== undefined ? index.get(focusEntityId) : undefined;

  for (let i = 0; i < count; i += 1) {
    if (i === focusIndex) {
      xs[i] = WIDTH / 2;
      ys[i] = HEIGHT / 2;
    } else {
      const angle = (i / Math.max(1, count - (focusIndex !== undefined ? 1 : 0))) * Math.PI * 2;
      const radiusX = WIDTH * (focusIndex !== undefined ? 0.32 : 0.28);
      const radiusY = HEIGHT * (focusIndex !== undefined ? 0.34 : 0.31);
      xs[i] = WIDTH / 2 + Math.cos(angle) * radiusX;
      ys[i] = HEIGHT / 2 + Math.sin(angle) * radiusY;
    }
  }

  const links = edges
    .map((edge) => [index.get(edge.entity_1), index.get(edge.entity_2)])
    .filter((pair): pair is [number, number] => pair[0] !== undefined && pair[1] !== undefined && pair[0] !== pair[1]);

  for (let step = 0; step < ITERATIONS; step += 1) {
    const cooling = 1 - step / ITERATIONS;
    const dx = new Array<number>(count).fill(0);
    const dy = new Array<number>(count).fill(0);

    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        let vx = xs[i] - xs[j];
        let vy = ys[i] - ys[j];
        let distance = Math.hypot(vx / LABEL_SPREAD, vy);
        if (distance < 0.01) {
          vx = ((i % 7) - 3) * 0.5 + 0.1;
          vy = ((j % 5) - 2) * 0.5 + 0.1;
          distance = Math.hypot(vx, vy) || 1;
        }
        const push = REPULSION / (distance * distance);
        dx[i] += (vx / distance) * push;
        dy[i] += (vy / distance) * push;
        dx[j] -= (vx / distance) * push;
        dy[j] -= (vy / distance) * push;
      }
    }

    links.forEach(([a, b]) => {
      const vx = xs[b] - xs[a];
      const vy = ys[b] - ys[a];
      const distance = Math.hypot(vx, vy) || 1;
      const pull = (distance - IDEAL_EDGE) * SPRING * distance;
      dx[a] += (vx / distance) * pull;
      dy[a] += (vy / distance) * pull;
      dx[b] -= (vx / distance) * pull;
      dy[b] -= (vy / distance) * pull;
    });

    for (let i = 0; i < count; i += 1) {
      if (i === focusIndex) {
        dx[i] += (WIDTH / 2 - xs[i]) * 0.08;
        dy[i] += (HEIGHT / 2 - ys[i]) * 0.08;
      } else {
        dx[i] += (WIDTH / 2 - xs[i]) * 0.0035;
        dy[i] += (HEIGHT / 2 - ys[i]) * 0.0035;
      }

      const move = Math.hypot(dx[i], dy[i]);
      const capped = Math.min(move, 22) * cooling;
      if (move > 0.001) {
        xs[i] += (dx[i] / move) * capped;
        ys[i] += (dy[i] / move) * capped;
      }
      xs[i] = Math.min(Math.max(xs[i], MARGIN), WIDTH - MARGIN);
      ys[i] = Math.min(Math.max(ys[i], MARGIN), HEIGHT - MARGIN);

      if (reserveLegend && xs[i] > WIDTH - LEGEND_WIDTH && ys[i] < LEGEND_HEIGHT) {
        if (WIDTH - LEGEND_WIDTH - xs[i] > ys[i] - LEGEND_HEIGHT) {
          xs[i] = WIDTH - LEGEND_WIDTH;
        } else {
          ys[i] = LEGEND_HEIGHT;
        }
      }
    }
  }

  return entities.map((entity, i) => {
    const degree = degrees.get(entity.entity_id) || 0;
    const isFocus = entity.entity_id === focusEntityId;
    const degreeRatio = maxDegree > 1 ? degree / maxDegree : 0.3;
    // Visually scale radius: nodes with more relations are significantly bigger
    const radius = Math.round(
      MIN_NODE_RADIUS + (MAX_NODE_RADIUS - MIN_NODE_RADIUS) * Math.sqrt(degreeRatio) + (isFocus ? 4 : 0),
    );

    return {
      entity,
      x: xs[i],
      y: ys[i],
      radius,
      degree,
    };
  });
}

function summarise(value: string) {
  const flat = value
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*|__|`|\*/g, "")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > 165 ? `${flat.slice(0, 164)}…` : flat;
}

function pointOnCurve(
  start: { x: number; y: number },
  control: { x: number; y: number },
  end: { x: number; y: number },
  t: number,
) {
  return {
    x: (1 - t) ** 2 * start.x + 2 * (1 - t) * t * control.x + t ** 2 * end.x,
    y: (1 - t) ** 2 * start.y + 2 * (1 - t) * t * control.y + t ** 2 * end.y,
  };
}

function trim(from: { x: number; y: number }, toward: { x: number; y: number }, radius: number) {
  const distance = Math.hypot(toward.x - from.x, toward.y - from.y) || 1;
  return {
    x: from.x + ((toward.x - from.x) / distance) * radius,
    y: from.y + ((toward.y - from.y) / distance) * radius,
  };
}

export interface KnowledgeGraphProps {
  worldId: string;
  entities?: ApiEntity[];
  relations?: ApiEntityRelation[];
  focusEntity?: ApiEntity;
  versionQuery?: string | null;
  isLoadingRelations?: boolean;
  relationsError?: string | null;
}

export function KnowledgeGraph({
  worldId,
  entities: initialEntities,
  relations: initialRelations,
  focusEntity,
  versionQuery,
  isLoadingRelations,
  relationsError,
}: KnowledgeGraphProps) {
  const navigate = useNavigate();
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const requestKey = `${worldId}|${versionQuery ?? ""}`;

  const [layoutMode, setLayoutMode] = useState<"graph" | "tree">("graph");
  const [selectedEntityType, setSelectedEntityType] = useState<string | null>(null);
  const [selectedRelationType, setSelectedRelationType] = useState<string | null>(null);
  const [selectedTreeRootId, setSelectedTreeRootId] = useState<number | null>(null);
  const [openDropdown, setOpenDropdown] = useState<"entityType" | "relationType" | "treeRoot" | null>(null);

  const [loaded, setLoaded] = useState<{
    key: string;
    relations: ApiEntityRelation[];
    entities: ApiEntity[];
    error: string | null;
  } | null>(null);

  const [hovered, setHovered] = useState<number | null>(null);
  const [view, setView] = useState<View>(IDENTITY);
  const [moved, setMoved] = useState<{ key: string; nodes: Record<number, { x: number; y: number }> }>({
    key: requestKey,
    nodes: {},
  });
  const [revealed, setRevealed] = useState(false);

  const dragRef = useRef<
    | { kind: "pan"; pointerX: number; pointerY: number; view: View; dragged: boolean }
    | {
      kind: "node";
      entityId: number;
      pointerX: number;
      pointerY: number;
      origin: { x: number; y: number };
      dragged: boolean;
    }
    | null
  >(null);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch world relations and entities if initial ones aren't supplied
  useEffect(() => {
    let ignore = false;
    const suffix = versionQuery ? `?version=${encodeURIComponent(versionQuery)}` : "";

    const needsRelations = !initialRelations;
    const needsEntities = !initialEntities && !focusEntity;

    if (!needsRelations && !needsEntities) return;

    const fetches: Promise<unknown>[] = [];
    if (needsRelations) {
      fetches.push(
        fetch(`${API_URL}/worlds/${worldId}/relations${suffix}`, { credentials: "include" })
          .then((res) => (res.ok ? res.json() : Promise.reject(res.status))),
      );
    }
    if (!initialEntities) {
      fetches.push(
        fetch(`${API_URL}/worlds/${worldId}/entities?limit=200${suffix ? `&${suffix.slice(1)}` : ""}`, {
          credentials: "include",
        }).then((res) => (res.ok ? res.json() : Promise.reject(res.status))),
      );
    }

    Promise.all(fetches)
      .then((results) => {
        if (ignore) return;
        let fetchedRelations: ApiEntityRelation[] = [];
        let fetchedEntities: ApiEntity[] = [];

        if (needsRelations && !initialEntities) {
          const relData = results[0] as { relations?: ApiEntityRelation[] } | undefined;
          const entData = results[1] as { entities?: ApiEntity[] } | undefined;
          fetchedRelations = relData?.relations ?? [];
          fetchedEntities = entData?.entities ?? [];
        } else if (needsRelations) {
          const relData = results[0] as { relations?: ApiEntityRelation[] } | undefined;
          fetchedRelations = relData?.relations ?? [];
        } else if (!initialEntities) {
          const entData = results[0] as { entities?: ApiEntity[] } | undefined;
          fetchedEntities = entData?.entities ?? [];
        }

        setLoaded({
          key: requestKey,
          relations: fetchedRelations,
          entities: fetchedEntities,
          error: null,
        });
      })
      .catch(() => {
        if (ignore) return;
        setLoaded({
          key: requestKey,
          relations: [],
          entities: [],
          error: "Could not load connection network.",
        });
      });

    return () => {
      ignore = true;
    };
  }, [worldId, versionQuery, requestKey, initialRelations, initialEntities, focusEntity]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const allRelations = useMemo(() => {
    if (initialRelations) return initialRelations;
    if (loaded?.key === requestKey) return loaded.relations;
    return [];
  }, [initialRelations, loaded, requestKey]);

  const allEntities = useMemo(() => {
    if (initialEntities) return initialEntities;
    if (loaded?.key === requestKey) return loaded.entities;
    return [];
  }, [initialEntities, loaded, requestKey]);

  // Determine scoped entities and edges based on World vs Entity mode
  const { scopedEntities, scopedEdges } = useMemo(() => {
    const entityMap = new Map<number, ApiEntity>(allEntities.map((e) => [e.entity_id, e]));
    if (focusEntity) {
      entityMap.set(focusEntity.entity_id, focusEntity);
    }

    const focusId = focusEntity?.entity_id;

    if (focusId !== undefined) {
      // Entity Mode: First-order relations centered around focusEntity
      const directRelations = allRelations.filter(
        (relation) => relation.entity_1 === focusId || relation.entity_2 === focusId,
      );

      const activeIds = new Set<number>([focusId]);
      directRelations.forEach((relation) => {
        const otherId = relation.entity_1 === focusId ? relation.entity_2 : relation.entity_1;
        activeIds.add(otherId);
      });

      const entitiesList: ApiEntity[] = Array.from(activeIds).map((id) => {
        const existing = entityMap.get(id);
        if (existing) return existing;

        const relationWithEntity = directRelations.find(
          (r) => r.entity_1 === id || r.entity_2 === id,
        );
        const name =
          relationWithEntity?.entity_1 === id
            ? relationWithEntity.entity_1_name
            : relationWithEntity?.entity_2_name;
        const type =
          relationWithEntity?.entity_1 === id
            ? relationWithEntity.entity_1_type
            : relationWithEntity?.entity_2_type;

        return {
          entity_id: id,
          name: name || `Entity #${id}`,
          entity_type: type || "entity",
          description: "",
          tags: [],
          images: [],
          glyph_shape: null,
          glyph_color: null,
          created_at: "",
          updated_at: "",
        };
      });

      const edges = allRelations.filter(
        (relation) => activeIds.has(relation.entity_1) && activeIds.has(relation.entity_2),
      );

      return { scopedEntities: entitiesList, scopedEdges: edges };
    }

    // World Mode: all visible entities and edges connecting them
    const knownIds = new Set(allEntities.map((e) => e.entity_id));
    const edges = allRelations.filter(
      (relation) => knownIds.has(relation.entity_1) && knownIds.has(relation.entity_2),
    );

    return { scopedEntities: allEntities, scopedEdges: edges };
  }, [allEntities, allRelations, focusEntity]);

  // Apply User Filter Dropdowns (Entity Type & Relation Type)
  const { activeEntities, activeEdges, degrees, neighbours, legendTypes, availableEntityTypes, availableRelationTypes } = useMemo(() => {
    // Collect available types before filtering for dropdown options
    const entityTypes = Array.from(
      new Set(scopedEntities.map((e) => e.entity_type).filter(Boolean)),
    ).sort((a, b) => entityTypeLabel(a).localeCompare(entityTypeLabel(b)));

    const relationTypes = Array.from(
      new Set(scopedEdges.map((r) => r.relation_type).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));

    // Filter edges first
    let filteredEdges = scopedEdges;
    if (selectedRelationType) {
      filteredEdges = filteredEdges.filter((r) => r.relation_type === selectedRelationType);
    }

    // Filter entities
    let filteredEntities = scopedEntities;
    if (selectedEntityType) {
      filteredEntities = filteredEntities.filter(
        (e) => e.entity_type === selectedEntityType || (focusEntity && e.entity_id === focusEntity.entity_id),
      );
    }

    // In relation filter mode, only keep entities attached to filtered edges (plus focusEntity)
    if (selectedRelationType) {
      const activeFromEdges = new Set<number>();
      if (focusEntity) activeFromEdges.add(focusEntity.entity_id);
      filteredEdges.forEach((r) => {
        activeFromEdges.add(r.entity_1);
        activeFromEdges.add(r.entity_2);
      });
      filteredEntities = filteredEntities.filter((e) => activeFromEdges.has(e.entity_id));
    }

    // Final edge filter to only retain edges where both endpoints are in visible entities
    const visibleIdSet = new Set(filteredEntities.map((e) => e.entity_id));
    filteredEdges = filteredEdges.filter(
      (r) => visibleIdSet.has(r.entity_1) && visibleIdSet.has(r.entity_2),
    );

    // Degree and Adjacency
    const deg = new Map<number, number>();
    const adj = new Map<number, Set<number>>();
    filteredEdges.forEach((relation) => {
      deg.set(relation.entity_1, (deg.get(relation.entity_1) || 0) + 1);
      deg.set(relation.entity_2, (deg.get(relation.entity_2) || 0) + 1);
      if (!adj.has(relation.entity_1)) adj.set(relation.entity_1, new Set());
      if (!adj.has(relation.entity_2)) adj.set(relation.entity_2, new Set());
      adj.get(relation.entity_1)!.add(relation.entity_2);
      adj.get(relation.entity_2)!.add(relation.entity_1);
    });

    const types = Array.from(
      new Set(
        filteredEntities
          .filter((entity) => !entity.glyph_shape && entity.glyph_color === null)
          .map((entity) => entity.entity_type)
          .filter(Boolean),
      ),
    ).sort((first, second) => entityTypeLabel(first).localeCompare(entityTypeLabel(second)));

    return {
      activeEntities: filteredEntities,
      activeEdges: filteredEdges,
      degrees: deg,
      neighbours: adj,
      legendTypes: types,
      availableEntityTypes: entityTypes,
      availableRelationTypes: relationTypes,
    };
  }, [scopedEntities, scopedEdges, selectedEntityType, selectedRelationType, focusEntity]);

  // Determine Tree View Root Entity (focusEntity in entity mode, or chosen/top entity in world mode)
  const treeRootEntity = useMemo(() => {
    if (selectedTreeRootId !== null) {
      const found = activeEntities.find((e) => e.entity_id === selectedTreeRootId);
      if (found) return found;
    }
    if (focusEntity) return focusEntity;

    // In World mode, pick the entity with the most connections
    let topEntity = activeEntities[0] ?? null;
    let topDegree = -1;
    activeEntities.forEach((entity) => {
      const degree = degrees.get(entity.entity_id) || 0;
      if (degree > topDegree) {
        topDegree = degree;
        topEntity = entity;
      }
    });
    return topEntity;
  }, [selectedTreeRootId, focusEntity, activeEntities, degrees]);

  // Force Layout placement for Graph View
  const placed = useMemo(() => {
    return forceLayout(
      activeEntities,
      activeEdges,
      degrees,
      legendTypes.length > 0,
      focusEntity?.entity_id,
    );
  }, [activeEntities, activeEdges, degrees, legendTypes, focusEntity]);

  const positioned = useMemo(() => {
    const overrides = moved.key === requestKey ? moved.nodes : {};
    return placed.map((node) => {
      const override = overrides[node.entity.entity_id];
      return override ? { ...node, x: override.x, y: override.y } : node;
    });
  }, [placed, moved, requestKey]);

  const byId = useMemo(
    () => new Map(positioned.map((node) => [node.entity.entity_id, node])),
    [positioned],
  );

  // Tree Layout Data (available in both World and Entity mode)
  const treeData = useMemo(() => {
    if (layoutMode !== "tree" || !treeRootEntity) return null;

    const rootId = treeRootEntity.entity_id;
    const directRelations = activeEdges.filter(
      (r) => r.entity_1 === rootId || r.entity_2 === rootId,
    );

    // Group relations by relation_type
    const groupsMap = new Map<string, ApiEntityRelation[]>();
    directRelations.forEach((r) => {
      const list = groupsMap.get(r.relation_type) || [];
      list.push(r);
      groupsMap.set(r.relation_type, list);
    });

    const groups = Array.from(groupsMap.entries())
      .map(([relationType, relations]) => ({ relationType, relations }))
      .sort((a, b) => a.relationType.localeCompare(b.relationType));

    const totalRelations = directRelations.length;
    const itemHeight = 64;
    const treeHeight = Math.max(480, 80 + totalRelations * itemHeight);
    const rootY = treeHeight / 2;

    let runningY = 40;
    const groupLayouts = groups.map((group) => {
      const entityPositions = group.relations.map((_, idx) => runningY + idx * itemHeight);
      const relationY = (entityPositions[0] + entityPositions[entityPositions.length - 1]) / 2;
      runningY += group.relations.length * itemHeight + 20;
      return {
        ...group,
        entityPositions,
        relationY,
      };
    });

    // Cross edges between visible connected entities
    const crossEdges = activeEdges.filter(
      (r) => r.entity_1 !== rootId && r.entity_2 !== rootId,
    );

    return {
      treeHeight,
      rootY,
      groupLayouts,
      crossEdges,
      totalRelations,
    };
  }, [layoutMode, treeRootEntity, activeEdges]);

  const graphDelta = (dxScreen: number, dyScreen: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    const scale = rect && rect.width > 0 ? rect.width / WIDTH : 1;
    return { x: dxScreen / scale, y: dyScreen / scale };
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    const delta = graphDelta(event.clientX - drag.pointerX, event.clientY - drag.pointerY);

    if (drag.kind === "pan") {
      if (Math.hypot(delta.x, delta.y) > 3) drag.dragged = true;
      setView({ ...drag.view, x: drag.view.x + delta.x, y: drag.view.y + delta.y });
      return;
    }

    if (Math.hypot(delta.x, delta.y) > 3) drag.dragged = true;
    setMoved((current) => ({
      key: requestKey,
      nodes: {
        ...(current.key === requestKey ? current.nodes : {}),
        [drag.entityId]: {
          x: drag.origin.x + delta.x / view.k,
          y: drag.origin.y + delta.y / view.k,
        },
      },
    }));
  };

  const endDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.dragged) return;

    if (drag.kind === "pan") {
      return;
    }
    const suffix = versionQuery ? `?tab=graph&version=${encodeURIComponent(versionQuery)}` : "?tab=graph";
    navigate(`/worlds/${worldId}/entities/${drag.entityId}${suffix}`);
  };

  const zoomBy = (factor: number) => {
    setView((current) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.k * factor));
      const anchorX = (WIDTH / 2 - current.x) / current.k;
      const anchorY = (HEIGHT / 2 - current.y) / current.k;
      return { k: next, x: WIDTH / 2 - anchorX * next, y: HEIGHT / 2 - anchorY * next };
    });
  };

  const isLoading = isLoadingRelations || (loaded?.key !== requestKey && !initialRelations);
  const error = relationsError || (loaded?.key === requestKey ? loaded.error : null);

  const hasActiveFilters = selectedEntityType !== null || selectedRelationType !== null;
  const resetFilters = () => {
    setSelectedEntityType(null);
    setSelectedRelationType(null);
    setOpenDropdown(null);
  };

  const traceId = hovered;
  const hoveredNode = hovered === null ? null : byId.get(hovered) ?? null;
  const connected = traceId === null ? null : neighbours.get(traceId) ?? new Set<number>();
  const isDefaultView = view.k === 1 && view.x === 0 && view.y === 0;

  return (
    <div ref={containerRef} className="space-y-3.5">
      {/* ========================================================================= */}
      {/* TOOLBAR OUTSIDE THE GRAPH CANVAS: TOGGLES & FILTERS                       */}
      {/* ========================================================================= */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left Side: Layout Toggle Switch (Graph vs Tree) */}
        <div className="flex items-center rounded-xl border border-white/10 bg-[#0d1119]/90 p-1 shadow-md backdrop-blur-md">
          <button
            type="button"
            onClick={() => setLayoutMode("graph")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${layoutMode === "graph"
                ? "bg-[#8d74ff]/25 text-white shadow-sm border border-[#8d74ff]/40"
                : "text-[#8f95a6] hover:text-white"
              }`}
          >
            <Network className="h-3.5 w-3.5" />
            Graph
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode("tree")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${layoutMode === "tree"
                ? "bg-[#8d74ff]/25 text-white shadow-sm border border-[#8d74ff]/40"
                : "text-[#8f95a6] hover:text-white"
              }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Tree
          </button>
        </div>

        {/* Right Side: Filter Dropdown Lists */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Entity Type Filter Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown((cur) => (cur === "entityType" ? null : "entityType"))}
              className={`flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${selectedEntityType
                  ? "border-[#8d74ff]/50 bg-[#8d74ff]/15 text-[#d7ceff]"
                  : "border-white/10 bg-[#0d1119]/80 text-[#8f95a6] hover:border-white/20 hover:text-white"
                }`}
            >
              <span>
                <span className="text-[#676d80]">Entity:</span>{" "}
                {selectedEntityType ? entityTypeLabel(selectedEntityType) : "All Types"}
              </span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>

            {openDropdown === "entityType" && (
              <div className="absolute right-0 top-11 z-30 min-w-44 rounded-xl border border-white/10 bg-[#121622] p-1.5 shadow-2xl backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEntityType(null);
                    setOpenDropdown(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${selectedEntityType === null
                      ? "bg-[#8d74ff]/20 text-white font-bold"
                      : "text-[#9fa5b5] hover:bg-white/[0.06] hover:text-white"
                    }`}
                >
                  <span>All Types</span>
                  {selectedEntityType === null && <Check className="h-3.5 w-3.5 text-[#8d74ff]" />}
                </button>
                {availableEntityTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setSelectedEntityType(type);
                      setOpenDropdown(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${selectedEntityType === type
                        ? "bg-[#8d74ff]/20 text-white font-bold"
                        : "text-[#9fa5b5] hover:bg-white/[0.06] hover:text-white"
                      }`}
                  >
                    <span>{entityTypeLabel(type)}</span>
                    {selectedEntityType === type && <Check className="h-3.5 w-3.5 text-[#8d74ff]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Relation Type Filter Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown((cur) => (cur === "relationType" ? null : "relationType"))}
              className={`flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${selectedRelationType
                  ? "border-[#8d74ff]/50 bg-[#8d74ff]/15 text-[#d7ceff]"
                  : "border-white/10 bg-[#0d1119]/80 text-[#8f95a6] hover:border-white/20 hover:text-white"
                }`}
            >
              <span>
                <span className="text-[#676d80]">Relation:</span>{" "}
                {selectedRelationType || "All Relations"}
              </span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>

            {openDropdown === "relationType" && (
              <div className="absolute right-0 top-11 z-30 min-w-44 max-h-60 overflow-y-auto rounded-xl border border-white/10 bg-[#121622] p-1.5 shadow-2xl backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRelationType(null);
                    setOpenDropdown(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${selectedRelationType === null
                      ? "bg-[#8d74ff]/20 text-white font-bold"
                      : "text-[#9fa5b5] hover:bg-white/[0.06] hover:text-white"
                    }`}
                >
                  <span>All Relations</span>
                  {selectedRelationType === null && <Check className="h-3.5 w-3.5 text-[#8d74ff]" />}
                </button>
                {availableRelationTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setSelectedRelationType(type);
                      setOpenDropdown(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${selectedRelationType === type
                        ? "bg-[#8d74ff]/20 text-white font-bold"
                        : "text-[#9fa5b5] hover:bg-white/[0.06] hover:text-white"
                      }`}
                  >
                    <span className="truncate">{type}</span>
                    {selectedRelationType === type && <Check className="h-3.5 w-3.5 text-[#8d74ff]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tree View Root Selection (in Tree view, especially useful for World mode) */}
          {layoutMode === "tree" && activeEntities.length > 1 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown((cur) => (cur === "treeRoot" ? null : "treeRoot"))}
                className="flex h-9 items-center gap-2 rounded-xl border border-white/10 bg-[#0d1119]/80 px-3 text-xs font-semibold text-[#8f95a6] transition hover:border-white/20 hover:text-white"
              >
                <span>
                  <span className="text-[#676d80]">Tree Root:</span>{" "}
                  {treeRootEntity?.name ? (treeRootEntity.name.length > 12 ? `${treeRootEntity.name.slice(0, 11)}…` : treeRootEntity.name) : "Select Entry"}
                </span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>

              {openDropdown === "treeRoot" && (
                <div className="absolute right-0 top-11 z-30 min-w-48 max-h-60 overflow-y-auto rounded-xl border border-white/10 bg-[#121622] p-1.5 shadow-2xl backdrop-blur-xl">
                  {activeEntities.map((entity) => (
                    <button
                      key={entity.entity_id}
                      type="button"
                      onClick={() => {
                        setSelectedTreeRootId(entity.entity_id);
                        setOpenDropdown(null);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${treeRootEntity?.entity_id === entity.entity_id
                          ? "bg-[#8d74ff]/20 text-white font-bold"
                          : "text-[#9fa5b5] hover:bg-white/[0.06] hover:text-white"
                        }`}
                    >
                      <span className="truncate">{entity.name}</span>
                      <span className="text-[10px] text-[#676d80]">{degrees.get(entity.entity_id) || 0} links</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Reset Filters */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              title="Reset filters"
              className="flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[#0d1119]/80 px-2.5 text-xs text-[#8f95a6] transition hover:border-rose-400/40 hover:bg-rose-400/10 hover:text-rose-200"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* GRAPH CANVAS CONTAINER                                                    */}
      {/* ========================================================================= */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0b0f18] to-[#070a10] shadow-xl">
        {/* Loading / Error / Empty States */}
        {isLoading && (
          <div className="flex h-96 items-center justify-center text-xs text-[#7d8395]">
            <Sparkles className="mr-2 h-4 w-4 animate-spin text-[#8d74ff]" />
            Charting connection network…
          </div>
        )}

        {error && !isLoading && (
          <div className="m-4 rounded-2xl border border-dashed border-[#ff7b92]/30 bg-[#0c0e17]/80 px-6 py-14 text-center text-xs text-[#ffa8b8]">
            {error}
          </div>
        )}

        {!isLoading && !error && activeEntities.length === 0 && (
          <div className="m-4 rounded-2xl border border-dashed border-white/10 bg-[#0c0e17]/80 px-6 py-14 text-center">
            <Network className="mx-auto h-9 w-9 text-[#626879]" />
            <p className="mt-3 text-sm font-semibold text-[#a6aaba]">
              {hasActiveFilters ? "No entries match the selected filters" : "No entries to chart yet"}
            </p>
            <p className="mt-1 text-xs text-[#707687]">
              {hasActiveFilters
                ? "Try resetting filters to see all available connections."
                : "Add codex entries and connect them to see this realm take shape."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-3 rounded-lg border border-[#8d74ff]/35 bg-[#8d74ff]/15 px-3 py-1.5 text-xs font-bold text-[#c7baff] transition hover:bg-[#8d74ff]/25"
              >
                Reset filters
              </button>
            )}
          </div>
        )}

        {/* Content Renderers */}
        {!isLoading && !error && activeEntities.length > 0 && (
          <>
            {/* Top Right Legend (Inside Canvas) */}
            {legendTypes.length > 0 && (
              <div className="pointer-events-none absolute right-3 top-3 z-10 w-[168px] rounded-xl border border-white/[0.09] bg-[#0d1119]/85 p-3 shadow-lg shadow-black/50 backdrop-blur-md">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7d8395]">Entity type</p>
                <ul className="mt-2 space-y-1.5">
                  {legendTypes.map((entityType) => {
                    const visual = entityTypeVisual(entityType);
                    return (
                      <li key={entityType} className="flex items-center gap-2">
                        <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true" className="shrink-0">
                          <EntityGlyph shape={visual.shape} x={7.5} y={7.5} radius={5.6} color={visual.color} strokeWidth={1.5} />
                        </svg>
                        <span className="truncate text-[11px] font-semibold text-[#d6d9e3]">
                          {entityTypeLabel(entityType)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Top Left Canvas Zoom Controls (in Graph mode) */}
            {layoutMode === "graph" && (
              <div className="absolute left-3 top-3 z-10 flex items-center gap-0.5 rounded-lg border border-white/[0.1] bg-[#0d1119]/85 p-0.5 shadow-md backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => zoomBy(1 / 1.25)}
                  disabled={view.k <= MIN_ZOOM + 0.001}
                  aria-label="Zoom out"
                  className="rounded-md p-1.5 text-[#a6aaba] transition hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#a6aaba]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[38px] text-center text-[11px] font-semibold tabular-nums text-[#8f95a6]">
                  {Math.round(view.k * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => zoomBy(1.25)}
                  disabled={view.k >= MAX_ZOOM - 0.001}
                  aria-label="Zoom in"
                  className="rounded-md p-1.5 text-[#a6aaba] transition hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#a6aaba]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                {!isDefaultView && (
                  <>
                    <span className="mx-0.5 h-4 w-px bg-white/[0.12]" />
                    <button
                      type="button"
                      onClick={() => setView(IDENTITY)}
                      aria-label="Reset view"
                      title="Reset view"
                      className="rounded-md p-1.5 text-[#a6aaba] transition hover:bg-white/[0.07] hover:text-white"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}

            {/* ========================================================================= */}
            {/* VIEW MODE 1: GRAPH                                                        */}
            {/* ========================================================================= */}
            {layoutMode === "graph" && (
              <svg
                ref={svgRef}
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                className="w-full cursor-grab touch-none active:cursor-grabbing"
                role="img"
                aria-label="Knowledge graph visualization"
                onPointerDown={(event) => {
                  dragRef.current = {
                    kind: "pan",
                    pointerX: event.clientX,
                    pointerY: event.clientY,
                    view,
                    dragged: false,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              >
                <defs>
                  <radialGradient id="kg-glow" cx="50%" cy="50%" r="70%">
                    <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.09" />
                    <stop offset="100%" stopColor="#070a10" stopOpacity="0" />
                  </radialGradient>
                  <filter id="world-node-halo" x="-80%" y="-80%" width="260%" height="260%">
                    <feGaussianBlur stdDeviation="7" />
                  </filter>
                  <pattern id="kg-grid" width="46" height="46" patternUnits="userSpaceOnUse">
                    <path d="M 46 0 L 0 0 0 46" fill="none" stroke="#ffffff" strokeOpacity="0.022" strokeWidth="1" />
                  </pattern>
                  {activeEdges
                    .filter((relation) => relation.directed)
                    .map((relation) => (
                      <marker
                        key={relation.relation_id}
                        id={`kg-arrow-${relation.relation_id}`}
                        viewBox="0 0 10 10"
                        refX="9"
                        refY="5"
                        markerWidth="5"
                        markerHeight="5"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 0 L 10 5 L 0 10 z" fill={hexFromRgbInt(relation.color) || "#8d74ff"} />
                      </marker>
                    ))}
                </defs>

                <rect width={WIDTH} height={HEIGHT} fill="url(#kg-grid)" />
                <rect width={WIDTH} height={HEIGHT} fill="url(#kg-glow)" />

                <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                  {/* Edges */}
                  {activeEdges.map((relation) => {
                    const source = byId.get(relation.entity_1);
                    const target = byId.get(relation.entity_2);
                    if (!source || !target) return null;

                    const touched =
                      traceId === null || relation.entity_1 === traceId || relation.entity_2 === traceId;
                    const traced = traceId !== null && touched;
                    const color = hexFromRgbInt(relation.color) || "#8d74ff";
                    const span = Math.hypot(target.x - source.x, target.y - source.y) || 1;
                    const control = {
                      x: (source.x + target.x) / 2 - (target.y - source.y) * 0.11,
                      y: (source.y + target.y) / 2 + (target.x - source.x) * 0.11,
                    };
                    const start = trim(source, control, source.radius + 2);
                    const end = trim(target, control, target.radius + (relation.directed ? 9 : 2));

                    return (
                      <g
                        key={relation.relation_id}
                        opacity={touched ? 1 : 0.12}
                        style={{ transition: "opacity 220ms ease" }}
                      >
                        <path
                          d={`M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`}
                          fill="none"
                          stroke={color}
                          strokeOpacity={traced ? 0.95 : 0.42}
                          strokeWidth={traced ? 2.4 : 1.5}
                          strokeLinecap="round"
                          markerEnd={relation.directed ? `url(#kg-arrow-${relation.relation_id})` : undefined}
                        />
                        {span > 45 && (() => {
                          const isTracedEdge = traceId !== null && (relation.entity_1 === traceId || relation.entity_2 === traceId);
                          const away = isTracedEdge ? (relation.entity_1 === traceId ? 0.62 : 0.38) : 0.5;
                          const at = pointOnCurve(start, control, end, away);

                          return (
                            <text
                              x={at.x}
                              y={at.y + 3}
                              textAnchor="middle"
                              fill={color}
                              fontSize="9.5"
                              fontWeight={isTracedEdge ? "800" : "600"}
                              opacity={traceId === null ? 0.88 : (touched ? 1 : 0.25)}
                              stroke="#070a10"
                              strokeWidth="3.2"
                              paintOrder="stroke"
                              className="select-none pointer-events-none"
                            >
                              {relation.relation_type}
                            </text>
                          );
                        })()}
                      </g>
                    );
                  })}

                  {/* Nodes with Size Proportional to Relations */}
                  {positioned.map((node, order) => {
                    const visual = entityVisual(node.entity);
                    const isHeroFocus = focusEntity && node.entity.entity_id === focusEntity.entity_id;
                    const isFocus = traceId === node.entity.entity_id;
                    const dimmed =
                      traceId !== null && !isFocus && !connected?.has(node.entity.entity_id);

                    return (
                      <g
                        key={node.entity.entity_id}
                        tabIndex={0}
                        aria-label={`${node.entity.name}, ${entityTypeLabel(node.entity.entity_type)}, ${node.degree} relation${node.degree === 1 ? "" : "s"}`}
                        role="button"
                        aria-pressed={hovered === node.entity.entity_id}
                        className="cursor-pointer outline-none"
                        style={{
                          opacity: revealed ? (dimmed ? 0.26 : 1) : 0,
                          transition: `opacity 380ms ease ${revealed ? 0 : order * 22}ms`,
                        }}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          dragRef.current = {
                            kind: "node",
                            entityId: node.entity.entity_id,
                            pointerX: event.clientX,
                            pointerY: event.clientY,
                            origin: { x: node.x, y: node.y },
                            dragged: false,
                          };
                          svgRef.current?.setPointerCapture(event.pointerId);
                        }}
                        onMouseEnter={() => setHovered(node.entity.entity_id)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(node.entity.entity_id)}
                        onBlur={() => setHovered(null)}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (dragRef.current?.dragged) return;
                          const suffix = versionQuery ? `?tab=graph&version=${encodeURIComponent(versionQuery)}` : "?tab=graph";
                          navigate(`/worlds/${worldId}/entities/${node.entity.entity_id}${suffix}`);
                        }}
                      >
                        {/* Outer orbit indicator for focus entity */}
                        {isHeroFocus && (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={node.radius + 11}
                            fill="none"
                            stroke="#8d74ff"
                            strokeOpacity="0.65"
                            strokeWidth="1.8"
                            strokeDasharray="4 4"
                          />
                        )}

                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={node.radius * (isFocus || isHeroFocus ? 1.55 : 1.15)}
                          fill={visual.color}
                          opacity={isFocus || isHeroFocus ? 0.55 : 0.26}
                          filter="url(#world-node-halo)"
                        />
                        <EntityGlyph
                          shape={visual.shape}
                          x={node.x}
                          y={node.y}
                          radius={node.radius + 3}
                          color="#070a10"
                          strokeWidth={4}
                          fillOpacity={0.92}
                        />
                        <EntityGlyph
                          shape={visual.shape}
                          x={node.x}
                          y={node.y}
                          radius={node.radius}
                          color={visual.color}
                          strokeWidth={isFocus || isHeroFocus ? 2.6 : 2}
                          fillOpacity={isFocus || isHeroFocus ? 0.52 : 0.35}
                        />
                        <text
                          x={node.x}
                          y={node.y + node.radius + 15}
                          textAnchor="middle"
                          fill={isFocus || isHeroFocus ? "#ffffff" : "#c6cad6"}
                          fontSize={Math.max(10, Math.min(13, node.radius * 0.55))}
                          fontWeight="700"
                          stroke="#070a10"
                          strokeWidth="3.5"
                          paintOrder="stroke"
                        >
                          {node.entity.name.length > 18 ? `${node.entity.name.slice(0, 17)}…` : node.entity.name}
                        </text>
                        {isHeroFocus && (
                          <text
                            x={node.x}
                            y={node.y + node.radius + 27}
                            textAnchor="middle"
                            fill="#b8a7ff"
                            fontSize="9"
                            fontWeight="700"
                            stroke="#070a10"
                            strokeWidth="2.5"
                            paintOrder="stroke"
                          >
                            Current Entry
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Hovered Node Popover Card */}
                  {hoveredNode && (() => {
                    const visual = entityVisual(hoveredNode.entity);
                    const thumbnail = hoveredNode.entity.images?.[0];
                    const summary = summarise(hoveredNode.entity.description || "");
                    const placeBelow = hoveredNode.y * view.k + view.y < CARD_HEIGHT + 40;
                    const screenX = hoveredNode.x * view.k + view.x;
                    const clampedLeft = Math.min(
                      Math.max(screenX - CARD_WIDTH / 2, 8),
                      Math.max(8, WIDTH - CARD_WIDTH - 8),
                    );

                    return (
                      <g
                        transform={`translate(${hoveredNode.x} ${hoveredNode.y}) scale(${1 / view.k})`}
                        className="pointer-events-none select-none"
                      >
                        <foreignObject
                          x={(clampedLeft - screenX) * view.k}
                          y={placeBelow
                            ? (hoveredNode.radius + 16) * view.k
                            : -(CARD_HEIGHT + (hoveredNode.radius + 16) * view.k)}
                          width={CARD_WIDTH}
                          height={CARD_HEIGHT}
                        >
                          <div className="relative flex h-full flex-col rounded-xl border border-white/[0.14] bg-[#11151e]/98 p-3 shadow-2xl shadow-black/80 backdrop-blur-md">
                            <div className="flex gap-2.5">
                              {thumbnail ? (
                                <img
                                  src={thumbnail.image_url}
                                  alt={thumbnail.alt || hoveredNode.entity.name}
                                  className="h-12 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                                />
                              ) : (
                                <div
                                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10"
                                  style={{ backgroundColor: `${visual.color}1f` }}
                                >
                                  <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                                    <EntityGlyph
                                      shape={visual.shape}
                                      x={14}
                                      y={14}
                                      radius={10}
                                      color={visual.color}
                                      strokeWidth={2}
                                    />
                                  </svg>
                                </div>
                              )}

                              <div className="min-w-0 flex-1 pr-1">
                                <p className="truncate text-xs font-bold text-white">{hoveredNode.entity.name}</p>
                                <div className="mt-1 flex items-center gap-1.5">
                                  <span className="truncate text-[10px] font-semibold text-[#8f95a6]">
                                    {entityTypeLabel(hoveredNode.entity.entity_type)}
                                  </span>
                                  <span className="text-[10px] text-[#555b6e]">·</span>
                                  <span className="text-[10px] text-[#a78bfa] font-bold">{hoveredNode.degree} linked</span>
                                </div>
                              </div>
                            </div>

                            <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-[#9ca3b5]">
                              {summary || "No description recorded yet."}
                            </p>
                          </div>
                        </foreignObject>
                      </g>
                    );
                  })()}
                </g>
              </svg>
            )}

            {/* ========================================================================= */}
            {/* VIEW MODE 2: TREE                                                         */}
            {/* ========================================================================= */}
            {layoutMode === "tree" && (
              <div className="overflow-x-auto">
                {treeData ? (
                  <svg
                    viewBox={`0 0 900 ${treeData.treeHeight}`}
                    className="min-w-[800px] w-full"
                    role="img"
                    aria-label="Tree view of entity relationships"
                  >
                    <defs>
                      <pattern id="tree-grid" width="46" height="46" patternUnits="userSpaceOnUse">
                        <path d="M 46 0 L 0 0 0 46" fill="none" stroke="#ffffff" strokeOpacity="0.022" strokeWidth="1" />
                      </pattern>
                      {activeEdges
                        .filter((relation) => relation.directed)
                        .map((relation) => (
                          <marker
                            key={`tree-arrow-${relation.relation_id}`}
                            id={`tree-marker-${relation.relation_id}`}
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="6"
                            markerHeight="6"
                            orient="auto-start-reverse"
                          >
                            <path d="M 0 0 L 10 5 L 0 10 z" fill={hexFromRgbInt(relation.color) || "#8d74ff"} />
                          </marker>
                        ))}
                    </defs>

                    <rect width="900" height={treeData.treeHeight} fill="url(#tree-grid)" />

                    {/* Connecting Lines */}
                    {treeData.groupLayouts.map((group) => {
                      const groupColor = hexFromRgbInt(group.relations[0]?.color) || "#8d74ff";
                      return (
                        <g key={`tree-branches-${group.relationType}`}>
                          <path
                            d={`M 200 ${treeData.rootY} C 250 ${treeData.rootY}, 270 ${group.relationY}, 320 ${group.relationY}`}
                            fill="none"
                            stroke={groupColor}
                            strokeOpacity="0.5"
                            strokeWidth="2"
                          />

                          {group.relations.map((relation, idx) => {
                            const entityY = group.entityPositions[idx];
                            const color = hexFromRgbInt(relation.color) || "#8d74ff";
                            return (
                              <path
                                key={`tree-branch-edge-${relation.relation_id}`}
                                d={`M 320 ${group.relationY} C 420 ${group.relationY}, 440 ${entityY}, 540 ${entityY}`}
                                fill="none"
                                stroke={color}
                                strokeOpacity="0.65"
                                strokeWidth="2"
                                markerEnd={relation.directed ? `url(#tree-marker-${relation.relation_id})` : undefined}
                              />
                            );
                          })}
                        </g>
                      );
                    })}

                    {/* Cross edges */}
                    {treeData.crossEdges.map((relation) => {
                      const source = treeData.groupLayouts
                        .flatMap((g) => g.relations.map((r, i) => ({ r, y: g.entityPositions[i] })))
                        .find((item) => item.r.entity_1 === relation.entity_1 || item.r.entity_2 === relation.entity_1);
                      const target = treeData.groupLayouts
                        .flatMap((g) => g.relations.map((r, i) => ({ r, y: g.entityPositions[i] })))
                        .find((item) => item.r.entity_1 === relation.entity_2 || item.r.entity_2 === relation.entity_2);

                      if (!source || !target || source.y === target.y) return null;
                      const color = hexFromRgbInt(relation.color) || "#8d74ff";
                      const curveX = 820;

                      return (
                        <g key={`tree-cross-${relation.relation_id}`}>
                          <path
                            d={`M 770 ${source.y} C ${curveX} ${source.y}, ${curveX} ${target.y}, 770 ${target.y}`}
                            fill="none"
                            stroke={color}
                            strokeOpacity="0.5"
                            strokeWidth="1.5"
                            strokeDasharray="4 4"
                          />
                        </g>
                      );
                    })}

                    {/* Central Root Node */}
                    {treeRootEntity && (() => {
                      const visual = entityVisual(treeRootEntity);
                      const degree = degrees.get(treeRootEntity.entity_id) || 0;
                      return (
                        <g
                          role="link"
                          tabIndex={0}
                          className="cursor-pointer outline-none"
                          onMouseEnter={() => setHovered(treeRootEntity.entity_id)}
                          onMouseLeave={() => setHovered(null)}
                          onClick={() => {
                            const suffix = versionQuery ? `?tab=graph&version=${encodeURIComponent(versionQuery)}` : "?tab=graph";
                            navigate(`/worlds/${worldId}/entities/${treeRootEntity.entity_id}${suffix}`);
                          }}
                        >
                          <rect
                            x="30"
                            y={treeData.rootY - 32}
                            width="170"
                            height="64"
                            rx="14"
                            fill="#121622"
                            stroke="#8d74ff"
                            strokeWidth="2"
                            className="transition hover:fill-[#1a2030]"
                          />
                          <circle cx="62" cy={treeData.rootY} r="16" fill="#8d74ff" fillOpacity="0.22" />
                          <svg width="24" height="24" x="50" y={treeData.rootY - 12} viewBox="0 0 24 24">
                            <EntityGlyph shape={visual.shape} x={12} y={12} radius={8} color={visual.color} strokeWidth={1.8} />
                          </svg>
                          <text x="90" y={treeData.rootY - 4} fill="#ffffff" fontSize="12" fontWeight="800">
                            {treeRootEntity.name.length > 12 ? `${treeRootEntity.name.slice(0, 11)}…` : treeRootEntity.name}
                          </text>
                          <text x="90" y={treeData.rootY + 14} fill="#b8a7ff" fontSize="9.5" fontWeight="600">
                            {focusEntity && treeRootEntity.entity_id === focusEntity.entity_id
                              ? "Current Entry"
                              : `${degree} relations`}
                          </text>
                        </g>
                      );
                    })()}

                    {/* Relation Type Annotation on Edge (Without a Box) */}
                    {treeData.groupLayouts.map((group) => {
                      const groupColor = hexFromRgbInt(group.relations[0]?.color) || "#8d74ff";
                      return (
                        <g key={`tree-category-${group.relationType}`} className="pointer-events-none select-none">
                          <circle cx="320" cy={group.relationY} r="3" fill={groupColor} />
                          <text
                            x="328"
                            y={group.relationY - 6}
                            fill={groupColor}
                            fontSize="11"
                            fontWeight="700"
                            stroke="#070a10"
                            strokeWidth="3.2"
                            paintOrder="stroke"
                          >
                            {group.relationType}
                          </text>
                        </g>
                      );
                    })}

                    {/* Right Nodes: Target Connected Entities */}
                    {treeData.groupLayouts.flatMap((group) =>
                      group.relations.map((relation, idx) => {
                        const y = group.entityPositions[idx];
                        const rootId = treeRootEntity?.entity_id;
                        const targetId = relation.entity_1 === rootId ? relation.entity_2 : relation.entity_1;
                        const targetName =
                          relation.entity_1 === rootId ? relation.entity_2_name : relation.entity_1_name;
                        const targetType =
                          relation.entity_1 === rootId ? relation.entity_2_type : relation.entity_1_type;
                        const targetEntity = activeEntities.find((e) => e.entity_id === targetId);
                        const visual = targetEntity
                          ? entityVisual(targetEntity)
                          : entityTypeVisual(targetType || "entity");
                        const color = hexFromRgbInt(relation.color) || "#8d74ff";

                        const directionLabel = relation.directed
                          ? relation.entity_1 === rootId
                            ? "Outgoing →"
                            : "← Incoming"
                          : "Mutual ↔";

                        return (
                          <g
                            key={`tree-target-${relation.relation_id}`}
                            role="link"
                            tabIndex={0}
                            className="cursor-pointer outline-none"
                            onMouseEnter={() => setHovered(targetId)}
                            onMouseLeave={() => setHovered(null)}
                            onClick={() => {
                              const suffix = versionQuery ? `?tab=graph&version=${encodeURIComponent(versionQuery)}` : "?tab=graph";
                              navigate(`/worlds/${worldId}/entities/${targetId}${suffix}`);
                            }}
                          >
                            <rect
                              x="540"
                              y={y - 25}
                              width="220"
                              height="50"
                              rx="12"
                              fill="#121622"
                              stroke={color}
                              strokeWidth="1.5"
                              className="transition hover:fill-[#1a2030]"
                            />
                            <circle cx="566" cy={y} r="13" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="1" />
                            <svg width="20" height="20" x="556" y={y - 10} viewBox="0 0 20 20">
                              <EntityGlyph shape={visual.shape} x={10} y={10} radius={6.5} color={visual.color} strokeWidth={1.5} />
                            </svg>
                            <text x="588" y={y - 2} fill="#ffffff" fontSize="11.5" fontWeight="700">
                              {(targetName || `Entity #${targetId}`).length > 15
                                ? `${(targetName || `Entity #${targetId}`).slice(0, 14)}…`
                                : targetName || `Entity #${targetId}`}
                            </text>
                            <text x="588" y={y + 13} fill="#888e9f" fontSize="9">
                              {entityTypeLabel(targetType || "entity")} · {directionLabel}
                            </text>
                            <ArrowRight className="h-3 w-3 text-[#727a8e]" x="734" y={y - 6} />
                          </g>
                        );
                      }),
                    )}

                    {/* Tree View Hover Information Card */}
                    {hovered !== null && (() => {
                      const hoveredTreeEntity = activeEntities.find((e) => e.entity_id === hovered);
                      if (!hoveredTreeEntity) return null;
                      const visual = entityVisual(hoveredTreeEntity);
                      const thumbnail = hoveredTreeEntity.images?.[0];
                      const summary = summarise(hoveredTreeEntity.description || "");
                      const isRoot = hoveredTreeEntity.entity_id === treeRootEntity?.entity_id;
                      const targetRow = treeData.groupLayouts
                        .flatMap((g) => g.relations.map((r, i) => ({ r, y: g.entityPositions[i] })))
                        .find((item) => item.r.entity_1 === hoveredTreeEntity.entity_id || item.r.entity_2 === hoveredTreeEntity.entity_id);
                      const cardY = isRoot
                        ? Math.max(10, treeData.rootY - CARD_HEIGHT / 2)
                        : Math.max(10, (targetRow?.y ?? treeData.rootY) - CARD_HEIGHT / 2);
                      const cardX = isRoot ? 210 : 260;

                      return (
                        <foreignObject
                          x={cardX}
                          y={cardY}
                          width={CARD_WIDTH}
                          height={CARD_HEIGHT}
                          className="pointer-events-none select-none z-30"
                        >
                          <div className="relative flex h-full flex-col rounded-xl border border-white/[0.14] bg-[#11151e]/98 p-3 shadow-2xl shadow-black/80 backdrop-blur-md">
                            <div className="flex gap-2.5">
                              {thumbnail ? (
                                <img
                                  src={thumbnail.image_url}
                                  alt={thumbnail.alt || hoveredTreeEntity.name}
                                  className="h-12 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                                />
                              ) : (
                                <div
                                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10"
                                  style={{ backgroundColor: `${visual.color}1f` }}
                                >
                                  <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                                    <EntityGlyph
                                      shape={visual.shape}
                                      x={14}
                                      y={14}
                                      radius={10}
                                      color={visual.color}
                                      strokeWidth={2}
                                    />
                                  </svg>
                                </div>
                              )}

                              <div className="min-w-0 flex-1 pr-1">
                                <p className="truncate text-xs font-bold text-white">{hoveredTreeEntity.name}</p>
                                <div className="mt-1 flex items-center gap-1.5">
                                  <span className="truncate text-[10px] font-semibold text-[#8f95a6]">
                                    {entityTypeLabel(hoveredTreeEntity.entity_type)}
                                  </span>
                                  <span className="text-[10px] text-[#555b6e]">·</span>
                                  <span className="text-[10px] text-[#a78bfa] font-bold">{degrees.get(hoveredTreeEntity.entity_id) || 0} linked</span>
                                </div>
                              </div>
                            </div>

                            <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-[#9ca3b5]">
                              {summary || "No description recorded yet."}
                            </p>

                            <div className="mt-auto flex items-center gap-1.5 border-t border-white/[0.08] pt-2 text-[10.5px] font-semibold text-[#8d74ff]">
                              <ArrowUpRight className="h-3 w-3" />
                              Click node to view codex entry
                            </div>
                          </div>
                        </foreignObject>
                      );
                    })()}
                  </svg>
                ) : (
                  <div className="flex h-64 items-center justify-center text-xs text-[#7d8395]">
                    Select an entry with connections to view its relational tree.
                  </div>
                )}
              </div>
            )}

            {/* Bottom Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-[#090c12]/60 px-4 py-2.5">
              <p className="text-[11px] text-[#7d8395]">
                {activeEntities.length} {activeEntities.length === 1 ? "entry" : "entries"} · {activeEdges.length}{" "}
                {activeEdges.length === 1 ? "connection" : "connections"}
                {focusEntity ? ` · Centered on ${focusEntity.name}` : ""}
              </p>
              <p className="text-[11px] text-[#7d8395]">
                {layoutMode === "graph"
                  ? hoveredNode
                    ? `${hoveredNode.entity.name} · ${entityTypeLabel(hoveredNode.entity.entity_type)} · ${hoveredNode.degree} linked`
                    : "Click a node for details · drag to pan · drag a node to rearrange"
                  : "Click any connected entry to open its codex"}
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
