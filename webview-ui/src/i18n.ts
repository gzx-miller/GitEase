export type T = (key: string, ...args: Array<string | number>) => string;

export function makeT(strings: Record<string, string>): T {
  return (key: string, ...args: Array<string | number>): string => {
    const template = strings[key] ?? key;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
      const value = args[Number(index)];
      return value === undefined ? match : String(value);
    });
  };
}

export function formatRelative(seconds: number, locale: string): string {
  if (!seconds) {
    return '';
  }
  const diff = Math.round(seconds - Date.now() / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 365 * 24 * 3600],
    ['month', 30 * 24 * 3600],
    ['day', 24 * 3600],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1]
  ];
  for (const [unit, size] of units) {
    if (Math.abs(diff) >= size || unit === 'second') {
      return rtf.format(Math.round(diff / size), unit);
    }
  }
  return '';
}

export function formatAbsolute(seconds: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(seconds * 1000));
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}
