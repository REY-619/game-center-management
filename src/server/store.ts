import {
  type Booking,
  type FnbLine,
  type Payment,
  type PaymentMethod,
  type PlaySession,
  type Station,
  type StationCategory,
  type StationStatus,
  bookingQuote,
  localDay,
  remainingSeconds,
  sessionBill,
  zonedToUtc,
} from '@/lib/domain';

import { type Db, buildSeed } from './seed-data';

/**
 * Data store. Mirrors prisma/schema.prisma one-to-one.
 *
 * - DATABASE_URL set → PostgreSQL through Prisma (./postgres.ts): every write is one locked transaction.
 * - Otherwise → built-in demo store: state lives in server memory and, where the filesystem is
 *   writable, in .data/. It resets when the server restarts.
 *
 * Business rules live here once; both drivers hand each operation a working copy of the data.
 */

const MIN = 60_000;
const SNAPSHOT = '.data/gamezone.json';

import { StoreError } from './store-error';

export { StoreError };

export type StorageMode = 'postgres' | 'memory';
export const storageMode = (): StorageMode => (process.env.DATABASE_URL ? 'postgres' : 'memory');

const g = globalThis as unknown as { __gzDb?: Db; __gzLoaded?: Promise<Db>; __gzQueue?: Promise<unknown> };

// ── Built-in memory driver ──

async function load(): Promise<Db> {
  if (g.__gzDb) return g.__gzDb;
  g.__gzLoaded ??= (async () => {
    let db: Db | null = null;
    try {
      const fs = await import('node:fs/promises');
      db = JSON.parse(await fs.readFile(SNAPSHOT, 'utf8')) as Db;
    } catch {
      db = null;
    }
    g.__gzDb = db ?? buildSeed();
    return g.__gzDb;
  })();
  return g.__gzLoaded;
}

async function persist(db: Db) {
  try {
    const fs = await import('node:fs/promises');
    await fs.mkdir('.data', { recursive: true });
    await fs.writeFile(SNAPSHOT, JSON.stringify(db));
  } catch {
    // Read-only filesystem: memory only.
  }
}

// ── Driver switch ──

export async function read<T>(fn: (db: Db, now: number) => T): Promise<T> {
  if (storageMode() === 'postgres') return (await import('./postgres')).read(fn);
  return fn(await load(), Date.now());
}

export async function write<T>(fn: (db: Db, now: number) => T): Promise<T> {
  if (storageMode() === 'postgres') return (await import('./postgres')).write(fn);
  // One write at a time, on a copy: a failed operation leaves the data untouched.
  const run = async () => {
    const db = structuredClone(await load());
    const result = fn(db, Date.now());
    g.__gzDb = db;
    g.__gzLoaded = Promise.resolve(db);
    await persist(db);
    return result;
  };
  const next = (g.__gzQueue ?? Promise.resolve()).then(run, run);
  g.__gzQueue = next.catch(() => undefined);
  return next;
}

export const id = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const ticketCode = () =>
  'GZ-' +
  Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

// ───────────────────────────── Derived state ─────────────────────────────

export const activeSessions = (db: Db) => db.sessions.filter((s) => !s.endedAt);
const BLOCKING: Booking['status'][] = ['PENDING', 'CONFIRMED', 'ACTIVE'];

function sessionBusyUntil(s: PlaySession, now: number) {
  const rem = remainingSeconds(s, now);
  // Open-ended or overtime sessions are assumed to run at least another hour.
  return rem === null || rem < 0 ? now + 60 * MIN : now + rem * 1000;
}

function isBusy(db: Db, stationId: string, start: number, end: number, now: number, ignoreSessionId?: string) {
  for (const b of db.bookings) {
    if (b.stationId !== stationId || !BLOCKING.includes(b.status)) continue;
    if (b.status === 'ACTIVE') continue; // covered by its session
    if (Date.parse(b.startTime) < end && Date.parse(b.endTime) > start) return true;
  }
  for (const s of activeSessions(db)) {
    if (s.stationId !== stationId || s.id === ignoreSessionId) continue;
    if (Date.parse(s.actualStartTime) < end && sessionBusyUntil(s, now) > start) return true;
  }
  return false;
}

