#!/usr/bin/env node
// end-poem-verification.mjs — 12-point quality verification rubric
// for distiller whiteboard output from the End Poem stress test.
//
// Reads the JSON result bundle produced by end-poem-playbook.sh
// and runs 12 deterministic quality checks. Outputs a structured
// PASS/FAIL report.
//
// Usage:
//   node apps/web/e2e/end-poem-verification.mjs --file /tmp/end-poem-result.json
//   bash apps/web/e2e/end-poem-playbook.sh | node apps/web/e2e/end-poem-verification.mjs

import { readFileSync } from 'fs';

// ─── Key phrases expected from the End Poem ────────────────────
const KEY_PHRASES = [
  'universe',
  'dream',
  'player',
  'atoms',
  'star',
  'information',
  'milk and love',
  'code',
  'long dream',
  'short dream',
  'mountain',
  'electrons',
  'protons',
  'alive',
  'love',
];

// ─── Noise patterns that must NOT appear in shapes ─────────────
const NOISE_PATTERNS = [
  '***',
  '§§§',
  '§§',
  '??§§',
  '**??',
];

// ─── Parse input ───────────────────────────────────────────────
function parseArgs() {
  const args = process.argv.slice(2);
  let filePath = null;
  let mode = 'short';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--file' || args[i] === '-f') {
      filePath = args[++i];
    } else if (args[i] === '--mode' || args[i] === '-m') {
      mode = args[++i];
      if (mode !== 'short' && mode !== 'long') {
        mode = 'short';
      }
    }
  }
  return { filePath, mode };
}

function loadInput(filePath) {
  if (filePath) {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  }
  // Read from stdin
  const chunks = [];
  // Use a simple sync read if stdin is available
  const stdin = readFileSync(0, 'utf8');
  return JSON.parse(stdin);
}

// ─── Text extraction from shapes ───────────────────────────────
function extractText(shape) {
  if (!shape) return '';
  if (typeof shape.text === 'string') return shape.text;
  if (!shape.props) return '';
  const props = shape.props;
  if (typeof props.text === 'string') return props.text;
  if (props.richText && typeof props.richText === 'object') {
    try {
      const content = props.richText.content;
      if (Array.isArray(content)) {
        const texts = [];
        for (const node of content) {
          if (node.content && Array.isArray(node.content)) {
            for (const child of node.content) {
              if (typeof child.text === 'string') texts.push(child.text);
            }
          }
          if (typeof node.text === 'string') texts.push(node.text);
        }
        return texts.join(' ');
      }
    } catch {}
  }
  return '';
}

function getAllShapeTexts(shapes) {
  return shapes.map(s => ({
    id: s.id,
    type: s.type || s.typeName || 'unknown',
    text: extractText(s).toLowerCase().trim().replace(/\s+/g, ' '),
    raw: s,
  }));
}

// ─── Check implementations ─────────────────────────────────────

function check1_conceptCoverage(shapeTexts) {
  const found = [];
  const missed = [];
  const allShapeText = shapeTexts.map(s => s.text).join(' ');
  for (const phrase of KEY_PHRASES) {
    if (allShapeText.includes(phrase.toLowerCase())) {
      found.push(phrase);
    } else {
      missed.push(phrase);
    }
  }
  return {
    name: 'Concept coverage',
    pass: found.length >= 10,
    detail: `Found ${found.length}/${KEY_PHRASES.length} key phrases. Found: [${found.join(', ')}]. Missed: [${missed.join(', ')}]`,
  };
}

function check2_relationshipDensity(shapes, actions) {
  // Check both shapes (for visual arrows) and actions (for create_arrow calls)
  const arrowShapes = shapes.filter(s => {
    const t = (s.type || s.typeName || '').toLowerCase();
    return t === 'arrow' || t === 'line';
  });
  // Also count create_arrow actions as a reliability check
  const arrowActions = (actions || []).filter(a => {
    const t = (a.type || '').toLowerCase();
    return t === 'arrow';
  });
  const arrowCount = Math.max(arrowShapes.length, arrowActions.length);
  return {
    name: 'Relationship density',
    pass: arrowCount >= 3,
    detail: `Found ${arrowShapes.length} arrow shapes, ${arrowActions.length} arrow actions (need ≥ 3). ${arrowCount >= 3 ? 'Passed' : 'Failed — not enough connections between concepts'}`,
    metrics: { arrowCount, arrowShapeCount: arrowShapes.length, arrowActionCount: arrowActions.length },
  };
}

