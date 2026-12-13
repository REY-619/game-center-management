'use client';

import { CalendarDays, Check, ChevronLeft, CreditCard, Loader2, MapPin, Smartphone, Wallet } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Badge, Input, Label, Stepper } from '@/components/ui/primitives';
import {
  type Booking,
  type Branch,
  CATEGORY_LABEL,
  type Game,
  type MenuItem,
  type PricingRule,
  type Station,
  type StationCategory,
  bookingQuote,
  formatINR,
  formatLocalDate,
  formatLocalTime,
  localDay,
} from '@/lib/domain';
import { api, cn } from '@/lib/utils';

export interface Catalog {
  branches: Branch[];
  stations: Station[];
  games: Game[];
  menu: MenuItem[];
  pricingRules: PricingRule[];
  stats: { branchId: string; total: number; available: number; occupied: number }[];
  serverTime: string;
}

export interface BookingPrefill {
  branchId?: string;
  category?: StationCategory;
  stationId?: string;
  gameId?: string;
}

interface Slot {
  start: string;
  end: string;
  past: boolean;
  availableStationIds: string[];
  fromPrice: number | null;
  peak: boolean;
  deal: boolean;
}

const STEPS = ['Branch', 'Station', 'Date & time', 'Extras', 'Checkout'] as const;
const DURATIONS = [60, 90, 120, 180, 240];
const MAX_PLAYERS: Record<StationCategory, number> = { PS5: 4, PC_VIP: 1, PC_STANDARD: 1, VR: 1, SIM_RACING: 1 };

export function BookingDrawer({
  open,
  onOpenChange,
  catalog,
  prefill,
  onBooked,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  catalog: Catalog;
  prefill: BookingPrefill;
  onBooked: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Book a station" description="Five quick steps · instant QR ticket">
        {open ? <BookingFlow key={JSON.stringify(prefill)} catalog={catalog} prefill={prefill} onBooked={onBooked} /> : null}
      </SheetContent>
    </Dialog>
  );
}

