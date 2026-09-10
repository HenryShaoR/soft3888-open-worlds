import { EntityGlyph } from "./EntityGlyph";
import { entityTypeVisual } from "./entityConstants";

const HUB = { x: 280, y: 118, radius: 24, name: "Aurelia Venn", type: "character" };

const NODES = [
  { x: 128, y: 66, radius: 17, name: "Ashfall Keep", type: "location" },
  { x: 96, y: 168, radius: 15, name: "Ember Pact", type: "faction" },
  { x: 250, y: 198, radius: 12, name: "Sunder Blade", type: "item" },
  { x: 420, y: 62, radius: 17, name: "The Long Dusk", type: "event" },
  { x: 462, y: 160, radius: 13, name: "Wardsong", type: "concept" },
  { x: 352, y: 190, radius: 11, name: "Mira Thal", type: "character" },
];

const CROSS_EDGES = [
  { from: 0, to: 1 },
  { from: 3, to: 4 },
];

function edgePoint(from: { x: number; y: number }, to: { x: number; y: number }, radius: number) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return {
    x: from.x + ((to.x - from.x) / distance) * radius,
    y: from.y + ((to.y - from.y) / distance) * radius,
  };
}

export function KnowledgeGraphPreview() {
  const hubVisual = entityTypeVisual(HUB.type);

  return (
    <svg
      viewBox="0 0 560 240"
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="A knowledge graph linking a character to the places, factions, items and events around them"
    >
      <defs>
        <radialGradient id="login-graph-glow" cx="50%" cy="50%" r="65%">
          <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.13" />
          <stop offset="100%" stopColor="#080d13" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="560" height="240" fill="url(#login-graph-glow)" />

      <ellipse
        cx={HUB.x}
        cy={HUB.y}
        rx="168"
        ry="82"
        fill="none"
        stroke="#8d74ff"
        strokeOpacity="0.12"
        strokeDasharray="5 8"
      />

      {NODES.map((node, index) => {
        const start = edgePoint(HUB, node, HUB.radius);
        const end = edgePoint(node, HUB, node.radius);

        return (
          <line
            key={`spoke-${index}`}
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke="#8d74ff"
            strokeOpacity="0.34"
            strokeWidth="1.6"
          />
        );
      })}

      {CROSS_EDGES.map((edge, index) => {
        const from = NODES[edge.from];
        const to = NODES[edge.to];
        const start = edgePoint(from, to, from.radius);
        const end = edgePoint(to, from, to.radius);

        return (
          <line
            key={`cross-${index}`}
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke="#6c7488"
            strokeOpacity="0.4"
            strokeWidth="1.3"
            strokeDasharray="5 5"
          />
        );
      })}

      {NODES.map((node) => {
        const visual = entityTypeVisual(node.type);

        return (
          <g key={node.name}>
            <EntityGlyph
              shape={visual.shape}
              x={node.x}
              y={node.y}
              radius={node.radius + 2.5}
              color="#080d13"
              strokeWidth={3.5}
              fillOpacity={0.9}
            />
            <EntityGlyph
              shape={visual.shape}
              x={node.x}
              y={node.y}
              radius={node.radius}
              color={visual.color}
              strokeWidth={1.8}
            />
            <text
              x={node.x}
              y={node.y + node.radius + 14}
              textAnchor="middle"
              fill="#818899"
              fontSize="10.5"
              fontWeight="600"
              stroke="#080d13"
              strokeWidth="3"
              paintOrder="stroke"
            >
              {node.name}
            </text>
          </g>
        );
      })}

      <g>
        <circle
          cx={HUB.x}
          cy={HUB.y}
          r={HUB.radius + 8}
          fill="none"
          stroke="#8d74ff"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeDasharray="4 5"
        />
        <EntityGlyph
          shape={hubVisual.shape}
          x={HUB.x}
          y={HUB.y}
          radius={HUB.radius + 2.5}
          color="#080d13"
          strokeWidth={3.5}
          fillOpacity={0.9}
        />
        <EntityGlyph
          shape={hubVisual.shape}
          x={HUB.x}
          y={HUB.y}
          radius={HUB.radius}
          color={hubVisual.color}
          strokeWidth={2.2}
          fillOpacity={0.42}
        />
        <text
          x={HUB.x}
          y={HUB.y + HUB.radius + 17}
          textAnchor="middle"
          fill="#dfe3ec"
          fontSize="11.5"
          fontWeight="700"
          stroke="#080d13"
          strokeWidth="3.5"
          paintOrder="stroke"
        >
          {HUB.name}
        </text>
      </g>
    </svg>
  );
}
