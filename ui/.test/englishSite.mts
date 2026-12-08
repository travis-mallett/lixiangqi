import { readFileSync } from 'node:fs';
import type { TestContext } from 'node:test';

export function useEnglishSiteStrings(t: TestContext): void {
  const source = readFileSync(new URL('../../translation/source/site.xml', import.meta.url), 'utf8');
  const xml = new window.DOMParser().parseFromString(source, 'text/xml');
  const site = Object.fromEntries(
    [...xml.querySelectorAll('resources > string')].map(entry => [
      entry.getAttribute('name'),
      entry.textContent.replaceAll("\\'", "'").replaceAll('\\"', '"'),
    ]),
  );
  const original = Object.getOwnPropertyDescriptor(globalThis, 'i18n')!;
  Object.defineProperty(globalThis, 'i18n', { configurable: true, value: { site } });
  t.after(() => Object.defineProperty(globalThis, 'i18n', original));
}
