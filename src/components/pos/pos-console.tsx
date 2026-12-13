'use client';

import {
  ArrowLeftRight,
  Clock,
  Coffee,
  Pause,
  Play,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Ticket,
  UserPlus,
  Wrench,
  Database,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { Logo } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, SheetContent } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/primitives';
import {
  type Booking,
  type Branch,
  CATEGORY_LABEL,
  type MenuItem,
  PAYMENT_METHODS,
  type PaymentMethod,
  type PlaySession,
  type PricingRule,
  type Quote,
  type Station,
  type User,
  elapsedSeconds,
  formatClock,
  formatINR,
  formatLocalTime,
  remainingSeconds,
} from '@/lib/domain';
import { api, cn } from '@/lib/utils';

interface PosState {
  branches: { id: string; name: string; city: string }[];
  branch: Branch;
  stations: Station[];
  sessions: PlaySession[];
  upcomingBookings: Booking[];
  menu: MenuItem[];
  games: { id: string; title: string }[];
  pricingRules: PricingRule[];
  members: User[];
  storage: 'postgres' | 'memory';
  canReset: boolean;
  serverTime: string;
}

type Bill = Quote & { billableMinutes: number; prepaid: number; due: number };

interface ReceiptData {
  receiptNo: string;
  settledAt: string;
  branch: Branch;
  station: Station;
  session: PlaySession;
  bill: Bill;
  payments: { method: PaymentMethod; amount: number; userId?: string | null }[];
}

const BRANCH_KEY = 'gz.pos.branch';

