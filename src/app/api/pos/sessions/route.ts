import { z } from 'zod';

import { handle } from '@/server/http';
import { startSession } from '@/server/store';

export const dynamic = 'force-dynamic';

const Body = z.object({
  stationId: z.string().min(1),
  durationMinutes: z.number().int().min(15).max(720).nullable(),
  customerName: z.string().trim().max(80).default('Walk-in'),
  playerCount: z.number().int().min(1).max(10).default(1),
  extraControllers: z.number().int().min(0).max(4).default(0),
  bookingId: z.string().optional(),
  gameId: z.string().max(64).nullable().optional(),
});

export const POST = (req: Request) =>
  handle(async () => {
    const body = Body.parse(await req.json());
    return startSession({ ...body, customerName: body.customerName || 'Walk-in' });
  });