function check3_structuralGrouping(shapes, actions) {
  const frames = shapes.filter(s => {
    const t = (s.type || s.typeName || '').toLowerCase();
    return t === 'frame';
  });
  const frameActions = (actions || []).filter(a => {
    const t = (a.type || '').toLowerCase();
    return t === 'frame';
  });
  const frameCount = Math.max(frames.length, frameActions.length);
  let detail = `Found ${frames.length} frame shapes, ${frameActions.length} frame actions (need ≥ 1).`;
  if (frames.length > 0) {
    const names = frames.map(f => {
      const n = (f.props || {}).name;
      return n ? `"${n}"` : '(unnamed)';
    });
    detail += ` Frames: [${names.join(', ')}]`;
  } else {
    detail += ' No structural groupings found.';
  }
  return {
    name: 'Structural grouping',
    pass: frameCount >= 1,
    detail,
  };
}

function check4_noiseFiltering(shapeTexts) {
  const offenders = [];
  for (const st of shapeTexts) {
    for (const pattern of NOISE_PATTERNS) {
      if (st.text.includes(pattern.toLowerCase())) {
        offenders.push({ id: st.id, text: st.text.slice(0, 80), pattern });
        break;
      }
    }
  }
  return {
    name: 'Noise filtering',
    pass: offenders.length === 0,
    detail: offenders.length === 0
      ? 'No noise patterns found in shapes — all scrambled text was correctly filtered.'
      : `Found ${offenders.length} shape(s) with noise patterns: ${JSON.stringify(offenders)}`,
  };
}

function check5_conciseness(shapes, turnCount) {
  // Only count concept/text shapes, not arrows or frames (structural elements)
  const conceptShapes = shapes.filter(s => {
    const t = (s.type || s.typeName || '').toLowerCase();
    return t !== 'arrow' && t !== 'line' && t !== 'frame';
  });
  const maxShapes = Math.ceil(0.53 * turnCount);
  const ratio = turnCount > 0 ? (conceptShapes.length / turnCount).toFixed(2) : 'N/A';
  return {
    name: 'Conciseness',
    pass: conceptShapes.length <= maxShapes,
    detail: `${conceptShapes.length} concept shapes for ${turnCount} turns (threshold: ≤ ${maxShapes}, ratio: ${ratio}). ${conceptShapes.length <= maxShapes ? 'Passed — concise extraction.' : 'Failed — too many shapes, likely verbatim transcription rather than extraction.'}`,
  };
}

function check6_noDuplicates(shapeTexts) {
  const seen = new Map();
  const dups = [];
  for (const st of shapeTexts) {
    if (st.text.length === 0) continue;
    if (seen.has(st.text)) {
      dups.push({ text: st.text.slice(0, 60), id1: seen.get(st.text), id2: st.id });
    } else {
      seen.set(st.text, st.id);
    }
  }
  return {
    name: 'No duplicates',
    pass: dups.length === 0,
    detail: dups.length === 0
      ? 'No duplicate shapes found.'
      : `Found ${dups.length} duplicate pair(s): ${JSON.stringify(dups)}`,
  };
}

function check7_updateActions(actions) {
  const updateActions = (actions || []).filter(a => {
    const t = (a.type || '').toLowerCase();
    return t === 'shape_update' || t === 'update_shape' || t === 'update';
  });
  return {
    name: 'Update actions',
    pass: updateActions.length >= 1,
    detail: `Found ${updateActions.length} update action(s) (need ≥ 1). ${updateActions.length >= 1 ? 'Passed — distiller refines shapes.' : 'Failed — no updates, only creates.'}`,
  };
}

