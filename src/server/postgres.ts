import { randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

import { migrations } from '@/generated/migrations';
import { type Prisma, PrismaClient } from '@/generated/prisma/client';
import type {
  Booking,
  Branch,
  FnbLine,
  Game,
  MenuItem,
  PlaySession,
  PricingRule,
  Station,
  User,
} from '@/lib/domain';

import { type Db, buildSeed } from './seed-data';
import { StoreError } from './store-error';

/**
 * PostgreSQL driver for the store (used whenever DATABASE_URL is set).
 *
 * Each call loads the live working set (branches, stations, catalog, members, open bookings and running
 * sessions), runs the same business logic as the built-in store, then writes back only the rows that
 * changed. Writes run in one transaction behind an advisory lock, so two staff terminals or two
 * customers can never double-book a station.
 *
 * On first connection it applies any pending migration from prisma/migrations (recorded in
 * _prisma_migrations exactly like `prisma migrate deploy`) and seeds demo data into an empty database.
 */

type Client = PrismaClient | Prisma.TransactionClient;

const MIGRATE_LOCK = 4_270_001;
const WRITE_LOCK = 4_270_002;
const DAY = 86_400_000;

const g = globalThis as unknown as {
  __gzPg?: { pool: Pool; prisma: PrismaClient; ready?: Promise<void> };
};

function connection() {
  if (!g.__gzPg) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30_000 });
    const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
    g.__gzPg = { pool, prisma };
  }
  return g.__gzPg;
}

async function ready() {
  const conn = connection();
  conn.ready ??= setup(conn.pool, conn.prisma).catch((err) => {
    conn.ready = undefined; // retry on the next request
    throw err;
  });
  await conn.ready;
  return conn.prisma;
}

// ───────────────────────────── Migrations & seed ─────────────────────────────

async function setup(pool: Pool, prisma: PrismaClient) {
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock($1)', [MIGRATE_LOCK]);
    await c.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" VARCHAR(36) PRIMARY KEY NOT NULL,
      "checksum" VARCHAR(64) NOT NULL,
      "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL,
      "logs" TEXT,
      "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    )`);
    const applied = new Set(
      (
        await c.query<{ migration_name: string }>(
          'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
        )
      ).rows.map((r) => r.migration_name),
    );
    // Tables created earlier with `prisma db push`: baseline the first migration instead of re-running it.
    const hasTables = (await c.query(`SELECT to_regclass('public."Branch"') AS t`)).rows[0]?.t != null;
    for (const [i, m] of migrations.entries()) {
      if (applied.has(m.name)) continue;
      const baseline = i === 0 && applied.size === 0 && hasTables;
      await c.query('BEGIN');
      try {
        if (!baseline) await c.query(m.sql);
        await c.query(
          `INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, applied_steps_count, started_at)
           VALUES ($1, $2, now(), $3, $4, now())`,
          [randomUUID(), m.checksum, m.name, baseline ? 0 : 1],
        );
        await c.query('COMMIT');
      } catch (err) {
        await c.query('ROLLBACK');
        throw err;
      }
    }
    if ((await prisma.branch.count()) === 0) {
      await prisma.$transaction((tx) => seedDatabase(tx), { timeout: 60_000 });
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock($1)', [MIGRATE_LOCK]).catch(() => undefined);
    c.release();
  }
}

const json = (v: unknown) => v as Prisma.InputJsonValue;
const date = (v: string | null) => (v ? new Date(v) : null);