export function liveStatus(db: Db, station: Station, now: number): StationStatus {
  if (station.status === 'MAINTENANCE') return 'MAINTENANCE';
  if (activeSessions(db).some((s) => s.stationId === station.id)) return 'OCCUPIED';
  const soon = db.bookings.some(
    (b) =>
      b.stationId === station.id &&
      b.status === 'CONFIRMED' &&
      Date.parse(b.startTime) <= now + 30 * MIN &&
      Date.parse(b.endTime) > now,
  );
  return soon ? 'RESERVED' : 'AVAILABLE';
}

const withLive = (db: Db, now: number) => db.stations.map((s) => ({ ...s, status: liveStatus(db, s, now) }));

// ───────────────────────────── Public catalog ─────────────────────────────

export async function getCatalog() {
  return read((db, now) => {
    const stations = withLive(db, now);
    const stats = db.branches.map((b) => {
      const list = stations.filter((s) => s.branchId === b.id);
      return {
        branchId: b.id,
        total: list.length,
        available: list.filter((s) => s.status === 'AVAILABLE').length,
        occupied: list.filter((s) => s.status === 'OCCUPIED').length,
      };
    });
    return {
      branches: db.branches,
      stations,
      games: db.games,
      menu: db.menu,
      pricingRules: db.pricingRules.filter((r) => r.active),
      stats,
      serverTime: new Date(now).toISOString(),
    };
  });
}

export interface AvailabilityQuery {
  branchId: string;
  date: string;
  durationMinutes: number;
  category?: StationCategory;
  stationId?: string;
  /** Stations wanted side by side (group bookings) */
  stations?: number;
}

export async function getAvailability(q: AvailabilityQuery) {
  return read((db, now) => {
    const branch = db.branches.find((b) => b.id === q.branchId);
    if (!branch) throw new StoreError('Branch not found', 404);
    const candidates = db.stations.filter(
      (s) =>
        s.branchId === branch.id &&
        s.status !== 'MAINTENANCE' &&
        (q.stationId ? s.id === q.stationId : q.category ? s.category === q.category : true),
    );
    const open = zonedToUtc(q.date, branch.operatingHours.open, branch.timezone).getTime();
    const close = zonedToUtc(q.date, branch.operatingHours.close, branch.timezone).getTime();
    const slots = [];
    for (let start = open; start + q.durationMinutes * MIN <= close; start += 30 * MIN) {
      const end = start + q.durationMinutes * MIN;
      const past = start < now;
      const want = q.stations ?? 1;
      const freeAll = past ? [] : candidates.filter((s) => !isBusy(db, s.id, start, end, now)).map((s) => s.id);
      const free = freeAll.length >= want ? freeAll : [];
      const priced = candidates.find((s) => s.id === free[0]) ?? candidates[0];
      const quote = priced
        ? bookingQuote({ station: priced, branch, rules: db.pricingRules, start: new Date(start), minutes: q.durationMinutes, extraControllers: 0, snacks: [], groupSize: want, stations: 1 })
        : null;
      slots.push({
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        past,
        availableStationIds: free,
        /** per station */
        fromPrice: quote?.total ?? null,
        peak: quote?.peak ?? false,
        deal: quote?.deal ?? false,
      });
    }
    return { branchId: branch.id, date: q.date, durationMinutes: q.durationMinutes, slots };
  });
}

// ───────────────────────────── Bookings ─────────────────────────────

export interface CreateBookingInput {
  branchId: string;
  stationId?: string;
  category?: StationCategory;
  start: string;
  durationMinutes: number;
  playerCount: number;
  extraControllers: number;
  snacks: { itemId: string; qty: number }[];
  customer: { name: string; email: string; phone?: string };
  payment: { method: 'CARD' | 'UPI' | 'WALLET'; cardNumber?: string };
  /** Book this many stations of the category side by side (group packages apply) */
  stations?: number;
  gameId?: string;
}

function fnbLines(db: Db, items: { itemId: string; qty: number }[]): FnbLine[] {
  return items
    .filter((i) => i.qty > 0)
    .map((i) => {
      const m = db.menu.find((x) => x.id === i.itemId);
      if (!m) throw new StoreError(`Unknown menu item ${i.itemId}`);
      return { itemId: m.id, name: m.name, unitPrice: m.price, qty: i.qty };
    });
}