function BookingFlow({ catalog, prefill, onBooked }: { catalog: Catalog; prefill: BookingPrefill; onBooked: () => void }) {
  const game = catalog.games.find((g) => g.id === prefill.gameId);
  const prefStation = catalog.stations.find((s) => s.id === prefill.stationId);

  const [step, setStep] = useState(prefStation ? 2 : prefill.branchId ? 1 : 0);
  const [branchId, setBranchId] = useState(prefStation?.branchId ?? prefill.branchId ?? '');
  const [category, setCategory] = useState<StationCategory | ''>(prefStation?.category ?? prefill.category ?? '');
  const [stationId, setStationId] = useState(prefStation?.id ?? '');
  const branch = catalog.branches.find((b) => b.id === branchId);
  const [date, setDate] = useState(() => localDay(branch?.timezone ?? 'Asia/Kolkata'));
  const [duration, setDuration] = useState(120);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [players, setPlayers] = useState(1);
  /** Stations booked side by side (category mode only); unlocks group packages */
  const [group, setGroup] = useState(1);
  const [controllers, setControllers] = useState(0);
  const [snacks, setSnacks] = useState<Record<string, number>>({});
  const [customer, setCustomer] = useState({ name: '', email: '', phone: '' });
  const [method, setMethod] = useState<'CARD' | 'UPI' | 'WALLET'>('CARD');
  const [card, setCard] = useState({ number: '4242 4242 4242 4242', exp: '12/28', cvc: '123' });
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<{ booking: Booking; bookings?: Booking[]; station: Station; stations?: Station[]; branch: Branch } | null>(null);

  const matchesGame = (s: Station) => !game || s.installedGames.includes(game.id);
  const branchStations = catalog.stations.filter((s) => s.branchId === branchId && matchesGame(s));
  const categories = [...new Set(branchStations.map((s) => s.category))];

  // Load slots whenever the window changes.
  useEffect(() => {
    if (step !== 2 || !branchId || (!category && !stationId)) return;
    let cancelled = false;
    setSlots(null);
    const qs = new URLSearchParams({ branchId, date, durationMinutes: String(duration) });
    if (stationId) qs.set('stationId', stationId);
    else if (category) qs.set('category', category);
    if (!stationId && group > 1) qs.set('stations', String(group));
    api<{ slots: Slot[] }>(`/api/availability?${qs}`)
      .then((r) => !cancelled && setSlots(r.slots))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [step, branchId, category, stationId, date, duration, group]);

  const groupCount = stationId ? 1 : group;
  const groupMax = Math.max(1, Math.min(8, branchStations.filter((s) => s.category === category && s.status !== 'MAINTENANCE').length));
  const quoteStation =
    catalog.stations.find((s) => s.id === stationId) ??
    catalog.stations.find((s) => s.id === slot?.availableStationIds[0]) ??
    branchStations.find((s) => s.category === category);
  const snackLines = catalog.menu
    .filter((m) => (snacks[m.id] ?? 0) > 0)
    .map((m) => ({ itemId: m.id, name: m.name, unitPrice: m.price, qty: snacks[m.id] }));
  const quote = useMemo(
    () =>
      branch && quoteStation && slot
        ? bookingQuote({ station: quoteStation, branch, rules: catalog.pricingRules, start: new Date(slot.start), minutes: duration, extraControllers: controllers, snacks: snackLines, groupSize: groupCount })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [branch, quoteStation, slot, duration, controllers, JSON.stringify(snackLines), catalog.pricingRules, groupCount],
  );

  const days = Array.from({ length: 7 }, (_, i) => localDay(branch?.timezone ?? 'Asia/Kolkata', new Date(Date.now() + i * 86_400_000)));

  async function pay() {
    if (!branch || !slot) return;
    setPaying(true);
    setError(null);
    try {
      await new Promise((r) => setTimeout(r, 900)); // gateway handshake
      const res = await api<{ booking: Booking; bookings: Booking[]; station: Station; stations: Station[]; branch: Branch }>('/api/bookings', {
        json: {
          branchId,
          stationId: groupCount > 1 ? undefined : stationId || slot.availableStationIds[0],
          category: category || undefined,
          stations: groupCount > 1 ? groupCount : undefined,
          gameId: game?.id,
          start: slot.start,
          durationMinutes: duration,
          playerCount: players,
          extraControllers: controllers,
          snacks: Object.entries(snacks).map(([itemId, qty]) => ({ itemId, qty })),
          customer: { ...customer, phone: customer.phone || undefined },
          payment: { method, cardNumber: method === 'CARD' ? card.number : undefined },
        },
      });
      setTicket(res);
      onBooked();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPaying(false);
    }
  }

  if (ticket) return <Ticket {...ticket} />;

  const canNext = [
    !!branchId,
    !!(category || stationId),
    !!slot,
    true,
    customer.name.trim().length >= 2 && /\S+@\S+\.\S+/.test(customer.email),
  ][step];

  return (
    <div className="flex min-h-full flex-col">
      {/* Progress */}
      <ol className="flex gap-1.5 px-6 pt-5">
        {STEPS.map((label, i) => (
          <li key={label} className="flex-1">
            <div className={cn('h-1 rounded-full transition-colors', i <= step ? 'bg-gradient-to-r from-cyan to-violet' : 'bg-surface-2')} />
            <span className={cn('mt-2 hidden text-[11px] uppercase tracking-wider sm:block', i === step ? 'text-foreground' : 'text-subtle')}>
              {i + 1}. {label}
            </span>
          </li>
        ))}
      </ol>

      {game ? (
        <div className="mx-6 mt-4 flex items-center gap-2 rounded-lg border border-violet/30 bg-violet/10 px-3 py-2 text-sm">
          <span className="text-violet">Filtered for</span>
          <strong>{game.title}</strong>
        </div>
      ) : null}

      <div className="flex-1 px-6 py-6">
        {step === 0 && (
          <div className="grid gap-3">
            {catalog.branches.map((b) => {
              const stat = catalog.stats.find((s) => s.branchId === b.id);
              const hasGame = catalog.stations.some((s) => s.branchId === b.id && matchesGame(s));
              return (
                <button
                  key={b.id}
                  disabled={!hasGame}
                  onClick={() => {
                    setBranchId(b.id);
                    setCategory('');
                    setStationId('');
                    setStep(1);
                  }}
                  className={cn(
                    'rounded-xl border p-4 text-left transition hover:border-cyan/50 disabled:opacity-40 cursor-pointer',
                    branchId === b.id ? 'border-cyan bg-cyan/5' : 'border-border bg-surface',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{b.name}</span>
                    <Badge tone="success">{stat?.available ?? 0} free now</Badge>
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                    <MapPin className="size-3.5" /> {b.address}, {b.city}
                  </p>
                  <p className="mt-1 font-mono text-xs text-subtle">
                    {b.operatingHours.open}–{b.operatingHours.close === '24:00' ? '00:00' : b.operatingHours.close}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {step === 1 && branch && (
          <div className="space-y-6">
            <div>
              <Label>Station type</Label>
              <div className="grid grid-cols-2 gap-2">
                {categories.map((c) => {
                  const list = branchStations.filter((s) => s.category === c && s.status !== 'MAINTENANCE');
                  const from = Math.min(...branchStations.filter((s) => s.category === c).map((s) => s.hourlyRate));
                  return (
                    <button
                      key={c}
                      disabled={!list.length}
                      onClick={() => {
                        setCategory(c);
                        setStationId('');
                      }}
                      className={cn(
                        'rounded-xl border p-3 text-left transition cursor-pointer disabled:opacity-40',
                        category === c && !stationId ? 'border-cyan bg-cyan/5' : 'border-border bg-surface hover:border-zinc-600',
                      )}
                    >
                      <div className="text-sm font-semibold">{CATEGORY_LABEL[c]}</div>
                      <div className="mt-1 text-xs text-muted">
                        {list.length} rig{list.length === 1 ? '' : 's'} · from <span className="font-mono">{formatINR(from)}/h</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <Label>Or pick a specific rig</Label>
              <div className="grid gap-2">
                {branchStations
                  .filter((s) => !category || s.category === category)
                  .map((s) => (
                    <button
                      key={s.id}
                      disabled={s.status === 'MAINTENANCE'}
                      onClick={() => {
                        setStationId(s.id);
                        setCategory(s.category);
                      }}
                      className={cn(
                        'flex items-center justify-between rounded-xl border px-4 py-3 text-left transition cursor-pointer disabled:opacity-40',
                        stationId === s.id ? 'border-cyan bg-cyan/5' : 'border-border bg-surface hover:border-zinc-600',
                      )}
                    >
                      <div>
                        <div className="text-sm font-medium">{s.name}</div>
                        <div className="text-xs text-muted">{s.specs}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-sm">{formatINR(s.hourlyRate)}/h</div>
                        <StatusDot status={s.status} />
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}

        {step === 2 && branch && (
          <div className="space-y-6">
            <div>
              <Label>Date</Label>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {days.map((d) => {
                  const iso = `${d}T12:00:00+05:30`;
                  return (
                    <button
                      key={d}
                      onClick={() => {
                        setDate(d);
                        setSlot(null);
                      }}
                      className={cn(
                        'min-w-16 rounded-xl border px-3 py-2 text-center transition cursor-pointer',
                        date === d ? 'border-cyan bg-cyan/10 text-foreground' : 'border-border bg-surface text-muted hover:text-foreground',
                      )}
                    >
                      <div className="text-[11px] uppercase">{formatLocalDate(iso, branch.timezone).split(' ')[0]}</div>
                      <div className="font-mono text-lg font-semibold">{d.slice(8)}</div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <Label>Duration</Label>
              <div className="flex flex-wrap gap-2">
                {DURATIONS.map((m) => (
                  <button
                    key={m}
                    onClick={() => {
                      setDuration(m);
                      setSlot(null);
                    }}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 font-mono text-sm transition cursor-pointer',
                      duration === m ? 'border-violet bg-violet/15 text-foreground' : 'border-border text-muted hover:text-foreground',
                    )}
                  >
                    {m / 60}h
                  </button>
                ))}
              </div>
            </div>
            {!stationId && groupMax > 1 ? (
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface p-4">
                <div>
                  <div className="text-sm font-medium">Stations side by side</div>
                  <div className="text-xs text-muted">Booking for a group? Party packages kick in on longer multi-station bookings.</div>
                </div>
                <Stepper
                  label="stations"
                  value={group}
                  min={1}
                  max={groupMax}
                  onChange={(n) => {
                    setGroup(n);
                    setSlot(null);
                  }}
                />
              </div>
            ) : null}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <Label className="mb-0">Start time</Label>
                <span className="flex items-center gap-3 text-[11px] text-subtle">
                  <span className="flex items-center gap-1.5">
                    <span className="size-1.5 rounded-full bg-violet" /> peak pricing
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-1.5 rounded-full bg-success" /> deal
                  </span>
                </span>
              </div>
              {!slots ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {Array.from({ length: 12 }, (_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-lg bg-surface" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {slots.map((s) => {
                    const disabled = s.past || s.availableStationIds.length === 0;
                    return (
                      <button
                        key={s.start}
                        disabled={disabled}
                        onClick={() => setSlot(s)}
                        title={s.past ? 'Already started' : disabled ? 'Fully booked' : `${s.availableStationIds.length} free`}
                        className={cn(
                          'relative h-14 rounded-lg border text-center transition cursor-pointer disabled:cursor-not-allowed',
                          slot?.start === s.start
                            ? 'border-cyan bg-cyan/15'
                            : disabled
                              ? 'border-border/50 bg-transparent text-subtle line-through opacity-40'
                              : 'border-border bg-surface hover:border-cyan/50',
                        )}
                      >
                        <div className="font-mono text-sm">{formatLocalTime(s.start, branch.timezone)}</div>
                        {!disabled && s.fromPrice !== null ? (
                          <div className="font-mono text-[10px] text-muted">{formatINR(s.fromPrice)}</div>
                        ) : null}
                        {s.peak && !disabled ? <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-violet" /> : null}
                        {s.deal && !s.peak && !disabled ? <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-success" /> : null}
                      </button>
                    );
                  })}
                  {slots.length === 0 ? <p className="col-span-full text-sm text-muted">No slots for this duration.</p> : null}
                </div>
              )}
            </div>
          </div>
        )}

        {step === 3 && quoteStation && (
          <div className="space-y-6">
            <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-4">
              <div>
                <div className="text-sm font-medium">Players</div>
                <div className="text-xs text-muted">Up to {MAX_PLAYERS[quoteStation.category]} on {CATEGORY_LABEL[quoteStation.category]}</div>
              </div>
              <Stepper label="players" value={players} min={1} max={MAX_PLAYERS[quoteStation.category]} onChange={setPlayers} />
            </div>
            {quoteStation.extraControllerRate > 0 ? (
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-4">
                <div>
                  <div className="text-sm font-medium">Extra controllers</div>
                  <div className="font-mono text-xs text-muted">{formatINR(quoteStation.extraControllerRate)}/h each</div>
                </div>
                <Stepper label="controllers" value={controllers} max={3} onChange={setControllers} />
              </div>
            ) : null}
            <div>
              <Label>Pre-order snacks</Label>
              <div className="divide-y divide-border rounded-xl border border-border bg-surface">
                {catalog.menu.map((m) => (
                  <div key={m.id} className="flex items-center justify-between px-4 py-2.5">
                    <div>
                      <div className="text-sm">{m.name}</div>
                      <div className="font-mono text-xs text-muted">{formatINR(m.price)}</div>
                    </div>
                    <Stepper label={m.name} value={snacks[m.id] ?? 0} max={10} onChange={(n) => setSnacks((s) => ({ ...s, [m.id]: n }))} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 4 && quote && branch && slot && quoteStation && (
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-sm text-muted">
                <CalendarDays className="size-4 text-cyan" />
                {formatLocalDate(slot.start, branch.timezone)} · {formatLocalTime(slot.start, branch.timezone)}–
                {formatLocalTime(slot.end, branch.timezone)}
              </div>
              <div className="mt-1 text-sm">
                {branch.name} · {stationId ? quoteStation.name : `Any ${CATEGORY_LABEL[quoteStation.category]}`}
              </div>
              <QuoteTable quote={quote} taxRate={branch.taxRate} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="bk-name">Name</Label>
                <Input id="bk-name" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} placeholder="Your name" />
              </div>
              <div>
                <Label htmlFor="bk-email">Email</Label>
                <Input id="bk-email" type="email" value={customer.email} onChange={(e) => setCustomer({ ...customer, email: e.target.value })} placeholder="you@example.com" />
              </div>
              <div>
                <Label htmlFor="bk-phone">Phone (optional)</Label>
                <Input id="bk-phone" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} placeholder="+91" />
              </div>
            </div>

            <div>
              <Label>Payment</Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['CARD', 'Card', CreditCard],
                    ['UPI', 'UPI', Smartphone],
                    ['WALLET', 'Wallet', Wallet],
                  ] as const
                ).map(([m, label, Icon]) => (
                  <button
                    key={m}
                    onClick={() => setMethod(m)}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-lg border py-2.5 text-sm transition cursor-pointer',
                      method === m ? 'border-cyan bg-cyan/10' : 'border-border bg-surface text-muted hover:text-foreground',
                    )}
                  >
                    <Icon className="size-4" /> {label}
                  </button>
                ))}
              </div>
              <div className="mt-3">
                {method === 'CARD' && (
                  <div className="grid grid-cols-4 gap-2">
                    <Input className="col-span-4 font-mono" aria-label="Card number" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} />
                    <Input className="col-span-2 font-mono" aria-label="Expiry" value={card.exp} onChange={(e) => setCard({ ...card, exp: e.target.value })} />
                    <Input className="col-span-2 font-mono" aria-label="CVC" value={card.cvc} onChange={(e) => setCard({ ...card, cvc: e.target.value })} />
                    <p className="col-span-4 text-xs text-subtle">Test gateway · any card works, a number ending 0000 is declined.</p>
                  </div>
                )}
                {method === 'UPI' && <p className="text-sm text-muted">You&apos;ll approve a collect request in your UPI app (simulated).</p>}
                {method === 'WALLET' && (
                  <p className="text-sm text-muted">Pays from the GameZone wallet linked to your email. Try aarav@example.com.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {error ? <p className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
      </div>

      <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-border bg-background/90 px-6 py-4 backdrop-blur">
        <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          <ChevronLeft /> Back
        </Button>
        <div className="flex items-center gap-4">
          {quote && step >= 2 && quote.deal ? <Badge tone="success">Deal</Badge> : null}
          {quote && step >= 2 ? <span className="font-mono text-lg font-semibold tabular">{formatINR(quote.total)}</span> : null}
          {step < 4 ? (
            <Button onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
              Continue
            </Button>
          ) : (
            <Button onClick={pay} disabled={!canNext || paying}>
              {paying ? <Loader2 className="animate-spin" /> : null}
              {paying ? 'Processing…' : `Pay ${quote ? formatINR(quote.total) : ''}`}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function QuoteTable({ quote, taxRate }: { quote: { lines: { label: string; amount: number; detail?: string }[]; subtotal: number; tax: number; total: number }; taxRate: number }) {
  return (
    <dl className="mt-4 space-y-1.5 border-t border-dashed border-border pt-4 text-sm">
      {quote.lines.map((l, i) => (
        <div key={i} className="flex justify-between gap-4">
          <dt>
            {l.label}
            {l.detail ? <span className="block text-xs text-violet">{l.detail}</span> : null}
          </dt>
          <dd className="font-mono tabular">{formatINR(l.amount)}</dd>
        </div>
      ))}
      <div className="flex justify-between text-muted">
        <dt>GST {Math.round(taxRate * 100)}%</dt>
        <dd className="font-mono tabular">{formatINR(quote.tax)}</dd>
      </div>
      <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
        <dt>Total</dt>
        <dd className="font-mono tabular">{formatINR(quote.total)}</dd>
      </div>
    </dl>
  );
}

function Ticket({ booking, bookings, station, stations, branch }: { booking: Booking; bookings?: Booking[]; station: Station; stations?: Station[]; branch: Branch }) {
  const extra = (bookings ?? []).slice(1);
  const paid = (bookings ?? [booking]).reduce((sum, b) => sum + b.totalAmount, 0);
  return (
    <div className="px-6 py-8">
      <div className="mx-auto mb-6 flex size-12 items-center justify-center rounded-full bg-success/15 text-success">
        <Check className="size-6" />
      </div>
      <h3 className="text-center text-xl font-semibold">You&apos;re booked!</h3>
      <p className="mt-1 text-center text-sm text-muted">Show this QR at the front desk to check in.</p>
      <div className="relative mx-auto mt-6 max-w-sm overflow-hidden rounded-2xl border border-cyan/30 bg-gradient-to-b from-surface to-background">
        <div className="flex justify-center bg-white p-6">
          <QRCodeSVG value={JSON.stringify({ code: booking.code, id: booking.id })} size={180} level="M" />
        </div>
        <div className="space-y-3 p-5">
          <div className="text-center font-mono text-2xl font-bold tracking-[0.2em] text-cyan">{booking.code}</div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Info k="Branch" v={branch.name} />
            <Info k={stations && stations.length > 1 ? 'Stations' : 'Station'} v={stations && stations.length > 1 ? stations.map((s) => s.name).join(', ') : station.name} />
            <Info k="Date" v={formatLocalDate(booking.startTime, branch.timezone)} />
            <Info k="Time" v={`${formatLocalTime(booking.startTime, branch.timezone)} – ${formatLocalTime(booking.endTime, branch.timezone)}`} />
            <Info k="Players" v={String(booking.playerCount)} />
            <Info k="Paid" v={formatINR(paid)} />
          </div>
          {extra.length ? (
            <p className="border-t border-dashed border-border pt-3 text-center text-xs text-muted">
              Group check-in codes: <span className="font-mono text-cyan">{extra.map((b) => b.code).join(' · ')}</span>
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-6 flex justify-center">
        <Button variant="outline" onClick={() => window.print()}>
          Print ticket
        </Button>
      </div>
    </div>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider text-subtle">{k}</div>
      <div className="font-medium">{v}</div>
    </div>
  );
}

export function StatusDot({ status }: { status: Station['status'] }) {
  const map = {
    AVAILABLE: ['bg-success', 'Available'],
    OCCUPIED: ['bg-danger', 'In use'],
    RESERVED: ['bg-warning', 'Reserved soon'],
    MAINTENANCE: ['bg-subtle', 'Maintenance'],
  } as const;
  const [dot, label] = map[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
      <span className={cn('size-1.5 rounded-full', dot)} /> {label}
    </span>
  );
}