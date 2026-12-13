import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import { cookies, headers } from 'next/headers';

import { StoreError, pinRequired } from './store-error';

/**
 * Manager PIN lock for the owner dashboard.
 *
 * The PIN comes from the MANAGER_PIN variable (default 1234). Entering it sets a signed, httpOnly
 * cookie that unlocks destructive edits, pricing changes and refunds for 15 minutes.
 */

const COOKIE = 'gz_mgr';
const TTL_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60_000;

const managerPin = () => process.env.MANAGER_PIN?.trim() || '1234';
export const usesDefaultPin = () => !process.env.MANAGER_PIN?.trim();

// Changing the PIN invalidates every unlocked browser.
const key = () =>
  createHash('sha256')
    .update(`gz-manager:${managerPin()}:${process.env.ADMIN_SECRET ?? process.env.DATABASE_URL ?? 'gamezone-local'}`)
    .digest();

const sign = (exp: number) => createHmac('sha256', key()).update(String(exp)).digest('base64url');
const digest = (v: string) => createHash('sha256').update(v).digest();

const g = globalThis as unknown as { __gzPinTries?: Map<string, { count: number; until: number }> };
const tries = (g.__gzPinTries ??= new Map());

async function clientKey() {
  const h = await headers();
  return (h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? 'local').trim();
}

export async function unlock(pin: string) {
  const who = await clientKey();
  const t = tries.get(who);
  if (t && t.until > Date.now()) {
    throw new StoreError(`Too many wrong PINs. Try again in ${Math.ceil((t.until - Date.now()) / 60_000)} min.`, 429);
  }
  if (!timingSafeEqual(digest(pin.trim()), digest(managerPin()))) {
    const count = (t?.count ?? 0) + 1;
    tries.set(who, { count: count >= MAX_ATTEMPTS ? 0 : count, until: count >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0 });
    throw new StoreError('Wrong PIN.', 401, 'PIN_WRONG');
  }
  tries.delete(who);
  const exp = Date.now() + TTL_SECONDS * 1000;
  (await cookies()).set(COOKIE, `${exp}.${sign(exp)}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: TTL_SECONDS,
  });
  return { unlockedUntil: new Date(exp).toISOString() };
}

export async function lock() {
  (await cookies()).delete(COOKIE);
  return { unlockedUntil: null };
}

/** Expiry of the current manager unlock, or null when locked. */
export async function managerUntil(): Promise<number | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [expRaw, mac] = raw.split('.');
  const exp = Number(expRaw);
  if (!exp || exp < Date.now() || !mac) return null;
  const expected = Buffer.from(sign(exp));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given) ? exp : null;
}

export async function requireManager(what: string) {
  if (!(await managerUntil())) throw pinRequired(what);
}
