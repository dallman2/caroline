import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DESIGN_PATH = resolve(import.meta.dirname, '../../DESIGN.html');
const BASE_CSS_PATH = resolve(import.meta.dirname, 'docs-base.css');
const PRINT_CSS_PATH = resolve(import.meta.dirname, 'docs-print.css');

function readText(path: string): string {
  return readFileSync(path, 'utf-8');
}

// Extract design tokens from DESIGN.html <script type="application/json" id="design-tokens">
function extractTokens(content: string): Record<string, string> {
  const match = content.match(/<script type="application\/json" id="design-tokens">\s*([\s\S]*?)\s*<\/script>/);
  if (!match) throw new Error('design-tokens script block not found in DESIGN.html');
  return JSON.parse(match[1]);
}

// List of all CSS custom properties that docs-base.css must define,
// mapped to their expected DESIGN.md token paths.
const ALWAYS_TOKENS: Record<string, string> = {
  '--primary': 'palette.primary.light',
  '--primary-dark': 'palette.primary.dark',
  '--status-danger': 'palette.status.danger',
  '--status-success': 'palette.status.success',
  '--status-info': 'palette.status.info',
  '--aperture-white': 'palette.aperture.white',
  '--aperture-green': 'palette.aperture.green',
  '--aperture-rust': 'palette.aperture.rust',
  '--aperture-cyan': 'palette.aperture.cyan',
  '--aperture-orange': 'palette.aperture.orange',
  '--aperture-grime': 'palette.aperture.grime',
  '--font-sans': 'typography.family.sans',
  '--font-mono': 'typography.family.mono',
  '--font-size-h1': 'typography.size.h1',
  '--font-size-h2': 'typography.size.h2',
  '--font-size-body': 'typography.size.body',
  '--font-size-caption': 'typography.size.caption',
  '--line-height-body': 'typography.line-height.body',
  '--line-height-headline': 'typography.line-height.headline',
  '--spacing-unit': 'spacing.unit',
  '--container-max': 'spacing.container',
  '--shadow-default': 'shadows.default',
  '--shadow-dark': 'shadows.dark',
  '--radius-small': 'radii.small',
  '--radius-medium': 'radii.medium',
  '--radius-large': 'radii.large',
  '--radius-full': 'radii.full',
};

const LIGHT_MODE_TOKENS: Record<string, string> = {
  '--surface-base': 'palette.surface.base.light',
  '--surface-inset': 'palette.surface.inset.light',
  '--surface-overlay': 'palette.surface.overlay.light',
  '--text-headline': 'palette.text.headline.light',
  '--text-body': 'palette.text.body.light',
  '--border': 'palette.border.light',
};

const DARK_MODE_TOKENS: Record<string, string> = {
  '--surface-base': 'palette.surface.base.dark',
  '--surface-inset': 'palette.surface.inset.dark',
  '--surface-overlay': 'palette.surface.overlay.dark',
  '--text-headline': 'palette.text.headline.dark',
  '--text-body': 'palette.text.body.dark',
  '--border': 'palette.border.dark',
};

