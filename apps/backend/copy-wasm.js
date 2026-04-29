const path = require('path');
const fs = require('fs');

try {
  // Resolve the main entry point (which should be in dist/cjs/)
  const automergeMain = require.resolve('@automerge/automerge');
  const automergeDir = path.dirname(automergeMain);
  
  // The WASM file should be in the same directory as the CJS bundle
  const wasmPath = path.join(automergeDir, 'automerge_wasm_bg.wasm');
  const destPath = path.join(__dirname, 'dist/automerge_wasm_bg.wasm');

  console.log(`Resolved automerge main to: ${automergeMain}`);
  console.log(`Looking for WASM at: ${wasmPath}`);

  if (!fs.existsSync(wasmPath)) {
    // Fallback to mjs path if cjs doesn't have it
    const mjsWasmPath = path.join(automergeDir, '../mjs/wasm_bindgen_output/nodejs/automerge_wasm_bg.wasm');
    console.log(`CJS WASM not found, trying: ${mjsWasmPath}`);
    if (fs.existsSync(mjsWasmPath)) {
      fs.copyFileSync(mjsWasmPath, destPath);
    } else {
      throw new Error('Could not find automerge_wasm_bg.wasm in expected locations');
    }
  } else {
    fs.copyFileSync(wasmPath, destPath);
  }

  console.log(`Successfully copied WASM to ${destPath}`);
} catch (error) {
  console.error('Failed to copy Automerge WASM:', error);
  process.exit(1);
}