/** Replaces every row with the demo data set (2 branches, 12 stations, 10 games, live sessions). */
export async function seedDatabase(tx: Client, db: Db = buildSeed()) {
  await tx.payment.deleteMany();
  await tx.session.deleteMany();
  await tx.booking.deleteMany();
  await tx.walletTransaction.deleteMany();
  await tx.user.deleteMany();
  await tx.menuItem.deleteMany();
  await tx.pricingRule.deleteMany();
  await tx.station.deleteMany();
  await tx.game.deleteMany();
  await tx.branch.deleteMany();

  await tx.branch.createMany({ data: db.branches.map(branchRow) });
  await tx.game.createMany({ data: db.games.map(gameRow) });
  await tx.station.createMany({ data: db.stations.map(stationRow) });
  await tx.menuItem.createMany({ data: db.menu.map(menuRow) });
  await tx.pricingRule.createMany({ data: db.pricingRules.map(ruleRow) });
  await tx.user.createMany({ data: db.users.map(userRow) });
  await tx.walletTransaction.createMany({
    data: db.walletTransactions.map((t) => ({ ...t, createdAt: new Date(t.createdAt) })),
  });
  await tx.booking.createMany({ data: db.bookings.map(bookingRow) });
  await tx.session.createMany({ data: db.sessions.map(sessionRow) });
  const payments = db.sessions.flatMap((s) => s.payments.map((p) => paymentRow(s.id, p)));
  if (payments.length) await tx.payment.createMany({ data: payments });
}

// ───────────────────────────── Row mapping ─────────────────────────────

const branchRow = (b: Branch) => ({ ...b, operatingHours: json(b.operatingHours) });
const gameRow = (x: Game) => ({ ...x });
const stationRow = (s: Station) => ({ ...s });
const menuRow = (m: MenuItem) => ({ id: m.id, name: m.name, category: m.category, price: m.price });
/** Keeps the legacy kind/multiplier columns meaningful for deployments older than the rate card engine. */
const ruleRow = (r: PricingRule) => {
  const window = r.type === 'PEAK_HOUR' || r.type === 'HAPPY_HOUR';
  const legacy = window && r.adjustmentType === 'PERCENT' ? Math.min(99.99, Math.max(0, 1 + r.adjustmentValue / 100)) : 1;
  return {
    ...r,
    kind: (r.startTime && r.endTime ? 'PEAK_HOURS' : 'WEEKEND') as 'PEAK_HOURS' | 'WEEKEND',
    multiplier: Math.round(legacy * 100) / 100,
  };
};
const userRow = (u: User) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, walletBalance: u.walletBalance });
const bookingRow = (b: Booking) => ({
  ...b,
  snacks: json(b.snacks),
  startTime: new Date(b.startTime),
  endTime: new Date(b.endTime),
  refundedAt: date(b.refundedAt),
  createdAt: new Date(b.createdAt),
});
const sessionRow = ({ payments: _payments, ...s }: PlaySession) => ({
  ...s,
  fnbItems: json(s.fnbItems),
  actualStartTime: new Date(s.actualStartTime),
  scheduledEndTime: date(s.scheduledEndTime),
  pausedAt: date(s.pausedAt),
  endedAt: date(s.endedAt),
  refundedAt: date(s.refundedAt),
});
const paymentRow = (sessionId: string, p: PlaySession['payments'][number]) => ({
  sessionId,
  method: p.method,
  amount: p.amount,
  reference: p.userId ? `wallet:${p.userId}` : null,
});

const num = (v: { toString(): string } | number) => Number(v);
const iso = (d: Date) => d.toISOString();

