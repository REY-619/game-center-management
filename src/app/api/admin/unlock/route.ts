import { z } from 'zod';

import { lock, unlock } from '@/server/admin-auth';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';

const Body = z.object({ pin: z.string().min(1).max(32) });

export const POST = (req: Request) => handle(async () => unlock(Body.parse(await req.json()).pin));
export const DELETE = () => handle(() => lock());
