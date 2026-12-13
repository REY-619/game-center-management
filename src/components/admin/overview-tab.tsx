'use client';

import { Activity, Clock, Gauge, IndianRupee, Receipt, RotateCcw, Ticket, Trophy, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { CATEGORY_LABEL, formatINR, formatLocalDate, formatLocalTime } from '@/lib/domain';
import { cn } from '@/lib/utils';

import { type Overview, useAdmin } from './admin-context';

const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`;

export function OverviewTab({ data }: { data: Overview | null }) {
  const { call, confirm, busy } = useAdmin();
  if (!data) return <OverviewSkeleton />;

  const { kpis } = data;
  const tz = (branchId: string) => data.branches.find((b) => b.id === branchId)?.timezone ?? 'Asia/Kolkata';
  const branchName = (branchId: string) => data.branches.find((b) => b.id === branchId)?.name ?? '';
  const multi = data.branches.length > 1;
  const maxTierRevenue = Math.max(1, ...data.tiers.map((t) => t.revenue));
  const peak = data.peakHours.reduce((best, h) => (h.utilization > (best?.utilization ?? -1) ? h : best), data.peakHours[0]);
  const maxGameHours = Math.max(1, ...data.topGames.map((g) => g.hours));

  const refund = async (s: Overview['settled'][number]) => {
    const ok = await confirm({
      title: `Refund ${formatINR(s.collected)} to ${s.customerName}?`,
      text: `Every counter payment for ${s.stationName} goes back to the same method (${s.methods.join(', ')}). Wallet payments are credited to the member's wallet.`,
      action: 'Refund',
      danger: true,
    });
    if (ok) await call<{ refunded: number }>({ action: 'session.refund', id: s.id }, (r) => `Refunded ${formatINR(r.refunded)}`);
  };

  const cancel = async (b: Overview['upcoming'][number]) => {
    const ok = await confirm({
      title: `Cancel booking ${b.code}?`,
      text: `${b.customerName}'s slot on ${b.stationName} is freed${b.paymentMethod ? ` and ${formatINR(b.totalAmount)} is refunded via ${b.paymentMethod}` : ''}.`,
      action: 'Cancel & refund',
      danger: true,
    });
    if (ok) await call<{ refunded: number }>({ action: 'booking.cancel', id: b.id }, (r) => (r.refunded ? `Booking cancelled · ${formatINR(r.refunded)} refunded` : 'Booking cancelled'));
  };

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={<Gauge />}
          label="Live occupancy"
          value={`${kpis.occupancy}%`}
          tone="cyan"
          sub={`${kpis.occupied} of ${kpis.openStations} stations in play${kpis.maintenance ? ` · ${kpis.maintenance} in maintenance` : ''}`}
          meter={kpis.occupancy}
        />
        <Kpi
          icon={<IndianRupee />}
          label="Revenue today"
          value={formatINR(kpis.revenueToday)}
          tone="violet"
          sub={`${kpis.settledToday} settled · ${kpis.bookingsToday} online bookings${kpis.refundsToday ? ` · −${formatINR(kpis.refundsToday)} refunds` : ''}`}
        />
        <Kpi
          icon={<Receipt />}
          label="Pending tab"
          value={formatINR(kpis.pendingTab)}
          tone="warning"
          sub={`${kpis.liveSessions} live session${kpis.liveSessions === 1 ? '' : 's'} not billed yet`}
        />
        <Kpi
          icon={<Activity />}
          label="Projected today"
          value={formatINR(kpis.revenueToday + kpis.pendingTab)}
          tone="success"
          sub="Collected plus what live tabs owe right now"
        />
      </section>

      {multi ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr className="border-b border-border">
                <th className="px-5 py-3 font-medium">Branch</th>
                <th className="px-5 py-3 font-medium">Occupancy</th>
                <th className="px-5 py-3 text-right font-medium">Revenue today</th>
                <th className="px-5 py-3 text-right font-medium">Pending tab</th>
              </tr>
            </thead>
            <tbody>
              {data.branchSummary.map((b) => (
                <tr key={b.branchId} className="border-b border-border/50 last:border-0">
                  <td className="px-5 py-3">
                    <div className="font-medium">{b.name}</div>
                    <div className="text-xs text-muted">{b.city}</div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-cyan" style={{ width: `${b.occupancy}%` }} />
                      </div>
                      <span className="font-mono tabular text-xs">{b.occupancy}%</span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right font-mono tabular">{formatINR(b.revenueToday)}</td>
                  <td className="px-5 py-3 text-right font-mono tabular text-warning">{formatINR(b.pendingTab)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      <section className="grid gap-4 xl:grid-cols-5">
        <Card className="p-5 xl:col-span-3">
          <SectionTitle icon={<Gauge />} title="Station tiers today" hint="Revenue and share of open hours played" />
          {data.tiers.length ? (
            <div className="space-y-4">
              {data.tiers.map((t) => (
                <div key={t.category}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium">{CATEGORY_LABEL[t.category]}</span>
                    <span className="text-xs text-muted">
                      {t.occupied}/{t.stations} live · {t.playHours} h played
                    </span>
                  </div>
                  <Bar value={(Math.max(0, t.revenue) / maxTierRevenue) * 100} className="bg-cyan" label={formatINR(t.revenue)} />
                  <Bar value={t.utilization} className="mt-1 bg-violet" label={`${t.utilization}%`} />
                </div>
              ))}
              <div className="flex gap-4 pt-1 text-xs text-muted">
                <Legend className="bg-cyan" text="Revenue" />
                <Legend className="bg-violet" text="Utilization" />
              </div>
            </div>
          ) : (
            <Empty text="No stations in this branch yet." />
          )}
        </Card>

        <Card className="p-5 xl:col-span-2">
          <SectionTitle
            icon={<Clock />}
            title="Peak hours"
            hint={peak && peak.utilization > 0 ? `Busiest at ${hourLabel(peak.hour)} · last 7 days` : 'Last 7 days'}
          />
          {data.peakHours.length ? (
            <div>
              <div className="flex h-44 items-end gap-1" role="img" aria-label="Utilization by hour over the last 7 days">
                {data.peakHours.map((h) => (
                  <div key={h.hour} className="group relative flex h-full flex-1 flex-col justify-end">
                    <div
                      className={cn('w-full rounded-t-sm transition-colors', h.hour === peak?.hour && h.utilization > 0 ? 'bg-cyan' : 'bg-violet/50 group-hover:bg-violet')}
                      style={{ height: `${Math.max(2, h.utilization)}%` }}
                    />
                    <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] group-hover:block">
                      {h.utilization}% · {h.hours}h
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-1 font-mono text-[10px] text-subtle">
                {data.peakHours.map((h, i) => (
                  <span key={h.hour} className="flex-1 text-center">
                    {i % 2 === 0 ? hourLabel(h.hour) : ''}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <Empty text="No opening hours set." />
          )}
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5">
          <SectionTitle icon={<Trophy />} title="Top played games" hint="Booked and walk-in hours · 30 days" />
          {data.topGames.length ? (
            <ol className="space-y-3">
              {data.topGames.map((g, i) => (
                <li key={g.gameId} className="flex items-center gap-3">
                  <span className={cn('w-5 font-mono text-sm tabular', i === 0 ? 'text-cyan' : 'text-subtle')}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium">{g.title}</span>
                      <span className="shrink-0 font-mono text-xs tabular text-muted">{g.hours} h</span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan to-violet" style={{ width: `${(g.hours / maxGameHours) * 100}%` }} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-subtle">
                      {g.genre} · {g.plays} play{g.plays === 1 ? '' : 's'} · {g.share}%
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <Empty text="No games picked on bookings or sessions yet. Staff can pick the game at check-in." />
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle icon={<RotateCcw />} title="Recently settled" hint="Refunds need the manager PIN" />
          {data.settled.length ? (
            <ul className="divide-y divide-border/60">
              {data.settled.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{s.customerName}</div>
                    <div className="truncate text-xs text-muted">
                      {multi ? `${branchName(s.branchId)} · ` : ''}
                      {s.stationName} · {formatLocalDate(s.endedAt, tz(s.branchId))} {formatLocalTime(s.endedAt, tz(s.branchId))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-sm tabular">{formatINR(s.total)}</span>
                    {s.refundedAt ? (
                      <Badge tone="danger">Refunded</Badge>
                    ) : s.collected > 0 ? (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => refund(s)} aria-label={`Refund ${s.customerName}`}>
                        Refund
                      </Button>
                    ) : (
                      <Badge>Prepaid</Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text="No sessions settled in the last 48 hours." />
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle icon={<Ticket />} title="Upcoming bookings" hint="Cancel refunds the prepayment" />
          {data.upcoming.length ? (
            <ul className="divide-y divide-border/60">
              {data.upcoming.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-mono text-cyan">{b.code}</span>
                      <span className="truncate font-medium">{b.customerName}</span>
                      {b.groupSize > 1 ? <Badge tone="violet">Group {b.groupSize}</Badge> : null}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {multi ? `${branchName(b.branchId)} · ` : ''}
                      {b.stationName} · {formatLocalDate(b.startTime, tz(b.branchId))} {formatLocalTime(b.startTime, tz(b.branchId))}–
                      {formatLocalTime(b.endTime, tz(b.branchId))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="font-mono text-sm tabular">{formatINR(b.totalAmount)}</span>
                    <Button size="icon" variant="ghost" disabled={busy} onClick={() => cancel(b)} title="Cancel & refund" aria-label={`Cancel booking ${b.code}`}>
                      <XCircle />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text="No upcoming bookings." />
          )}
        </Card>
      </section>
    </div>
  );
}

const kpiTones = {
  cyan: 'text-cyan bg-cyan/10',
  violet: 'text-violet bg-violet/10',
  warning: 'text-warning bg-warning/10',
  success: 'text-success bg-success/10',
};

function Kpi({ icon, label, value, sub, tone, meter }: { icon: ReactNode; label: string; value: string; sub: string; tone: keyof typeof kpiTones; meter?: number }) {
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-muted">{label}</span>
        <span className={cn('grid size-8 place-items-center rounded-lg [&_svg]:size-4', kpiTones[tone])}>{icon}</span>
      </div>
      <div className="mt-3 font-mono text-3xl font-semibold tabular">{value}</div>
      <p className="mt-1 text-xs text-muted">{sub}</p>
      {meter != null ? (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-surface-2">
          <div className="h-full bg-cyan shadow-[0_0_12px] shadow-cyan/60" style={{ width: `${meter}%` }} />
        </div>
      ) : null}
    </Card>
  );
}

function Bar({ value, className, label }: { value: number; className: string; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2">
        <div className={cn('h-full rounded-full', className)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </div>
      <span className="w-20 text-right font-mono text-xs tabular text-muted">{label}</span>
    </div>
  );
}

function Legend({ className, text }: { className: string; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('size-2 rounded-full', className)} /> {text}
    </span>
  );
}

export function SectionTitle({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-cyan">
          {icon} {title}
        </h2>
        {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">{text}</p>;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-[138px] animate-pulse rounded-2xl bg-surface" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-5">
        <div className="h-80 animate-pulse rounded-2xl bg-surface xl:col-span-3" />
        <div className="h-80 animate-pulse rounded-2xl bg-surface xl:col-span-2" />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-96 animate-pulse rounded-2xl bg-surface" />
        ))}
      </div>
    </div>
  );
}