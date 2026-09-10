import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Maximize2, Minus, Network, Plus, X } from "lucide-react";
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
const REPULSION = 62000;
const SPRING = 0.0009;
const IDEAL_EDGE = 170;
const MARGIN = 60;
const LEGEND_WIDTH = 260;
const LEGEND_HEIGHT = 230;
const LABEL_SPREAD = 1.55;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3.2;
const CARD_WIDTH = 268;
const CARD_HEIGHT = 172;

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

function layout(
  entities: ApiEntity[],
  edges: ApiEntityRelation[],
  degrees: Map<number, number>,
  reserveLegend: boolean,
): Placed[] {
  const count = entities.length;
  const index = new Map(entities.map((entity, position) => [entity.entity_id, position]));
  const maxDegree = Math.max(1, ...entities.map((entity) => degrees.get(entity.entity_id) || 0));

  const xs = new Array<number>(count);
  const ys = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    xs[i] = WIDTH / 2 + Math.cos(angle) * WIDTH * 0.26;
    ys[i] = HEIGHT / 2 + Math.sin(angle) * HEIGHT * 0.3;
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
      dx[i] += (WIDTH / 2 - xs[i]) * 0.0035;
      dy[i] += (HEIGHT / 2 - ys[i]) * 0.0035;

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
    return {
      entity,
      x: xs[i],
      y: ys[i],
      radius: 13 + 13 * Math.sqrt(degree / maxDegree),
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

export function WorldKnowledgeGraph({
  worldId,
  entities,
  versionQuery,
}: {
  worldId: string;
  entities: ApiEntity[];
  versionQuery?: string | null;
}) {
  const navigate = useNavigate();
  const svgRef = useRef<SVGSVGElement>(null);
  const requestKey = `${worldId}|${versionQuery ?? ""}`;

  const [loaded, setLoaded] = useState<{
    key: string;
    relations: ApiEntityRelation[];
    error: string | null;
  } | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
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

  const isLoading = loaded?.key !== requestKey;
  const error = loaded?.key === requestKey ? loaded.error : null;

  useEffect(() => {
    let ignore = false;
    const suffix = versionQuery ? `?version=${encodeURIComponent(versionQuery)}` : "";

    fetch(`${API_URL}/worlds/${worldId}/relations${suffix}`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then((data) => {
        if (ignore) return;
        setLoaded({ key: requestKey, relations: (data.relations as ApiEntityRelation[]) ?? [], error: null });
      })
      .catch(() => {
        if (ignore) return;
        setLoaded({ key: requestKey, relations: [], error: "Could not load this realm's connections." });
      });

    return () => {
      ignore = true;
    };
  }, [worldId, versionQuery, requestKey]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const { placed, edges, legendTypes, neighbours } = useMemo(() => {
    const relations = loaded?.key === requestKey ? loaded.relations : [];
    const known = new Set(entities.map((entity) => entity.entity_id));
    const visible = relations.filter(
      (relation) => known.has(relation.entity_1) && known.has(relation.entity_2),
    );

    const degrees = new Map<number, number>();
    const adjacency = new Map<number, Set<number>>();
    visible.forEach((relation) => {
      degrees.set(relation.entity_1, (degrees.get(relation.entity_1) || 0) + 1);
      degrees.set(relation.entity_2, (degrees.get(relation.entity_2) || 0) + 1);
      if (!adjacency.has(relation.entity_1)) adjacency.set(relation.entity_1, new Set());
      if (!adjacency.has(relation.entity_2)) adjacency.set(relation.entity_2, new Set());
      adjacency.get(relation.entity_1)!.add(relation.entity_2);
      adjacency.get(relation.entity_2)!.add(relation.entity_1);
    });

    const types = Array.from(
      new Set(
        entities
          .filter((entity) => !entity.glyph_shape && entity.glyph_color === null)
          .map((entity) => entity.entity_type)
          .filter(Boolean),
      ),
    ).sort((first, second) => entityTypeLabel(first).localeCompare(entityTypeLabel(second)));

    return {
      placed: layout(entities, visible, degrees, types.length > 0),
      edges: visible,
      legendTypes: types,
      neighbours: adjacency,
    };
  }, [entities, loaded, requestKey]);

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
      setSelected(null);
      return;
    }
    setSelected((current) => (current === drag.entityId ? null : drag.entityId));
  };

  const zoomBy = (factor: number) => {
    setView((current) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.k * factor));
      const anchorX = (WIDTH / 2 - current.x) / current.k;
      const anchorY = (HEIGHT / 2 - current.y) / current.k;
      return { k: next, x: WIDTH / 2 - anchorX * next, y: HEIGHT / 2 - anchorY * next };
    });
  };

  if (entities.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/10 bg-[#0c0e17]/80 px-6 py-14 text-center">
        <Network className="mx-auto h-9 w-9 text-[#626879]" />
        <p className="mt-3 text-sm font-semibold text-[#a6aaba]">No entries to chart yet</p>
        <p className="mt-1 text-xs text-[#707687]">
          Add codex entries and connect them to see this realm take shape.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#0c0e17]/80 px-6 py-14 text-center text-xs text-[#7d8395]">
        Charting this realm…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-dashed border-[#ff7b92]/30 bg-[#0c0e17]/80 px-6 py-14 text-center text-xs text-[#ffa8b8]">
        {error}
      </div>
    );
  }

  const traceId = hovered ?? selected;
  const hoveredNode = hovered === null ? null : byId.get(hovered) ?? null;
  const selectedNode = selected === null ? null : byId.get(selected) ?? null;
  const connected = traceId === null ? null : neighbours.get(traceId) ?? new Set<number>();
  const isDefaultView = view.k === 1 && view.x === 0 && view.y === 0;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0b0f18] to-[#070a10]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full cursor-grab touch-none active:cursor-grabbing"
        role="img"
        aria-label="Knowledge graph of this realm"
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
          <radialGradient id="world-graph-glow" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#070a10" stopOpacity="0" />
          </radialGradient>
          <filter id="world-node-halo" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
          <pattern id="world-graph-grid" width="46" height="46" patternUnits="userSpaceOnUse">
            <path d="M 46 0 L 0 0 0 46" fill="none" stroke="#ffffff" strokeOpacity="0.022" strokeWidth="1" />
          </pattern>
          {edges
            .filter((relation) => relation.directed)
            .map((relation) => (
              <marker
                key={relation.relation_id}
                id={`world-arrow-${relation.relation_id}`}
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

        <rect width={WIDTH} height={HEIGHT} fill="url(#world-graph-grid)" />
        <rect width={WIDTH} height={HEIGHT} fill="url(#world-graph-glow)" />

        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {edges.map((relation) => {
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
                  markerEnd={relation.directed ? `url(#world-arrow-${relation.relation_id})` : undefined}
                />
                {traced && span > 90 && (() => {
                  const away = relation.entity_1 === traceId ? 0.68 : 0.32;
                  const at = pointOnCurve(start, control, end, away);

                  return (
                  <text
                    x={at.x}
                    y={at.y + 3}
                    textAnchor="middle"
                    fill={color}
                    fontSize="10"
                    fontWeight="700"
                    stroke="#070a10"
                    strokeWidth="3.5"
                    paintOrder="stroke"
                  >
                    {relation.relation_type}
                  </text>
                  );
                })()}
              </g>
            );
          })}

          {positioned.map((node, order) => {
            const visual = entityVisual(node.entity);
            const isFocus = traceId === node.entity.entity_id;
            const dimmed =
              traceId !== null && !isFocus && !connected?.has(node.entity.entity_id);

            return (
              <g
                key={node.entity.entity_id}
                tabIndex={0}
                aria-label={`${node.entity.name}, ${entityTypeLabel(node.entity.entity_type)}, ${node.degree} relation${node.degree === 1 ? "" : "s"}`}
                role="button"
                aria-pressed={selected === node.entity.entity_id}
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
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelected((current) =>
                      current === node.entity.entity_id ? null : node.entity.entity_id,
                    );
                  }
                }}
              >
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={node.radius * (isFocus ? 1.55 : 1.15)}
                  fill={visual.color}
                  opacity={isFocus ? 0.55 : 0.26}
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
                  strokeWidth={isFocus ? 2.6 : 2}
                  fillOpacity={isFocus ? 0.52 : 0.35}
                />
                <text
                  x={node.x}
                  y={node.y + node.radius + 15}
                  textAnchor="middle"
                  fill={isFocus ? "#ffffff" : "#c6cad6"}
                  fontSize="11"
                  fontWeight="700"
                  stroke="#070a10"
                  strokeWidth="3.5"
                  paintOrder="stroke"
                >
                  {node.entity.name.length > 18 ? `${node.entity.name.slice(0, 17)}…` : node.entity.name}
                </text>
              </g>
            );
          })}

          {selectedNode && (() => {
            const visual = entityVisual(selectedNode.entity);
            const thumbnail = selectedNode.entity.images?.[0];
            const summary = summarise(selectedNode.entity.description || "");
            const placeBelow = selectedNode.y * view.k + view.y < CARD_HEIGHT + 40;
            const screenX = selectedNode.x * view.k + view.x;
            const clampedLeft = Math.min(
              Math.max(screenX - CARD_WIDTH / 2, 8),
              Math.max(8, WIDTH - CARD_WIDTH - 8),
            );

            return (
              <g
                transform={`translate(${selectedNode.x} ${selectedNode.y}) scale(${1 / view.k})`}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <foreignObject
                  x={(clampedLeft - screenX) * view.k}
                  y={placeBelow
                    ? (selectedNode.radius + 16) * view.k
                    : -(CARD_HEIGHT + (selectedNode.radius + 16) * view.k)}
                  width={CARD_WIDTH}
                  height={CARD_HEIGHT}
                >
                  <div className="relative flex h-full flex-col rounded-xl border border-white/[0.12] bg-[#11151e]/97 p-3 shadow-xl shadow-black/60">
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      aria-label="Close"
                      className="absolute right-1.5 top-1.5 rounded-md p-1 text-[#6f7789] transition hover:bg-white/[0.07] hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>

                    <div className="flex gap-3">
                      {thumbnail ? (
                        <img
                          src={thumbnail.image_url}
                          alt={thumbnail.alt || selectedNode.entity.name}
                          className="h-14 w-14 shrink-0 rounded-lg border border-white/10 object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-white/10"
                          style={{ backgroundColor: `${visual.color}1f` }}
                        >
                          <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
                            <EntityGlyph shape={visual.shape} x={15} y={15} radius={11} color={visual.color} strokeWidth={2} />
                          </svg>
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-white">{selectedNode.entity.name}</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true" className="shrink-0">
                            <EntityGlyph shape={visual.shape} x={5.5} y={5.5} radius={4} color={visual.color} strokeWidth={1.3} />
                          </svg>
                          <span className="truncate text-[11px] font-semibold text-[#a2a7b8]">
                            {entityTypeLabel(selectedNode.entity.entity_type)}
                          </span>
                          <span className="text-[11px] text-[#5d6377]">·</span>
                          <span className="shrink-0 text-[11px] text-[#858a9b]">
                            {selectedNode.degree} linked
                          </span>
                        </div>
                      </div>
                    </div>

                    <p className="mt-2 flex-1 overflow-hidden text-[11.5px] leading-relaxed text-[#b6bac9]">
                      {summary || "No description yet."}
                    </p>

                    <div className="mt-2 border-t border-white/[0.08] pt-2">
                      <button
                        type="button"
                        onClick={() => navigate(
                          `/worlds/${worldId}/entities/${selectedNode.entity.entity_id}/wiki${
                            versionQuery ? `?version=${encodeURIComponent(versionQuery)}` : ""
                          }`,
                        )}
                        className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[10.5px] font-semibold text-[#8d74ff] transition hover:bg-[#8d74ff]/10 hover:text-[#b9a6ff]"
                      >
                        <ArrowUpRight className="h-3 w-3" />
                        Open this entry
                      </button>
                    </div>
                  </div>
                </foreignObject>
              </g>
            );
          })()}
        </g>
      </svg>

      {legendTypes.length > 0 && (
        <div className="pointer-events-none absolute right-3 top-3 w-[168px] rounded-xl border border-white/[0.09] bg-[#0d1119]/85 p-3 shadow-lg shadow-black/50 backdrop-blur-md">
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
          <div className="mt-2.5 flex items-center gap-2 border-t border-white/[0.07] pt-2">
            <svg width="32" height="16" viewBox="0 0 32 16" aria-hidden="true" className="shrink-0">
              <circle cx="5" cy="8" r="3" fill="#8b93a7" fillOpacity="0.22" stroke="#8b93a7" strokeWidth="1.3" />
              <circle cx="21" cy="8" r="6.5" fill="#8b93a7" fillOpacity="0.22" stroke="#8b93a7" strokeWidth="1.3" />
            </svg>
            <span className="text-[10px] leading-tight text-[#7d8395]">More relations</span>
          </div>
        </div>
      )}

      <div className="absolute left-3 top-3 flex items-center gap-0.5 rounded-lg border border-white/[0.1] bg-[#0d1119]/85 p-0.5 backdrop-blur-md">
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5">
        <p className="text-[11px] text-[#7d8395]">
          {positioned.length} {positioned.length === 1 ? "entry" : "entries"} · {edges.length}{" "}
          {edges.length === 1 ? "connection" : "connections"}
        </p>
        <p className="text-[11px] text-[#7d8395]">
          {hoveredNode
            ? `${hoveredNode.entity.name} · ${entityTypeLabel(hoveredNode.entity.entity_type)} · ${hoveredNode.degree} linked`
            : "Click a node for details · drag to pan · drag a node to rearrange"}
        </p>
      </div>
    </div>
  );
}
