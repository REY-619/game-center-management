import { NextResponse } from 'next/server';

import { getCatalog, storageMode } from '@/server/store';

export const dynamic = 'force-dynamic';

/** Reports where data is stored and whether the database answers. Never exposes the connection string. */
export async function GET() {
  const storage = storageMode();
  try {
    const catalog = await getCatalog();
    return NextResponse.json(
      { ok: true, storage, branches: catalog.branches.length, stations: catalog.stations.length },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message.replace(/postgres(ql)?:\/\/\S+/gi, '[connection string]') : 'Unknown error';
    return NextResponse.json({ ok: false, storage, error: message }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}