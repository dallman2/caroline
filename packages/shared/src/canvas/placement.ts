export interface ShapeBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

const DEFAULT_ORIGIN: Point = { x: 200, y: 200 };
const SPIRAL_STEP = 60;
const MAX_ITERATIONS = 200;

function rectsOverlap(a: ShapeBounds, b: ShapeBounds): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function findOpenSpace(
  existingShapes: ShapeBounds[],
  viewportCenter: Point,
  preferredSize: Size,
): Point {
  if (existingShapes.length === 0) {
    return { ...DEFAULT_ORIGIN };
  }

  const candidate: ShapeBounds = {
    x: viewportCenter.x,
    y: viewportCenter.y,
    width: preferredSize.width,
    height: preferredSize.height,
  };

  // Spiral outward from center, testing positions
  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const angle = i * 0.5;
    const radius = i * SPIRAL_STEP / (2 * Math.PI);

    candidate.x = viewportCenter.x + Math.cos(angle) * radius;
    candidate.y = viewportCenter.y + Math.sin(angle) * radius;

    const overlaps = existingShapes.some((s) => rectsOverlap(candidate, s));
    if (!overlaps) {
      return { x: Math.round(candidate.x), y: Math.round(candidate.y) };
    }
  }

  // Fallback: place with random offset from center
  return {
    x: viewportCenter.x + Math.round((Math.random() - 0.5) * 200),
    y: viewportCenter.y + Math.round((Math.random() - 0.5) * 200),
  };
}

export function getCentroid(shapes: ShapeBounds[]): Point {
  if (shapes.length === 0) {
    return { ...DEFAULT_ORIGIN };
  }

  let sumX = 0;
  let sumY = 0;
  for (const s of shapes) {
    sumX += s.x + s.width / 2;
    sumY += s.y + s.height / 2;
  }
  return {
    x: Math.round(sumX / shapes.length),
    y: Math.round(sumY / shapes.length),
  };
}

export function getShapeBoundsFromDoc(
  records: Record<string, unknown>,
): ShapeBounds[] {
  const bounds: ShapeBounds[] = [];

  for (const record of Object.values(records)) {
    if (!record || typeof record !== 'object') continue;

    const r = record as Record<string, unknown>;
    const type = r.type as string | undefined;
    const x = r.x as number | undefined;
    const y = r.y as number | undefined;

    if (typeof x !== 'number' || typeof y !== 'number' || isNaN(x) || isNaN(y)) {
      continue;
    }

    let width = 200;
    let height = 100;

    if (typeof r.props === 'object' && r.props !== null) {
      const props = r.props as Record<string, unknown>;
      if (typeof props.w === 'number' && props.w > 0) width = props.w;
      if (typeof props.h === 'number' && props.h > 0) height = props.h;
    }

    if (type === 'arrow' || type === 'line') {
      width = 100;
      height = 50;
    }

    bounds.push({ x, y, width, height });
  }

  return bounds;
}
