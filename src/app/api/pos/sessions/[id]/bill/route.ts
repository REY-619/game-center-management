import { handle } from '@/server/http';
import { getBill } from '@/server/store';

export const dynamic = 'force-dynamic';

export const GET = (_req: Request, ctx: RouteContext<'/api/pos/sessions/[id]/bill'>) =>
  handle(async () => getBill((await ctx.params).id));