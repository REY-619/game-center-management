import { getFimoPaths } from 'fimo/paths';
import { buildCanonicalUrl } from 'fimo/seo';
import { getFimoSeo } from 'fimo/seo/server';
import type { MetadataRoute } from 'next';

// Staff-only screens are not for search engines.
const PRIVATE_PATHS = new Set(['/pos', '/admin']);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getFimoSeo()?.url;
  const paths = siteUrl ? await getFimoPaths() : [];
  return paths.flatMap(({ path }) => {
    if (PRIVATE_PATHS.has(path)) return [];
    const url = buildCanonicalUrl(siteUrl, path);
    return url ? [{ url }] : [];
  });
}
