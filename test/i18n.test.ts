import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTranslator, getStrings, normalizeLocale } from '../src/i18n';
import en from '../l10n/bundle.l10n.json';
import zh from '../l10n/bundle.l10n.zh-cn.json';

const enBundle = en as Record<string, string>;
const zhBundle = zh as Record<string, string>;
const enKeys = new Set(Object.keys(enBundle));
const zhKeys = new Set(Object.keys(zhBundle));

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return walk(full);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

function literalTranslationKeys(): Set<string> {
  const keys = new Set<string>();
  const pattern = /\bt\(\s*'((?:[^'\\]|\\.)*)'/g;
  for (const file of [...walk('src'), ...walk('webview-ui/src')]) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(pattern)) {
      keys.add(match[1].replace(/\\(.)/g, '$1'));
    }
  }
  return keys;
}

function placeholderKeys(): string[] {
  const pkg = fs.readFileSync('package.json', 'utf8');
  return [...pkg.matchAll(/%([^%]+)%/g)].map((match) => match[1]);
}

describe('translation bundles', () => {
  it('has exactly the same keys in English and Chinese', () => {
    expect([...zhKeys].filter((key) => !enKeys.has(key))).toEqual([]);
    expect([...enKeys].filter((key) => !zhKeys.has(key))).toEqual([]);
  });

  it('covers every literal key used in extension and webview source', () => {
    const missing = [...literalTranslationKeys()]
      .filter((key) => !enKeys.has(key))
      .sort();
    expect(missing).toEqual([]);
  });

  it('covers the dynamic action group labels', () => {
    for (const key of [
      'Common',
      'Change',
      'Manage & tags',
      'Stash actions',
      'Commit actions',
      'Tag actions'
    ]) {
      expect(enKeys.has(key), key).toBe(true);
      expect(zhKeys.has(key), key).toBe(true);
    }
  });

  it('covers package.json placeholders in both nls files', () => {
    const enNls = JSON.parse(fs.readFileSync('package.nls.json', 'utf8')) as Record<
      string,
      string
    >;
    const zhNls = JSON.parse(
      fs.readFileSync('package.nls.zh-cn.json', 'utf8')
    ) as Record<string, string>;
    const keys = placeholderKeys();
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((key) => !(key in enNls))).toEqual([]);
    expect(keys.filter((key) => !(key in zhNls))).toEqual([]);
  });
});

describe('translator', () => {
  it('normalizes locales', () => {
    expect(normalizeLocale('zh-CN')).toBe('zh-cn');
    expect(normalizeLocale('zh')).toBe('zh-cn');
    expect(normalizeLocale('en-US')).toBe('en');
    expect(normalizeLocale(undefined)).toBe('en');
  });

  it('formats placeholders in both languages', () => {
    expect(createTranslator('en')('Push {0} commits', 2)).toBe('Push 2 commits');
    expect(createTranslator('zh-cn')('Push {0} commits', 2)).toBe(
      zhBundle['Push {0} commits'].replace('{0}', '2')
    );
  });

  it('falls back to the English bundle for unknown keys', () => {
    expect(createTranslator('zh-cn')('Not a real key')).toBe('Not a real key');
    const strings = getStrings('zh-cn');
    for (const key of enKeys) {
      expect(strings[key], key).toBeDefined();
    }
    expect(getStrings('en')['Push {0} commits']).toBe('Push {0} commits');
  });
});
