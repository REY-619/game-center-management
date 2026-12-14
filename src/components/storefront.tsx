'use client';

import { ArrowRight, Gamepad2, MapPin, Search, Trophy, Users, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { type BookingPrefill, BookingDrawer, type Catalog, StatusDot } from '@/components/booking/booking-drawer';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Badge, Card } from '@/components/ui/primitives';
import { CATEGORY_LABEL, type Game, STATION_CATEGORIES, adjustmentLabel, formatINR, scheduleLabel } from '@/lib/domain';
import { api, cn } from '@/lib/utils';

const GENRE_HUES: Record<string, string> = {
  'Tactical Shooter': 'from-cyan/40 via-sky-900/40',
  Shooter: 'from-orange-500/40 via-red-900/30',
  Sports: 'from-emerald-500/40 via-emerald-900/30',
  Racing: 'from-red-500/40 via-rose-900/30',
  Fighting: 'from-amber-500/40 via-orange-900/30',
  Rhythm: 'from-fuchsia-500/40 via-violet-900/30',
  Adventure: 'from-lime-500/30 via-zinc-800/40',
  'Battle Royale': 'from-violet/50 via-indigo-900/30',
};

const TOURNAMENTS = [
  { title: 'Valorant Monsoon Cup', date: 'Sat 20 Dec', prize: '₹50,000', branch: 'Bandra Arena', slots: '12/16 teams' },
  { title: 'Tekken 8 Fight Night', date: 'Fri 26 Dec', prize: '₹15,000', branch: 'Indiranagar Hub', slots: '28/32 players' },
  { title: 'GT7 Time Attack', date: 'All December', prize: 'Free 10h pass', branch: 'Both branches', slots: 'Open leaderboard' },
];