export async function createBooking(input: CreateBookingInput) {
  return write((db, now) => {
    const branch = db.branches.find((b) => b.id === input.branchId);
    if (!branch) throw new StoreError('Branch not found', 404);
    const start = Date.parse(input.start);
    const end = start + input.durationMinutes * MIN;
    if (Number.isNaN(start) || start < now - 5 * MIN) throw new StoreError('That time slot has already started.');
    const day = localDay(branch.timezone, new Date(start));
    const open = zonedToUtc(day, branch.operatingHours.open, branch.timezone).getTime();
    const close = zonedToUtc(day, branch.operatingHours.close, branch.timezone).getTime();
    if (start < open || end > close) throw new StoreError('Outside opening hours.');

    const pool = db.stations.filter(
      (s) =>
        s.branchId === branch.id &&
        s.status !== 'MAINTENANCE' &&
        (input.stationId ? s.id === input.stationId : input.category ? s.category === input.category : true),
    );
    const groupSize = input.stationId ? 1 : Math.max(1, input.stations ?? 1);
    const picked = pool.filter((s) => !isBusy(db, s.id, start, end, now)).slice(0, groupSize);
    if (picked.length < groupSize) {
      throw new StoreError(
        groupSize > 1 ? `Only ${picked.length} of ${groupSize} stations are free then. Pick another time or fewer stations.` : 'Sorry — that slot was just taken. Please pick another time.',
        409,
      );
    }
    const station = picked[0];
    const game = input.gameId ? db.games.find((g) => g.id === input.gameId) : undefined;
    if (input.gameId && !game) throw new StoreError('Unknown game');

    const snacks = fnbLines(db, input.snacks);
    const quoteArgs = { branch, rules: db.pricingRules, start: new Date(start), minutes: input.durationMinutes, groupSize };
    const quote = bookingQuote({ ...quoteArgs, station, extraControllers: input.extraControllers, snacks, stations: groupSize });
    // One booking per station; the first carries the controllers and snacks.
    const parts = picked.map((st, i) =>
      bookingQuote({ ...quoteArgs, station: st, extraControllers: i === 0 ? input.extraControllers : 0, snacks: i === 0 ? snacks : [], stations: 1 }),
    );

    // Mock payment gateway
    const { payment } = input;
    if (payment.method === 'CARD') {
      const digits = (payment.cardNumber ?? '').replace(/\D/g, '');
      if (digits.length < 12) throw new StoreError('Card number looks incomplete.', 402);
      if (digits.endsWith('0000')) throw new StoreError('Card declined by issuer (test card ending 0000).', 402);
    }
    let userId: string | null = null;
    const user = db.users.find((u) => u.email.toLowerCase() === input.customer.email.toLowerCase());
    if (user) userId = user.id;
    if (payment.method === 'WALLET') {
      if (!user) throw new StoreError('No GameZone wallet found for this email.', 402);
      if (user.walletBalance < quote.total) throw new StoreError(`Wallet balance ₹${user.walletBalance} is not enough.`, 402);
      user.walletBalance = Math.round((user.walletBalance - quote.total) * 100) / 100;
      db.walletTransactions.push({ id: id('wt'), userId: user.id, amount: -quote.total, type: 'DEBIT', note: 'Booking', createdAt: new Date(now).toISOString() });
    }

    const bookings: Booking[] = picked.map((st, i) => ({
      id: id('bk'),
      code: ticketCode(),
      branchId: branch.id,
      stationId: st.id,
      userId,
      customerName: input.customer.name,
      customerEmail: input.customer.email,
      customerPhone: input.customer.phone || null,
      startTime: new Date(start).toISOString(),
      endTime: new Date(end).toISOString(),
      playerCount: i === 0 ? input.playerCount : 1,
      extraControllers: i === 0 ? input.extraControllers : 0,
      snacks: i === 0 ? snacks : [],
      status: 'CONFIRMED',
      totalAmount: parts[i].total,
      paymentStatus: 'PAID',
      paymentMethod: payment.method,
      gameId: game?.id ?? null,
      groupSize,
      refundedAt: null,
      createdAt: new Date(now).toISOString(),
    }));
    db.bookings.push(...bookings);
    return { booking: bookings[0], bookings, station, stations: picked, branch, quote };
  });
}

// ───────────────────────────── POS ─────────────────────────────