// Extract value of a CSS custom property from a stylesheet
function extractCssVar(css: string, varName: string): string | null {
  const regex = new RegExp(`${varName.replace('-', '\\-')}\\s*:\\s*([^;]+);`, 'm');
  const match = css.match(regex);
  return match ? match[1].trim() : null;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function extractCssVarInBlock(css: string, blockPattern: RegExp, varName: string): string | null {
  const blockMatch = css.match(blockPattern);
  if (!blockMatch) return null;
  const regex = new RegExp(`${varName.replace('-', '\\-')}\\s*:\\s*([^;]+);`, 'm');
  const match = blockMatch[0].match(regex);
  return match ? match[1].trim() : null;
}

describe('DESIGN.html token coverage', () => {
  const tokens = extractTokens(readText(DESIGN_PATH));
  const baseCss = readText(BASE_CSS_PATH);

  it('extracts tokens from DESIGN.html <script> block', () => {
    expect(Object.keys(tokens).length).toBeGreaterThan(20);
  });

  describe('always-available tokens in :root', () => {
    for (const [cssVar, tokenPath] of Object.entries(ALWAYS_TOKENS)) {
      it(`${cssVar} matches DESIGN.html ${tokenPath}`, () => {
        const expected = tokens[tokenPath];
        expect(expected, `DESIGN.html token "${tokenPath}" not found`).toBeDefined();

        // Extract from the first :root block (not inside a media query)
        const rootBlock = baseCss.match(/:root\s*\{([^}]+)\}/s);
        expect(rootBlock, 'First :root block not found').toBeTruthy();

        const value = extractCssVar(rootBlock![0], cssVar);
        expect(value, `${cssVar} not found in first :root block`).toBe(expected);
      });
    }
  });

  describe('light-mode tokens in :root (default)', () => {
    for (const [cssVar, tokenPath] of Object.entries(LIGHT_MODE_TOKENS)) {
      it(`${cssVar} default (light) matches DESIGN.html ${tokenPath}`, () => {
        const expected = tokens[tokenPath];
        expect(expected, `DESIGN.html token "${tokenPath}" not found`).toBeDefined();

        // Find value outside media queries (the second :root block or first occurrence)
        const sections = baseCss.split(/@media/);
        const nonMedia = sections[0];
        const value = extractCssVar(nonMedia, cssVar);
        expect(value, `${cssVar} not found in non-media :root`).toBe(expected);
      });
    }
  });

  describe('dark-mode tokens in @media (prefers-color-scheme: dark)', () => {
    const darkBlock = baseCss.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/s);

    it('has dark mode media query', () => {
      expect(darkBlock, '@media (prefers-color-scheme: dark) block not found').toBeTruthy();
    });

    if (darkBlock) {
      for (const [cssVar, tokenPath] of Object.entries(DARK_MODE_TOKENS)) {
        it(`${cssVar} dark override matches DESIGN.html ${tokenPath}`, () => {
          const expected = tokens[tokenPath];
          expect(expected, `DESIGN.html token "${tokenPath}" not found`).toBeDefined();
          const value = extractCssVar(darkBlock[0], cssVar);
          expect(value, `${cssVar} dark value not found`).toBe(expected);
        });
      }
    }
  });
});

describe('docs-print.css', () => {
  const printCss = readText(PRINT_CSS_PATH);

  it('wraps rules in @media print', () => {
    expect(printCss).toMatch(/@media\s+print/);
  });

  it('forces black-on-white output', () => {
    expect(printCss).toMatch(/color:\s*#000/);
    expect(printCss).toMatch(/background:\s*transparent/);
  });

  it('hides checkboxes in print', () => {
    expect(printCss).toMatch(/input\[type="checkbox"\].*display:\s*none/);
  });

  it('shows URL after links', () => {
    expect(printCss).toMatch(/a\[href\]::after.*content:.*attr\(href\)/);
  });

  it('hides breadcrumb navigation', () => {
    expect(printCss).toMatch(/\.breadcrumb.*display:\s*none/);
  });

  it('prefixes unchecked checkbox items with [ ]', () => {
    const rule = printCss.match(/\[data-task-id\]\s+input\[type="checkbox"\]:not\(:checked\)[^{]*\{[^}]*\}/s);
    expect(rule, 'unchecked checkbox rule not found').toBeTruthy();
    expect(rule![0]).toMatch(/content:\s*"\[ \]\s*"/);
  });

  it('prefixes checked checkbox items with [x]', () => {
    const rule = printCss.match(/\[data-task-id\]\s+input\[type="checkbox"\]:checked[^{]*\{[^}]*\}/s);
    expect(rule, 'checked checkbox rule not found').toBeTruthy();
    expect(rule![0]).toMatch(/content:\s*"\[x\]\s*"/);
  });

  it('sets page margins', () => {
    expect(printCss).toMatch(/@page/);
    expect(printCss).toMatch(/margin:\s*0\.75in/);
  });
});

describe('docs-base.css base styles', () => {
  const baseCss = readText(BASE_CSS_PATH);

  it('sets box-sizing to border-box', () => {
    expect(baseCss).toMatch(/box-sizing:\s*border-box/);
  });

  it('uses font-sans on body', () => {
    expect(baseCss).toMatch(/body\s*\{[^}]*font-family:\s*var\(--font-sans\)/);
  });

  it('uses surface-base as body background', () => {
    expect(baseCss).toMatch(/body\s*\{[^}]*background:\s*var\(--surface-base\)/);
  });

  it('styles code blocks with surface-inset', () => {
    expect(baseCss).toMatch(/code\s*\{[^}]*background:\s*var\(--surface-inset\)/);
  });

  it('has responsive breakpoint at 768px', () => {
    expect(baseCss).toMatch(/@media\s*\(max-width:\s*768px\)/);
  });

  it('uses spacing-unit for body padding', () => {
    expect(baseCss).toMatch(/body\s*\{[^}]*padding:\s*calc\(var\(--spacing-unit\)/);
  });

  it('uses container-max for body max-width', () => {
    expect(baseCss).toMatch(/body\s*\{[^}]*max-width:\s*var\(--container-max\)/);
  });
});