export function Storefront() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [drawer, setDrawer] = useState<{ open: boolean; prefill: BookingPrefill }>({ open: false, prefill: {} });
  const [gameDetail, setGameDetail] = useState<Game | null>(null);

  const refresh = useCallback(() => {
    api<Catalog>('/api/catalog').then(setCatalog).catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const book = (prefill: BookingPrefill = {}) => setDrawer({ open: true, prefill });

  const totals = catalog?.stats.reduce((a, s) => ({ available: a.available + s.available, occupied: a.occupied + s.occupied, total: a.total + s.total }), { available: 0, occupied: 0, total: 0 });

  return (
    <div className="min-h-screen">
      <SiteHeader onBook={() => book()} />

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
          <div className="absolute -top-40 left-1/2 h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-r from-cyan/25 to-violet/25 blur-[120px]" />
          <div className="relative mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 lg:pt-24">
            <Badge tone="cyan" className="mb-6">
              <span className="size-1.5 animate-pulse-ring rounded-full bg-cyan" /> Live in Mumbai & Bengaluru
            </Badge>
            <h1 className="max-w-4xl text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
              Book your rig. <span className="text-gradient">Own the night.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-muted">
              RTX 4090 battle stations, PS5 lounges, direct-drive sim pods and VR arenas. Reserve a slot in under a minute and walk straight in with your QR ticket.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" onClick={() => book()}>
                Book a station <ArrowRight />
              </Button>
              <a href="#games" className="inline-flex h-12 items-center rounded-lg border border-border px-6 text-base hover:bg-surface-2">
                Explore games
              </a>
            </div>

            {/* Live counters */}
            <div className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Counter label="Stations free now" value={totals?.available} accent="text-success" />
              <Counter label="Gamers playing" value={totals?.occupied} accent="text-cyan" />
              <Counter label="Rigs across branches" value={totals?.total} accent="text-violet" />
              <Counter label="Titles installed" value={catalog?.games.length} accent="text-foreground" />
            </div>
          </div>
        </section>

        {/* Branches */}
        <section id="branches" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <SectionTitle eyebrow="Locations" title="Pick your arena" />
          <div className="grid gap-4 md:grid-cols-2">
            {catalog
              ? catalog.branches.map((b) => {
                  const stat = catalog.stats.find((s) => s.branchId === b.id)!;
                  const stations = catalog.stations.filter((s) => s.branchId === b.id);
                  return (
                    <Card key={b.id} className="group relative overflow-hidden p-6">
                      <div className="absolute right-0 top-0 h-32 w-32 rounded-full bg-cyan/10 blur-3xl transition group-hover:bg-violet/20" />
                      <div className="relative flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-xl font-semibold">{b.name}</h3>
                          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                            <MapPin className="size-3.5" /> {b.address}, {b.city}
                          </p>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-3xl font-bold text-success tabular">
                            {stat.available}
                            <span className="text-base text-subtle">/{stat.total}</span>
                          </div>
                          <div className="text-[11px] uppercase tracking-wider text-subtle">free now</div>
                        </div>
                      </div>
                      <div className="relative mt-5 flex flex-wrap gap-1.5">
                        {stations.map((s) => (
                          <span
                            key={s.id}
                            title={`${s.name} · ${s.status.toLowerCase()}`}
                            className={cn(
                              'h-2 w-6 rounded-full',
                              s.status === 'AVAILABLE' && 'bg-success',
                              s.status === 'OCCUPIED' && 'bg-danger/80',
                              s.status === 'RESERVED' && 'bg-warning',
                              s.status === 'MAINTENANCE' && 'bg-zinc-700',
                            )}
                          />
                        ))}
                      </div>
                      <div className="relative mt-6 flex items-center justify-between">
                        <span className="font-mono text-xs text-subtle">
                          Open {b.operatingHours.open}–{b.operatingHours.close === '24:00' ? '00:00' : b.operatingHours.close}
                        </span>
                        <Button size="sm" variant="outline" onClick={() => book({ branchId: b.id })}>
                          Book here <ArrowRight />
                        </Button>
                      </div>
                    </Card>
                  );
                })
              : [0, 1].map((i) => <div key={i} className="h-52 animate-pulse rounded-2xl bg-surface" />)}
          </div>
        </section>

        {/* Games */}
        <section id="games" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <SectionTitle eyebrow="Game explorer" title="What do you want to play?" />
          {catalog ? <GameExplorer catalog={catalog} onSelect={setGameDetail} /> : <div className="h-96 animate-pulse rounded-2xl bg-surface" />}
        </section>

        {/* Pricing */}
        <section id="pricing" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <SectionTitle eyebrow="Rates" title="Simple hourly pricing" />
          {catalog ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {STATION_CATEGORIES.map((c) => {
                  const rates = catalog.stations.filter((s) => s.category === c).map((s) => s.hourlyRate);
                  if (!rates.length) return null;
                  return (
                    <Card key={c} className="p-5">
                      <div className="text-sm text-muted">{CATEGORY_LABEL[c]}</div>
                      <div className="mt-2 font-mono text-2xl font-bold tabular">
                        {formatINR(Math.min(...rates))}
                        <span className="text-sm font-normal text-subtle">/h</span>
                      </div>
                    </Card>
                  );
                })}
              </div>
              <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
                {catalog.pricingRules
                  .filter((r) => r.active && r.type !== 'BASE_RATE')
                  .map((r) => (
                    <span key={r.id} className="inline-flex items-center gap-2">
                      <Zap className={r.type === 'PEAK_HOUR' ? 'size-3.5 text-violet' : 'size-3.5 text-cyan'} />
                      {r.name}: {adjustmentLabel(r)}
                      {r.type === 'GROUP_PACKAGE'
                        ? ` (${r.minHours}h+ on ${r.minStations}+ ${r.category ? CATEGORY_LABEL[r.category] : ''} stations)`.replace('  ', ' ')
                        : ` (${scheduleLabel(r)})`}
                    </span>
                  ))}
                <span>Prices exclude GST.</span>
              </p>
            </>
          ) : (
            <div className="h-32 animate-pulse rounded-2xl bg-surface" />
          )}
        </section>

        {/* Tournaments */}
        <section id="tournaments" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <SectionTitle eyebrow="Compete" title="Tournament highlights" />
          <div className="grid gap-4 md:grid-cols-3">
            {TOURNAMENTS.map((t) => (
              <Card key={t.title} className="relative overflow-hidden p-6">
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet to-transparent" />
                <Trophy className="size-5 text-violet" />
                <h3 className="mt-4 text-lg font-semibold">{t.title}</h3>
                <p className="mt-1 text-sm text-muted">
                  {t.date} · {t.branch}
                </p>
                <div className="mt-6 flex items-end justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-subtle">Prize pool</div>
                    <div className="font-mono text-xl font-bold text-cyan">{t.prize}</div>
                  </div>
                  <Badge tone="violet">{t.slots}</Badge>
                </div>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-10 border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-8 text-sm text-subtle sm:flex-row sm:justify-between sm:px-6">
          <span>© 2026 GameZone Esports Lounges</span>
          <a href="/pos" className="hover:text-foreground">
            Staff login →
          </a>
        </div>
      </footer>

      {catalog ? (
        <>
          <BookingDrawer open={drawer.open} onOpenChange={(open) => setDrawer((d) => ({ ...d, open }))} catalog={catalog} prefill={drawer.prefill} onBooked={refresh} />
          <GameDialog
            game={gameDetail}
            catalog={catalog}
            onClose={() => setGameDetail(null)}
            onBook={(p) => {
              setGameDetail(null);
              book(p);
            }}
          />
        </>
      ) : null}
    </div>
  );
}

function Counter({ label, value, accent }: { label: string; value: number | undefined; accent: string }) {
  return (
    <div className="glass rounded-xl px-5 py-4">
      <div className={cn('font-mono text-3xl font-bold tabular', accent)}>
        {value === undefined ? <span className="inline-block h-8 w-12 animate-pulse rounded bg-surface-2" /> : String(value).padStart(2, '0')}
      </div>
      <div className="mt-1 text-xs uppercase tracking-wider text-muted">{label}</div>
    </div>
  );
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="mb-8">
      <div className="font-mono text-xs uppercase tracking-[0.2em] text-cyan">{eyebrow}</div>
      <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
    </div>
  );
}

function GameExplorer({ catalog, onSelect }: { catalog: Catalog; onSelect: (g: Game) => void }) {
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('All');
  const [platform, setPlatform] = useState<string>('All');
  const genres = ['All', ...new Set(catalog.games.map((g) => g.genre))];
  const games = useMemo(
    () =>
      catalog.games.filter(
        (g) =>
          (genre === 'All' || g.genre === genre) &&
          (platform === 'All' || g.platforms.includes(platform as Game['platforms'][number])) &&
          g.title.toLowerCase().includes(query.toLowerCase()),
      ),
    [catalog.games, genre, platform, query],
  );

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative lg:w-72">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search games"
            aria-label="Search games"
            className="h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-sm outline-none focus:border-cyan/60"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {genres.map((g) => (
            <Chip key={g} active={genre === g} onClick={() => setGenre(g)}>
              {g}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5 lg:ml-auto">
          {['All', ...STATION_CATEGORIES].map((p) => (
            <Chip key={p} active={platform === p} onClick={() => setPlatform(p)} tone="violet">
              {p === 'All' ? 'Any platform' : CATEGORY_LABEL[p as keyof typeof CATEGORY_LABEL]}
            </Chip>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {games.map((g) => {
          const free = catalog.stations.filter((s) => s.installedGames.includes(g.id) && s.status === 'AVAILABLE').length;
          return (
            <button key={g.id} onClick={() => onSelect(g)} className="group text-left cursor-pointer">
              <div
                className={cn(
                  'relative aspect-[3/4] overflow-hidden rounded-xl border border-border bg-gradient-to-br to-background transition group-hover:-translate-y-1 group-hover:border-cyan/50 group-hover:shadow-[0_12px_40px_-12px] group-hover:shadow-cyan/40',
                  GENRE_HUES[g.genre] ?? 'from-zinc-700/40',
                )}
              >
                <div className="grid-bg absolute inset-0 opacity-50" />
                <Gamepad2 className="absolute right-3 top-3 size-5 text-white/30" />
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <div className="text-[11px] uppercase tracking-wider text-white/60">{g.genre}</div>
                  <div className="mt-1 text-lg font-bold leading-tight">{g.title}</div>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3" /> 1–{g.maxPlayers}
                </span>
                <span className={free ? 'text-success' : 'text-subtle'}>{free} rigs free</span>
              </div>
            </button>
          );
        })}
        {games.length === 0 ? <p className="col-span-full text-muted">No games match those filters.</p> : null}
      </div>
    </div>
  );
}

function Chip({ active, onClick, children, tone = 'cyan' }: { active: boolean; onClick: () => void; children: React.ReactNode; tone?: 'cyan' | 'violet' }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1 text-xs transition cursor-pointer',
        active
          ? tone === 'cyan'
            ? 'border-cyan/50 bg-cyan/10 text-cyan'
            : 'border-violet/50 bg-violet/10 text-violet'
          : 'border-border text-muted hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function GameDialog({ game, catalog, onClose, onBook }: { game: Game | null; catalog: Catalog; onClose: () => void; onBook: (p: BookingPrefill) => void }) {
  if (!game) return null;
  const stations = catalog.stations.filter((s) => s.installedGames.includes(game.id));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={game.title} description={`${game.genre} · up to ${game.maxPlayers} players · ${game.platforms.map((p) => CATEGORY_LABEL[p]).join(', ')}`}>
        <div className="space-y-5">
          {catalog.branches.map((b) => {
            const list = stations.filter((s) => s.branchId === b.id);
            if (!list.length) return null;
            return (
              <div key={b.id}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold">{b.name}</span>
                  <Button size="sm" variant="ghost" onClick={() => onBook({ branchId: b.id, gameId: game.id })}>
                    Book at this branch <ArrowRight />
                  </Button>
                </div>
                <div className="grid gap-2">
                  {list.map((s) => (
                    <button
                      key={s.id}
                      disabled={s.status === 'MAINTENANCE'}
                      onClick={() => onBook({ stationId: s.id, gameId: game.id })}
                      className="flex items-center justify-between rounded-lg border border-border bg-background/50 px-3 py-2.5 text-left transition hover:border-cyan/50 disabled:opacity-40 cursor-pointer"
                    >
                      <div>
                        <div className="text-sm">{s.name}</div>
                        <div className="text-xs text-subtle">{CATEGORY_LABEL[s.category]}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-sm">{formatINR(s.hourlyRate)}/h</div>
                        <StatusDot status={s.status} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {stations.length === 0 ? <p className="text-sm text-muted">Not installed on any rig yet.</p> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}