export async function getPosState(branchId: string) {
  return read((db, now) => {
    const branch = db.branches.find((b) => b.id === branchId);
    if (!branch) throw new StoreError('Branch not found', 404);
    const today = localDay(branch.timezone, new Date(now));
    return {
      branches: db.branches.map(({ id, name, city }) => ({ id, name, city })),
      branch,
      stations: withLive(db, now).filter((s) => s.branchId === branchId),
      sessions: activeSessions(db).filter((s) => s.branchId === branchId),
      upcomingBookings: db.bookings
        .filter(
          (b) =>
            b.branchId === branchId &&
            b.status === 'CONFIRMED' &&
            Date.parse(b.endTime) > now &&
            localDay(branch.timezone, new Date(b.startTime)) === today,
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
      menu: db.menu,
      games: db.games.map(({ id, title }) => ({ id, title })),
      pricingRules: db.pricingRules,
      members: db.users,
      storage: storageMode(),
      canReset: canResetDemo(),
      serverTime: new Date(now).toISOString(),
    };
  });
}

export interface StartSessionInput {
  stationId: string;
  durationMinutes: number | null;
  customerName: string;
  playerCount: number;
  extraControllers: number;
  bookingId?: string;
  gameId?: string | null;
}

export async function startSession(input: StartSessionInput) {
  return write((db, now) => {
    let booking: Booking | undefined;
    let stationId = input.stationId;
    let duration = input.durationMinutes;
    let extras = { customerName: input.customerName, playerCount: input.playerCount, extraControllers: input.extraControllers, fnbItems: [] as FnbLine[], gameId: input.gameId ?? null };
    if (input.bookingId) {
      booking = db.bookings.find((b) => b.id === input.bookingId);
      if (!booking || booking.status !== 'CONFIRMED') throw new StoreError('Booking is not ready for check-in.');
      stationId = booking.stationId;
      duration = (Date.parse(booking.endTime) - Date.parse(booking.startTime)) / MIN;
      extras = { customerName: booking.customerName, playerCount: booking.playerCount, extraControllers: booking.extraControllers, fnbItems: structuredClone(booking.snacks), gameId: booking.gameId };
    }
    const station = db.stations.find((s) => s.id === stationId);
    if (!station) throw new StoreError('Station not found', 404);
    const status = liveStatus(db, station, now);
    if (status === 'OCCUPIED' || status === 'MAINTENANCE') throw new StoreError(`${station.name} is ${status.toLowerCase()}.`, 409);
    if (!booking && duration && isBusy(db, station.id, now, now + duration * MIN, now)) {
      throw new StoreError(`${station.name} has a booking inside that window. Pick a shorter duration or another station.`, 409);
    }
    const session: PlaySession = {
      id: id('se'),
      bookingId: booking?.id ?? null,
      branchId: station.branchId,
      stationId: station.id,
      ...extras,
      actualStartTime: new Date(now).toISOString(),
      scheduledEndTime: duration ? new Date(now + duration * MIN).toISOString() : null,
      pausedAt: null,
      accumulatedPauseSeconds: 0,
      endedAt: null,
      finalBillAmount: null,
      refundedAt: null,
      refundAmount: null,
      payments: [],
    };
    if (extras.gameId && !db.games.some((g) => g.id === extras.gameId)) session.gameId = null;
    if (booking) booking.status = 'ACTIVE';
    db.sessions.push(session);
    return session;
  });
}

export type SessionAction =
  | { type: 'extend'; minutes: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'transfer'; toStationId: string }
  | { type: 'fnb'; itemId: string; qty: number };

function requireActive(db: Db, sessionId: string) {
  const s = db.sessions.find((x) => x.id === sessionId);
  if (!s || s.endedAt) throw new StoreError('Session not found or already settled.', 404);
  return s;
}

export async function applySessionAction(sessionId: string, action: SessionAction) {
  return write((db, now) => {
    const s = requireActive(db, sessionId);
    switch (action.type) {
      case 'extend': {
        if (!s.scheduledEndTime) throw new StoreError('Open-ended sessions are billed on actual time.');
        s.scheduledEndTime = new Date(Date.parse(s.scheduledEndTime) + action.minutes * MIN).toISOString();
        break;
      }
      case 'pause':
        if (!s.pausedAt) s.pausedAt = new Date(now).toISOString();
        break;
      case 'resume':
        if (s.pausedAt) {
          s.accumulatedPauseSeconds += Math.round((now - Date.parse(s.pausedAt)) / 1000);
          s.pausedAt = null;
        }
        break;
      case 'transfer': {
        const target = db.stations.find((x) => x.id === action.toStationId);
        if (!target || target.branchId !== s.branchId) throw new StoreError('Target station not found in this branch.');
        if (liveStatus(db, target, now) !== 'AVAILABLE') throw new StoreError(`${target.name} is not free.`, 409);
        const until = sessionBusyUntil(s, now);
        if (isBusy(db, target.id, now, until, now, s.id)) throw new StoreError(`${target.name} has a booking before this session ends.`, 409);
        s.stationId = target.id;
        if (s.bookingId) {
          const b = db.bookings.find((x) => x.id === s.bookingId);
          if (b) b.stationId = target.id;
        }
        break;
      }
      case 'fnb': {
        const item = db.menu.find((m) => m.id === action.itemId);
        if (!item) throw new StoreError('Unknown menu item');
        const line = s.fnbItems.find((l) => l.itemId === item.id);
        if (line) line.qty += action.qty;
        else if (action.qty > 0) s.fnbItems.push({ itemId: item.id, name: item.name, unitPrice: item.price, qty: action.qty });
        s.fnbItems = s.fnbItems.filter((l) => l.qty > 0);
        break;
      }
    }
    return s;
  });
}

function billFor(db: Db, s: PlaySession, now: number) {
  const station = db.stations.find((x) => x.id === s.stationId)!;
  const branch = db.branches.find((x) => x.id === s.branchId)!;
  const booking = s.bookingId ? (db.bookings.find((b) => b.id === s.bookingId) ?? null) : null;
  return { station, branch, bill: sessionBill({ session: s, station, branch, rules: db.pricingRules, booking, now }) };
}

export async function getBill(sessionId: string) {
  return read((db, now) => {
    const s = requireActive(db, sessionId);
    const { bill } = billFor(db, s, now);
    return bill;
  });
}

export async function settleSession(sessionId: string, payments: Payment[]) {
  return write((db, now) => {
    const s = requireActive(db, sessionId);
    if (s.pausedAt) {
      s.accumulatedPauseSeconds += Math.round((now - Date.parse(s.pausedAt)) / 1000);
      s.pausedAt = null;
    }
    const { station, branch, bill } = billFor(db, s, now);
    const paid = payments.reduce((sum, p) => sum + p.amount, 0);
    if (Math.abs(paid - bill.due) > 1) throw new StoreError(`Payments total ₹${paid} but ₹${bill.due} is due.`);
    for (const p of payments.filter((x) => x.method === 'WALLET')) {
      const user = db.users.find((u) => u.id === p.userId);
      if (!user) throw new StoreError('Choose the member whose wallet pays.');
      if (user.walletBalance < p.amount) throw new StoreError(`${user.name}'s wallet has only ₹${user.walletBalance}.`);
    }
    for (const p of payments.filter((x) => x.method === 'WALLET')) {
      const user = db.users.find((u) => u.id === p.userId)!;
      user.walletBalance = Math.round((user.walletBalance - p.amount) * 100) / 100;
      db.walletTransactions.push({ id: id('wt'), userId: user.id, amount: -p.amount, type: 'DEBIT', note: `Session ${s.id}`, createdAt: new Date(now).toISOString() });
    }
    s.endedAt = new Date(now).toISOString();
    s.finalBillAmount = bill.total;
    s.payments = payments.map((p) => ({ method: p.method as PaymentMethod, amount: p.amount, userId: p.userId ?? null }));
    if (s.bookingId) {
      const b = db.bookings.find((x) => x.id === s.bookingId);
      if (b) b.status = 'COMPLETED';
    }
    return {
      receiptNo: `R-${now.toString(36).toUpperCase()}`,
      settledAt: s.endedAt,
      branch,
      station,
      session: s,
      bill,
      payments: s.payments,
    };
  });
}

/** Wiping a real database is opt-in: set ALLOW_DEMO_RESET=true to keep the button on with PostgreSQL. */
export const canResetDemo = () => storageMode() === 'memory' || process.env.ALLOW_DEMO_RESET === 'true';

export async function resetDemo() {
  if (!canResetDemo()) throw new StoreError('Demo reset is turned off for the live database.', 403);
  if (storageMode() === 'postgres') return (await import('./postgres')).reset();
  await (g.__gzQueue ?? Promise.resolve());
  g.__gzDb = buildSeed();
  g.__gzLoaded = Promise.resolve(g.__gzDb);
  await persist(g.__gzDb);
}