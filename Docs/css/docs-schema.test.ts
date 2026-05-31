import { describe, it, expect } from 'vitest';
import { parseHTML as _parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DOC_TYPES,
  STATUS_VALUES,
  REQUIRED_ATTRS,
  REQUIRED_SECTIONS,
  validateDocType,
  validateBreadcrumb,
  validateHtmlString,
} from './docs-schema.js';

function parseHTML(html: string) {
  return _parseHTML(html).document;
}

const TEMPLATES_DIR = resolve(import.meta.dirname, '../templates');

function loadTemplate(name: string): string {
  return readFileSync(resolve(TEMPLATES_DIR, name), 'utf-8');
}

const parser = { parseHTML };

describe('docs-schema exports', () => {
  it('exports DOC_TYPES with all expected types', () => {
    expect(DOC_TYPES.SPRINT_PLAN).toBe('sprint-plan');
    expect(DOC_TYPES.EPIC_OVERVIEW).toBe('epic-overview');
    expect(DOC_TYPES.EPIC_BACKLOG).toBe('epic-backlog');
    expect(DOC_TYPES.RISK_REGISTRY).toBe('risk-registry');
    expect(DOC_TYPES.AUDIT).toBe('audit');
    expect(DOC_TYPES.REFERENCE).toBe('reference');
    expect(DOC_TYPES.RETROSPECTIVE).toBe('retrospective');
    expect(DOC_TYPES.PHASE_INDEX).toBe('phase-index');
    expect(DOC_TYPES.EPIC_INDEX).toBe('epic-index');
    expect(DOC_TYPES.ROOT_INDEX).toBe('root-index');
  });

  it('exports STATUS_VALUES with all expected states', () => {
    expect(STATUS_VALUES).toContain('active');
    expect(STATUS_VALUES).toContain('completed');
    expect(STATUS_VALUES).toContain('planned');
    expect(STATUS_VALUES).toContain('blocked');
    expect(STATUS_VALUES).toContain('backlog');
  });

  it('has REQUIRED_ATTRS for every doc type', () => {
    for (const docType of Object.values(DOC_TYPES)) {
      expect(REQUIRED_ATTRS).toHaveProperty(docType);
    }
  });

  it('has REQUIRED_SECTIONS for every doc type', () => {
    for (const docType of Object.values(DOC_TYPES)) {
      expect(REQUIRED_SECTIONS).toHaveProperty(docType);
    }
  });
});

