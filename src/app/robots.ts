import { buildCanonicalUrl } from 'fimo/seo';
import { getFimoSeo } from 'fimo/seo/server';
import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: buildCanonicalUrl(getFimoSeo()?.url, '/sitemap.xml'),
  };
}
