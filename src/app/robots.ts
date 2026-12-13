import { buildCanonicalUrl } from 'fimo/seo';
import { getFimoSeo } from 'fimo/seo/server';
import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    // Staff screens and the JSON API are not for search engines.
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/pos', '/api/'] },
    sitemap: buildCanonicalUrl(getFimoSeo()?.url, '/sitemap.xml'),
  };
}