async function loadDb(tx: Client, now: number): Promise<Db> {
  const [branches, stations, games, users, menu, rules, bookings, sessions] = await Promise.all([
    tx.branch.findMany({ orderBy: { name: 'asc' } }),
    tx.station.findMany({ orderBy: [{ branchId: 'asc' }, { category: 'asc' }, { name: 'asc' }] }),
    tx.game.findMany({ orderBy: { title: 'asc' } }),
    tx.user.findMany({ orderBy: { name: 'asc' } }),
    tx.menuItem.findMany({ where: { active: true }, orderBy: [{ category: 'asc' }, { price: 'asc' }] }),
    tx.pricingRule.findMany({ orderBy: { name: 'asc' } }),
    // Only bookings that can still block a slot or be checked in / settled.
    tx.booking.findMany({
      where: {
        OR: [
          { status: 'ACTIVE' },
          { status: { in: ['PENDING', 'CONFIRMED'] }, endTime: { gt: new Date(now - DAY) } },
        ],
      },
      orderBy: { startTime: 'asc' },
    }),
    // Running sessions, plus the last two days of settled ones (receipts and refunds).
    tx.session.findMany({
      where: { OR: [{ endedAt: null }, { endedAt: { gt: new Date(now - 2 * DAY) } }] },
      include: { payments: { orderBy: { createdAt: 'asc' } } },
      orderBy: { actualStartTime: 'asc' },
    }),
  ]);
  return {
    branches: branches.map((b) => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      address: b.address,
      city: b.city,
      timezone: b.timezone,
      operatingHours: b.operatingHours as Branch['operatingHours'],
      taxRate: num(b.taxRate),
    })),
    stations: stations.map((s) => ({
      id: s.id,
      branchId: s.branchId,
      name: s.name,
      category: s.category,
      specs: s.specs ?? '',
      hourlyRate: num(s.hourlyRate),
      extraControllerRate: num(s.extraControllerRate),
      status: s.status,
      installedGames: s.installedGames,
    })),
    games: games.map((x) => ({
      id: x.id,
      title: x.title,
      genre: x.genre,
      coverImage: x.coverImage,
      maxPlayers: x.maxPlayers,
      platforms: x.platforms,
    })),
    users: users.map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, walletBalance: num(u.walletBalance) })),
    menu: menu.map((m) => ({ id: m.id, name: m.name, category: m.category, price: num(m.price) })),
    pricingRules: rules.map((r) => ({
      id: r.id,
      branchId: r.branchId,
      category: r.category,
      name: r.name,
      type: r.type,
      adjustmentType: r.adjustmentType,
      adjustmentValue: num(r.adjustmentValue),
      baseHourlyRate: r.baseHourlyRate == null ? null : num(r.baseHourlyRate),
      extraControllerRate: r.extraControllerRate == null ? null : num(r.extraControllerRate),
      minHours: r.minHours,
      minStations: r.minStations,
      startTime: r.startTime,
      endTime: r.endTime,
      daysOfWeek: r.daysOfWeek,
      active: r.active,
    })),
    bookings: bookings.map((b) => ({
      id: b.id,
      code: b.code,
      branchId: b.branchId,
      stationId: b.stationId,
      userId: b.userId,
      customerName: b.customerName,
      customerEmail: b.customerEmail,
      customerPhone: b.customerPhone,
      startTime: iso(b.startTime),
      endTime: iso(b.endTime),
      playerCount: b.playerCount,
      extraControllers: b.extraControllers,
      snacks: b.snacks as unknown as FnbLine[],
      status: b.status,
      totalAmount: num(b.totalAmount),
      paymentStatus: b.paymentStatus,
      paymentMethod: b.paymentMethod,
      gameId: b.gameId,
      groupSize: b.groupSize,
      refundedAt: b.refundedAt ? iso(b.refundedAt) : null,
      createdAt: iso(b.createdAt),
    })),
    sessions: sessions.map((s) => ({
      id: s.id,
      bookingId: s.bookingId,
      branchId: s.branchId,
      stationId: s.stationId,
      customerName: s.customerName,
      playerCount: s.playerCount,
      extraControllers: s.extraControllers,
      actualStartTime: iso(s.actualStartTime),
      scheduledEndTime: s.scheduledEndTime ? iso(s.scheduledEndTime) : null,
      pausedAt: s.pausedAt ? iso(s.pausedAt) : null,
      accumulatedPauseSeconds: s.accumulatedPauseSeconds,
      fnbItems: s.fnbItems as unknown as FnbLine[],
      endedAt: s.endedAt ? iso(s.endedAt) : null,
      finalBillAmount: s.finalBillAmount == null ? null : num(s.finalBillAmount),
      gameId: s.gameId,
      refundedAt: s.refundedAt ? iso(s.refundedAt) : null,
      refundAmount: s.refundAmount == null ? null : num(s.refundAmount),
      payments: s.payments.map((p) => ({
        method: p.method,
        amount: num(p.amount),
        userId: p.reference?.startsWith('wallet:') ? p.reference.slice(7) : null,
      })),
    })),
    // Wallet history is append-only: nothing to load, new entries are inserted on save.
    walletTransactions: [],
  };
}

