// Domain types mirroring prisma/schema.prisma. Dates travel as ISO strings, money as numbers (INR).

export const STATION_CATEGORIES = ['PS5', 'PC_VIP', 'PC_STANDARD', 'VR', 'SIM_RACING'] as const;
export type StationCategory = (typeof STATION_CATEGORIES)[number];
export type StationStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'MAINTENANCE';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED';
export const PAYMENT_METHODS = ['CASH', 'CARD', 'UPI', 'WALLET'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type WalletTransactionType = 'TOPUP' | 'DEBIT' | 'BONUS';

export const CATEGORY_LABEL: Record<StationCategory, string> = {
  PS5: 'PlayStation 5',
  PC_VIP: 'VIP PC',
  PC_STANDARD: 'Standard PC',
  VR: 'VR Pod',
  SIM_RACING: 'Sim Racing',
};

export interface Branch {
  id: string;
  slug: string;
  name: string;
  address: string;
  city: string;
  timezone: string;
  operatingHours: { open: string; close: string };
  taxRate: number;
}

export interface Station {
  id: string;
  branchId: string;
  name: string;
  category: StationCategory;
  specs: string;
  hourlyRate: number;
  extraControllerRate: number;
  status: StationStatus;
  installedGames: string[];
}

export interface Game {
  id: string;
  title: string;
  genre: string;
  coverImage: string | null;
  maxPlayers: number;
  platforms: StationCategory[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  walletBalance: number;
}

export interface FnbLine {
  itemId: string;
  name: string;
  unitPrice: number;
  qty: number;
}

export interface MenuItem {
  id: string;
  name: string;
  category: 'DRINK' | 'SNACK' | 'MEAL';
  price: number;
}

export const PRICING_RULE_TYPES = ['BASE_RATE', 'PEAK_HOUR', 'HAPPY_HOUR', 'GROUP_PACKAGE'] as const;
export type PricingRuleType = (typeof PRICING_RULE_TYPES)[number];
export type AdjustmentType = 'PERCENT' | 'FLAT';

export const RULE_TYPE_LABEL: Record<PricingRuleType, string> = {
  BASE_RATE: 'Base rate',
  PEAK_HOUR: 'Peak hour',
  HAPPY_HOUR: 'Happy hour',
  GROUP_PACKAGE: 'Group package',
};

export interface PricingRule {
  id: string;
  /** null = every branch */
  branchId: string | null;
  /** null = every station category */
  category: StationCategory | null;
  name: string;
  type: PricingRuleType;
  adjustmentType: AdjustmentType;
  /** PERCENT: 25 = +25%, -20 = -20%. FLAT: ₹ per station-hour (package rate for GROUP_PACKAGE). */
  adjustmentValue: number;
  baseHourlyRate: number | null;
  extraControllerRate: number | null;
  minHours: number | null;
  minStations: number | null;
  startTime: string | null;
  endTime: string | null;
  /** 0 = Sunday … 6 = Saturday; empty = every day */
  daysOfWeek: number[];
  active: boolean;
}

export interface Booking {
  id: string;
  code: string;
  branchId: string;
  stationId: string;
  userId: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  startTime: string;
  endTime: string;
  playerCount: number;
  extraControllers: number;
  snacks: FnbLine[];
  status: BookingStatus;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  gameId: string | null;
  /** Stations booked together in one checkout */
  groupSize: number;
  refundedAt: string | null;
  createdAt: string;
}

export interface Payment {
  method: PaymentMethod;
  amount: number;
  userId?: string | null;
}

export interface PlaySession {
  id: string;
  bookingId: string | null;
  branchId: string;
  stationId: string;
  customerName: string;
  playerCount: number;
  extraControllers: number;
  actualStartTime: string;
  scheduledEndTime: string | null;
  pausedAt: string | null;
  accumulatedPauseSeconds: number;
  fnbItems: FnbLine[];
  endedAt: string | null;
  finalBillAmount: number | null;
  gameId: string | null;
  refundedAt: string | null;
  refundAmount: number | null;
  payments: Payment[];
}

export interface WalletTransaction {
  id: string;
  userId: string;
  amount: number;
  type: WalletTransactionType;
  note: string | null;
  createdAt: string;
}

// ───────────────────────────── Time helpers ─────────────────────────────

const MINUTE = 60_000;

function zonedParts(tz: string, date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  }).formatToParts(date);
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(m.weekday);
  return {
    year: Number(m.year),
    month: Number(m.month),
    day: Number(m.day),
    hour: Number(m.hour),
    minute: Number(m.minute),
    second: Number(m.second),
    weekday,
  };
}