describe('validateDocType', () => {
  it('returns violation for missing data-doc-type', () => {
    const doc = parseHTML('<article></article>');
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('Missing data-doc-type');
  });

  it('returns violation for unknown data-doc-type', () => {
    const doc = parseHTML('<article data-doc-type="bogus"></article>');
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('Unknown data-doc-type');
  });

  it('validates sprint-plan required attributes', () => {
    const html = `
      <article data-doc-type="sprint-plan" data-epic="v1.0" data-phase="0" data-sprint="0" data-status="planned">
        <section id="objective"></section>
        <section id="execution-plan"></section>
        <section id="verification"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations).toEqual([]);
  });

  it('detects missing required attribute on sprint-plan', () => {
    const html = `
      <article data-doc-type="sprint-plan" data-epic="v1.0" data-status="planned">
        <section id="objective"></section>
        <section id="execution-plan"></section>
        <section id="verification"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations.some(v => v.includes('data-phase'))).toBe(true);
    expect(violations.some(v => v.includes('data-sprint'))).toBe(true);
  });

  it('detects missing required section', () => {
    const html = `
      <article data-doc-type="sprint-plan" data-epic="v1.0" data-phase="0" data-sprint="0" data-status="planned">
        <section id="objective"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations.some(v => v.includes('execution-plan'))).toBe(true);
    expect(violations.some(v => v.includes('verification'))).toBe(true);
  });

  it('detects invalid status value', () => {
    const html = `
      <article data-doc-type="sprint-plan" data-epic="v1.0" data-phase="0" data-sprint="0" data-status="in-progress">
        <section id="objective"></section>
        <section id="execution-plan"></section>
        <section id="verification"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations.some(v => v.includes('Invalid data-status'))).toBe(true);
  });

  it('allows all valid status values', () => {
    for (const status of STATUS_VALUES) {
      const html = `
        <article data-doc-type="reference" data-epic="v1.0" data-status="${status}">
        </article>`;
      const doc = parseHTML(html);
      const article = doc.querySelector('article')!;
      const violations = validateDocType(article);
      expect(violations.filter(v => v.includes('status')).length).toBe(0);
    }
  });

  it('validates task checkboxes in sprint plans', () => {
    const html = `
      <article data-doc-type="sprint-plan" data-epic="v1.0" data-phase="0" data-sprint="0" data-status="planned">
        <section id="objective"></section>
        <section id="execution-plan">
          <ol>
            <li data-task-id="0.1"><input type="checkbox"> Good task</li>
            <li data-task-id="0.2">Missing checkbox</li>
          </ol>
        </section>
        <section id="verification"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    const checkboxViolations = violations.filter(v => v.includes('checkbox'));
    expect(checkboxViolations).toHaveLength(1);
    expect(checkboxViolations[0]).toContain('data-task-id="0.2"');
  });

  it('validates epic-overview has vision, scope, and phase-structure', () => {
    const html = `
      <article data-doc-type="epic-overview" data-epic="v1.0" data-status="active">
        <section id="vision"></section>
        <section id="scope"></section>
        <section id="phase-structure"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations).toEqual([]);
  });

  it('validates audit has summary and recommendations', () => {
    const html = `
      <article data-doc-type="audit" data-epic="v1.0" data-status="active">
        <section id="summary"></section>
        <section id="recommendations"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations).toEqual([]);
  });

  it('validates phase-index has sprints section', () => {
    const html = `
      <article data-doc-type="phase-index" data-epic="v1.0" data-phase="0" data-status="active">
        <section id="sprints"></section>
      </article>`;
    const doc = parseHTML(html);
    const article = doc.querySelector('article')!;
    const violations = validateDocType(article);
    expect(violations).toEqual([]);
  });
});

describe('validateBreadcrumb', () => {
  it('detects missing breadcrumb', () => {
    const doc = parseHTML('<html><body><article data-doc-type="reference" data-epic="v1.0"></article></body></html>');
    const violations = validateBreadcrumb(doc);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('Missing breadcrumb');
  });

  it('passes when breadcrumb is present', () => {
    const doc = parseHTML('<html><body><nav class="breadcrumb" aria-label="Breadcrumb"></nav></body></html>');
    const violations = validateBreadcrumb(doc);
    expect(violations).toEqual([]);
  });
});

describe('validateHtmlString', () => {
  it('returns violation when no article found', () => {
    const violations = validateHtmlString('<html><body></body></html>', parser);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('No <article data-doc-type');
  });

  it('validates a complete sprint-plan HTML document', () => {
    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Test</title></head>
<body>
<article data-doc-type="sprint-plan" data-epic="v1.0" data-phase="0" data-sprint="0" data-status="planned">
  <section id="objective"><h2>A</h2></section>
  <section id="execution-plan"><h2>B</h2></section>
  <section id="verification"><h2>C</h2></section>
</article>
<nav class="breadcrumb" aria-label="Breadcrumb"><span>Home</span></nav>
</body></html>`;
    const violations = validateHtmlString(html, parser);
    expect(violations).toEqual([]);
  });
});

describe('template validation', () => {
  const templates = [
    { file: 'sprint-plan.html', docType: DOC_TYPES.SPRINT_PLAN },
    { file: 'epic-overview.html', docType: DOC_TYPES.EPIC_OVERVIEW },
    { file: 'epic-backlog.html', docType: DOC_TYPES.EPIC_BACKLOG },
    { file: 'risk-registry.html', docType: DOC_TYPES.RISK_REGISTRY },
    { file: 'audit.html', docType: DOC_TYPES.AUDIT },
    { file: 'reference.html', docType: DOC_TYPES.REFERENCE },
    { file: 'retrospective.html', docType: DOC_TYPES.RETROSPECTIVE },
  ];

  for (const { file, docType } of templates) {
    it(`${file} passes schema validation`, () => {
      const html = loadTemplate(file);
      const violations = validateHtmlString(html, parser);
      if (violations.length > 0) {
        console.error(`Violations in ${file}:`, violations);
      }
      expect(violations, `${file} has ${violations.length} violation(s): ${violations.join('; ')}`).toEqual([]);
    });

    it(`${file} has correct data-doc-type`, () => {
      const html = loadTemplate(file);
      const doc = parseHTML(html);
      const article = doc.querySelector('article');
      expect(article).toBeTruthy();
      expect(article!.getAttribute('data-doc-type')).toBe(docType);
    });

    it(`${file} has a breadcrumb nav`, () => {
      const html = loadTemplate(file);
      const doc = parseHTML(html);
      const violations = validateBreadcrumb(doc);
      expect(violations).toEqual([]);
    });

    it(`${file} links to docs-base.css`, () => {
      const html = loadTemplate(file);
      const doc = parseHTML(html);
      const link = doc.querySelector('link[rel="stylesheet"]');
      expect(link).toBeTruthy();
      expect(link!.getAttribute('href')).toContain('docs-base.css');
    });
  }
});
