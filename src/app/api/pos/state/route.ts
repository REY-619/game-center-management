import type { NextRequest } from 'next/server';

import { handle } from '@/server/http';
import { getPosState } from '@/server/store';

export const dynamic = 'force-dynamic';

export const GET = (req: NextRequest) =>
  handle(() => getPosState(req.nextUrl.searchParams.get('branchId') ?? 'br-bandra'));