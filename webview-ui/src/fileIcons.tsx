import type { ReactNode } from 'react';

interface BadgeSpec {
  label: string;
  color: string;
  fg?: string;
}

const BADGES: Record<string, BadgeSpec> = {
  ts: { label: 'TS', color: '#3178c6' },
  mts: { label: 'TS', color: '#3178c6' },
  cts: { label: 'TS', color: '#3178c6' },
  tsx: { label: 'TS', color: '#3178c6' },
  js: { label: 'JS', color: '#f1e05a', fg: '#1f1f1f' },
  mjs: { label: 'JS', color: '#f1e05a', fg: '#1f1f1f' },
  cjs: { label: 'JS', color: '#f1e05a', fg: '#1f1f1f' },
  jsx: { label: 'JS', color: '#f1e05a', fg: '#1f1f1f' },
  json: { label: '{}', color: '#cbcb41', fg: '#1f1f1f' },
  jsonc: { label: '{}', color: '#cbcb41', fg: '#1f1f1f' },
  html: { label: '<>', color: '#e34c26' },
  htm: { label: '<>', color: '#e34c26' },
  css: { label: '#', color: '#42a5f5' },
  scss: { label: 'S', color: '#cd6799' },
  sass: { label: 'S', color: '#cd6799' },
  less: { label: 'L', color: '#1d365d' },
  md: { label: 'MD', color: '#519aba' },
  markdown: { label: 'MD', color: '#519aba' },
  mdx: { label: 'MD', color: '#519aba' },
  py: { label: 'PY', color: '#3572a5' },
  rb: { label: 'RB', color: '#701516' },
  java: { label: 'J', color: '#b07219' },
  kt: { label: 'KT', color: '#a97bff' },
  kts: { label: 'KT', color: '#a97bff' },
  go: { label: 'GO', color: '#00add8' },
  rs: { label: 'RS', color: '#dea584', fg: '#1f1f1f' },
  c: { label: 'C', color: '#a8b9cc', fg: '#1f1f1f' },
  h: { label: 'H', color: '#a8b9cc', fg: '#1f1f1f' },
  cpp: { label: 'C+', color: '#f34b7d' },
  cc: { label: 'C+', color: '#f34b7d' },
  cxx: { label: 'C+', color: '#f34b7d' },
  hpp: { label: 'C+', color: '#f34b7d' },
  hh: { label: 'C+', color: '#f34b7d' },
  cs: { label: 'C#', color: '#178600' },
  php: { label: 'P', color: '#4f5d95' },
  swift: { label: 'SW', color: '#f05138' },
  sh: { label: '>_', color: '#89e051', fg: '#1f1f1f' },
  bash: { label: '>_', color: '#89e051', fg: '#1f1f1f' },
  zsh: { label: '>_', color: '#89e051', fg: '#1f1f1f' },
  fish: { label: '>_', color: '#89e051', fg: '#1f1f1f' },
  ps1: { label: 'PS', color: '#012456' },
  yml: { label: 'Y', color: '#cb171e' },
  yaml: { label: 'Y', color: '#cb171e' },
  toml: { label: 'T', color: '#9c4221' },
  ini: { label: 'T', color: '#9c4221' },
  conf: { label: 'T', color: '#9c4221' },
  cfg: { label: 'T', color: '#9c4221' },
  env: { label: 'E', color: '#e5c07b', fg: '#1f1f1f' },
  xml: { label: '<>', color: '#e37933' },
  sql: { label: 'DB', color: '#dad8d8', fg: '#1f1f1f' },
  vue: { label: 'V', color: '#41b883' },
  svelte: { label: 'S', color: '#ff3e00' },
  txt: { label: 'T', color: '#8b949e' },
  log: { label: 'T', color: '#8b949e' }
};

const FILE_BADGES: Record<string, BadgeSpec> = {
  dockerfile: { label: 'D', color: '#2496ed' },
  makefile: { label: 'MK', color: '#6d8086' },
  'cmakelists.txt': { label: 'CM', color: '#6d8086' }
};

const IMAGE_EXT = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'ico',
  'svg',
  'avif'
]);

const ARCHIVE_EXT = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz']);

const GIT_FILES = new Set(['.gitignore', '.gitattributes', '.gitmodules']);

const LOCK_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'cargo.lock',
  'poetry.lock',
  'composer.lock'
]);

function baseName(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/');
  return parts[parts.length - 1] ?? path;
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(index + 1).toLowerCase() : '';
}

function badge(spec: BadgeSpec): ReactNode {
  const single = spec.label.length === 1;
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="14"
        height="14"
        rx="3"
        fill={spec.color}
        stroke="rgba(0, 0, 0, 0.28)"
        strokeWidth="0.5"
      />
      <text
        x="8"
        y={single ? 11.6 : 11.2}
        textAnchor="middle"
        fontSize={single ? 8 : 6.5}
        fontWeight="700"
        fontFamily="var(--vscode-font-family, sans-serif)"
        fill={spec.fg ?? '#ffffff'}
      >
        {spec.label}
      </text>
    </svg>
  );
}

function strokeIcon(color: string, children: ReactNode): ReactNode {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke={color}
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function imageIcon(): ReactNode {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="#4ec9b0"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <circle cx="6" cy="6.5" r="1.1" fill="#4ec9b0" stroke="none" />
      <path d="M3.5 12 6.5 9l2.2 1.8L11 8.5l1.5 1.3" />
    </svg>
  );
}

function lockIcon(): ReactNode {
  return strokeIcon(
    '#8b949e',
    <>
      <rect x="4" y="7" width="8" height="6" rx="1.5" />
      <path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" />
    </>
  );
}

function gitIcon(): ReactNode {
  return strokeIcon(
    '#f14e32',
    <>
      <circle cx="5" cy="4" r="1.4" />
      <circle cx="5" cy="12" r="1.4" />
      <circle cx="11" cy="6" r="1.4" />
      <path d="M5 5.4v5.2" />
      <path d="M11 7.4c0 2-1.6 3-3.2 3.4" />
    </>
  );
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

export function FileTypeIcon({ path }: { path: string }): ReactNode {
  const name = baseName(path).toLowerCase();
  const ext = extensionOf(name);
  if (GIT_FILES.has(name)) {
    return gitIcon();
  }
  if (LOCK_FILES.has(name) || ext === 'lock') {
    return lockIcon();
  }
  if (IMAGE_EXT.has(ext)) {
    return imageIcon();
  }
  if (ARCHIVE_EXT.has(ext)) {
    return badge({ label: 'Z', color: '#a074c4' });
  }
  const spec = FILE_BADGES[name] ?? BADGES[ext];
  return spec ? badge(spec) : genericIcon();
}
