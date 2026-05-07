#!/usr/bin/env node

const fs = require('fs');
const Automerge = require('@automerge/automerge');

const filePath = process.argv[2];

if (!filePath) {
  console.error('Usage: node index.js <path-to-.automerge-file>');
  process.exit(1);
}

if (!fs.existsSync(filePath)) {
  console.error(`Error: File not found at ${filePath}`);
  process.exit(1);
}

try {
  const buffer = fs.readFileSync(filePath);
  const doc = Automerge.load(new Uint8Array(buffer));

  const state = JSON.parse(JSON.stringify(doc));
  const history = Automerge.getHistory(doc).map(h => ({
    change: h.change.message,
    time: h.change.time,
    actor: h.change.actor,
  }));

  console.log(JSON.stringify({ state, history }, null, 2));
} catch (err) {
  console.error(`Error parsing Automerge file: ${err.message}`);
  process.exit(1);
}