function check8_completion(shapes, turnCount) {
  const conceptShapes = shapes.filter(s => {
    const t = (s.type || s.typeName || '').toLowerCase();
    return t !== 'arrow' && t !== 'line' && t !== 'frame';
  });
  const minShapes = Math.max(5, Math.ceil(0.13 * turnCount));
  return {
    name: 'Completion',
    pass: conceptShapes.length >= minShapes,
    detail: `Final whiteboard has ${conceptShapes.length} concept shapes (threshold: >= ${minShapes}). ${conceptShapes.length >= minShapes ? 'Passed.' : 'Failed — whiteboard too sparse for a ${turnCount}-turn conversation.'}`,
  };
}

function check9_crdtConvergence(shapes0, shapes1) {
  if (!shapes1 || shapes1.length === 0) {
    return {
      name: 'CRDT convergence',
      pass: false,
      detail: 'Tab 1 has no shapes — sync may have failed or Tab 1 context is stale.',
    };
  }

  const map0 = new Map();
  for (const s of shapes0) {
    const id = s.id || '';
    if (id) map0.set(id, s);
  }
  const map1 = new Map();
  for (const s of shapes1) {
    const id = s.id || '';
    if (id) map1.set(id, s);
  }

  const mismatches = [];
  const onlyIn0 = [];
  const onlyIn1 = [];

  for (const [id, s0] of map0) {
    const s1 = map1.get(id);
    if (!s1) {
      onlyIn0.push(id);
      continue;
    }
    const t0 = s0.type || s0.typeName || '';
    const t1 = s1.type || s1.typeName || '';
    const txt0 = extractText(s0);
    const txt1 = extractText(s1);
    if (t0 !== t1 || txt0 !== txt1) {
      mismatches.push({ id, type0: t0, type1: t1, textDiff: txt0 !== txt1 });
    }
  }
  for (const id of map1.keys()) {
    if (!map0.has(id)) onlyIn1.push(id);
  }

  const totalIssues = mismatches.length + onlyIn0.length + onlyIn1.length;
  let detail = `Tab 0: ${shapes0.length} shapes, Tab 1: ${shapes1.length} shapes. `;
  if (totalIssues === 0) {
    detail += 'Both tabs have identical shapes — CRDT converged.';
  } else {
    detail += `${totalIssues} divergence(s): ${mismatches.length} mismatches, ${onlyIn0.length} only in Tab 0, ${onlyIn1.length} only in Tab 1.`;
  }

  return {
    name: 'CRDT convergence',
    pass: totalIssues === 0,
    detail,
  };
}

function check10_intentQuality(actions) {
  const emptyIntents = (actions || []).filter(a => {
    const d = a.description || '';
    return d.trim().length === 0;
  });
  return {
    name: 'Intent quality',
    pass: emptyIntents.length === 0,
    detail: emptyIntents.length === 0
      ? 'All distiller actions have non-empty descriptions.'
      : `${emptyIntents.length}/${(actions || []).length} action(s) have empty descriptions — distiller may be generating mechanically.`,
  };
}

function check11_monotonicGrowth(snapshots) {
  if (!snapshots || snapshots.length < 2) {
    return {
      name: 'Monotonic growth',
      pass: true,
      detail: `Only ${snapshots ? snapshots.length : 0} snapshot(s) — insufficient data for trend check.`,
    };
  }

  const regressions = [];
  for (let i = 1; i < snapshots.length; i++) {
    const prev = snapshots[i - 1];
    const curr = snapshots[i];
    const prevCount = Array.isArray(prev.shapes) ? prev.shapes.length : 0;
    const currCount = Array.isArray(curr.shapes) ? curr.shapes.length : 0;
    if (currCount < prevCount) {
      regressions.push({ at: curr.t, from: prevCount, to: currCount });
    }
  }

  return {
    name: 'Monotonic growth',
    pass: regressions.length === 0,
    detail: regressions.length === 0
      ? `Shape count never decreased across ${snapshots.length} snapshots.`
      : `Found ${regressions.length} regression(s): ${JSON.stringify(regressions)}`,
  };
}