function tzOffsetMinutes(tz: string, date: Date) {
  const p = zonedParts(tz, date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / MINUTE);
}

/** "2026-12-13" + "18:30" in Asia/Kolkata → UTC Date */
export function zonedToUtc(day: string, hhmm: string, tz: string): Date {
  const [y, mo, d] = day.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  return new Date(guess - tzOffsetMinutes(tz, new Date(guess)) * MINUTE);
}

/** Today's date (YYYY-MM-DD) in a timezone */
export function localDay(tz: string, date = new Date()): string {
  const p = zonedParts(tz, date);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function localClock(tz: string, date: Date): { minutes: number; weekday: number } {
  const p = zonedParts(tz, date);
  return { minutes: p.hour * 60 + p.minute, weekday: p.weekday };
}

export function formatLocalTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true }).format(
    new Date(iso),
  );
}

export function formatLocalDate(iso: string, tz: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(iso),
  );
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// ───────────────────────────── Pricing ─────────────────────────────

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Does a rule cover this branch and station category? */
export function ruleCovers(r: PricingRule, branchId: string, category: StationCategory) {
  return r.active && (!r.branchId || r.branchId === branchId) && (!r.category || r.category === category);
}

/** Is a PEAK_HOUR / HAPPY_HOUR rule in effect at this instant (branch local time)? */
export function windowActive(r: PricingRule, date: Date, branch: Branch) {
  if (r.type !== 'PEAK_HOUR' && r.type !== 'HAPPY_HOUR') return false;
  const { minutes, weekday } = localClock(branch.timezone, date);
  if (r.startTime && r.endTime) {
    const s = toMinutes(r.startTime);
    const e = toMinutes(r.endTime);
    const inWindow = s <= e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
    if (!inWindow) return false;
    // A window that crosses midnight belongs to the day it started on.
    const day = s > e && minutes < e ? (weekday + 6) % 7 : weekday;
    return !r.daysOfWeek.length || r.daysOfWeek.includes(day);
  }
  return !r.daysOfWeek.length || r.daysOfWeek.includes(weekday);
}

/** "+25%", "−20%", "+₹50/h", "₹150/h" */
export function adjustmentLabel(r: Pick<PricingRule, 'type' | 'adjustmentType' | 'adjustmentValue'>) {
  const v = r.adjustmentValue;
  if (r.type === 'GROUP_PACKAGE' && r.adjustmentType === 'FLAT') return `₹${v}/station-h`;
  const sign = v > 0 ? '+' : v < 0 ? '−' : '±';
  return r.adjustmentType === 'PERCENT' ? `${sign}${Math.abs(v)}%` : `${sign}₹${Math.abs(v)}/h`;
}

export function scheduleLabel(r: Pick<PricingRule, 'daysOfWeek' | 'startTime' | 'endTime'>) {
  const days = r.daysOfWeek.length === 0 || r.daysOfWeek.length === 7 ? 'Every day' : daysLabel(r.daysOfWeek);
  return r.startTime && r.endTime ? `${days} · ${r.startTime}–${r.endTime}` : days;
}

function daysLabel(days: number[]) {
  // Monday-first order, contiguous runs collapsed: [5,6,0] → "Fri–Sun"
  const order = [1, 2, 3, 4, 5, 6, 0];
  const idx = order.map((d) => days.includes(d));
  const runs: string[] = [];
  for (let i = 0; i < 7; i++) {
    if (!idx[i]) continue;
    let j = i;
    while (j + 1 < 7 && idx[j + 1]) j++;
    runs.push(j - i >= 2 ? `${DAY_SHORT[order[i]]}–${DAY_SHORT[order[j]]}` : order.slice(i, j + 1).map((d) => DAY_SHORT[d]).join(', '));
    i = j;
  }
  return runs.join(', ');
}

