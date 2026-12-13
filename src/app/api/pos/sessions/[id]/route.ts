import { z } from 'zod';

import { handle } from '@/server/http';
import { applySessionAction } from '@/server/store';

export const dynamic = 'force-dynamic';

const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('extend'), minutes: z.union([z.literal(15), z.literal(30), z.literal(60)]) }),
  z.object({ type: z.literal('pause') }),
  z.object({ type: z.literal('resume') }),
  z.object({ type: z.literal('transfer'), toStationId: z.string().min(1) }),
  z.object({ type: z.literal('fnb'), itemId: z.string().min(1), qty: z.number().int().min(-20).max(20) }),
]);

export const POST = (req: Request, ctx: RouteContext<'/api/pos/sessions/[id]'>) =>
  handle(async () => {
    const { id } = await ctx.params;
    return applySessionAction(id, Action.parse(await req.json()));
  });