export function PosConsole() {
  const [branchId, setBranchId] = useState<string | null>(null);
  const [state, setState] = useState<PosState | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);
  const [walkIn, setWalkIn] = useState<{ open: boolean; stationId?: string }>({ open: false });
  const [fnbFor, setFnbFor] = useState<string | null>(null);
  const [transferFor, setTransferFor] = useState<string | null>(null);
  const [settleFor, setSettleFor] = useState<string | null>(null);

  // Restore the terminal's branch.
  useEffect(() => {
    setBranchId(localStorage.getItem(BRANCH_KEY) ?? 'br-bandra');
  }, []);

  const refresh = useCallback(async () => {
    if (!branchId) return;
    const sent = Date.now();
    try {
      const s = await api<PosState>(`/api/pos/state?branchId=${branchId}`);
      const rtt = Date.now() - sent;
      setOffset(Date.parse(s.serverTime) + rtt / 2 - Date.now());
      setState(s);
    } catch (e) {
      setToast({ msg: (e as Error).message, tone: 'err' });
    }
  }, [branchId]);

  useEffect(() => {
    if (!branchId) return;
    localStorage.setItem(BRANCH_KEY, branchId);
    refresh();
    const poll = setInterval(refresh, 5000);
    return () => clearInterval(poll);
  }, [branchId, refresh]);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(tick);
  }, [offset]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const run = useCallback(
    async (fn: () => Promise<unknown>, ok?: string) => {
      try {
        await fn();
        if (ok) setToast({ msg: ok, tone: 'ok' });
        await refresh();
        return true;
      } catch (e) {
        setToast({ msg: (e as Error).message, tone: 'err' });
        return false;
      }
    },
    [refresh],
  );

  const act = (sessionId: string, body: object, ok?: string) => run(() => api(`/api/pos/sessions/${sessionId}`, { json: body }), ok);

  if (!state) {
    return (
      <div className="min-h-screen p-6">
        <div className="mb-6 h-14 animate-pulse rounded-xl bg-surface" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl bg-surface" />
          ))}
        </div>
      </div>
    );
  }

  const sessionByStation = new Map(state.sessions.map((s) => [s.stationId, s]));
  const occupied = state.stations.filter((s) => s.status === 'OCCUPIED').length;
  const free = state.stations.filter((s) => s.status === 'AVAILABLE').length;
  const alerts = state.sessions.filter((s) => {
    const r = remainingSeconds(s, now);
    return r !== null && r < 300 && !s.pausedAt;
  }).length;
  const settleSession = state.sessions.find((s) => s.id === settleFor) ?? null;

  return (
    <div className="min-h-screen">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-white/5 bg-background/80 backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <Badge tone="violet" className="hidden sm:inline-flex">Floor POS</Badge>
          <div className="flex rounded-lg border border-border bg-surface p-1">
            {state.branches.map((b) => (
              <button
                key={b.id}
                onClick={() => setBranchId(b.id)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm transition cursor-pointer',
                  b.id === branchId ? 'bg-cyan text-black font-medium' : 'text-muted hover:text-foreground',
                )}
              >
                {b.name}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            <div className="hidden items-center gap-4 font-mono text-xs md:flex">
              <span className="text-danger">{occupied} LIVE</span>
              <span className="text-success">{free} FREE</span>
              {alerts ? <span className="text-warning">{alerts} ENDING</span> : null}
            </div>
            <span
              className={cn(
                'hidden items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] uppercase tracking-wider sm:inline-flex',
                state.storage === 'postgres' ? 'border-success/30 text-success' : 'border-warning/30 text-warning',
              )}
              title={
                state.storage === 'postgres'
                  ? 'Bookings and sessions are saved in PostgreSQL'
                  : 'Demo memory: data resets when the server restarts'
              }
            >
              <Database className="size-3" />
              {state.storage === 'postgres' ? 'Saved' : 'Demo'}
            </span>
            <div className="hidden font-mono text-lg tabular text-foreground lg:block">{formatLocalTime(new Date(now).toISOString(), state.branch.timezone)}</div>
            <Button onClick={() => setWalkIn({ open: true })}>
              <UserPlus /> Walk-in
            </Button>
            {state.canReset ? (
              <Button
                variant="ghost"
                size="icon"
                title="Reset demo data"
                aria-label="Reset demo data"
                onClick={() => run(() => api('/api/pos/reset', { json: {} }), 'Demo data reset')}
              >
                <RotateCcw />
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="space-y-6 px-4 py-6 sm:px-6">
        {/* Upcoming bookings */}
        {state.upcomingBookings.length ? (
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted">
              <Ticket className="size-3.5" /> Today&apos;s bookings
            </h2>
            <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
              {state.upcomingBookings.map((b) => {
                const station = state.stations.find((s) => s.id === b.stationId);
                const startsIn = Math.round((Date.parse(b.startTime) - now) / 60000);
                const canCheckIn = station?.status !== 'OCCUPIED' && startsIn <= 30;
                return (
                  <div key={b.id} className="glass flex min-w-72 items-center justify-between gap-4 rounded-xl px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm text-cyan">{b.code}</span>
                        <span className="text-sm font-medium">{b.customerName}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted">
                        {station?.name} · {formatLocalTime(b.startTime, state.branch.timezone)}–{formatLocalTime(b.endTime, state.branch.timezone)} ·{' '}
                        {startsIn > 0 ? `in ${startsIn}m` : 'now'}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant={canCheckIn ? 'default' : 'outline'}
                      disabled={!canCheckIn}
                      onClick={() => run(() => api('/api/pos/sessions', { json: { stationId: b.stationId, durationMinutes: null, bookingId: b.id } }), `${b.customerName} checked in`)}
                    >
                      Check in
                    </Button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Station grid */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {state.stations.map((station) => (
            <StationCard
              key={station.id}
              station={station}
              session={sessionByStation.get(station.id) ?? null}
              now={now}
              onAct={act}
              onQuickStart={(minutes) =>
                run(() => api('/api/pos/sessions', { json: { stationId: station.id, durationMinutes: minutes, customerName: 'Walk-in' } }), `${station.name} started`)
              }
              onWalkIn={() => setWalkIn({ open: true, stationId: station.id })}
              onFnb={(id) => setFnbFor(id)}
              onTransfer={(id) => setTransferFor(id)}
              onSettle={(id) => setSettleFor(id)}
            />
          ))}
        </section>
      </main>

      <WalkInDialog
        open={walkIn.open}
        initialStationId={walkIn.stationId}
        stations={state.stations}
        games={state.games}
        onOpenChange={(open) => setWalkIn({ open })}
        onStart={async (body) => {
          const ok = await run(() => api('/api/pos/sessions', { json: body }), 'Session started');
          if (ok) setWalkIn({ open: false });
        }}
      />

      <FnbSheet
        session={state.sessions.find((s) => s.id === fnbFor) ?? null}
        station={state.stations.find((s) => s.id === state.sessions.find((x) => x.id === fnbFor)?.stationId)}
        menu={state.menu}
        onClose={() => setFnbFor(null)}
        onAdd={(itemId, qty) => act(fnbFor!, { type: 'fnb', itemId, qty })}
      />

      <TransferDialog
        session={state.sessions.find((s) => s.id === transferFor) ?? null}
        stations={state.stations}
        onClose={() => setTransferFor(null)}
        onTransfer={async (toStationId) => {
          const ok = await act(transferFor!, { type: 'transfer', toStationId }, 'Session transferred');
          if (ok) setTransferFor(null);
        }}
      />

      <SettleDialog
        session={settleSession}
        station={state.stations.find((s) => s.id === settleSession?.stationId)}
        members={state.members}
        onClose={() => setSettleFor(null)}
        onSettled={refresh}
      />

      {toast ? (
        <div
          role="status"
          className={cn(
            'fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-lg border px-4 py-2.5 text-sm shadow-xl backdrop-blur',
            toast.tone === 'ok' ? 'border-success/30 bg-success/15 text-success' : 'border-danger/30 bg-danger/15 text-danger',
          )}
        >
          {toast.msg}
        </div>
      ) : null}
    </div>
  );
}

// ───────────────────────────── Station card ─────────────────────────────

function StationCard({
  station,
  session,
  now,
  onAct,
  onQuickStart,
  onWalkIn,
  onFnb,
  onTransfer,
  onSettle,
}: {
  station: Station;
  session: PlaySession | null;
  now: number;
  onAct: (sessionId: string, body: object, ok?: string) => Promise<boolean>;
  onQuickStart: (minutes: number | null) => void;
  onWalkIn: () => void;
  onFnb: (sessionId: string) => void;
  onTransfer: (sessionId: string) => void;
  onSettle: (sessionId: string) => void;
}) {
  const remaining = session ? remainingSeconds(session, now) : null;
  const elapsed = session ? elapsedSeconds(session, now) : 0;
  const paused = !!session?.pausedAt;
  const phase = !session ? 'idle' : paused ? 'paused' : remaining === null ? 'open' : remaining < 0 ? 'over' : remaining < 300 ? 'warn' : 'ok';
  const total = session?.scheduledEndTime ? (Date.parse(session.scheduledEndTime) - Date.parse(session.actualStartTime)) / 1000 : 0;
  const progress = total ? Math.min(1, elapsed / total) : 0;
  const fnbTotal = session?.fnbItems.reduce((s, f) => s + f.unitPrice * f.qty, 0) ?? 0;

  const ring = {
    idle: station.status === 'MAINTENANCE' ? 'border-dashed border-border opacity-50 grayscale' : station.status === 'RESERVED' ? 'border-warning/30' : 'border-border',
    ok: 'border-cyan/40 shadow-[0_0_40px_-16px] shadow-cyan/50',
    open: 'border-violet/40 shadow-[0_0_40px_-16px] shadow-violet/50',
    paused: 'border-zinc-600',
    warn: 'border-warning/60 shadow-[0_0_40px_-12px] shadow-warning/60',
    over: 'border-danger/70 shadow-[0_0_40px_-10px] shadow-danger/70',
  }[phase];
  const clockColor = { idle: 'text-subtle', ok: 'text-cyan', open: 'text-violet', paused: 'text-muted', warn: 'text-warning', over: 'text-danger' }[phase];

  return (
    <article className={cn('flex flex-col rounded-2xl border bg-surface p-5 transition-colors', ring)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{station.name}</h3>
          <p className="text-xs text-muted">
            {CATEGORY_LABEL[station.category]} · <span className="font-mono">{formatINR(station.hourlyRate)}/h</span>
          </p>
        </div>
        <StatusBadge station={station} phase={phase} />
      </div>

      {session ? (
        <>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="truncate text-muted">
              {session.customerName}
              {session.playerCount > 1 ? ` · ${session.playerCount}P` : ''}
            </span>
            {session.bookingId ? <Badge tone="cyan">Booked</Badge> : null}
          </div>
          <div className={cn('mt-2 font-mono text-5xl font-semibold tracking-tight tabular', clockColor, phase === 'over' && 'animate-pulse-ring')}>
            {phase === 'over' ? '+' : ''}
            {formatClock(remaining ?? elapsed)}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[11px] uppercase tracking-wider text-subtle">
            <span>{remaining === null ? 'Elapsed · open tab' : phase === 'over' ? 'Overtime' : 'Remaining'}</span>
            <span>Played {formatClock(elapsed)}</span>
          </div>
          {total ? (
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2">
              <div
                className={cn('h-full rounded-full transition-all', phase === 'over' ? 'bg-danger' : phase === 'warn' ? 'bg-warning' : 'bg-gradient-to-r from-cyan to-violet')}
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          ) : null}
          {fnbTotal ? (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <Coffee className="size-3.5" /> F&amp;B tab <span className="font-mono text-foreground">{formatINR(fnbTotal)}</span>
            </p>
          ) : null}

          <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
            <Button size="sm" variant="outline" disabled={!session.scheduledEndTime} onClick={() => onAct(session.id, { type: 'extend', minutes: 30 }, '+30 min added')}>
              +30m
            </Button>
            <Button size="sm" variant="outline" disabled={!session.scheduledEndTime} onClick={() => onAct(session.id, { type: 'extend', minutes: 60 }, '+1 hour added')}>
              +1h
            </Button>
            <Button size="sm" variant={paused ? 'default' : 'outline'} onClick={() => onAct(session.id, { type: paused ? 'resume' : 'pause' })}>
              {paused ? <Play /> : <Pause />} {paused ? 'Resume' : 'Pause'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => onTransfer(session.id)}>
              <ArrowLeftRight /> Move
            </Button>
            <Button size="sm" variant="outline" onClick={() => onFnb(session.id)}>
              <Coffee /> F&amp;B
            </Button>
            <Button size="sm" variant={phase === 'over' ? 'danger' : 'violet'} onClick={() => onSettle(session.id)}>
              <Receipt /> Settle
            </Button>
          </div>
        </>
      ) : station.status === 'MAINTENANCE' ? (
        <div className="mt-6 flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-10 text-sm text-subtle">
          <Wrench className="size-5" /> Under maintenance
        </div>
      ) : (
        <div className="mt-6 flex flex-1 flex-col">
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border py-8 font-mono text-4xl text-subtle/50">00:00:00</div>
          {station.status === 'RESERVED' ? <p className="mt-3 text-xs text-warning">Booking starts within 30 minutes — check in from the bookings bar.</p> : null}
          <div className="mt-4 grid grid-cols-4 gap-2">
            <Button size="sm" variant="outline" onClick={() => onQuickStart(60)}>
              1h
            </Button>
            <Button size="sm" variant="outline" onClick={() => onQuickStart(120)}>
              2h
            </Button>
            <Button size="sm" variant="outline" onClick={() => onQuickStart(null)} title="Open-ended">
              Open
            </Button>
            <Button size="sm" onClick={onWalkIn} aria-label={`Start ${station.name} with details`}>
              <Plus />
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

function StatusBadge({ station, phase }: { station: Station; phase: string }) {
  if (phase === 'over') return <Badge tone="danger">Overtime</Badge>;
  if (phase === 'warn') return <Badge tone="warning">Ending</Badge>;
  if (phase === 'paused') return <Badge>Paused</Badge>;
  if (phase === 'open') return <Badge tone="violet">Open tab</Badge>;
  if (phase === 'ok') return <Badge tone="cyan">Live</Badge>;
  if (station.status === 'MAINTENANCE') return <Badge>Maint.</Badge>;
  if (station.status === 'RESERVED') return <Badge tone="warning">Reserved</Badge>;
  return <Badge tone="success">Free</Badge>;
}

// ───────────────────────────── Walk-in ─────────────────────────────

function WalkInDialog({
  open,
  initialStationId,
  stations,
  games,
  onOpenChange,
  onStart,
}: {
  open: boolean;
  initialStationId?: string;
  stations: Station[];
  games: { id: string; title: string }[];
  onOpenChange: (o: boolean) => void;
  onStart: (body: object) => void;
}) {
  const freeStations = stations.filter((s) => s.status === 'AVAILABLE' || s.status === 'RESERVED');
  const [stationId, setStationId] = useState('');
  const [name, setName] = useState('');
  const [players, setPlayers] = useState(1);
  const [controllers, setControllers] = useState(0);
  const [gameId, setGameId] = useState('');

  useEffect(() => {
    if (open) {
      setStationId(initialStationId ?? freeStations[0]?.id ?? '');
      setGameId('');
      setName('');
      setPlayers(1);
      setControllers(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialStationId]);

  const station = stations.find((s) => s.id === stationId);
  const installed = games.filter((g) => station?.installedGames.includes(g.id));
  const start = (durationMinutes: number | null) =>
    onStart({ stationId, durationMinutes, customerName: name || 'Walk-in', playerCount: players, extraControllers: controllers, gameId: gameId || null });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Quick walk-in" description="Pick a station, then tap a duration to start instantly." className="max-w-2xl">
        <div className="space-y-5">
          <div>
            <Label>Station</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {freeStations.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStationId(s.id)}
                  className={cn(
                    'rounded-lg border px-3 py-2 text-left transition cursor-pointer',
                    stationId === s.id ? 'border-cyan bg-cyan/10' : 'border-border bg-background/50 hover:border-zinc-600',
                  )}
                >
                  <div className="text-sm font-medium">{s.name}</div>
                  <div className="text-[11px] text-muted">
                    {CATEGORY_LABEL[s.category]} · <span className="font-mono">{formatINR(s.hourlyRate)}/h</span>
                  </div>
                </button>
              ))}
              {freeStations.length === 0 ? <p className="col-span-full text-sm text-muted">Every station is busy right now.</p> : null}
            </div>
          </div>
          {installed.length ? (
            <div>
              <Label htmlFor="wi-game">Game (optional)</Label>
              <select
                id="wi-game"
                value={installed.some((g) => g.id === gameId) ? gameId : ''}
                onChange={(e) => setGameId(e.target.value)}
                className="h-10 w-full cursor-pointer rounded-lg border border-border bg-background/60 px-3 text-sm text-foreground outline-none focus:border-cyan/60"
              >
                <option value="">Not sure yet</option>
                {installed.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <Label htmlFor="wi-name">Customer (optional)</Label>
              <Input id="wi-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk-in" />
            </div>
            <div>
              <Label htmlFor="wi-players">Players</Label>
              <Input id="wi-players" type="number" min={1} max={4} value={players} onChange={(e) => setPlayers(Math.max(1, Math.min(4, Number(e.target.value) || 1)))} />
            </div>
            <div>
              <Label htmlFor="wi-ctrl">Extra controllers</Label>
              <Input
                id="wi-ctrl"
                type="number"
                min={0}
                max={3}
                disabled={!station?.extraControllerRate}
                value={controllers}
                onChange={(e) => setControllers(Math.max(0, Math.min(3, Number(e.target.value) || 0)))}
              />
            </div>
          </div>
          <div>
            <Label>Start for</Label>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {[30, 60, 90, 120, 180].map((m) => (
                <Button key={m} variant="outline" disabled={!stationId} onClick={() => start(m)} className="font-mono">
                  {m < 60 ? `${m}m` : `${m / 60}h`}
                </Button>
              ))}
              <Button variant="violet" disabled={!stationId} onClick={() => start(null)}>
                <Clock /> Open
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────────── F&B ─────────────────────────────

function FnbSheet({
  session,
  station,
  menu,
  onClose,
  onAdd,
}: {
  session: PlaySession | null;
  station?: Station;
  menu: MenuItem[];
  onClose: () => void;
  onAdd: (itemId: string, qty: number) => void;
}) {
  const groups = ['DRINK', 'SNACK', 'MEAL'] as const;
  const total = session?.fnbItems.reduce((s, f) => s + f.unitPrice * f.qty, 0) ?? 0;
  return (
    <Dialog open={!!session} onOpenChange={(o) => !o && onClose()}>
      <SheetContent title={`F&B · ${station?.name ?? ''}`} description={session?.customerName} className="max-w-md">
        {session ? (
          <div className="space-y-6 p-6">
            {groups.map((g) => (
              <div key={g}>
                <Label>{g === 'DRINK' ? 'Drinks' : g === 'SNACK' ? 'Snacks' : 'Meals'}</Label>
                <div className="grid grid-cols-2 gap-2">
                  {menu
                    .filter((m) => m.category === g)
                    .map((m) => (
                      <button
                        key={m.id}
                        onClick={() => onAdd(m.id, 1)}
                        className="rounded-lg border border-border bg-surface px-3 py-2.5 text-left transition hover:border-cyan/50 active:scale-[0.98] cursor-pointer"
                      >
                        <div className="text-sm">{m.name}</div>
                        <div className="font-mono text-xs text-cyan">{formatINR(m.price)}</div>
                      </button>
                    ))}
                </div>
              </div>
            ))}
            <div>
              <Label>Current tab</Label>
              <div className="divide-y divide-border rounded-xl border border-border bg-surface">
                {session.fnbItems.map((f) => (
                  <div key={f.itemId} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <span>
                      {f.name} <span className="font-mono text-muted">× {f.qty}</span>
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono">{formatINR(f.unitPrice * f.qty)}</span>
                      <button aria-label={`Remove one ${f.name}`} onClick={() => onAdd(f.itemId, -1)} className="size-7 rounded-md border border-border text-muted hover:text-danger cursor-pointer">
                        −
                      </button>
                    </div>
                  </div>
                ))}
                {session.fnbItems.length === 0 ? <p className="px-4 py-3 text-sm text-subtle">Nothing on the tab yet.</p> : null}
                <div className="flex justify-between px-4 py-3 font-semibold">
                  <span>Total</span>
                  <span className="font-mono">{formatINR(total)}</span>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Dialog>
  );
}

// ───────────────────────────── Transfer ─────────────────────────────

function TransferDialog({
  session,
  stations,
  onClose,
  onTransfer,
}: {
  session: PlaySession | null;
  stations: Station[];
  onClose: () => void;
  onTransfer: (toStationId: string) => void;
}) {
  const from = stations.find((s) => s.id === session?.stationId);
  const targets = stations.filter((s) => s.status === 'AVAILABLE');
  return (
    <Dialog open={!!session} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Transfer station" description={`Move ${session?.customerName ?? ''} from ${from?.name ?? ''}. Remaining time and the F&B tab move too.`}>
        <div className="grid gap-2">
          {targets.map((s) => (
            <button
              key={s.id}
              onClick={() => onTransfer(s.id)}
              className="flex items-center justify-between rounded-lg border border-border bg-background/50 px-4 py-3 text-left transition hover:border-cyan/50 cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium">{s.name}</div>
                <div className="text-xs text-muted">{CATEGORY_LABEL[s.category]}</div>
              </div>
              <div className="text-right font-mono text-sm">
                {formatINR(s.hourlyRate)}/h
                {from && s.hourlyRate !== from.hourlyRate ? (
                  <div className={cn('text-[11px]', s.hourlyRate > from.hourlyRate ? 'text-warning' : 'text-success')}>
                    {s.hourlyRate > from.hourlyRate ? '▲' : '▼'} rate change
                  </div>
                ) : null}
              </div>
            </button>
          ))}
          {targets.length === 0 ? <p className="text-sm text-muted">No free stations right now.</p> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────────── Settle ─────────────────────────────

interface PayRow {
  method: PaymentMethod;
  amount: string;
  userId: string;
}

function SettleDialog({
  session,
  station,
  members,
  onClose,
  onSettled,
}: {
  session: PlaySession | null;
  station?: Station;
  members: User[];
  onClose: () => void;
  onSettled: () => void;
}) {
  const [bill, setBill] = useState<Bill | null>(null);
  const [rows, setRows] = useState<PayRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const sessionId = session?.id;

  useEffect(() => {
    if (!sessionId) return;
    setBill(null);
    setReceipt(null);
    setError(null);
    api<Bill>(`/api/pos/sessions/${sessionId}/bill`)
      .then((b) => {
        setBill(b);
        setRows([{ method: 'CASH', amount: String(b.due), userId: '' }]);
      })
      .catch((e: Error) => setError(e.message));
  }, [sessionId]);

  const paid = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const diff = bill ? Math.round((bill.due - paid) * 100) / 100 : 0;

  async function settle() {
    if (!sessionId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<ReceiptData>(`/api/pos/sessions/${sessionId}/settle`, {
        json: { payments: rows.map((r) => ({ method: r.method, amount: Number(r.amount) || 0, userId: r.userId || null })) },
      });
      setReceipt(r);
      onSettled();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const open = !!session || !!receipt;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setReceipt(null);
          onClose();
        }
      }}
    >
      {receipt ? (
        <DialogContent title="Payment complete" description={`Receipt ${receipt.receiptNo}`}>
          <ReceiptView r={receipt} members={members} />
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => window.print()}>
              <Printer /> Print receipt
            </Button>
            <Button
              onClick={() => {
                setReceipt(null);
                onClose();
              }}
            >
              Done
            </Button>
          </div>
        </DialogContent>
      ) : (
        <DialogContent title={`End & settle · ${station?.name ?? ''}`} description={session?.customerName}>
          {!bill ? (
            <div className="h-48 animate-pulse rounded-xl bg-surface-2" />
          ) : (
            <div className="space-y-5">
              <BillLines bill={bill} />
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <Label className="mb-0">Payment</Label>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={rows.length >= 4}
                    onClick={() => setRows([...rows, { method: 'CARD', amount: String(Math.max(0, diff)), userId: '' }])}
                  >
                    <Plus /> Split
                  </Button>
                </div>
                <div className="space-y-2">
                  {rows.map((r, i) => (
                    <div key={i} className="flex flex-wrap gap-2">
                      <div className="flex rounded-lg border border-border bg-background/60 p-0.5">
                        {PAYMENT_METHODS.map((m) => (
                          <button
                            key={m}
                            onClick={() => setRows(rows.map((x, j) => (j === i ? { ...x, method: m } : x)))}
                            className={cn('rounded-md px-2.5 py-1.5 text-xs cursor-pointer', r.method === m ? 'bg-surface-2 text-foreground' : 'text-subtle hover:text-foreground')}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                      <Input
                        aria-label="Amount"
                        className="w-28 flex-1 font-mono"
                        inputMode="decimal"
                        value={r.amount}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                      />
                      {r.method === 'WALLET' ? (
                        <select
                          aria-label="Member wallet"
                          className="h-10 rounded-lg border border-border bg-background px-2 text-sm"
                          value={r.userId}
                          onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, userId: e.target.value } : x)))}
                        >
                          <option value="">Member…</option>
                          {members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} · {formatINR(m.walletBalance)}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {rows.length > 1 ? (
                        <Button size="icon" variant="ghost" aria-label="Remove split" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                          ×
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
                <p className={cn('mt-2 font-mono text-xs', Math.abs(diff) <= 1 ? 'text-success' : 'text-warning')}>
                  {Math.abs(diff) <= 1 ? 'Balanced' : diff > 0 ? `${formatINR(diff)} still to collect` : `${formatINR(-diff)} over`}
                </p>
              </div>
              {error ? <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
              <Button className="w-full" size="lg" disabled={busy || Math.abs(diff) > 1} onClick={settle}>
                Collect {formatINR(bill.due)} & end session
              </Button>
            </div>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function BillLines({ bill }: { bill: Bill }) {
  return (
    <dl className="space-y-1.5 text-sm">
      {bill.lines.map((l, i) => (
        <div key={i} className="flex justify-between gap-4">
          <dt>
            {l.label}
            {l.detail ? <span className="block text-xs text-subtle">{l.detail}</span> : null}
          </dt>
          <dd className="font-mono tabular">{formatINR(l.amount)}</dd>
        </div>
      ))}
      <div className="flex justify-between border-t border-dashed border-border pt-2 text-muted">
        <dt>Subtotal</dt>
        <dd className="font-mono tabular">{formatINR(bill.subtotal)}</dd>
      </div>
      <div className="flex justify-between text-muted">
        <dt>GST</dt>
        <dd className="font-mono tabular">{formatINR(bill.tax)}</dd>
      </div>
      <div className="flex justify-between font-semibold">
        <dt>Total</dt>
        <dd className="font-mono tabular">{formatINR(bill.total)}</dd>
      </div>
      {bill.prepaid ? (
        <div className="flex justify-between text-success">
          <dt>Prepaid online</dt>
          <dd className="font-mono tabular">−{formatINR(bill.prepaid)}</dd>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-border pt-2 text-lg font-bold">
        <dt>Due now</dt>
        <dd className="font-mono tabular text-cyan">{formatINR(bill.due)}</dd>
      </div>
    </dl>
  );
}

function ReceiptView({ r, members }: { r: ReceiptData; members: User[] }) {
  return (
    <div className="print-area rounded-xl bg-white p-6 font-mono text-[13px] text-black">
      <div className="text-center">
        <div className="text-lg font-bold">GAMEZONE</div>
        <div>{r.branch.name}</div>
        <div className="text-xs">{r.branch.address}, {r.branch.city}</div>
      </div>
      <div className="my-3 border-t border-dashed border-black/40" />
      <div className="flex justify-between"><span>Receipt</span><span>{r.receiptNo}</span></div>
      <div className="flex justify-between"><span>Station</span><span>{r.station.name}</span></div>
      <div className="flex justify-between"><span>Customer</span><span>{r.session.customerName}</span></div>
      <div className="flex justify-between">
        <span>Time</span>
        <span>{formatLocalTime(r.session.actualStartTime, r.branch.timezone)} – {formatLocalTime(r.settledAt, r.branch.timezone)}</span>
      </div>
      <div className="my-3 border-t border-dashed border-black/40" />
      {r.bill.lines.map((l, i) => (
        <div key={i} className="flex justify-between gap-4"><span>{l.label}</span><span>{formatINR(l.amount)}</span></div>
      ))}
      <div className="my-2 border-t border-dashed border-black/40" />
      <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(r.bill.subtotal)}</span></div>
      <div className="flex justify-between"><span>GST {Math.round(r.branch.taxRate * 100)}%</span><span>{formatINR(r.bill.tax)}</span></div>
      <div className="flex justify-between font-bold"><span>TOTAL</span><span>{formatINR(r.bill.total)}</span></div>
      {r.bill.prepaid ? <div className="flex justify-between"><span>Prepaid</span><span>−{formatINR(r.bill.prepaid)}</span></div> : null}
      <div className="my-2 border-t border-dashed border-black/40" />
      {r.payments.map((p, i) => (
        <div key={i} className="flex justify-between">
          <span>{p.method}{p.userId ? ` (${members.find((m) => m.id === p.userId)?.name ?? 'member'})` : ''}</span>
          <span>{formatINR(p.amount)}</span>
        </div>
      ))}
      <div className="mt-4 text-center text-xs">Thanks for playing · GG WP</div>
    </div>
  );
}