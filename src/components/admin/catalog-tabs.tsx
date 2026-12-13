'use client';

import { Building2, Gamepad2, ImageOff, Monitor, Pencil, Plus, Search, Trash2, Users, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, SheetContent } from '@/components/ui/dialog';
import { Badge, Card, Input } from '@/components/ui/primitives';
import { type Branch, CATEGORY_LABEL, type Game, STATION_CATEGORIES, type StationCategory, formatINR } from '@/lib/domain';
import { cn } from '@/lib/utils';

import { type CatalogStation, useAdmin } from './admin-context';
import { CheckRow, Chip, Field, Select, Toggle, numOrNull } from './fields';
import { Empty, SectionTitle } from './overview-tab';

const statusTone = { AVAILABLE: 'success', OCCUPIED: 'danger', RESERVED: 'warning', MAINTENANCE: 'default' } as const;
const statusLabel = { AVAILABLE: 'Free', OCCUPIED: 'In play', RESERVED: 'Reserved', MAINTENANCE: 'Maintenance' } as const;

function Skeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-44 animate-pulse rounded-2xl bg-surface" />
      ))}
    </div>
  );
}

// ───────────────────────────── Branches ─────────────────────────────

type BranchDraft = { id?: string; name: string; city: string; address: string; timezone: string; open: string; close: string; taxPercent: string };

