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

import type { ShapeRecord } from '../schemas/automerge';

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
  records: Record<string, ShapeRecord>,
): ShapeBounds[] {
  const bounds: ShapeBounds[] = [];

  for (const value of Object.values(records)) {
    if (!value || typeof value !== 'object') continue;

    const type = typeof value.type === 'string' ? value.type : undefined;
    const x = typeof value.x === 'number' ? value.x : undefined;
    const y = typeof value.y === 'number' ? value.y : undefined;

    if (typeof x !== 'number' || typeof y !== 'number' || isNaN(x) || isNaN(y)) {
      continue;
    }

    let width = 200;
    let height = 100;

    if (typeof value.props === 'object' && value.props !== null) {
      if (typeof value.props.w === 'number' && value.props.w > 0) width = value.props.w;
      if (typeof value.props.h === 'number' && value.props.h > 0) height = value.props.h;
    }

    if (type === 'arrow' || type === 'line') {
      width = 100;
      height = 50;
    }

    bounds.push({ x, y, width, height });
  }

  return bounds;
}
