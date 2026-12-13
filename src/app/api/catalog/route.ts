import { handle } from '@/server/http';
import { getCatalog } from '@/server/store';

export const dynamic = 'force-dynamic';

export const GET = () => handle(() => getCatalog());