import { z } from 'zod';

import { PAYMENT_METHODS } from '@/lib/domain';
import { handle } from '@/server/http';
import { settleSession } from '@/server/store';

export const dynamic = 'force-dynamic';

const Body = z.object({
  payments: z
    .array(
      z.object({
        method: z.enum(PAYMENT_METHODS),
        amount: z.number().min(0),
        userId: z.string().nullable().optional(),
      }),
    )
    .min(1)
    .max(4),
});

export const POST = (req: Request, ctx: RouteContext<'/api/pos/sessions/[id]/settle'>) =>
  handle(async () => {
    const { id } = await ctx.params;
    const { payments } = Body.parse(await req.json());
    return settleSession(id, payments.filter((p) => p.amount > 0));
  });