import { handle } from '@/server/http';
import { resetDemo } from '@/server/store';

export const dynamic = 'force-dynamic';

export const POST = () =>
  handle(async () => {
    await resetDemo();
    return { ok: true };
  });