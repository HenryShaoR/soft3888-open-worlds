import { EntityGlyph } from "./EntityGlyph";
import { entityTypeVisual } from "./entityConstants";

const CENTRE = { x: 320, y: 126 };
const TILT = (-10 * Math.PI) / 180;

const HUB = { name: "Kutenburg", type: "faction", radius: 21 };

const ORBITS = [
  { rx: 152, ry: 58 },
  { rx: 224, ry: 84 },
  { rx: 280, ry: 106 },
];

const SYSTEMS = [
  { name: "Vareth Prime", type: "location", orbit: 0, angle: 160, radius: 14, moons: 2 },
  { name: "Riftfall", type: "event", orbit: 0, angle: 330, radius: 13, moons: 0 },
  { name: "Nyx Hollow", type: "location", orbit: 1, angle: 55, radius: 15, moons: 1 },
  { name: "The Sunder", type: "item", orbit: 1, angle: 185, radius: 11, moons: 0 },
  { name: "Emberlight", type: "concept", orbit: 2, angle: 340, radius: 12, moons: 0 },
  { name: "Cairn Vale", type: "character", orbit: 2, angle: 215, radius: 13, moons: 0 },
];

const STAR_COUNT = 54;

const PULSE = [
  { base: 0.24, peak: 0.42, grow: 1.16, duration: 6.2 },
  { base: 0.18, peak: 0.29, grow: 1.11, duration: 8.1 },
  { base: 0.12, peak: 0.19, grow: 1.07, duration: 10.4 },
];

const EASE = "0.4 0 0.6 1;0.4 0 0.6 1";

function onOrbit(orbit: { rx: number; ry: number }, degrees: number) {
  const t = (degrees * Math.PI) / 180;
  const px = orbit.rx * Math.cos(t);
  const py = orbit.ry * Math.sin(t);
  return {
    x: CENTRE.x + px * Math.cos(TILT) - py * Math.sin(TILT),
    y: CENTRE.y + px * Math.sin(TILT) + py * Math.cos(TILT),
  };
}

function starfield() {
  let seed = 20260911;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };

  return Array.from({ length: STAR_COUNT }, (_, index) => ({
    key: index,
    x: next() * 640,
    y: next() * 252,
    r: 0.5 + next() * 1.1,
    opacity: 0.16 + next() * 0.4,
    twinkle: next() > 0.72,
    duration: 2.6 + next() * 3.4,
  }));
}

const STARS = starfield();