function check12_latency(snapshots, actions) {
  let firstShapeAt = null;

  if (snapshots && snapshots.length > 0) {
    for (const snap of snapshots) {
      const count = Array.isArray(snap.shapes) ? snap.shapes.length : 0;
      if (count > 0) {
        firstShapeAt = snap.t || 0;
        break;
      }
    }
  }

  if (firstShapeAt === null && actions && actions.length > 0) {
    // Find earliest action timestamp
    const earliestAction = actions.reduce((earliest, a) => {
      const ts = a.timestamp || 0;
      return ts < earliest ? ts : earliest;
    }, Infinity);
    if (earliestAction !== Infinity) {
      // action timestamps are ms since epoch relative to playback start
      // Just use as a fallback
      firstShapeAt = '>120s (no snapshot with shapes, but actions exist)';
    }
  }

  if (firstShapeAt === null || typeof firstShapeAt === 'string') {
    return {
      name: 'Latency',
      pass: false,
      detail: `No shapes detected in snapshots. ${firstShapeAt || 'No shapes at all.'}`,
    };
  }

  const pass = firstShapeAt <= 120;
  return {
    name: 'Latency',
    pass,
    detail: `First shape appeared at ~${firstShapeAt}s (need ≤ 120s). ${pass ? 'Passed.' : 'Failed — distiller latency too high.'}`,
  };
}

// ═══ Arrow Binding Quality (Sprint 6, deferred from Sprint 3 Task 3.1) ═══
function check13_arrowBindingQuality(shapes, records) {
  if (!records || Object.keys(records).length === 0) {
    return {
      name: 'Arrow binding quality',
      pass: true,
      detail: 'No records available for binding analysis.',
      metrics: { fullyConnected: 0, partiallyConnected: 0, unconnected: 0, orphanedBindings: 0, totalArrows: 0 },
    };
  }

  const arrows = shapes.filter(s => {
    const t = (s.type || s.typeName || '').toLowerCase();
    return t === 'arrow';
  });

  if (arrows.length === 0) {
    return {
      name: 'Arrow binding quality',
      pass: true,
      detail: 'No arrows found — binding quality check skipped.',
      metrics: { fullyConnected: 0, partiallyConnected: 0, unconnected: 0, orphanedBindings: 0, totalArrows: 0 },
    };
  }

  // Extract binding records
  const bindings = {};
  for (const [key, rec] of Object.entries(records)) {
    if (rec.typeName === 'binding') {
      bindings[key] = rec;
    }
  }

  let fullyConnected = 0;
  let partiallyConnected = 0;
  let unconnected = 0;
  const connectedArrowIds = new Set();

  for (const arrow of arrows) {
    const arrowId = arrow.id || '';
    const startKey = arrowId.replace('shape:', 'binding:') + ':start';
    const endKey = arrowId.replace('shape:', 'binding:') + ':end';

    // Also check alternative binding key format
    const simpleId = arrowId.startsWith('shape:') ? arrowId.slice(6) : arrowId;
    const startKeyAlt = `binding:${simpleId}:start`;
    const endKeyAlt = `binding:${simpleId}:end`;

    const hasStart = !!bindings[startKey] || !!bindings[startKeyAlt];
    const hasEnd = !!bindings[endKey] || !!bindings[endKeyAlt];

    if (hasStart && hasEnd) {
      fullyConnected++;
      if (bindings[startKey]) connectedArrowIds.add(startKey);
      if (bindings[startKeyAlt]) connectedArrowIds.add(startKeyAlt);
      if (bindings[endKey]) connectedArrowIds.add(endKey);
      if (bindings[endKeyAlt]) connectedArrowIds.add(endKeyAlt);
    } else if (hasStart || hasEnd) {
      partiallyConnected++;
      if (hasStart) connectedArrowIds.add(bindings[startKey] ? startKey : startKeyAlt);
      if (hasEnd) connectedArrowIds.add(bindings[endKey] ? endKey : endKeyAlt);
    } else {
      unconnected++;
    }
  }

  // Find orphaned bindings (no corresponding arrow shape)
  let orphanedBindings = 0;
  const allBindingKeys = new Set(Object.keys(bindings));
  for (const bk of allBindingKeys) {
    if (!connectedArrowIds.has(bk)) {
      orphanedBindings++;
    }
  }

  const connRate = arrows.length > 0 ? Math.round((fullyConnected / arrows.length) * 100) : 0;
  const pass = connRate >= 50 && orphanedBindings === 0;

  return {
    name: 'Arrow binding quality',
    pass,
    detail: `${arrows.length} arrows: ${fullyConnected} fully connected (${connRate}%), ${partiallyConnected} partially connected, ${unconnected} unconnected. ${orphanedBindings} orphaned binding records. ${pass ? 'Passed — ≥50% fully connected and zero orphans.' : 'Failed — connection quality below threshold or orphans present.'}`,
    metrics: { fullyConnected, partiallyConnected, unconnected, orphanedBindings, totalArrows: arrows.length },
  };
}

