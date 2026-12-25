import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import setiTheme from './assets/seti-icon-theme.json';
import languageMap from './assets/language-map.json';

interface SetiDefinition {
  fontCharacter?: string;
  fontColor?: string;
  iconPath?: string;
}

interface SetiTheme {
  fonts?: Array<{ size?: string }>;
  iconDefinitions: Record<string, SetiDefinition>;
  file?: string;
  fileNames?: Record<string, string>;
  fileExtensions?: Record<string, string>;
  languageIds?: Record<string, string>;
  light?: {
    file?: string;
    fileNames?: Record<string, string>;
    fileExtensions?: Record<string, string>;
    languageIds?: Record<string, string>;
  };
}

interface IconMaps {
  fileDefault?: string;
  fileNames: Record<string, string>;
  fileExtensions: Record<string, string>;
  languageIds: Record<string, string>;
  extensionKeys: string[];
}

const theme = setiTheme as unknown as SetiTheme;
const languageExtensions = (languageMap as { extensions: Record<string, string> })
  .extensions;
const languageFileNames = (languageMap as { filenames: Record<string, string> })
  .filenames;

const mapsCache = new Map<boolean, IconMaps>();

function buildMaps(light: boolean): IconMaps {
  const override = light ? theme.light ?? {} : {};
  const fileNames = { ...(theme.fileNames ?? {}), ...(override.fileNames ?? {}) };
  const fileExtensions = {
    ...(theme.fileExtensions ?? {}),
    ...(override.fileExtensions ?? {})
  };
  return {
    fileDefault: override.file ?? theme.file,
    fileNames,
    fileExtensions,
    languageIds: { ...(theme.languageIds ?? {}), ...(override.languageIds ?? {}) },
    extensionKeys: Object.keys(fileExtensions).sort(
      (left, right) => right.length - left.length
    )
  };
}

function mapsFor(light: boolean): IconMaps {
  let maps = mapsCache.get(light);
  if (!maps) {
    maps = buildMaps(light);
    mapsCache.set(light, maps);
  }
  return maps;
}

function baseName(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/');
  return (parts[parts.length - 1] ?? path).toLowerCase();
}

function languageOf(name: string): string | undefined {
  const direct = languageFileNames[name];
  if (direct) {
    return direct;
  }
  const bare = name.startsWith('.') ? name.slice(1) : name;
  const bareLanguage = languageExtensions[bare];
  if (bareLanguage) {
    return bareLanguage;
  }
  const index = name.lastIndexOf('.');
  if (index > 0 && index < name.length - 1) {
    const language = languageExtensions[name.slice(index + 1)];
    if (language) {
      return language;
    }
  }
  return undefined;
}

function definitionFor(path: string, light: boolean): SetiDefinition | undefined {
  const name = baseName(path);
  const bare = name.startsWith('.') ? name.slice(1) : name;
  const maps = mapsFor(light);

  const byName = maps.fileNames[name] ?? maps.fileNames[bare];
  if (byName) {
    return theme.iconDefinitions[byName];
  }

  const extension = maps.extensionKeys.find(
    (key) => name === key || name.endsWith(`.${key}`) || bare === key
  );
  if (extension) {
    return theme.iconDefinitions[maps.fileExtensions[extension]];
  }

  const language = languageOf(name);
  if (language) {
    const byLanguage = maps.languageIds[language];
    if (byLanguage) {
      return theme.iconDefinitions[byLanguage];
    }
  }

  return maps.fileDefault
    ? theme.iconDefinitions[maps.fileDefault]
    : undefined;
}

function genericIcon(): ReactNode {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 1.5h5l3 3v10H4z" />
      <path d="M9 1.5v3h3" />
    </svg>
  );
}

function isLightTheme(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const body = document.body;
  return (
    body.classList.contains('vscode-light') ||
    body.classList.contains('vscode-high-contrast-light')
  );
}

let lightSnapshot = isLightTheme();
const themeListeners = new Set<() => void>();
let themeObserver: MutationObserver | undefined;

function subscribeTheme(onChange: () => void): () => void {
  themeListeners.add(onChange);
  if (!themeObserver && typeof MutationObserver !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      const next = isLightTheme();
      if (next !== lightSnapshot) {
        lightSnapshot = next;
        themeListeners.forEach((listener) => listener());
      }
    });
    themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
  }
  return () => {
    themeListeners.delete(onChange);
    if (themeListeners.size === 0) {
      themeObserver?.disconnect();
      themeObserver = undefined;
    }
  };
}

export function FileTypeIcon({ path }: { path: string }): ReactNode {
  const light = useSyncExternalStore(
    subscribeTheme,
    () => lightSnapshot,
    () => false
  );
  const definition = definitionFor(path, light);
  const character = definition?.fontCharacter;
  if (!character) {
    return genericIcon();
  }
  const codePoint = Number.parseInt(character.replace(/^\\/, ''), 16);
  if (!Number.isFinite(codePoint)) {
    return genericIcon();
  }
  return (
    <span
      className="seti-glyph"
      style={definition.fontColor ? { color: definition.fontColor } : undefined}
      aria-hidden="true"
    >
      {String.fromCharCode(codePoint)}
    </span>
  );
}
