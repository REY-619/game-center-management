import {
  type Branch,
  type Game,
  type PlaySession,
  type PricingRule,
  STATION_CATEGORIES,
  type Station,
  type StationCategory,
  localClock,
  localDay,
  sessionBill,
  zonedToUtc,
} from '@/lib/domain';

import type { HistoryRows } from './postgres';
import type { Db } from './seed-data';
import { StoreError, activeSessions, id, liveStatus, read, storageMode, write } from './store';
import { pinRequired } from './store-error';

/**
 * Owner command center: dashboard numbers and catalog management.
 *
 * Every mutation runs through the store's write(), i.e. one PostgreSQL transaction behind the write
 * lock (or the in-memory demo store when DATABASE_URL is not set). `manager` says whether the caller
 * holds a valid manager PIN unlock; the rules for what needs it live here, next to the edits.
 */

const MIN = 60_000;
const DAY = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;

export type Scope = 'all' | string;
export interface Ctx {
  manager: boolean;
}

// ───────────────────────────── Dashboard ─────────────────────────────

/** Rows behind the analytics: from PostgreSQL via Prisma, or from the demo store. */
async function historyRows(since: Date): Promise<HistoryRows> {
  if (storageMode() === 'postgres') return (await import('./postgres')).history(since);
  return read((db) => memoryHistory(db, since.getTime()));
}