/** Best GROUP_PACKAGE rule for a booking of `stations` stations × `minutes`, or null. */
export function groupPackageFor(station: Station, rules: PricingRule[], minutes: number, stations: number) {
  let best: { rule: PricingRule; hourly: number } | null = null;
  for (const r of rules) {
    if (r.type !== 'GROUP_PACKAGE' || !ruleCovers(r, station.branchId, station.category)) continue;
    if (minutes < (r.minHours ?? 3) * 60 || stations < (r.minStations ?? 2)) continue;
    const hourly = r.adjustmentType === 'FLAT' ? r.adjustmentValue : station.hourlyRate * (1 + r.adjustmentValue / 100);
    if (!best || hourly < best.hourly) best = { rule: r, hourly: Math.max(0, hourly) };
  }
  return best;
}

export interface TimeCharge {
  amount: number;
  /** minutes billed above the base rate */
  peakMinutes: number;
  /** minutes billed below the base rate */
  discountMinutes: number;
  /** "60 min Weekend prime +25% · Party pack ₹150/station-h" */
  detail: string | null;
  packageName: string | null;
}

/**
 * Time charge for one station over [start, start+minutes), priced per 15-minute slice.
 * A qualifying group package replaces the hourly rate (and the time windows); otherwise every
 * PEAK_HOUR / HAPPY_HOUR rule active in a slice applies: percentages add up, flat ₹/h adjustments add up.
 */
export function timeCharge(
  station: Station,
  branch: Branch,
  rules: PricingRule[],
  start: Date,
  minutes: number,
  groupSize = 1,
): TimeCharge {
  const pkg = groupPackageFor(station, rules, minutes, groupSize);
  if (pkg) {
    return {
      amount: round2((pkg.hourly / 60) * minutes),
      peakMinutes: 0,
      discountMinutes: pkg.hourly < station.hourlyRate ? minutes : 0,
      detail: `${pkg.rule.name} · ${adjustmentLabel(pkg.rule)} (${groupSize} stations)`,
      packageName: pkg.rule.name,
    };
  }
  const windows = rules.filter(
    (r) => (r.type === 'PEAK_HOUR' || r.type === 'HAPPY_HOUR') && ruleCovers(r, branch.id, station.category),
  );
  const slice = 15;
  let total = 0;
  let peakMinutes = 0;
  let discountMinutes = 0;
  const used = new Map<string, { rule: PricingRule; minutes: number }>();
  for (let t = 0; t < minutes; t += slice) {
    const len = Math.min(slice, minutes - t);
    const at = new Date(start.getTime() + t * MINUTE);
    let pct = 0;
    let flat = 0;
    for (const r of windows) {
      if (!windowActive(r, at, branch)) continue;
      if (r.adjustmentType === 'PERCENT') pct += r.adjustmentValue;
      else flat += r.adjustmentValue;
      const u = used.get(r.id) ?? { rule: r, minutes: 0 };
      u.minutes += len;
      used.set(r.id, u);
    }
    const rate = Math.max(0, station.hourlyRate * (1 + pct / 100) + flat);
    if (rate > station.hourlyRate) peakMinutes += len;
    if (rate < station.hourlyRate) discountMinutes += len;
    total += (rate / 60) * len;
  }
  const detail = [...used.values()].map((u) => `${u.minutes} min ${u.rule.name} ${adjustmentLabel(u.rule)}`).join(' · ');
  return { amount: round2(total), peakMinutes, discountMinutes, detail: detail || null, packageName: null };
}

export interface QuoteLine {
  label: string;
  amount: number;
  detail?: string;
}

export interface Quote {
  lines: QuoteLine[];
  subtotal: number;
  tax: number;
  total: number;
}

export function buildQuote(lines: QuoteLine[], taxRate: number): Quote {
  const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  const tax = round2(subtotal * taxRate);
  return { lines, subtotal, tax, total: round2(subtotal + tax) };
}