export function BranchesTab() {
  const { catalog, call, confirm, busy } = useAdmin();
  const [draft, setDraft] = useState<BranchDraft | null>(null);
  if (!catalog) return <Skeleton />;

  const edit = (b?: Branch) =>
    setDraft(
      b
        ? { id: b.id, name: b.name, city: b.city, address: b.address, timezone: b.timezone, open: b.operatingHours.open, close: b.operatingHours.close, taxPercent: String(Math.round(b.taxRate * 10000) / 100) }
        : { name: '', city: '', address: '', timezone: 'Asia/Kolkata', open: '10:00', close: '23:00', taxPercent: '18' },
    );

  const remove = async (b: Branch) => {
    const ok = await confirm({ title: `Delete ${b.name}?`, text: 'The branch and its own pricing rules are removed. This needs the manager PIN.', action: 'Delete branch', danger: true });
    if (ok) await call({ action: 'branch.delete', id: b.id }, `${b.name} deleted`);
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        icon={<Building2 />}
        title={`Branches (${catalog.branches.length})`}
        hint="Opening hours set the bookable slots on the site. Tax rate is the GST added to every bill."
        action={
          <Button size="sm" onClick={() => edit()}>
            <Plus /> Add branch
          </Button>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {catalog.branches.map((b) => {
          const stations = catalog.stations.filter((s) => s.branchId === b.id);
          const down = stations.filter((s) => s.status === 'MAINTENANCE').length;
          return (
            <Card key={b.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{b.name}</h3>
                  <p className="text-sm text-muted">{b.city}</p>
                </div>
                <Badge tone="cyan">GST {Math.round(b.taxRate * 10000) / 100}%</Badge>
              </div>
              <p className="mt-3 text-sm text-muted">{b.address}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-subtle">Hours</dt>
                  <dd className="font-mono tabular">
                    {b.operatingHours.open}–{b.operatingHours.close}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-subtle">Stations</dt>
                  <dd className="font-mono tabular">
                    {stations.length}
                    {down ? <span className="text-warning"> · {down} down</span> : null}
                  </dd>
                </div>
              </dl>
              <div className="mt-auto flex justify-end gap-1 pt-4">
                <Button size="sm" variant="outline" onClick={() => edit(b)}>
                  <Pencil /> Edit
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={busy || stations.length > 0 || catalog.branches.length === 1}
                  title={stations.length ? 'Move or delete its stations first' : 'Delete branch'}
                  aria-label={`Delete ${b.name}`}
                  onClick={() => remove(b)}
                >
                  <Trash2 />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
      <BranchDialog draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}

function BranchDialog({ draft, onClose }: { draft: BranchDraft | null; onClose: () => void }) {
  const { call, busy } = useAdmin();
  const [d, setD] = useState(draft);
  useEffect(() => setD(draft), [draft]);
  if (!d) return <Dialog open={false} />;
  const set = (p: Partial<BranchDraft>) => setD({ ...d, ...p });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await call(
      { action: 'branch.save', branch: { id: d.id, name: d.name.trim(), city: d.city.trim(), address: d.address.trim(), timezone: d.timezone.trim(), open: d.open, close: d.close, taxPercent: Number(d.taxPercent) || 0 } },
      d.id ? 'Branch saved' : `${d.name} added`,
    );
    if (r) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={d.id ? `Edit ${draft?.name}` : 'Add branch'} description={d.id ? 'Changing the tax rate needs the manager PIN.' : 'Add stations to it on the Stations tab.'}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="br-name">
              <Input id="br-name" required maxLength={80} value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Koramangala" />
            </Field>
            <Field label="City" htmlFor="br-city">
              <Input id="br-city" required maxLength={80} value={d.city} onChange={(e) => set({ city: e.target.value })} placeholder="Bengaluru" />
            </Field>
          </div>
          <Field label="Address" htmlFor="br-addr">
            <Input id="br-addr" required maxLength={200} value={d.address} onChange={(e) => set({ address: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field label="Opens" htmlFor="br-open">
              <Input id="br-open" type="time" required value={d.open} onChange={(e) => set({ open: e.target.value })} />
            </Field>
            <Field label="Closes" htmlFor="br-close">
              <Input id="br-close" type="time" required value={d.close} onChange={(e) => set({ close: e.target.value })} />
            </Field>
            <Field label="GST %" htmlFor="br-tax">
              <Input id="br-tax" type="number" min={0} max={50} step="0.01" required value={d.taxPercent} onChange={(e) => set({ taxPercent: e.target.value })} />
            </Field>
          </div>
          <Field label="Timezone" htmlFor="br-tz" hint="IANA name, e.g. Asia/Kolkata">
            <Input id="br-tz" required maxLength={64} value={d.timezone} onChange={(e) => set({ timezone: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save branch
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────────── Stations ─────────────────────────────

type StationDraft = {
  id?: string;
  branchId: string;
  name: string;
  category: StationCategory;
  specs: string;
  hourlyRate: string;
  extraControllerRate: string;
  maintenance: boolean;
  installedGames: string[];
};

export function StationsTab() {
  const { catalog, scope, call, confirm, busy } = useAdmin();
  const [draft, setDraft] = useState<StationDraft | null>(null);
  const [category, setCategory] = useState<StationCategory | ''>('');
  if (!catalog) return <Skeleton />;

  const branchName = (id: string) => catalog.branches.find((b) => b.id === id)?.name ?? '';
  const list = catalog.stations.filter((s) => (scope === 'all' || s.branchId === scope) && (!category || s.category === category));

  const edit = (s?: CatalogStation) =>
    setDraft(
      s
        ? { id: s.id, branchId: s.branchId, name: s.name, category: s.category, specs: s.specs, hourlyRate: String(s.hourlyRate), extraControllerRate: String(s.extraControllerRate), maintenance: s.status === 'MAINTENANCE', installedGames: s.installedGames }
        : { branchId: scope === 'all' ? (catalog.branches[0]?.id ?? '') : scope, name: '', category: 'PS5', specs: '', hourlyRate: '', extraControllerRate: '', maintenance: false, installedGames: [] },
    );

  const toggleMaintenance = (s: CatalogStation) =>
    call<{ upcomingBookings: number }>({ action: 'station.maintenance', id: s.id, on: s.status !== 'MAINTENANCE' }, (r) =>
      s.status === 'MAINTENANCE'
        ? `${s.name} is back in service`
        : `${s.name} is in maintenance${r.upcomingBookings ? ` · ${r.upcomingBookings} upcoming booking${r.upcomingBookings === 1 ? '' : 's'} to move` : ''}`,
    );

  const remove = async (s: CatalogStation) => {
    const ok = await confirm({ title: `Delete ${s.name}?`, text: 'Stations with booking history can’t be deleted; put those into maintenance instead.', action: 'Delete station', danger: true });
    if (ok) await call({ action: 'station.delete', id: s.id }, `${s.name} deleted`);
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        icon={<Monitor />}
        title={`Stations (${list.length})`}
        hint="Maintenance stops new bookings on the site and grays the station out on the POS."
        action={
          <div className="flex gap-2">
            <Select aria-label="Filter by tier" value={category} onChange={(e) => setCategory(e.target.value as StationCategory | '')} className="h-8 w-40 text-xs">
              <option value="">All tiers</option>
              {STATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={() => edit()} disabled={!catalog.branches.length}>
              <Plus /> Add station
            </Button>
          </div>
        }
      />
      {list.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => {
            const down = s.status === 'MAINTENANCE';
            return (
              <Card key={s.id} className={cn('flex flex-col p-5 transition', down && 'border-dashed opacity-70')}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">{s.name}</h3>
                    <p className="text-xs text-muted">
                      {CATEGORY_LABEL[s.category]}
                      {scope === 'all' ? ` · ${branchName(s.branchId)}` : ''}
                    </p>
                  </div>
                  <Badge tone={statusTone[s.liveStatus]}>{statusLabel[s.liveStatus]}</Badge>
                </div>
                {s.specs ? <p className="mt-2 line-clamp-2 text-xs text-subtle">{s.specs}</p> : null}
                <div className="mt-3 flex items-baseline gap-3 text-sm">
                  <span className="font-mono tabular text-cyan">{formatINR(s.hourlyRate)}/h</span>
                  <span className="text-xs text-muted">+{formatINR(s.extraControllerRate)}/controller</span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  <Gamepad2 className="mr-1 inline size-3" />
                  {s.installedGames.length} game{s.installedGames.length === 1 ? '' : 's'} installed
                  {s.upcomingBookings ? ` · ${s.upcomingBookings} upcoming booking${s.upcomingBookings === 1 ? '' : 's'}` : ''}
                </p>
                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  <label className="flex items-center gap-2 text-xs text-muted">
                    <Toggle
                      checked={down}
                      tone="warning"
                      disabled={busy || (!down && s.liveStatus === 'OCCUPIED')}
                      onChange={() => toggleMaintenance(s)}
                      label={down ? `Take ${s.name} out of maintenance` : `Put ${s.name} into maintenance`}
                    />
                    <Wrench className="size-3.5" /> Maintenance
                  </label>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => edit(s)}>
                      <Pencil /> Edit
                    </Button>
                    <Button size="icon" variant="ghost" disabled={busy} onClick={() => remove(s)} aria-label={`Delete ${s.name}`}>
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Empty text="No stations here yet." />
      )}
      <StationSheet draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}

function StationSheet({ draft, onClose }: { draft: StationDraft | null; onClose: () => void }) {
  const { catalog, call, busy } = useAdmin();
  const [d, setD] = useState(draft);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    setD(draft);
    setShowAll(false);
  }, [draft]);
  if (!d || !catalog) return <Dialog open={false} />;
  const set = (p: Partial<StationDraft>) => setD({ ...d, ...p });

  const compatible = catalog.games.filter((g) => g.platforms.includes(d.category));
  const games = showAll ? catalog.games : [...compatible, ...catalog.games.filter((g) => !g.platforms.includes(d.category) && d.installedGames.includes(g.id))];
  const toggleGame = (id: string, on: boolean) => set({ installedGames: on ? [...d.installedGames, id] : d.installedGames.filter((x) => x !== id) });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await call<{ upcomingBookings: number }>(
      {
        action: 'station.save',
        station: {
          id: d.id,
          branchId: d.branchId,
          name: d.name.trim(),
          category: d.category,
          specs: d.specs.trim(),
          hourlyRate: numOrNull(d.hourlyRate) ?? undefined,
          extraControllerRate: numOrNull(d.extraControllerRate) ?? undefined,
          maintenance: d.maintenance,
          installedGames: d.installedGames,
        },
      },
      (res) => `${d.name} saved${res.upcomingBookings ? ` · ${res.upcomingBookings} upcoming booking${res.upcomingBookings === 1 ? '' : 's'} to move` : ''}`,
    );
    if (r) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <SheetContent title={d.id ? `Edit ${draft?.name}` : 'Add station'} description={d.id ? 'Changing a rate needs the manager PIN.' : 'Leave the rates empty to use the branch rate card.'}>
        <form onSubmit={save} className="space-y-5 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="st-name">
              <Input id="st-name" required maxLength={80} value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="PS5 Bay 4" />
            </Field>
            <Field label="Branch" htmlFor="st-branch">
              <Select id="st-branch" value={d.branchId} onChange={(e) => set({ branchId: e.target.value })}>
                {catalog.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Tier">
            <div className="flex flex-wrap gap-1.5">
              {STATION_CATEGORIES.map((c) => (
                <Chip key={c} active={d.category === c} onClick={() => set({ category: c })}>
                  {CATEGORY_LABEL[c]}
                </Chip>
              ))}
            </div>
          </Field>
          <Field label="Specs" htmlFor="st-specs">
            <Input id="st-specs" maxLength={200} value={d.specs} onChange={(e) => set({ specs: e.target.value })} placeholder='65" OLED · DualSense Edge' />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Hourly rate (₹)" htmlFor="st-rate">
              <Input id="st-rate" type="number" min={0} step="1" value={d.hourlyRate} onChange={(e) => set({ hourlyRate: e.target.value })} placeholder="Rate card" />
            </Field>
            <Field label="Extra controller (₹/h)" htmlFor="st-ctrl">
              <Input id="st-ctrl" type="number" min={0} step="1" value={d.extraControllerRate} onChange={(e) => set({ extraControllerRate: e.target.value })} placeholder="Rate card" />
            </Field>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-sm">
            <span>
              <span className="font-medium">Maintenance</span>
              <span className="block text-xs text-muted">Blocks new bookings and grays the station out on the POS.</span>
            </span>
            <Toggle checked={d.maintenance} tone="warning" onChange={(v) => set({ maintenance: v })} label="Maintenance" />
          </label>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted">
                Installed games ({d.installedGames.length})
              </span>
              <button type="button" className="cursor-pointer text-xs text-cyan hover:underline" onClick={() => setShowAll(!showAll)}>
                {showAll ? `Only ${CATEGORY_LABEL[d.category]} games` : 'Show every game'}
              </button>
            </div>
            {games.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {games.map((g) => (
                  <CheckRow key={g.id} checked={d.installedGames.includes(g.id)} onChange={(on) => toggleGame(g.id, on)} muted={!g.platforms.includes(d.category)}>
                    <span className="block truncate">{g.title}</span>
                    <span className="block text-[11px] text-subtle">{g.genre}</span>
                  </CheckRow>
                ))}
              </div>
            ) : (
              <Empty text={`No ${CATEGORY_LABEL[d.category]} games in the catalog yet.`} />
            )}
          </div>

          <div className="sticky bottom-0 -mx-6 flex justify-end gap-2 border-t border-border bg-background px-6 py-4">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !d.branchId}>
              Save station
            </Button>
          </div>
        </form>
      </SheetContent>
    </Dialog>
  );
}

// ───────────────────────────── Games ─────────────────────────────

type GameDraft = { id?: string; title: string; genre: string; platforms: StationCategory[]; maxPlayers: string; coverImage: string };

export function GamesTab() {
  const { catalog, scope, call, confirm, busy } = useAdmin();
  const [draft, setDraft] = useState<GameDraft | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [q, setQ] = useState('');
  const [platform, setPlatform] = useState<StationCategory | ''>('');

  const games = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (catalog?.games ?? []).filter(
      (g) => (!term || g.title.toLowerCase().includes(term) || g.genre.toLowerCase().includes(term)) && (!platform || g.platforms.includes(platform)),
    );
  }, [catalog, q, platform]);

  if (!catalog) return <Skeleton />;

  const scoped = catalog.stations.filter((s) => scope === 'all' || s.branchId === scope);
  const installs = (g: Game) => scoped.filter((s) => s.installedGames.includes(g.id)).length;
  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const edit = (g?: Game) =>
    setDraft(
      g
        ? { id: g.id, title: g.title, genre: g.genre, platforms: g.platforms, maxPlayers: String(g.maxPlayers), coverImage: g.coverImage ?? '' }
        : { title: '', genre: '', platforms: ['PS5'], maxPlayers: '2', coverImage: '' },
    );

  const remove = async (g: Game) => {
    const ok = await confirm({ title: `Delete ${g.title}?`, text: `It's removed from the catalog and uninstalled from ${installs(g)} station(s). Past play history keeps its hours.`, action: 'Delete game', danger: true });
    if (ok) {
      const r = await call({ action: 'game.delete', id: g.id }, `${g.title} deleted`);
      if (r) setSelected((cur) => cur.filter((x) => x !== g.id));
    }
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        icon={<Gamepad2 />}
        title={`Game catalog (${catalog.games.length})`}
        hint="Select games to install them on many stations at once."
        action={
          <Button size="sm" onClick={() => edit()}>
            <Plus /> Add game
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input aria-label="Search games" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or genre" className="h-9 pl-9" />
        </div>
        <Select aria-label="Filter by platform" value={platform} onChange={(e) => setPlatform(e.target.value as StationCategory | '')} className="h-9 w-44">
          <option value="">All platforms</option>
          {STATION_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </Select>
        {selected.length ? (
          <div className="ml-auto flex items-center gap-2 rounded-lg border border-cyan/30 bg-cyan/10 px-3 py-1.5 text-sm">
            <span className="text-cyan">{selected.length} selected</span>
            <Button size="sm" onClick={() => setAssignOpen(true)}>
              Assign to stations
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
              Clear
            </Button>
          </div>
        ) : null}
      </div>
      {games.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {games.map((g) => {
            const on = selected.includes(g.id);
            return (
              <Card key={g.id} className={cn('group flex flex-col overflow-hidden transition', on && 'border-cyan/60 ring-1 ring-cyan/40')}>
                <div className="relative aspect-[16/9] bg-surface-2">
                  {g.coverImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.coverImage} alt={`${g.title} cover`} loading="lazy" className="size-full object-cover" />
                  ) : (
                    <div className="grid size-full place-items-center text-subtle">
                      <ImageOff className="size-6" />
                    </div>
                  )}
                  <label className="absolute left-3 top-3 flex cursor-pointer items-center rounded-md bg-background/80 p-1.5 backdrop-blur">
                    <input type="checkbox" checked={on} onChange={() => toggle(g.id)} className="size-4 cursor-pointer accent-cyan-500" aria-label={`Select ${g.title}`} />
                  </label>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="truncate font-semibold">{g.title}</h3>
                  <p className="text-xs text-muted">
                    {g.genre} · <Users className="inline size-3" /> {g.maxPlayers}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {g.platforms.map((p) => (
                      <Badge key={p} tone="violet" className="px-2 text-[10px]">
                        {CATEGORY_LABEL[p]}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-auto flex items-center justify-between pt-3">
                    <span className="text-xs text-muted">On {installs(g)} station{installs(g) === 1 ? '' : 's'}</span>
                    <div className="flex">
                      <Button size="icon" variant="ghost" onClick={() => edit(g)} aria-label={`Edit ${g.title}`}>
                        <Pencil />
                      </Button>
                      <Button size="icon" variant="ghost" disabled={busy} onClick={() => remove(g)} aria-label={`Delete ${g.title}`}>
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Empty text={catalog.games.length ? 'No games match.' : 'No games yet.'} />
      )}
      <GameDialog draft={draft} onClose={() => setDraft(null)} />
      <AssignSheet
        open={assignOpen}
        gameIds={selected}
        onClose={(done) => {
          setAssignOpen(false);
          if (done) setSelected([]);
        }}
      />
    </div>
  );
}

function GameDialog({ draft, onClose }: { draft: GameDraft | null; onClose: () => void }) {
  const { call, busy } = useAdmin();
  const [d, setD] = useState(draft);
  useEffect(() => setD(draft), [draft]);
  if (!d) return <Dialog open={false} />;
  const set = (p: Partial<GameDraft>) => setD({ ...d, ...p });
  const togglePlatform = (c: StationCategory) => set({ platforms: d.platforms.includes(c) ? d.platforms.filter((x) => x !== c) : [...d.platforms, c] });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await call(
      { action: 'game.save', game: { id: d.id, title: d.title.trim(), genre: d.genre.trim(), platforms: d.platforms, maxPlayers: Number(d.maxPlayers) || 1, coverImage: d.coverImage.trim() || null } },
      d.id ? 'Game saved' : `${d.title} added`,
    );
    if (r) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={d.id ? `Edit ${draft?.title}` : 'Add game'}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Title" htmlFor="g-title">
            <Input id="g-title" required maxLength={80} value={d.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Genre" htmlFor="g-genre">
              <Input id="g-genre" required maxLength={80} value={d.genre} onChange={(e) => set({ genre: e.target.value })} placeholder="Racing" />
            </Field>
            <Field label="Max players" htmlFor="g-max">
              <Input id="g-max" type="number" min={1} max={64} required value={d.maxPlayers} onChange={(e) => set({ maxPlayers: e.target.value })} />
            </Field>
          </div>
          <Field label="Platforms" hint={d.platforms.length ? undefined : 'Pick at least one.'}>
            <div className="flex flex-wrap gap-1.5">
              {STATION_CATEGORIES.map((c) => (
                <Chip key={c} active={d.platforms.includes(c)} onClick={() => togglePlatform(c)}>
                  {CATEGORY_LABEL[c]}
                </Chip>
              ))}
            </div>
          </Field>
          <Field label="Cover image URL" htmlFor="g-cover" hint="https:// link to a 16:9 image">
            <Input id="g-cover" type="url" maxLength={500} value={d.coverImage} onChange={(e) => set({ coverImage: e.target.value })} placeholder="https://" />
          </Field>
          {d.coverImage.startsWith('http') ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.coverImage} alt="Cover preview" className="aspect-[16/9] w-full rounded-lg border border-border object-cover" />
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !d.platforms.length}>
              Save game
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AssignSheet({ open, gameIds, onClose }: { open: boolean; gameIds: string[]; onClose: (done: boolean) => void }) {
  const { catalog, scope, call, busy } = useAdmin();
  const [stationIds, setStationIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'add' | 'remove'>('add');
  useEffect(() => {
    if (open) {
      setStationIds([]);
      setMode('add');
    }
  }, [open]);
  if (!catalog) return null;

  const games = catalog.games.filter((g) => gameIds.includes(g.id));
  const platforms = new Set(games.flatMap((g) => g.platforms));
  const branches = catalog.branches.filter((b) => scope === 'all' || b.id === scope);
  const fits = (s: CatalogStation) => platforms.has(s.category);
  const toggle = (id: string, on: boolean) => setStationIds((cur) => (on ? [...cur, id] : cur.filter((x) => x !== id)));

  const apply = async () => {
    const r = await call<{ stationsChanged: number }>({ action: 'game.assign', gameIds, stationIds, mode }, (res) =>
      `${mode === 'add' ? 'Installed on' : 'Removed from'} ${res.stationsChanged} station${res.stationsChanged === 1 ? '' : 's'}`,
    );
    if (r) onClose(true);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose(false)}>
      <SheetContent title={`Assign ${games.length} game${games.length === 1 ? '' : 's'}`} description={games.map((g) => g.title).join(', ')}>
        <div className="space-y-5 p-6">
          <div className="grid grid-cols-2 gap-2">
            <Chip active={mode === 'add'} onClick={() => setMode('add')}>
              Install
            </Chip>
            <Chip active={mode === 'remove'} onClick={() => setMode('remove')}>
              Uninstall
            </Chip>
          </div>
          {branches.map((b) => {
            const list = catalog.stations.filter((s) => s.branchId === b.id);
            if (!list.length) return null;
            const matching = list.filter(fits).map((s) => s.id);
            const allOn = matching.length > 0 && matching.every((id) => stationIds.includes(id));
            return (
              <div key={b.id}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted">{b.name}</span>
                  <button
                    type="button"
                    disabled={!matching.length}
                    className="cursor-pointer text-xs text-cyan hover:underline disabled:cursor-not-allowed disabled:text-subtle disabled:no-underline"
                    onClick={() => setStationIds((cur) => (allOn ? cur.filter((x) => !matching.includes(x)) : [...new Set([...cur, ...matching])]))}
                  >
                    {allOn ? 'Clear matching' : `Select ${matching.length} matching`}
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {list.map((s) => (
                    <CheckRow key={s.id} checked={stationIds.includes(s.id)} onChange={(on) => toggle(s.id, on)} muted={!fits(s)}>
                      <span className="block truncate">{s.name}</span>
                      <span className="block text-[11px] text-subtle">{CATEGORY_LABEL[s.category]}</span>
                    </CheckRow>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="sticky bottom-0 -mx-6 flex justify-end gap-2 border-t border-border bg-background px-6 py-4">
            <Button variant="ghost" onClick={() => onClose(false)}>
              Cancel
            </Button>
            <Button variant={mode === 'remove' ? 'danger' : 'default'} disabled={busy || !stationIds.length} onClick={apply}>
              {mode === 'add' ? 'Install' : 'Uninstall'} on {stationIds.length} station{stationIds.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Dialog>
  );
}