// ───────────────────────────── Change tracking ─────────────────────────────

type Snapshot = Record<keyof Db, Map<string, string>>;

function snapshot(db: Db): Snapshot {
  const out = {} as Snapshot;
  for (const key of Object.keys(db) as (keyof Db)[]) {
    out[key] = new Map((db[key] as { id: string }[]).map((row) => [row.id, JSON.stringify(row)]));
  }
  return out;
}

function changed<T extends { id: string }>(rows: T[], before: Map<string, string>) {
  return rows.filter((row) => before.get(row.id) !== JSON.stringify(row));
}

async function save(tx: Prisma.TransactionClient, before: Snapshot, db: Db) {
  for (const b of changed(db.branches, before.branches)) {
    await tx.branch.upsert({ where: { id: b.id }, create: branchRow(b), update: branchRow(b) });
  }
  for (const x of changed(db.games, before.games)) {
    await tx.game.upsert({ where: { id: x.id }, create: gameRow(x), update: gameRow(x) });
  }
  for (const s of changed(db.stations, before.stations)) {
    await tx.station.upsert({ where: { id: s.id }, create: stationRow(s), update: stationRow(s) });
  }
  for (const m of changed(db.menu, before.menu)) {
    await tx.menuItem.upsert({ where: { id: m.id }, create: menuRow(m), update: menuRow(m) });
  }
  for (const r of changed(db.pricingRules, before.pricingRules)) {
    await tx.pricingRule.upsert({ where: { id: r.id }, create: ruleRow(r), update: ruleRow(r) });
  }
  for (const u of changed(db.users, before.users)) {
    await tx.user.upsert({ where: { id: u.id }, create: userRow(u), update: userRow(u) });
  }
  const newTx = db.walletTransactions.filter((t) => !before.walletTransactions.has(t.id));
  if (newTx.length) {
    await tx.walletTransaction.createMany({ data: newTx.map((t) => ({ ...t, createdAt: new Date(t.createdAt) })) });
  }
  for (const b of changed(db.bookings, before.bookings)) {
    await tx.booking.upsert({ where: { id: b.id }, create: bookingRow(b), update: bookingRow(b) });
  }
  for (const s of changed(db.sessions, before.sessions)) {
    await tx.session.upsert({ where: { id: s.id }, create: sessionRow(s), update: sessionRow(s) });
    const prior = before.sessions.get(s.id);
    const known = prior ? (JSON.parse(prior) as PlaySession).payments.length : 0;
    const fresh = s.payments.slice(known).map((p) => paymentRow(s.id, p));
    if (fresh.length) await tx.payment.createMany({ data: fresh });
  }
  // Catalog rows the operation removed (admin deletes). Children first.
  const removed = (key: 'pricingRules' | 'menu' | 'stations' | 'games' | 'branches') => {
    const keep = new Set((db[key] as { id: string }[]).map((r) => r.id));
    return [...before[key].keys()].filter((id) => !keep.has(id));
  };
  const gone = { rules: removed('pricingRules'), menu: removed('menu'), stations: removed('stations'), games: removed('games'), branches: removed('branches') };
  if (gone.rules.length) await tx.pricingRule.deleteMany({ where: { id: { in: gone.rules } } });
  if (gone.menu.length) await tx.menuItem.deleteMany({ where: { id: { in: gone.menu } } });
  if (gone.stations.length) await tx.station.deleteMany({ where: { id: { in: gone.stations } } });
  if (gone.games.length) await tx.game.deleteMany({ where: { id: { in: gone.games } } });
  if (gone.branches.length) await tx.branch.deleteMany({ where: { id: { in: gone.branches } } });
}

// ───────────────────────────── Public driver API ─────────────────────────────

export async function read<T>(fn: (db: Db, now: number) => T): Promise<T> {
  const prisma = await ready();
  const now = Date.now();
  return fn(await loadDb(prisma, now), now);
}