function memoryHistory(db: Db, since: number): HistoryRows {
  return {
    sessions: db.sessions
      .filter((s) => !s.endedAt || Date.parse(s.actualStartTime) >= since || Date.parse(s.endedAt) >= since)
      .map((s) => ({
        id: s.id,
        branchId: s.branchId,
        stationId: s.stationId,
        bookingId: s.bookingId,
        gameId: s.gameId,
        start: Date.parse(s.actualStartTime),
        endedAt: s.endedAt ? Date.parse(s.endedAt) : null,
        pausedSeconds: s.accumulatedPauseSeconds,
        paid: s.payments.filter((p) => p.amount > 0).reduce((sum, p) => sum + p.amount, 0),
        refund: s.refundAmount ?? 0,
        refundedAt: s.refundedAt ? Date.parse(s.refundedAt) : null,
      })),
    bookings: db.bookings
      .filter((b) => Date.parse(b.createdAt) >= since || Date.parse(b.startTime) >= since)
      .map((b) => ({
        id: b.id,
        branchId: b.branchId,
        stationId: b.stationId,
        gameId: b.gameId,
        start: Date.parse(b.startTime),
        end: Date.parse(b.endTime),
        status: b.status,
        paymentStatus: b.paymentStatus,
        totalAmount: b.totalAmount,
        createdAt: Date.parse(b.createdAt),
        refundedAt: b.refundedAt ? Date.parse(b.refundedAt) : null,
      })),
  };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

export async function getOverview(scope: Scope) {
  const now0 = Date.now();
  const [live, hist] = await Promise.all([
    read((db, now) => {
      const branches = db.branches.filter((b) => scope === 'all' || b.id === scope);
      if (!branches.length) throw new StoreError('Branch not found', 404);
      const ids = new Set(branches.map((b) => b.id));
      const stations = db.stations.map((s) => ({ ...s, status: liveStatus(db, s, now) }));
      const running = activeSessions(db).filter((s) => ids.has(s.branchId));
      const tabs = running.map((s) => {
        const station = db.stations.find((x) => x.id === s.stationId)!;
        const branch = db.branches.find((x) => x.id === s.branchId)!;
        const booking = s.bookingId ? (db.bookings.find((b) => b.id === s.bookingId) ?? null) : null;
        const bill = sessionBill({ session: s, station, branch, rules: db.pricingRules, booking, now });
        return { sessionId: s.id, branchId: s.branchId, due: bill.due, total: bill.total };
      });
      const settled = db.sessions
        .filter((s) => s.endedAt && ids.has(s.branchId) && Date.parse(s.endedAt) > now - 2 * DAY)
        .sort((a, b) => b.endedAt!.localeCompare(a.endedAt!))
        .slice(0, 15)
        .map((s) => ({
          id: s.id,
          branchId: s.branchId,
          stationName: db.stations.find((x) => x.id === s.stationId)?.name ?? '—',
          customerName: s.customerName,
          endedAt: s.endedAt!,
          total: s.finalBillAmount ?? 0,
          collected: round2(s.payments.filter((p) => p.amount > 0).reduce((sum, p) => sum + p.amount, 0)),
          methods: [...new Set(s.payments.filter((p) => p.amount > 0).map((p) => p.method))],
          refundedAt: s.refundedAt,
          refundAmount: s.refundAmount,
        }));
      const upcoming = db.bookings
        .filter((b) => ids.has(b.branchId) && b.status === 'CONFIRMED' && Date.parse(b.endTime) > now)
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
        .slice(0, 12)
        .map((b) => ({
          id: b.id,
          code: b.code,
          branchId: b.branchId,
          stationName: db.stations.find((x) => x.id === b.stationId)?.name ?? '—',
          customerName: b.customerName,
          startTime: b.startTime,
          endTime: b.endTime,
          totalAmount: b.totalAmount,
          paymentMethod: b.paymentMethod,
          groupSize: b.groupSize,
        }));
      return { now, branches, allBranches: db.branches, stations, games: db.games, tabs, settled, upcoming };
    }),
    historyRows(new Date(now0 - 31 * DAY)),
  ]);

  const { now, branches, stations, games, tabs } = live;
  const ids = new Set(branches.map((b) => b.id));
  const stationById = new Map(stations.map((s) => [s.id, s]));
  const branchById = new Map(live.allBranches.map((b) => [b.id, b]));
  const inScope = stations.filter((s) => ids.has(s.branchId));
  const sessions = hist.sessions.filter((s) => ids.has(s.branchId));
  const bookings = hist.bookings.filter((b) => ids.has(b.branchId));

  const dayStart = (b: Branch) => zonedToUtc(localDay(b.timezone, new Date(now)), '00:00', b.timezone).getTime();
  const startOf = new Map(branches.map((b) => [b.id, dayStart(b)]));
  const isToday = (branchId: string, t: number | null) => t != null && t >= (startOf.get(branchId) ?? now) && t <= now;

  // ── Revenue (today, branch local day) ──
  const perBranch = new Map(branches.map((b) => [b.id, { gross: 0, refunds: 0, pending: 0, settledCount: 0 }]));
  const perCat = new Map(STATION_CATEGORIES.map((c) => [c, { revenue: 0, playMinutes: 0 }]));
  const catOf = (stationId: string) => stationById.get(stationId)?.category;
  for (const s of sessions) {
    const agg = perBranch.get(s.branchId)!;
    if (isToday(s.branchId, s.endedAt)) {
      agg.gross += s.paid;
      agg.settledCount++;
      const c = catOf(s.stationId);
      if (c) perCat.get(c)!.revenue += s.paid;
    }
    if (isToday(s.branchId, s.refundedAt)) {
      agg.refunds += s.refund;
      const c = catOf(s.stationId);
      if (c) perCat.get(c)!.revenue -= s.refund;
    }
  }
  let bookingsToday = 0;
  for (const b of bookings) {
    const agg = perBranch.get(b.branchId)!;
    if (isToday(b.branchId, b.createdAt) && (b.paymentStatus === 'PAID' || b.paymentStatus === 'REFUNDED')) {
      agg.gross += b.totalAmount;
      bookingsToday++;
      const c = catOf(b.stationId);
      if (c) perCat.get(c)!.revenue += b.totalAmount;
    }
    if (isToday(b.branchId, b.refundedAt)) {
      agg.refunds += b.totalAmount;
      const c = catOf(b.stationId);
      if (c) perCat.get(c)!.revenue -= b.totalAmount;
    }
  }
  for (const t of tabs) perBranch.get(t.branchId)!.pending += t.due;

  // ── Utilization by tier (today) and peak hours (last 7 days) ──
  const hourMinutes: number[] = Array.from({ length: 24 }, () => 0);
  const weekStart = now - 7 * DAY;
  for (const s of sessions) {
    const end = s.endedAt ?? now;
    const branch = branchById.get(s.branchId);
    if (!branch) continue;
    const span = end - s.start;
    const pauseShare = span > 0 ? Math.min(1, (s.pausedSeconds * 1000) / span) : 0;
    // Today, per category
    const todayMin = (overlap(s.start, end, startOf.get(s.branchId)!, now) / MIN) * (1 - pauseShare);
    const c = catOf(s.stationId);
    if (c) perCat.get(c)!.playMinutes += todayMin;
    // Last 7 days, per local hour of day (5-minute steps)
    for (let t = Math.max(s.start, weekStart); t < end; t += 5 * MIN) {
      hourMinutes[Math.floor(localClock(branch.timezone, new Date(t)).minutes / 60)] += (Math.min(5 * MIN, end - t) / MIN) * (1 - pauseShare);
    }
  }
  const openStations = inScope.filter((s) => s.status !== 'MAINTENANCE');
  const minutesOpenToday = (b: Branch) => {
    const { minutes } = localClock(b.timezone, new Date(now));
    return Math.max(0, Math.min(minutes, toMin(b.operatingHours.close)) - toMin(b.operatingHours.open));
  };
  const tiers = STATION_CATEGORIES.map((category) => {
    const list = inScope.filter((s) => s.category === category);
    const capacity = list
      .filter((s) => s.status !== 'MAINTENANCE')
      .reduce((sum, s) => sum + minutesOpenToday(branchById.get(s.branchId)!), 0);
    const agg = perCat.get(category)!;
    return {
      category,
      stations: list.length,
      occupied: list.filter((s) => s.status === 'OCCUPIED').length,
      revenue: round2(agg.revenue),
      playHours: round2(agg.playMinutes / 60),
      utilization: capacity > 0 ? Math.min(100, Math.round((agg.playMinutes / capacity) * 100)) : 0,
    };
  }).filter((t) => t.stations > 0);

  const openHour = Math.min(...branches.map((b) => Math.floor(toMin(b.operatingHours.open) / 60)));
  const closeHour = Math.max(...branches.map((b) => Math.ceil(toMin(b.operatingHours.close) / 60)));
  const capacityPerHour = 7 * 60 * Math.max(1, openStations.length);
  const peakHours = Array.from({ length: Math.max(0, closeHour - openHour) }, (_, i) => {
    const h = (openHour + i) % 24;
    return { hour: h, utilization: Math.min(100, Math.round((hourMinutes[h] / capacityPerHour) * 100)), hours: round2(hourMinutes[h] / 60) };
  });

  // ── Top played games (last 30 days, booked + walk-in hours) ──
  const gameHours = new Map<string, { hours: number; plays: number }>();
  const add = (gameId: string | null, minutes: number) => {
    if (!gameId || minutes <= 0) return;
    const g = gameHours.get(gameId) ?? { hours: 0, plays: 0 };
    g.hours += minutes / 60;
    g.plays += 1;
    gameHours.set(gameId, g);
  };
  const monthStart = now - 30 * DAY;
  for (const b of bookings) {
    if (b.status === 'CANCELLED' || b.start < monthStart) continue;
    add(b.gameId, (b.end - b.start) / MIN);
  }
  for (const s of sessions) {
    if (s.bookingId || s.start < monthStart) continue;
    add(s.gameId, ((s.endedAt ?? now) - s.start) / MIN - s.pausedSeconds / 60);
  }
  const totalGameHours = [...gameHours.values()].reduce((sum, g) => sum + g.hours, 0);
  const topGames = [...gameHours.entries()]
    .map(([gameId, g]) => {
      const game = games.find((x) => x.id === gameId);
      return { gameId, title: game?.title ?? 'Removed game', genre: game?.genre ?? '', hours: round2(g.hours), plays: g.plays, share: totalGameHours ? Math.round((g.hours / totalGameHours) * 100) : 0 };
    })
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 8);

  const sum = (f: (a: { gross: number; refunds: number; pending: number; settledCount: number }) => number) =>
    round2([...perBranch.values()].reduce((acc, a) => acc + f(a), 0));
  const occupied = openStations.filter((s) => s.status === 'OCCUPIED').length;

  return {
    scope,
    serverTime: new Date(now).toISOString(),
    storage: storageMode(),
    branches,
    kpis: {
      occupancy: openStations.length ? Math.round((occupied / openStations.length) * 100) : 0,
      occupied,
      openStations: openStations.length,
      maintenance: inScope.length - openStations.length,
      revenueToday: sum((a) => a.gross - a.refunds),
      grossToday: sum((a) => a.gross),
      refundsToday: sum((a) => a.refunds),
      pendingTab: sum((a) => a.pending),
      liveSessions: tabs.length,
      settledToday: sum((a) => a.settledCount),
      bookingsToday,
    },
    branchSummary: branches.map((b) => {
      const list = inScope.filter((s) => s.branchId === b.id && s.status !== 'MAINTENANCE');
      const agg = perBranch.get(b.id)!;
      return {
        branchId: b.id,
        name: b.name,
        city: b.city,
        occupancy: list.length ? Math.round((list.filter((s) => s.status === 'OCCUPIED').length / list.length) * 100) : 0,
        revenueToday: round2(agg.gross - agg.refunds),
        pendingTab: round2(agg.pending),
      };
    }),
    tiers,
    peakHours,
    topGames,
    gamesTracked: gameHours.size > 0,
    settled: live.settled,
    upcoming: live.upcoming,
  };
}

