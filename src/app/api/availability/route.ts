import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { STATION_CATEGORIES } from '@/lib/domain';
import { handle } from '@/server/http';
import { getAvailability } from '@/server/store';

export const dynamic = 'force-dynamic';

const Query = z.object({
  branchId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationMinutes: z.coerce.number().int().min(60).max(240).multipleOf(30),
  category: z.enum(STATION_CATEGORIES).optional(),
  stationId: z.string().optional(),
  stations: z.coerce.number().int().min(1).max(6).optional(),
});

export const GET = (req: NextRequest) =>
  handle(() => getAvailability(Query.parse(Object.fromEntries(req.nextUrl.searchParams))));