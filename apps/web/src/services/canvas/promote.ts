import type { Editor, TLShapeId } from 'tldraw';
import type { BoundingBox } from './capture';
import { captureCanvasRegion } from './capture';

export async function promoteCanvasRegion(
  editor: Editor,
  bounds: BoundingBox,
  sourceShapeIds?: string[],
): Promise<string> {
  const blob = await captureCanvasRegion(editor, bounds);
  const dataUrl = await blobToDataUrl(blob);

  const shapeId = `shape:promoted-${Date.now()}` as TLShapeId;
  editor.createShape({
    id: shapeId,
    type: 'image',
    x: bounds.x,
    y: bounds.y,
    props: {
      url: dataUrl,
      w: bounds.w,
      h: bounds.h,
    },
    meta: {
      promoted: true,
      promotedAt: Date.now(),
      sourceShapeIds: sourceShapeIds ?? [],
    },
  });

  return shapeId;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
