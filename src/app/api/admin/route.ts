import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { getAdminCatalog, getOverview } from '@/server/admin';
import { managerUntil, usesDefaultPin } from '@/server/admin-auth';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';

const Query = z.object({
  view: z.enum(['overview', 'catalog']).default('overview'),
  branch: z.string().min(1).max(64).default('all'),
});

export const GET = (req: NextRequest) =>
  handle(async () => {
    const q = Query.parse(Object.fromEntries(req.nextUrl.searchParams));
    const until = await managerUntil();
    const lock = { unlockedUntil: until ? new Date(until).toISOString() : null, defaultPin: usesDefaultPin() };
    if (q.view === 'catalog') return { ...(await getAdminCatalog()), lock };
    return { ...(await getOverview(q.branch)), lock };
  });
