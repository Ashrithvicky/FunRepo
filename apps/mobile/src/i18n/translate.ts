import { en, hi, type MessageKey } from './messages';

export type Locale = 'en' | 'hi';

const catalogs: Record<Locale, Partial<Record<MessageKey, string>>> = { en, hi };

export function detectLocale(deviceLocale: string | undefined): Locale {
  return deviceLocale?.toLowerCase().startsWith('hi') ? 'hi' : 'en';
}

/** Looks up a message, falling back to English, and fills {name} placeholders. */
export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = catalogs[locale][key] ?? en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)) : template;
}
