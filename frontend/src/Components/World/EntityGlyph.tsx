import type { EntityGlyphShape } from "./entityConstants";

// Regular polygons share a circumradius with the circle case, then get a small
// area correction so a triangle does not read as a smaller node than a hexagon
// carrying the same relation count. The star and the cross enclose far less of
// their circumcircle than a polygon does, hence the larger corrections.
const GLYPH_AREA_SCALE: Record<EntityGlyphShape, number> = {
  circle: 1,
  hexagon: 1.05,
  pentagon: 1.1,
  square: 1.14,
  diamond: 1.14,
  triangle: 1.28,
  "triangle-down": 1.28,
  star: 1.34,
  cross: 1.2,
};

const POLYGON_SIDES: Partial<Record<EntityGlyphShape, number>> = {
  triangle: 3,
  "triangle-down": 3,
  square: 4,
  diamond: 4,
  pentagon: 5,
  hexagon: 6,
};

const POLYGON_ROTATION: Partial<Record<EntityGlyphShape, number>> = {
  "triangle-down": Math.PI / 2,
  square: -Math.PI / 4,
};

function glyphPoints(shape: EntityGlyphShape, x: number, y: number, radius: number) {
  const scaled = radius * GLYPH_AREA_SCALE[shape];
  const point = (angle: number, length: number) => (
    `${(x + Math.cos(angle) * length).toFixed(2)},${(y + Math.sin(angle) * length).toFixed(2)}`
  );

  if (shape === "star") {
    return Array.from({ length: 10 }, (_, index) => point(
      -Math.PI / 2 + (index * Math.PI) / 5,
      index % 2 === 0 ? scaled : scaled * 0.46,
    )).join(" ");
  }

  if (shape === "cross") {
    const arm = scaled * 0.36;
    return [
      [-arm, -scaled], [arm, -scaled], [arm, -arm], [scaled, -arm],
      [scaled, arm], [arm, arm], [arm, scaled], [-arm, scaled],
      [-arm, arm], [-scaled, arm], [-scaled, -arm], [-arm, -arm],
    ].map(([dx, dy]) => `${(x + dx).toFixed(2)},${(y + dy).toFixed(2)}`).join(" ");
  }

  const sides = POLYGON_SIDES[shape] ?? 6;
  const rotation = POLYGON_ROTATION[shape] ?? -Math.PI / 2;
  return Array.from({ length: sides }, (_, index) => point(
    rotation + (index * 2 * Math.PI) / sides,
    scaled,
  )).join(" ");
}

export function EntityGlyph({
  shape,
  x,
  y,
  radius,
  color,
  strokeWidth = 2,
  fillOpacity = 0.35,
}: {
  shape: EntityGlyphShape;
  x: number;
  y: number;
  radius: number;
  color: string;
  strokeWidth?: number;
  fillOpacity?: number;
}) {
  const shared = {
    fill: color,
    fillOpacity,
    stroke: color,
    strokeWidth,
    strokeLinejoin: "round" as const,
  };

  if (shape === "circle") {
    return <circle cx={x} cy={y} r={radius} {...shared} />;
  }

  return <polygon points={glyphPoints(shape, x, y, radius)} {...shared} />;
}
