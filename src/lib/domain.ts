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

export interface PricingRule {
  id: string;
  branchId: string | null;
  name: string;
  kind: 'PEAK_HOURS' | 'WEEKEND';
  multiplier: number;
  startTime: string | null;
  endTime: string | null;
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

/** Multiplier active at an instant for a branch (rules stack multiplicatively). */
export function multiplierAt(date: Date, branch: Branch, rules: PricingRule[]): number {
  const { minutes, weekday } = localClock(branch.timezone, date);
  let m = 1;
  for (const r of rules) {
    if (!r.active || (r.branchId && r.branchId !== branch.id)) continue;
    if (r.daysOfWeek.length && !r.daysOfWeek.includes(weekday)) continue;
    if (r.kind === 'PEAK_HOURS' && r.startTime && r.endTime) {
      const s = toMinutes(r.startTime);
      const e = toMinutes(r.endTime);
      const inWindow = s <= e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
      if (!inWindow) continue;
    }
    m *= r.multiplier;
  }
  return m;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Time charge for a station over [start, start+minutes), priced per 15-minute slice. */
export function timeCharge(station: Station, branch: Branch, rules: PricingRule[], start: Date, minutes: number) {
  const slice = 15;
  let total = 0;
  let peakMinutes = 0;
  for (let t = 0; t < minutes; t += slice) {
    const len = Math.min(slice, minutes - t);
    const m = multiplierAt(new Date(start.getTime() + t * MINUTE), branch, rules);
    if (m > 1) peakMinutes += len;
    total += (station.hourlyRate / 60) * len * m;
  }
  return { amount: round2(total), peakMinutes };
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
}): Quote {
  const { station, branch, rules, start, minutes, extraControllers, snacks } = args;
  const time = timeCharge(station, branch, rules, start, minutes);
  const lines: QuoteLine[] = [
    {
      label: `${station.name} · ${minutes / 60}h`,
      amount: time.amount,
      detail: time.peakMinutes ? `${time.peakMinutes} min at peak/weekend rate` : undefined,
    },
  ];
  if (extraControllers > 0) {
    lines.push({
      label: `Extra controllers × ${extraControllers}`,
      amount: round2(extraControllers * station.extraControllerRate * (minutes / 60)),
    });
  }
  for (const s of snacks) lines.push({ label: `${s.name} × ${s.qty}`, amount: round2(s.unitPrice * s.qty) });
  return buildQuote(lines, branch.taxRate);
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
  const time = timeCharge(station, branch, rules, start, billableMinutes);
  const h = Math.floor(billableMinutes / 60);
  const m = billableMinutes % 60;
  const lines: QuoteLine[] = [
    {
      label: `Play time · ${h}h ${String(m).padStart(2, '0')}m`,
      amount: time.amount,
      detail: `${station.name} @ ₹${station.hourlyRate}/h${time.peakMinutes ? ` · ${time.peakMinutes} min peak/weekend` : ''}`,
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