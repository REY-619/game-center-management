import { z } from 'zod';

import { STATION_CATEGORIES } from '@/lib/domain';
import { handle } from '@/server/http';
import { createBooking } from '@/server/store';

export const dynamic = 'force-dynamic';

const Body = z.object({
  branchId: z.string().min(1),
  stationId: z.string().optional(),
  category: z.enum(STATION_CATEGORIES).optional(),
  start: z.iso.datetime(),
  durationMinutes: z.number().int().min(60).max(240).multipleOf(30),
  playerCount: z.number().int().min(1).max(10),
  extraControllers: z.number().int().min(0).max(4),
  snacks: z.array(z.object({ itemId: z.string(), qty: z.number().int().min(0).max(20) })).max(20),
  customer: z.object({
    name: z.string().trim().min(2).max(80),
    email: z.email(),
    phone: z.string().trim().max(20).optional(),
  }),
  payment: z.object({
    method: z.enum(['CARD', 'UPI', 'WALLET']),
    cardNumber: z.string().max(23).optional(),
  }),
  stations: z.number().int().min(1).max(6).optional(),
  gameId: z.string().max(64).optional(),
});

export const POST = (req: Request) => handle(async () => createBooking(Body.parse(await req.json())));