import { buildCanonicalUrl } from 'fimo/seo';
import { getFimoSeo } from 'fimo/seo/server';

export const dynamic = 'force-static';

// llms.txt sums up the public site for AI assistants, from the words of the home page.
// Staff screens (/pos, /admin) are not public and are left out.
export function GET() {
  const home = buildCanonicalUrl(getFimoSeo()?.url, '/') ?? '/';
  const body = `# GameZone

> RTX 4090 battle stations, PS5 lounges, direct-drive sim pods and VR arenas. Reserve a slot in under a minute and walk straight in with your QR ticket.

## Pages

- [GameZone - Book gaming stations in Mumbai & Bengaluru](${home}): Book a gaming station at GameZone Esports Lounges in Mumbai and Bengaluru. Browse branches, games, simple hourly pricing and tournament highlights.
`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}