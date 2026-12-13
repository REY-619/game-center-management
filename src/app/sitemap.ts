import { getFimoPaths } from 'fimo/paths';
import { buildCanonicalUrl } from 'fimo/seo';
import { getFimoSeo } from 'fimo/seo/server';
import type { MetadataRoute } from 'next';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getFimoSeo()?.url;
  const paths = siteUrl ? await getFimoPaths() : [];
  return paths.flatMap(({ path }) => {
    const url = buildCanonicalUrl(siteUrl, path);
    return url ? [{ url }] : [];
  });
}