// ───────────────────────────── Catalog ─────────────────────────────

export async function getAdminCatalog() {
  return read((db, now) => ({
    branches: db.branches,
    stations: db.stations.map((s) => ({
      ...s,
      liveStatus: liveStatus(db, s, now),
      upcomingBookings: db.bookings.filter((b) => b.stationId === s.id && b.status === 'CONFIRMED' && Date.parse(b.endTime) > now).length,
    })),
    games: db.games,
    pricingRules: db.pricingRules,
    storage: storageMode(),
  }));
}

// ───────────────────────────── Branches ─────────────────────────────

export interface BranchInput {
  id?: string;
  name: string;
  city: string;
  address: string;
  timezone: string;
  open: string;
  close: string;
  /** percent, e.g. 18 */
  taxPercent: number;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

export async function saveBranch(input: BranchInput, ctx: Ctx) {
  if (toMin(input.close) <= toMin(input.open)) throw new StoreError('Closing time must be after opening time.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: input.timezone });
  } catch {
    throw new StoreError(`Unknown timezone “${input.timezone}”.`);
  }
  const taxRate = Math.round(input.taxPercent * 100) / 10_000;
  return write((db) => {
    const clash = db.branches.find((b) => b.name.toLowerCase() === input.name.toLowerCase() && b.id !== input.id);
    if (clash) throw new StoreError(`A branch called ${input.name} already exists.`, 409);
    const fields = {
      name: input.name,
      city: input.city,
      address: input.address,
      timezone: input.timezone,
      operatingHours: { open: input.open, close: input.close },
      taxRate,
    };
    if (input.id) {
      const b = db.branches.find((x) => x.id === input.id);
      if (!b) throw new StoreError('Branch not found', 404);
      if (b.taxRate !== taxRate && !ctx.manager) throw pinRequired('change the tax rate');
      Object.assign(b, fields);
      return b;
    }
    let slug = slugify(`${input.city}-${input.name}`) || id('branch');
    while (db.branches.some((b) => b.slug === slug)) slug = `${slug}-${Math.floor(Math.random() * 90 + 10)}`;
    const branch: Branch = { id: id('br'), slug, ...fields };
    db.branches.push(branch);
    return branch;
  });
}

export async function deleteBranch(branchId: string, ctx: Ctx) {
  if (!ctx.manager) throw pinRequired('delete a branch');
  return write((db) => {
    const b = db.branches.find((x) => x.id === branchId);
    if (!b) throw new StoreError('Branch not found', 404);
    const count = db.stations.filter((s) => s.branchId === branchId).length;
    if (count) throw new StoreError(`${b.name} still has ${count} station${count === 1 ? '' : 's'}. Remove them first.`, 409);
    if (db.branches.length === 1) throw new StoreError('You can’t delete your only branch.', 409);
    db.branches = db.branches.filter((x) => x.id !== branchId);
    db.pricingRules = db.pricingRules.filter((r) => r.branchId !== branchId);
    return { deleted: branchId };
  });
}

// ───────────────────────────── Stations ─────────────────────────────

export interface StationInput {
  id?: string;
  branchId: string;
  name: string;
  category: StationCategory;
  specs: string;
  hourlyRate?: number;
  extraControllerRate?: number;
  maintenance: boolean;
  installedGames: string[];
}

function baseRateFor(db: Db, branchId: string, category: StationCategory) {
  return (
    db.pricingRules.find((r) => r.type === 'BASE_RATE' && r.active && r.branchId === branchId && r.category === category) ??
    db.pricingRules.find((r) => r.type === 'BASE_RATE' && r.active && !r.branchId && r.category === category)
  );
}

function assertCanMaintain(db: Db, station: Station) {
  if (activeSessions(db).some((s) => s.stationId === station.id)) {
    throw new StoreError(`${station.name} has a running session. Settle it on the POS before starting maintenance.`, 409);
  }
}

const upcomingOn = (db: Db, stationId: string, now: number) =>
  db.bookings.filter((b) => b.stationId === stationId && b.status === 'CONFIRMED' && Date.parse(b.endTime) > now).length;

export async function saveStation(input: StationInput, ctx: Ctx) {
  return write((db, now) => {
    if (!db.branches.some((b) => b.id === input.branchId)) throw new StoreError('Branch not found', 404);
    const clash = db.stations.find(
      (s) => s.branchId === input.branchId && s.name.toLowerCase() === input.name.toLowerCase() && s.id !== input.id,
    );
    if (clash) throw new StoreError(`This branch already has a station called ${input.name}.`, 409);
    const known = new Set(db.games.map((g) => g.id));
    const installedGames = [...new Set(input.installedGames)].filter((g) => known.has(g));
    const base = baseRateFor(db, input.branchId, input.category);
    const status = input.maintenance ? ('MAINTENANCE' as const) : ('AVAILABLE' as const);

    if (input.id) {
      const s = db.stations.find((x) => x.id === input.id);
      if (!s) throw new StoreError('Station not found', 404);
      if (s.branchId !== input.branchId && activeSessions(db).some((x) => x.stationId === s.id)) {
        throw new StoreError('Settle the running session before moving this station to another branch.', 409);
      }
      if (s.branchId !== input.branchId && upcomingOn(db, s.id, now)) {
        throw new StoreError('This station has upcoming bookings, so it can’t move to another branch yet.', 409);
      }
      const hourlyRate = input.hourlyRate ?? s.hourlyRate;
      const extraControllerRate = input.extraControllerRate ?? s.extraControllerRate;
      if ((hourlyRate !== s.hourlyRate || extraControllerRate !== s.extraControllerRate) && !ctx.manager) {
        throw pinRequired('override a station rate');
      }
      if (status === 'MAINTENANCE' && s.status !== 'MAINTENANCE') assertCanMaintain(db, s);
      Object.assign(s, { branchId: input.branchId, name: input.name, category: input.category, specs: input.specs, hourlyRate, extraControllerRate, status, installedGames });
      return { station: s, upcomingBookings: status === 'MAINTENANCE' ? upcomingOn(db, s.id, now) : 0 };
    }
    const hourlyRate = input.hourlyRate ?? base?.baseHourlyRate;
    if (hourlyRate == null) throw new StoreError('Set an hourly rate, or add a base rate for this category first.');
    const station: Station = {
      id: id('st'),
      branchId: input.branchId,
      name: input.name,
      category: input.category,
      specs: input.specs,
      hourlyRate,
      extraControllerRate: input.extraControllerRate ?? base?.extraControllerRate ?? 0,
      status,
      installedGames,
    };
    db.stations.push(station);
    return { station, upcomingBookings: 0 };
  });
}

export async function setMaintenance(stationId: string, on: boolean) {
  return write((db, now) => {
    const s = db.stations.find((x) => x.id === stationId);
    if (!s) throw new StoreError('Station not found', 404);
    if (on && s.status !== 'MAINTENANCE') assertCanMaintain(db, s);
    s.status = on ? 'MAINTENANCE' : 'AVAILABLE';
    return { station: s, upcomingBookings: on ? upcomingOn(db, s.id, now) : 0 };
  });
}

export async function deleteStation(stationId: string, ctx: Ctx) {
  if (!ctx.manager) throw pinRequired('delete a station');
  return write((db, now) => {
    const s = db.stations.find((x) => x.id === stationId);
    if (!s) throw new StoreError('Station not found', 404);
    if (activeSessions(db).some((x) => x.stationId === s.id)) throw new StoreError(`${s.name} has a running session.`, 409);
    if (upcomingOn(db, s.id, now)) throw new StoreError(`${s.name} has upcoming bookings. Cancel or move them first.`, 409);
    // Stations with past bookings or sessions are kept by the database (history); the driver reports it.
    if (db.bookings.some((b) => b.stationId === s.id) || db.sessions.some((x) => x.stationId === s.id)) {
      throw new StoreError(`${s.name} has booking history, so it can't be deleted. Put it into maintenance instead.`, 409);
    }
    db.stations = db.stations.filter((x) => x.id !== stationId);
    return { deleted: stationId };
  });
}

// ───────────────────────────── Games ─────────────────────────────

export interface GameInput {
  id?: string;
  title: string;
  genre: string;
  platforms: StationCategory[];
  maxPlayers: number;
  coverImage: string | null;
  /** When given, the game is installed on exactly these stations */
  stationIds?: string[];
}

export async function saveGame(input: GameInput) {
  return write((db) => {
    const clash = db.games.find((g) => g.title.toLowerCase() === input.title.toLowerCase() && g.id !== input.id);
    if (clash) throw new StoreError(`${input.title} is already in the catalog.`, 409);
    const fields = { title: input.title, genre: input.genre, platforms: input.platforms, maxPlayers: input.maxPlayers, coverImage: input.coverImage || null };
    let game: Game;
    if (input.id) {
      const g = db.games.find((x) => x.id === input.id);
      if (!g) throw new StoreError('Game not found', 404);
      Object.assign(g, fields);
      game = g;
    } else {
      game = { id: id('g'), ...fields };
      db.games.push(game);
    }
    if (input.stationIds) {
      const want = new Set(input.stationIds);
      for (const s of db.stations) {
        const has = s.installedGames.includes(game.id);
        if (want.has(s.id) && !has) s.installedGames = [...s.installedGames, game.id];
        if (!want.has(s.id) && has) s.installedGames = s.installedGames.filter((x) => x !== game.id);
      }
    }
    return game;
  });
}

export async function deleteGame(gameId: string, ctx: Ctx) {
  if (!ctx.manager) throw pinRequired('delete a game');
  return write((db) => {
    if (!db.games.some((g) => g.id === gameId)) throw new StoreError('Game not found', 404);
    for (const s of db.stations) {
      if (s.installedGames.includes(gameId)) s.installedGames = s.installedGames.filter((x) => x !== gameId);
    }
    db.games = db.games.filter((g) => g.id !== gameId);
    return { deleted: gameId };
  });
}

export async function assignGames(input: { gameIds: string[]; stationIds: string[]; mode: 'add' | 'remove' }) {
  return write((db) => {
    const games = new Set(input.gameIds.filter((g) => db.games.some((x) => x.id === g)));
    let changed = 0;
    for (const s of db.stations) {
      if (!input.stationIds.includes(s.id)) continue;
      const before = s.installedGames.length;
      s.installedGames =
        input.mode === 'add' ? [...new Set([...s.installedGames, ...games])] : s.installedGames.filter((g) => !games.has(g));
      if (s.installedGames.length !== before) changed++;
    }
    return { stationsChanged: changed };
  });
}

// ───────────────────────────── Pricing rules ─────────────────────────────

export type PricingRuleInput = Omit<PricingRule, 'id'> & { id?: string };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;

function validateRule(r: PricingRuleInput) {
  if ((r.startTime && !HHMM.test(r.startTime)) || (r.endTime && !HHMM.test(r.endTime))) throw new StoreError('Times must look like 18:00.');
  if (!!r.startTime !== !!r.endTime) throw new StoreError('Give both a start and an end time, or neither.');
  if (r.startTime && r.startTime === r.endTime) throw new StoreError('Start and end time can’t be the same.');
  switch (r.type) {
    case 'BASE_RATE':
      if (!r.category) throw new StoreError('A base rate needs a station category.');
      if (r.baseHourlyRate == null || r.baseHourlyRate <= 0) throw new StoreError('Set the base hourly rate.');
      break;
    case 'PEAK_HOUR':
    case 'HAPPY_HOUR':
      if (!r.adjustmentValue) throw new StoreError('Set the adjustment, e.g. +25 or −20.');
      if (r.adjustmentType === 'PERCENT' && r.adjustmentValue <= -100) throw new StoreError('A discount can’t be 100% or more.');
      if (!r.startTime && !r.daysOfWeek.length) throw new StoreError('Pick days or a time window, otherwise this applies all the time.');
      break;
    case 'GROUP_PACKAGE':
      if ((r.minHours ?? 0) < 1 || (r.minStations ?? 0) < 2) throw new StoreError('Packages need at least 1 hour and 2 stations.');
      if (r.adjustmentType === 'FLAT' && r.adjustmentValue <= 0) throw new StoreError('Set the package rate per station-hour.');
      break;
  }
}

/** Saving a base rate updates the matching stations' rates in the same transaction. */
function syncBaseRate(db: Db, r: PricingRule) {
  if (r.type !== 'BASE_RATE' || !r.active || !r.category || r.baseHourlyRate == null) return 0;
  let n = 0;
  for (const s of db.stations) {
    if (s.category !== r.category) continue;
    if (r.branchId ? s.branchId !== r.branchId : baseRateFor(db, s.branchId, s.category)?.id !== r.id) continue;
    s.hourlyRate = r.baseHourlyRate;
    s.extraControllerRate = r.extraControllerRate ?? s.extraControllerRate;
    n++;
  }
  return n;
}

export async function savePricingRule(input: PricingRuleInput, ctx: Ctx) {
  if (!ctx.manager) throw pinRequired('change pricing');
  validateRule(input);
  return write((db) => {
    if (input.branchId && !db.branches.some((b) => b.id === input.branchId)) throw new StoreError('Branch not found', 404);
    if (input.type === 'BASE_RATE') {
      const dup = db.pricingRules.find(
        (r) => r.type === 'BASE_RATE' && r.id !== input.id && r.branchId === input.branchId && r.category === input.category,
      );
      if (dup) throw new StoreError(`“${dup.name}” already sets this rate. Edit that one instead.`, 409);
    }
    const clean: Omit<PricingRule, 'id'> = {
      branchId: input.branchId,
      category: input.category,
      name: input.name,
      type: input.type,
      adjustmentType: input.type === 'BASE_RATE' ? 'FLAT' : input.adjustmentType,
      adjustmentValue: input.type === 'BASE_RATE' ? 0 : input.adjustmentValue,
      baseHourlyRate: input.type === 'BASE_RATE' ? input.baseHourlyRate : null,
      extraControllerRate: input.type === 'BASE_RATE' ? (input.extraControllerRate ?? 0) : null,
      minHours: input.type === 'GROUP_PACKAGE' ? input.minHours : null,
      minStations: input.type === 'GROUP_PACKAGE' ? input.minStations : null,
      startTime: input.type === 'PEAK_HOUR' || input.type === 'HAPPY_HOUR' ? input.startTime : null,
      endTime: input.type === 'PEAK_HOUR' || input.type === 'HAPPY_HOUR' ? input.endTime : null,
      daysOfWeek: input.type === 'PEAK_HOUR' || input.type === 'HAPPY_HOUR' ? [...new Set(input.daysOfWeek)].sort() : [],
      active: input.active,
    };
    let rule: PricingRule;
    if (input.id) {
      const r = db.pricingRules.find((x) => x.id === input.id);
      if (!r) throw new StoreError('Rule not found', 404);
      Object.assign(r, clean);
      rule = r;
    } else {
      rule = { id: id('pr'), ...clean };
      db.pricingRules.push(rule);
    }
    return { rule, stationsUpdated: syncBaseRate(db, rule) };
  });
}

export async function deletePricingRule(ruleId: string, ctx: Ctx) {
  if (!ctx.manager) throw pinRequired('change pricing');
  return write((db) => {
    if (!db.pricingRules.some((r) => r.id === ruleId)) throw new StoreError('Rule not found', 404);
    db.pricingRules = db.pricingRules.filter((r) => r.id !== ruleId);
    return { deleted: ruleId };
  });
}

// ───────────────────────────── Refunds ─────────────────────────────

function creditWallet(db: Db, userId: string, amount: number, note: string, now: number) {
  const user = db.users.find((u) => u.id === userId);
  if (!user) return;
  user.walletBalance = round2(user.walletBalance + amount);
  db.walletTransactions.push({ id: id('wt'), userId, amount, type: 'TOPUP', note, createdAt: new Date(now).toISOString() });
}

/** Refunds everything collected when a session was settled (last 48 hours), back to the same methods. */
export async function refundSession(sessionId: string, ctx: Ctx) {
  if (!ctx.manager) throw pinRequired('refund a session');
  return write((db, now) => {
    const s: PlaySession | undefined = db.sessions.find((x) => x.id === sessionId);
    if (!s || !s.endedAt) throw new StoreError('Only settled sessions from the last 48 hours can be refunded.', 404);
    if (s.refundedAt) throw new StoreError('This session was already refunded.', 409);
    const collected = s.payments.filter((p) => p.amount > 0);
    const amount = round2(collected.reduce((sum, p) => sum + p.amount, 0));
    if (amount <= 0) throw new StoreError('Nothing was collected at the counter for this session (it was prepaid online).', 409);
    for (const p of collected) {
      s.payments.push({ method: p.method, amount: -p.amount, userId: p.userId ?? null });
      if (p.method === 'WALLET' && p.userId) creditWallet(db, p.userId, p.amount, `Refund · session ${s.id}`, now);
    }
    s.refundedAt = new Date(now).toISOString();
    s.refundAmount = amount;
    return { sessionId: s.id, refunded: amount };
  });
}

/** Cancels a confirmed booking that hasn't started and refunds its prepayment. */
export async function cancelBooking(bookingId: string, ctx: Ctx) {
  if (!ctx.manager) throw pinRequired('cancel and refund a booking');
  return write((db, now) => {
    const b = db.bookings.find((x) => x.id === bookingId);
    if (!b || b.status !== 'CONFIRMED') throw new StoreError('Only confirmed bookings that haven’t checked in can be cancelled.', 409);
    b.status = 'CANCELLED';
    if (b.paymentStatus === 'PAID') {
      b.paymentStatus = 'REFUNDED';
      b.refundedAt = new Date(now).toISOString();
      if (b.paymentMethod === 'WALLET' && b.userId) creditWallet(db, b.userId, b.totalAmount, `Refund · booking ${b.code}`, now);
    }
    return { bookingId: b.id, refunded: b.paymentStatus === 'REFUNDED' ? b.totalAmount : 0 };
  });
}