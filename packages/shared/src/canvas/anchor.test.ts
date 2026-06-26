import { describe, it, expect } from 'vitest';
import { calculateArrowBindingAnchor } from './anchor';
import type { ShapeBounds, Point } from './placement';

describe('calculateArrowBindingAnchor', () => {
  const rect: ShapeBounds = { x: 100, y: 100, width: 200, height: 100 };

  it('should compute anchor at top center for endpoint directly above', () => {
    const endpoint: Point = { x: 200, y: 0 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    expect(anchor.x).toBeCloseTo(0.5, 1);
    expect(anchor.y).toBeCloseTo(0.1, 1);
  });

  it('should compute anchor at right center for endpoint to the right', () => {
    const endpoint: Point = { x: 400, y: 150 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    expect(anchor.x).toBeCloseTo(0.9, 1);
    expect(anchor.y).toBeCloseTo(0.5, 1);
  });

  it('should compute anchor at bottom center for endpoint directly below', () => {
    const endpoint: Point = { x: 200, y: 300 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    expect(anchor.x).toBeCloseTo(0.5, 1);
    expect(anchor.y).toBeCloseTo(0.9, 1);
  });

  it('should compute anchor at left center for endpoint to the left', () => {
    const endpoint: Point = { x: 0, y: 150 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    expect(anchor.x).toBeCloseTo(0.1, 1);
    expect(anchor.y).toBeCloseTo(0.5, 1);
  });

  it('should compute diagonal anchor for endpoint above-right', () => {
    const endpoint: Point = { x: 350, y: 50 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    // Should hit the top edge or right edge
    expect(anchor.x).toBeGreaterThan(0.5);
    expect(anchor.y).toBeLessThan(0.5);
    expect(anchor.x).toBeGreaterThanOrEqual(0.1);
    expect(anchor.x).toBeLessThanOrEqual(0.9);
    expect(anchor.y).toBeGreaterThanOrEqual(0.1);
    expect(anchor.y).toBeLessThanOrEqual(0.9);
  });

  it('should fall back to center when endpoint is inside the shape', () => {
    const endpoint: Point = { x: 150, y: 130 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    expect(anchor).toEqual({ x: 0.5, y: 0.5 });
  });

  it('should fall back to center for zero-width shape', () => {
    const zeroRect: ShapeBounds = { x: 0, y: 0, width: 0, height: 100 };
    const endpoint: Point = { x: 100, y: 50 };
    const anchor = calculateArrowBindingAnchor(zeroRect, endpoint);
    expect(anchor).toEqual({ x: 0.5, y: 0.5 });
  });

  it('should fall back to center for zero-height shape', () => {
    const zeroRect: ShapeBounds = { x: 0, y: 0, width: 200, height: 0 };
    const endpoint: Point = { x: 100, y: 50 };
    const anchor = calculateArrowBindingAnchor(zeroRect, endpoint);
    expect(anchor).toEqual({ x: 0.5, y: 0.5 });
  });

  it('should clamp values to [0.1, 0.9] range', () => {
    const endpoint: Point = { x: 110, y: 100 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    expect(anchor.x).toBeGreaterThanOrEqual(0.1);
    expect(anchor.x).toBeLessThanOrEqual(0.9);
    expect(anchor.y).toBeGreaterThanOrEqual(0.1);
    expect(anchor.y).toBeLessThanOrEqual(0.9);
  });

  it('should handle negative endpoint', () => {
    const endpoint: Point = { x: -100, y: -50 };
    const anchor = calculateArrowBindingAnchor(rect, endpoint);
    expect(anchor.x).toBeGreaterThanOrEqual(0.1);
    expect(anchor.x).toBeLessThanOrEqual(0.9);
    expect(anchor.y).toBeGreaterThanOrEqual(0.1);
    expect(anchor.y).toBeLessThanOrEqual(0.9);
  });
});
