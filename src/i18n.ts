import en from '../l10n/bundle.l10n.json';
import zh from '../l10n/bundle.l10n.zh-cn.json';

export type Translate = (message: string, ...args: Array<string | number>) => string;

const enBundle = en as Record<string, string>;
const zhBundle = zh as Record<string, string>;

export function normalizeLocale(locale: string | undefined): 'en' | 'zh-cn' {
  return locale && /^zh/i.test(locale) ? 'zh-cn' : 'en';
}

export function createTranslator(locale: string): Translate {
  const bundle = normalizeLocale(locale) === 'zh-cn' ? zhBundle : enBundle;
  return (message: string, ...args: Array<string | number>): string => {
    const template = bundle[message] ?? enBundle[message] ?? message;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
      const value = args[Number(index)];
      return value === undefined ? match : String(value);
    });
  };
}

export function getStrings(locale: string): Record<string, string> {
  if (normalizeLocale(locale) === 'zh-cn') {
    return { ...enBundle, ...zhBundle };
  }
  return { ...enBundle };
}
