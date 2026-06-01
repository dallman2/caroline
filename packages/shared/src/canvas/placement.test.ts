import { describe, it, expect } from 'vitest';
import { findOpenSpace, getCentroid, getShapeBoundsFromDoc, type ShapeBounds, type Point, type Size } from './placement';

function makeBounds(x: number, y: number, w: number, h: number): ShapeBounds {
  return { x, y, width: w, height: h };
}

describe('getCentroid', () => {
  it('returns default origin for empty shapes', () => {
    const result = getCentroid([]);
    expect(result).toEqual({ x: 200, y: 200 });
  });

  it('computes centroid of a single shape', () => {
    const result = getCentroid([makeBounds(0, 0, 200, 100)]);
    expect(result).toEqual({ x: 100, y: 50 });
  });

  it('computes centroid of multiple shapes', () => {
    const result = getCentroid([
      makeBounds(0, 0, 200, 100),
      makeBounds(200, 100, 200, 100),
    ]);
    expect(result).toEqual({ x: 200, y: 100 });
  });
});

describe('findOpenSpace', () => {
  const defaultSize: Size = { width: 200, height: 100 };

  it('returns default position when canvas is empty', () => {
    const result = findOpenSpace([], { x: 0, y: 0 }, defaultSize);
    expect(result).toEqual({ x: 200, y: 200 });
  });

  it('places second shape adjacent to first', () => {
    const existing = [makeBounds(0, 0, 200, 100)];
    const center = getCentroid(existing);
    const result = findOpenSpace(existing, center, defaultSize);

    const placed = makeBounds(result.x, result.y, defaultSize.width, defaultSize.height);
    for (const s of existing) {
      expect(rectsOverlap(placed, s)).toBe(false);
    }
  });

  it('avoids dense cluster of shapes', () => {
    const existing: ShapeBounds[] = [];
    // Fill center with shapes
    for (let i = 0; i < 20; i++) {
      existing.push(makeBounds(i * 80, 0, 60, 60));
      existing.push(makeBounds(i * 80, 60, 60, 60));
      existing.push(makeBounds(i * 80, 120, 60, 60));
    }
    const center = getCentroid(existing);
    const result = findOpenSpace(existing, center, defaultSize);
    expect(result).toBeDefined();
    expect(isFinite(result.x)).toBe(true);
    expect(isFinite(result.y)).toBe(true);
  });

  it('returns finite coordinates even when densely packed', () => {
    const existing: ShapeBounds[] = [];
    for (let x = 0; x < 1000; x += 50) {
      for (let y = 0; y < 1000; y += 50) {
        existing.push(makeBounds(x, y, 50, 50));
      }
    }
    const result = findOpenSpace(existing, { x: 500, y: 500 }, defaultSize);
    expect(isFinite(result.x)).toBe(true);
    expect(isFinite(result.y)).toBe(true);
  });
});

describe('getShapeBoundsFromDoc', () => {
  it('returns empty array for empty records', () => {
    expect(getShapeBoundsFromDoc({})).toEqual([]);
  });

  it('extracts bounds from valid shape records', () => {
    const records = {
      'shape:1': { id: 'shape:1', type: 'note', x: 10, y: 20, props: { w: 200, h: 160 } },
      'shape:2': { id: 'shape:2', type: 'geo', x: 100, y: 50, props: { w: 300, h: 200 } },
    };
    const result = getShapeBoundsFromDoc(records);
    expect(result).toHaveLength(2);
    expect(result[0]!).toEqual({ x: 10, y: 20, width: 200, height: 160 });
    expect(result[1]!).toEqual({ x: 100, y: 50, width: 300, height: 200 });
  });

  it('uses default sizes when props are missing', () => {
    const records = {
      'shape:1': { id: 'shape:1', type: 'text', x: 0, y: 0, props: {} },
    };
    const result = getShapeBoundsFromDoc(records);
    expect(result).toHaveLength(1);
    expect(result[0]!.width).toBe(200);
    expect(result[0]!.height).toBe(100);
  });

  it('skips shapes with NaN coordinates', () => {
    const records = {
      'shape:1': { id: 'shape:1', type: 'note', x: NaN, y: 0, props: {} },
      'shape:2': { id: 'shape:2', type: 'note', x: 0, y: 0, props: {} },
    };
    const result = getShapeBoundsFromDoc(records);
    expect(result).toHaveLength(1);
  });

  it('handles arrow shapes with smaller defaults', () => {
    const records = {
      'shape:1': { id: 'shape:1', type: 'arrow', x: 10, y: 20, props: {} },
    };
    const result = getShapeBoundsFromDoc(records);
    expect(result[0]!.width).toBe(100);
    expect(result[0]!.height).toBe(50);
  });
});

function rectsOverlap(a: ShapeBounds, b: ShapeBounds) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
