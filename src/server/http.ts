import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { StoreError } from './store';

export async function handle<T>(fn: () => Promise<T>) {
  try {
    return NextResponse.json(await fn(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof StoreError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    if (err instanceof ZodError) {
      return NextResponse.json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, { status: 422 });
    }
    console.error(err);
    return NextResponse.json({ error: 'Unexpected server error' }, { status: 500 });
  }
}