export function KnowledgeGraphPreview() {
  const hubVisual = entityTypeVisual(HUB.type);

  return (
    <svg
      viewBox="0 0 640 252"
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="A realm at the centre of its own constellation of places, factions and ideas"
    >
      <defs>
        <radialGradient id="login-nebula" cx="50%" cy="50%" r="62%">
          <stop offset="0%" stopColor="#8d74ff" stopOpacity="0.2" />
          <stop offset="45%" stopColor="#5b4ba8" stopOpacity="0.07" />
          <stop offset="100%" stopColor="#080d13" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="login-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#efe9ff" stopOpacity="0.95" />
          <stop offset="38%" stopColor="#8d74ff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#8d74ff" stopOpacity="0" />
        </radialGradient>
        <filter id="login-bloom" x="-90%" y="-90%" width="280%" height="280%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      <rect width="640" height="252" fill="#080d13" />
      <rect width="640" height="252" fill="url(#login-nebula)" />

      {STARS.map((star) => (
        <circle key={star.key} cx={star.x} cy={star.y} r={star.r} fill="#ffffff" opacity={star.opacity}>
          {star.twinkle && (
            <animate
              attributeName="opacity"
              values={`${star.opacity};${star.opacity * 0.25};${star.opacity}`}
              dur={`${star.duration}s`}
              repeatCount="indefinite"
            />
          )}
        </circle>
      ))}

      {ORBITS.map((orbit, index) => (
        <ellipse
          key={index}
          cx={CENTRE.x}
          cy={CENTRE.y}
          rx={orbit.rx}
          ry={orbit.ry}
          fill="none"
          stroke="#8d74ff"
          strokeOpacity={0.17 - index * 0.03}
          strokeWidth="1"
          strokeDasharray="3 7"
          transform={`rotate(${(TILT * 180) / Math.PI} ${CENTRE.x} ${CENTRE.y})`}
        />
      ))}

      {SYSTEMS.map((system) => {
        const point = onOrbit(ORBITS[system.orbit], system.angle);
        const visual = entityTypeVisual(system.type);

        return (
          <line
            key={`link-${system.name}`}
            x1={CENTRE.x}
            y1={CENTRE.y}
            x2={point.x}
            y2={point.y}
            stroke={visual.color}
            strokeOpacity="0.16"
            strokeWidth="1"
          />
        );
      })}

      {SYSTEMS.map((system, index) => {
        const point = onOrbit(ORBITS[system.orbit], system.angle);
        const visual = entityTypeVisual(system.type);
        const pulse = PULSE[system.orbit];

        return (
          <g key={system.name}>
            {system.moons > 0 && (
              <ellipse
                cx={point.x}
                cy={point.y}
                rx={system.radius + 13}
                ry={(system.radius + 13) * 0.42}
                fill="none"
                stroke={visual.color}
                strokeOpacity="0.3"
                strokeWidth="0.8"
                transform={`rotate(-18 ${point.x} ${point.y})`}
              />
            )}

            <circle
              cx={point.x}
              cy={point.y}
              r={system.radius * 1.7}
              fill={visual.color}
              opacity={pulse.base}
              filter="url(#login-bloom)"
            >
              <animate
                attributeName="opacity"
                values={`${pulse.base};${pulse.peak};${pulse.base}`}
                dur={`${pulse.duration}s`}
                begin={`${-index * 1.7}s`}
                calcMode="spline"
                keyTimes="0;0.5;1"
                keySplines={EASE}
                repeatCount="indefinite"
              />
              <animate
                attributeName="r"
                values={`${(system.radius * 1.7).toFixed(1)};${(system.radius * 1.7 * pulse.grow).toFixed(1)};${(system.radius * 1.7).toFixed(1)}`}
                dur={`${pulse.duration}s`}
                begin={`${-index * 1.7}s`}
                calcMode="spline"
                keyTimes="0;0.5;1"
                keySplines={EASE}
                repeatCount="indefinite"
              />
            </circle>
            <EntityGlyph
              shape={visual.shape}
              x={point.x}
              y={point.y}
              radius={system.radius + 2.5}
              color="#080d13"
              strokeWidth={3.5}
              fillOpacity={0.92}
            />
            <EntityGlyph
              shape={visual.shape}
              x={point.x}
              y={point.y}
              radius={system.radius}
              color={visual.color}
              strokeWidth={1.7}
            />

            {Array.from({ length: system.moons }, (_, moon) => {
              const spread = system.radius + 13;
              const t = moon === 0 ? 0.35 : Math.PI + 0.5;
              const mx = point.x + Math.cos(t) * spread * Math.cos(-0.31) - Math.sin(t) * spread * 0.42 * Math.sin(-0.31);
              const my = point.y + Math.cos(t) * spread * Math.sin(-0.31) + Math.sin(t) * spread * 0.42 * Math.cos(-0.31);

              return (
                <circle
                  key={moon}
                  cx={mx}
                  cy={my}
                  r="2.6"
                  fill={visual.color}
                  fillOpacity="0.65"
                  stroke={visual.color}
                  strokeWidth="0.8"
                />
              );
            })}

            <text
              x={point.x}
              y={point.y + system.radius + 15}
              textAnchor="middle"
              fill="#8e95a8"
              fontSize="10"
              fontWeight="600"
              stroke="#080d13"
              strokeWidth="3"
              paintOrder="stroke"
            >
              {system.name}
            </text>
          </g>
        );
      })}

      <g>
        <circle cx={CENTRE.x} cy={CENTRE.y} r="62" fill="url(#login-core)" opacity="0.5">
          <animate
            attributeName="opacity"
            values="0.44;0.66;0.44"
            dur="5s"
            calcMode="spline"
            keyTimes="0;0.5;1"
            keySplines={EASE}
            repeatCount="indefinite"
          />
          <animate
            attributeName="r"
            values="62;70;62"
            dur="5s"
            calcMode="spline"
            keyTimes="0;0.5;1"
            keySplines={EASE}
            repeatCount="indefinite"
          />
        </circle>
        <circle
          cx={CENTRE.x}
          cy={CENTRE.y}
          r={HUB.radius + 11}
          fill="none"
          stroke="#c3b2ff"
          strokeOpacity="0.4"
          strokeWidth="1"
          strokeDasharray="2 6"
        >
          <animate
            attributeName="stroke-opacity"
            values="0.26;0.5;0.26"
            dur="5s"
            calcMode="spline"
            keyTimes="0;0.5;1"
            keySplines={EASE}
            repeatCount="indefinite"
          />
        </circle>
        <EntityGlyph
          shape={hubVisual.shape}
          x={CENTRE.x}
          y={CENTRE.y}
          radius={HUB.radius + 3}
          color="#080d13"
          strokeWidth={4}
          fillOpacity={0.92}
        />
        <EntityGlyph
          shape={hubVisual.shape}
          x={CENTRE.x}
          y={CENTRE.y}
          radius={HUB.radius}
          color={hubVisual.color}
          strokeWidth={2.2}
          fillOpacity={0.5}
        />
        <text
          x={CENTRE.x}
          y={CENTRE.y + HUB.radius + 18}
          textAnchor="middle"
          fill="#f2f0fb"
          fontSize="12.5"
          fontWeight="800"
          letterSpacing="0.4"
          stroke="#080d13"
          strokeWidth="3.5"
          paintOrder="stroke"
        >
          {HUB.name}
        </text>
        <text
          x={CENTRE.x}
          y={CENTRE.y + HUB.radius + 31}
          textAnchor="middle"
          fill="#8a83b5"
          fontSize="8.5"
          fontWeight="600"
          letterSpacing="1.6"
          stroke="#080d13"
          strokeWidth="3"
          paintOrder="stroke"
        >
          THE FOUNDING REALM
        </text>
      </g>
    </svg>
  );
}