export async function write<T>(fn: (db: Db, now: number) => T): Promise<T> {
  const prisma = await ready();
  return prisma
    .$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${WRITE_LOCK})`;
      const now = Date.now();
      const db = await loadDb(tx, now);
      const before = snapshot(db);
      const result = fn(db, now);
      await save(tx, before, db);
      return result;
    },
    { maxWait: 10_000, timeout: 20_000 },
  )
    .catch((err: unknown) => {
      throw friendlyDbError(err);
    });
}

/** Constraint violations become readable 409s; anything else is rethrown untouched. */
function friendlyDbError(err: unknown) {
  const code = (err as { code?: string })?.code;
  if (code === 'P2003') {
    return new StoreError('This record still has booking or session history, so it can’t be deleted. Put a station into maintenance instead.', 409);
  }
  if (code === 'P2002') return new StoreError('That name is already taken.', 409);
  return err;
}

export interface HistoryRows {
  sessions: {
    id: string;
    branchId: string;
    stationId: string;
    bookingId: string | null;
    gameId: string | null;
    start: number;
    endedAt: number | null;
    pausedSeconds: number;
    paid: number;
    refund: number;
    refundedAt: number | null;
  }[];
  bookings: {
    id: string;
    branchId: string;
    stationId: string;
    gameId: string | null;
    start: number;
    end: number;
    status: Booking['status'];
    paymentStatus: Booking['paymentStatus'];
    totalAmount: number;
    createdAt: number;
    refundedAt: number | null;
  }[];
}

/** Sessions and bookings touching [since, now] — the raw rows behind the owner dashboard. */
export async function history(since: Date): Promise<HistoryRows> {
  const prisma = await ready();
  const [sessions, bookings, sums] = await Promise.all([
    prisma.session.findMany({
      where: { OR: [{ endedAt: null }, { actualStartTime: { gte: since } }, { endedAt: { gte: since } }, { refundedAt: { gte: since } }] },
      select: {
        id: true,
        branchId: true,
        stationId: true,
        bookingId: true,
        gameId: true,
        actualStartTime: true,
        endedAt: true,
        accumulatedPauseSeconds: true,
        refundAmount: true,
        refundedAt: true,
      },
    }),
    prisma.booking.findMany({
      where: { OR: [{ createdAt: { gte: since } }, { startTime: { gte: since } }, { refundedAt: { gte: since } }] },
      select: {
        id: true,
        branchId: true,
        stationId: true,
        gameId: true,
        startTime: true,
        endTime: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        createdAt: true,
        refundedAt: true,
      },
    }),
    // Collected per session (refund rows are negative and tracked separately on the session).
    prisma.payment.groupBy({
      by: ['sessionId'],
      where: { amount: { gt: 0 }, session: { OR: [{ endedAt: { gte: since } }, { refundedAt: { gte: since } }] } },
      _sum: { amount: true },
    }),
  ]);
  const paid = new Map(sums.map((r) => [r.sessionId, num(r._sum.amount ?? 0)]));
  return {
    sessions: sessions.map((s) => ({
      id: s.id,
      branchId: s.branchId,
      stationId: s.stationId,
      bookingId: s.bookingId,
      gameId: s.gameId,
      start: s.actualStartTime.getTime(),
      endedAt: s.endedAt?.getTime() ?? null,
      pausedSeconds: s.accumulatedPauseSeconds,
      paid: paid.get(s.id) ?? 0,
      refund: s.refundAmount == null ? 0 : num(s.refundAmount),
      refundedAt: s.refundedAt?.getTime() ?? null,
    })),
    bookings: bookings.map((b) => ({
      id: b.id,
      branchId: b.branchId,
      stationId: b.stationId,
      gameId: b.gameId,
      start: b.startTime.getTime(),
      end: b.endTime.getTime(),
      status: b.status,
      paymentStatus: b.paymentStatus,
      totalAmount: num(b.totalAmount),
      createdAt: b.createdAt.getTime(),
      refundedAt: b.refundedAt?.getTime() ?? null,
    })),
  };
}

export async function reset() {
  const prisma = await ready();
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${WRITE_LOCK})`;
      await seedDatabase(tx);
    },
    { timeout: 60_000 },
  );
}