export function bookingQuote(args: {
  station: Station;
  branch: Branch;
  rules: PricingRule[];
  start: Date;
  minutes: number;
  extraControllers: number;
  snacks: FnbLine[];
  /** Stations booked together in the checkout (qualifies group packages) */
  groupSize?: number;
  /** How many of those stations this quote covers: groupSize for the checkout, 1 per booking record */
  stations?: number;
}): Quote & { peak: boolean; deal: boolean } {
  const { station, branch, rules, start, minutes, extraControllers, snacks } = args;
  const groupSize = args.groupSize ?? 1;
  const count = args.stations ?? groupSize;
  const time = timeCharge(station, branch, rules, start, minutes, groupSize);
  const lines: QuoteLine[] = [
    {
      label: `${count > 1 ? `${CATEGORY_LABEL[station.category]} × ${count}` : station.name} · ${minutes / 60}h`,
      amount: round2(time.amount * count),
      detail: time.detail ?? undefined,
    },
  ];
  if (extraControllers > 0) {
    lines.push({
      label: `Extra controllers × ${extraControllers}`,
      amount: round2(extraControllers * station.extraControllerRate * (minutes / 60)),
    });
  }
  for (const s of snacks) lines.push({ label: `${s.name} × ${s.qty}`, amount: round2(s.unitPrice * s.qty) });
  return { ...buildQuote(lines, branch.taxRate), peak: time.peakMinutes > 0, deal: time.discountMinutes > 0 };
}

// ───────────────────────────── Live session math ─────────────────────────────

export function pausedSecondsNow(s: PlaySession, now: number) {
  return s.accumulatedPauseSeconds + (s.pausedAt ? Math.max(0, (now - Date.parse(s.pausedAt)) / 1000) : 0);
}

/** Seconds of play so far (excludes pauses). */
export function elapsedSeconds(s: PlaySession, now: number) {
  return Math.max(0, (now - Date.parse(s.actualStartTime)) / 1000 - pausedSecondsNow(s, now));
}

/** Seconds left on a fixed session (negative = overtime). null for open-ended. */
export function remainingSeconds(s: PlaySession, now: number): number | null {
  if (!s.scheduledEndTime) return null;
  const effectiveEnd = Date.parse(s.scheduledEndTime) + pausedSecondsNow(s, now) * 1000;
  return (effectiveEnd - now) / 1000;
}

export function sessionBill(args: {
  session: PlaySession;
  station: Station;
  branch: Branch;
  rules: PricingRule[];
  booking: Booking | null;
  now: number;
}): Quote & { billableMinutes: number; prepaid: number; due: number } {
  const { session, station, branch, rules, booking, now } = args;
  const playedMin = elapsedSeconds(session, now) / 60;
  let billableMinutes: number;
  if (session.scheduledEndTime) {
    const scheduledMin =
      (Date.parse(session.scheduledEndTime) - Date.parse(session.actualStartTime)) / MINUTE;
    // Fixed sessions bill the booked time, plus overtime rounded up to 5 minutes.
    billableMinutes = Math.max(scheduledMin, Math.ceil(playedMin / 5) * 5);
  } else {
    // Open-ended: actual time rounded up to 15 minutes, 30 minute minimum.
    billableMinutes = Math.max(30, Math.ceil(playedMin / 15) * 15);
  }
  billableMinutes = Math.round(billableMinutes);
  const start = new Date(session.actualStartTime);
  const time = timeCharge(station, branch, rules, start, billableMinutes, booking?.groupSize ?? 1);
  const h = Math.floor(billableMinutes / 60);
  const m = billableMinutes % 60;
  const lines: QuoteLine[] = [
    {
      label: `Play time · ${h}h ${String(m).padStart(2, '0')}m`,
      amount: time.amount,
      detail: `${station.name} @ ₹${station.hourlyRate}/h${time.detail ? ` · ${time.detail}` : ''}`,
    },
  ];
  if (session.extraControllers > 0) {
    lines.push({
      label: `Extra controllers × ${session.extraControllers}`,
      amount: round2(session.extraControllers * station.extraControllerRate * (billableMinutes / 60)),
    });
  }
  for (const f of session.fnbItems) lines.push({ label: `${f.name} × ${f.qty}`, amount: round2(f.unitPrice * f.qty) });
  const quote = buildQuote(lines, branch.taxRate);
  const prepaid = booking && booking.paymentStatus === 'PAID' ? booking.totalAmount : 0;
  return { ...quote, billableMinutes, prepaid, due: round2(Math.max(0, quote.total - prepaid)) };
}

export function formatINR(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

export function formatClock(totalSeconds: number) {
  const s = Math.floor(Math.abs(totalSeconds));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}