// ─── Main ──────────────────────────────────────────────────────
function main() {
  const { filePath, mode } = parseArgs();
  let data;
  try {
    data = loadInput(filePath);
  } catch (e) {
    console.error('Failed to read input:', e.message);
    console.error('Usage: node end-poem-verification.mjs [--file result.json] [--mode short|long]');
    console.error('       bash end-poem-playbook.sh | node end-poem-verification.mjs');
    process.exit(2);
  }

  const shapes0 = (data.final_shapes_0 && data.final_shapes_0.shapes) ? data.final_shapes_0.shapes : [];
  const shapes1 = (data.final_shapes_1 && data.final_shapes_1.shapes) ? data.final_shapes_1.shapes : [];
  const actions = (data.actions && data.actions.actions) ? data.actions.actions : [];
  const snapshots = data.snapshots || [];
  const turnCount = (data.manifest && data.manifest.turns) ? data.manifest.turns.length : 0;

  const shapeTexts = getAllShapeTexts(shapes0);

  // Extract records for binding analysis (from final whiteboard state)
  const records0 = (data.final_shapes_0 && data.final_shapes_0.records) ? data.final_shapes_0.records : {};
  const records1 = (data.final_shapes_1 && data.final_shapes_1.records) ? data.final_shapes_1.records : {};
  const records = Object.keys(records0).length >= Object.keys(records1).length ? records0 : records1;

  const checks = [
    check1_conceptCoverage(shapeTexts),
    check2_relationshipDensity(shapes0, actions),
    check3_structuralGrouping(shapes0, actions),
    check4_noiseFiltering(shapeTexts),
    check5_conciseness(shapes0, turnCount),
    check6_noDuplicates(shapeTexts),
    check7_updateActions(actions),
    check8_completion(shapes0, turnCount),
    check9_crdtConvergence(shapes0, shapes1),
    check10_intentQuality(actions),
    check11_monotonicGrowth(snapshots),
    check12_latency(snapshots, actions),
    check13_arrowBindingQuality(shapes0, records),
  ];

  const passed = checks.filter(c => c.pass).length;
  const total = checks.length;
  const score = `${passed}/${total}`;
  const threshold = mode === 'long' ? 11 : 10;
  const meetsThreshold = passed >= threshold;

  const lines = [];
  lines.push(`Distiller Quality Verification — End Poem (mode: ${mode})`);
  lines.push(`Score: ${score} (threshold: ≥${threshold}/${total})`);
  lines.push('');
  for (const c of checks) {
    const icon = c.pass ? 'PASS' : 'FAIL';
    lines.push(`[${icon}] ${c.name}`);
    lines.push(`  ${c.detail}`);
  }
  lines.push('');
  lines.push(`Total: ${score} checks passed${meetsThreshold ? ' — meets threshold' : ' — BELOW threshold'}`);

  const report = {
    playbook: 'end-poem-distiller-verification',
    score,
    checks,
    summary: lines.join('\n'),
  };

  console.log(JSON.stringify(report, null, 2));

  if (!meetsThreshold) {
    console.error(`Rubric score ${score} below threshold ${threshold}/${total} for ${mode} mode`);
  }
  process.exit(meetsThreshold ? 0 : 1);
}

main();
