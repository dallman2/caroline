#!/usr/bin/env node
// low-signal-reporter.mjs — Two-tier coverage summary: real-seam vs low-signal tests.
// Usage: node Docs/scripts/low-signal-reporter.mjs [--json] [--repo-root <path>]

import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, relative, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOCS_ROOT = resolve(__dirname, '..');

function findRepoRoot(cliRoot) {
  if (cliRoot) return resolve(cliRoot);
  const candidate = resolve(DOCS_ROOT, '..');
  return candidate;
}

const isJSON = process.argv.includes('--json');
const repoRootArg = process.argv.find((a, i) => a === '--repo-root' ? process.argv[i + 1] : null);
// eslint-disable-next-line no-unused-vars
const repoRootArgIdx = process.argv.indexOf('--repo-root');
const repoRootArgVal = repoRootArgIdx !== -1 ? process.argv[repoRootArgIdx + 1] : null;
const repoRoot = findRepoRoot(repoRootArgVal);

const TEST_GLOBS = [
  'apps/*/src/**/*.{test,spec}.{ts,tsx}',
  'packages/*/src/**/*.{test,spec}.{ts,tsx}',
];

async function* walkDir(dir) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory() && !entry.name.startsWith('node_modules') && !entry.name.startsWith('dist') && !entry.name.startsWith('.git')) {
        yield* walkDir(fullPath);
      } else if (entry.isFile() && /\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
        yield fullPath;
      }
    }
  } catch {
    // skip inaccessible dirs
  }
}

async function findAllTestFiles(baseDir) {
  const files = [];
  const appRoot = join(baseDir, 'apps');
  const pkgRoot = join(baseDir, 'packages');

  try {
    const appDirs = await readdir(appRoot, { withFileTypes: true });
    for (const d of appDirs) {
      if (!d.isDirectory()) continue;
      const srcDir = join(appRoot, d.name, 'src');
      try { await stat(srcDir); } catch { continue; }
      for await (const f of walkDir(srcDir)) files.push(f);
    }
  } catch { /* no apps */ }

  try {
    const pkgDirs = await readdir(pkgRoot, { withFileTypes: true });
    for (const d of pkgDirs) {
      if (!d.isDirectory()) continue;
      const srcDir = join(pkgRoot, d.name, 'src');
      try { await stat(srcDir); } catch { continue; }
      for await (const f of walkDir(srcDir)) files.push(f);
    }
  } catch { /* no packages */ }

  return files;
}

async function isLowSignal(filePath) {
  try {
    const handle = await readFile(filePath, 'utf-8');
    const head = handle.slice(0, 1024);
    return head.includes('@low-signal');
  } catch {
    return false;
  }
}

function extractPackage(filePath) {
  const parts = filePath.replace(repoRoot + '/', '').split('/');
  if (parts[0] === 'apps' || parts[0] === 'packages') {
    return parts.slice(0, 2).join('/');
  }
  return filePath;
}

async function main() {
  const allFiles = await findAllTestFiles(repoRoot);

  const lowSignal = [];
  const realSeam = [];

  for (const file of allFiles) {
    if (await isLowSignal(file)) {
      lowSignal.push(file);
    } else {
      realSeam.push(file);
    }
  }

  if (isJSON) {
    console.log(JSON.stringify({
      realSeam: {
        count: realSeam.length,
        files: realSeam.map(f => relative(repoRoot, f)),
      },
      lowSignal: {
        count: lowSignal.length,
        files: lowSignal.map(f => relative(repoRoot, f)),
      },
    }, null, 2));
    return;
  }

  console.log('=== Coverage Tier Report ===');
  console.log();
  console.log(`Real-Seam Tests: ${realSeam.length}`);
  console.log(`Low-Signal Tests: ${lowSignal.length} (tagged @low-signal)`);
  console.log(`Total: ${allFiles.length}`);
  console.log();

  if (lowSignal.length > 0) {
    console.log('--- Low-Signal Tests ---');
    const byPackage = {};
    for (const f of lowSignal) {
      const pkg = extractPackage(f);
      if (!byPackage[pkg]) byPackage[pkg] = [];
      byPackage[pkg].push(relative(repoRoot, f));
    }
    for (const [pkg, files] of Object.entries(byPackage).sort()) {
      console.log(`  [${pkg}]`);
      for (const f of files.sort()) {
        console.log(`    ${f}`);
      }
    }
    console.log();
  }

  if (realSeam.length > 0) {
    console.log('--- Real-Seam Tests ---');
    const byPackage = {};
    for (const f of realSeam) {
      const pkg = extractPackage(f);
      if (!byPackage[pkg]) byPackage[pkg] = [];
      byPackage[pkg].push(relative(repoRoot, f));
    }
    for (const [pkg, files] of Object.entries(byPackage).sort()) {
      console.log(`  [${pkg}] (${files.length} files)`);
    }
    console.log();
  }
}

main().catch(err => {
  console.error('low-signal-reporter: fatal error', err);
  process.exit(1);
});
