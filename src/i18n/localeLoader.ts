import type { AppLanguage } from "../types";

const localeModules = import.meta.glob<{ default: Record<string, unknown> }>(
  "./locales/*.json",
  { eager: false }
);

const loadedLocales = new Set<string>();

function localePath(code: AppLanguage): string {
  return `./locales/${code}.json`;
}

export function isLocaleBundleLoaded(code: AppLanguage): boolean {
  return loadedLocales.has(code);
}

type I18nLike = {
  addResourceBundle: (
    lng: string,
    ns: string,
    resources: Record<string, unknown>,
    deep?: boolean,
    overwrite?: boolean
  ) => void;
};

/** Loads a locale JSON chunk and registers it with i18next (no page reload). */
export async function ensureLocaleLoaded(
  code: AppLanguage,
  i18n: I18nLike
): Promise<void> {
  if (loadedLocales.has(code)) return;
  const loader = localeModules[localePath(code)];
  if (!loader) {
    console.error("[i18n] missing locale module", code);
    return;
  }
  let mod: { default: Record<string, unknown> };
  try {
    mod = await loader();
  } catch (error) {
    // Network error or a stale chunk after redeploy: keep the app usable
    // (keys fall back) instead of blocking the first render forever.
    console.error("[i18n] failed to load locale bundle", code, error);
    return;
  }
  i18n.addResourceBundle(code, "translation", mod.default, true, true);
  loadedLocales.add(code);
  if (import.meta.env.DEV) {
    console.debug("[i18n] locale bundle loaded", code);
  }
}
