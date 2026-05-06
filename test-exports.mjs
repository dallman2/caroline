import * as ai from '@tldraw/ai';
console.log('Keys:', Object.keys(ai));
if (ai.TldrawAiTransform) {
  console.log('TldrawAiTransform Keys:', Object.keys(ai.TldrawAiTransform));
}
