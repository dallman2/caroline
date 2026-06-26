import type { ShapeBounds, Point } from './placement';

/**
 * Computes the normalized anchor point where a line from the center of a
 * target shape to the given arrow endpoint intersects the shape's perimeter.
 *
 * Returns the anchor as a fraction [0, 1] within the shape's local coordinate
 * space. Falls back to { x: 0.5, y: 0.5 } (center) when the target shape has
 * zero width/height or the endpoint lies inside the shape bounds.
 */
export function calculateArrowBindingAnchor(
  targetBounds: ShapeBounds,
  endpoint: Point
): { x: number; y: number } {
  const w = targetBounds.width;
  const h = targetBounds.height;

  if (w <= 0 || h <= 0) {
    return { x: 0.5, y: 0.5 };
  }

  const cx = targetBounds.x + w / 2;
  const cy = targetBounds.y + h / 2;

  // If the endpoint is inside the shape, fall back to center
  if (
    endpoint.x >= targetBounds.x &&
    endpoint.x <= targetBounds.x + w &&
    endpoint.y >= targetBounds.y &&
    endpoint.y <= targetBounds.y + h
  ) {
    return { x: 0.5, y: 0.5 };
  }

  const dx = endpoint.x - cx;
  const dy = endpoint.y - cy;

  let bestT = Infinity;

  // Intersect with left/right edges
  if (dx !== 0) {
    const tLeft = (targetBounds.x - cx) / dx;
    if (tLeft > 0 && tLeft < bestT) bestT = tLeft;
    const tRight = (targetBounds.x + w - cx) / dx;
    if (tRight > 0 && tRight < bestT) bestT = tRight;
  }

  // Intersect with top/bottom edges
  if (dy !== 0) {
    const tTop = (targetBounds.y - cy) / dy;
    if (tTop > 0 && tTop < bestT) bestT = tTop;
    const tBottom = (targetBounds.y + h - cy) / dy;
    if (tBottom > 0 && tBottom < bestT) bestT = tBottom;
  }

  // Fallback if no intersection found (should not happen for non-zero dx/dy)
  if (!isFinite(bestT)) {
    return { x: 0.5, y: 0.5 };
  }

  const ix = cx + dx * bestT;
  const iy = cy + dy * bestT;

  // Clamp to avoid placing anchors exactly at corners (0 or 1)
  const clamp = (v: number): number => Math.max(0.1, Math.min(0.9, v));

  return {
    x: clamp((ix - targetBounds.x) / w),
    y: clamp((iy - targetBounds.y) / h),
  };
}
