import fimoConfig from '../.fimo/config.json';

/**
 * Locale policy read from the same file Fimo and Studio read, so the site
 * language cannot drift from the project configuration. Change the locales in
 * `.fimo/config.json#i18n`; nothing here needs editing. Configured locales are
 * content configuration only — URL locale routing is a separate application
 * decision implemented in the `app` tree when the product asks for it.
 */
export const defaultLocale: string = fimoConfig.i18n.defaultLocale;
