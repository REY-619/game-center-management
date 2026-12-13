'use client';

import { Calculator, Pencil, Plus, Sparkles, Tags, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Badge, Card, Input, Stepper } from '@/components/ui/primitives';
import {
  type AdjustmentType,
  type Branch,
  CATEGORY_LABEL,
  DAY_SHORT,
  type PricingRule,
  type PricingRuleType,
  RULE_TYPE_LABEL,
  STATION_CATEGORIES,
  type StationCategory,
  adjustmentLabel,
  bookingQuote,
  formatINR,
  localDay,
  scheduleLabel,
  windowActive,
  zonedToUtc,
} from '@/lib/domain';
import { cn } from '@/lib/utils';

import { useAdmin } from './admin-context';
import { Chip, Field, Select, Toggle, numOrNull } from './fields';
import { Empty, SectionTitle } from './overview-tab';

type Draft = {
  id?: string;
  name: string;
  type: PricingRuleType;
  branchId: string; // '' = all branches
  category: string; // '' = all categories
  adjustmentType: AdjustmentType;
  amount: string; // absolute value; the sign comes from the rule type
  baseHourlyRate: string;
  extraControllerRate: string;
  minHours: string;
  minStations: string;
  startTime: string;
  endTime: string;
  daysOfWeek: number[];
  active: boolean;
};

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

function toDraft(r: Partial<PricingRule> & { type: PricingRuleType }): Draft {
  return {
    id: r.id,
    name: r.name ?? '',
    type: r.type,
    branchId: r.branchId ?? '',
    category: r.category ?? '',
    adjustmentType: r.adjustmentType ?? (r.type === 'GROUP_PACKAGE' ? 'FLAT' : 'PERCENT'),
    amount: r.adjustmentValue ? String(Math.abs(r.adjustmentValue)) : '',
    baseHourlyRate: r.baseHourlyRate != null ? String(r.baseHourlyRate) : '',
    extraControllerRate: r.extraControllerRate != null ? String(r.extraControllerRate) : '',
    minHours: String(r.minHours ?? 3),
    minStations: String(r.minStations ?? 3),
    startTime: r.startTime ?? '',
    endTime: r.endTime ?? '',
    daysOfWeek: r.daysOfWeek ?? [],
    active: r.active ?? true,
  };
}

function fromDraft(d: Draft) {
  const amount = Number(d.amount) || 0;
  // Happy hours and percent packages are discounts; peak hours are surcharges.
  const negative = d.type === 'HAPPY_HOUR' || (d.type === 'GROUP_PACKAGE' && d.adjustmentType === 'PERCENT');
  return {
    id: d.id,
    name: d.name.trim(),
    type: d.type,
    branchId: d.branchId || null,
    category: (d.category || null) as StationCategory | null,
    adjustmentType: d.type === 'BASE_RATE' ? ('FLAT' as const) : d.adjustmentType,
    adjustmentValue: d.type === 'BASE_RATE' ? 0 : negative ? -amount : amount,
    baseHourlyRate: d.type === 'BASE_RATE' ? numOrNull(d.baseHourlyRate) : null,
    extraControllerRate: d.type === 'BASE_RATE' ? (numOrNull(d.extraControllerRate) ?? 0) : null,
    minHours: d.type === 'GROUP_PACKAGE' ? numOrNull(d.minHours) : null,
    minStations: d.type === 'GROUP_PACKAGE' ? numOrNull(d.minStations) : null,
    startTime: d.type === 'PEAK_HOUR' || d.type === 'HAPPY_HOUR' ? d.startTime || null : null,
    endTime: d.type === 'PEAK_HOUR' || d.type === 'HAPPY_HOUR' ? d.endTime || null : null,
    daysOfWeek: d.type === 'PEAK_HOUR' || d.type === 'HAPPY_HOUR' ? d.daysOfWeek : [],
    active: d.active,
  };
}

export function PricingTab() {
  const { catalog, scope, call, confirm, busy } = useAdmin();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  if (!catalog) return <div className="h-96 animate-pulse rounded-2xl bg-surface" />;

  const branches = catalog.branches.filter((b) => scope === 'all' || b.id === scope);
  const branchName = (id: string | null) => (id ? (catalog.branches.find((b) => b.id === id)?.name ?? 'Removed branch') : 'All branches');
  const rules = catalog.pricingRules.filter((r) => scope === 'all' || !r.branchId || r.branchId === scope);
  const adjustments = rules.filter((r) => r.type !== 'BASE_RATE');

  const liveNow = (r: PricingRule) => branches.some((b) => (!r.branchId || r.branchId === b.id) && r.active && windowActive(r, new Date(now), b));

  const toggleActive = (r: PricingRule) =>
    call({ action: 'rule.save', rule: { ...r, active: !r.active } }, `${r.name} ${r.active ? 'paused' : 'turned on'}`);

  const remove = async (r: PricingRule) => {
    const ok = await confirm({ title: `Delete “${r.name}”?`, text: 'Prices already paid stay as they are. New bookings and bills stop using this rule.', action: 'Delete rule', danger: true });
    if (ok) await call({ action: 'rule.delete', id: r.id }, 'Rule deleted');
  };

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <SectionTitle
          icon={<Tags />}
          title="Rate card"
          hint="Base hourly and extra-controller rates per branch and station tier. Saving a rate updates those stations."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr className="border-b border-border">
                <th className="py-2.5 pr-4 font-medium">Branch</th>
                {STATION_CATEGORIES.map((c) => (
                  <th key={c} className="px-3 py-2.5 font-medium">
                    {CATEGORY_LABEL[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.id} className="border-b border-border/50 last:border-0">
                  <td className="py-3 pr-4 font-medium">{b.name}</td>
                  {STATION_CATEGORIES.map((c) => (
                    <RateCell key={c} branch={b} category={c} onEdit={setDraft} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle
          icon={<Sparkles />}
          title="Peak, happy hour & group packages"
          hint="Peak and happy-hour adjustments add up when they overlap. A group package replaces the hourly rate for big multi-station bookings."
          action={
            <Button size="sm" onClick={() => setDraft(toDraft({ type: 'PEAK_HOUR', branchId: scope === 'all' ? null : scope }))}>
              <Plus /> New rule
            </Button>
          }
        />
        {adjustments.length ? (
          <ul className="divide-y divide-border/60">
            {adjustments.map((r) => (
              <li key={r.id} className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 py-3', !r.active && 'opacity-50')}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    <Badge tone={r.type === 'PEAK_HOUR' ? 'warning' : r.type === 'HAPPY_HOUR' ? 'success' : 'violet'}>{RULE_TYPE_LABEL[r.type]}</Badge>
                    {liveNow(r) ? <Badge tone="cyan">Live now</Badge> : null}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {branchName(r.branchId)} · {r.category ? CATEGORY_LABEL[r.category] : 'All stations'} ·{' '}
                    {r.type === 'GROUP_PACKAGE' ? `${r.minHours}h+ on ${r.minStations}+ stations` : scheduleLabel(r)}
                  </div>
                </div>
                <span className={cn('font-mono text-lg tabular', r.adjustmentValue < 0 || r.type === 'GROUP_PACKAGE' ? 'text-success' : 'text-warning')}>
                  {adjustmentLabel(r)}
                </span>
                <div className="flex items-center gap-1">
                  <Toggle checked={r.active} disabled={busy} onChange={() => toggleActive(r)} label={r.active ? `Pause ${r.name}` : `Turn on ${r.name}`} />
                  <Button size="icon" variant="ghost" onClick={() => setDraft(toDraft(r))} aria-label={`Edit ${r.name}`}>
                    <Pencil />
                  </Button>
                  <Button size="icon" variant="ghost" disabled={busy} onClick={() => remove(r)} aria-label={`Delete ${r.name}`}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty text="No peak, happy-hour or package rules yet." />
        )}
      </Card>

      <PriceCheck />

      <RuleDialog draft={draft} onClose={() => setDraft(null)} branches={catalog.branches} />
    </div>
  );
}

function RateCell({ branch, category, onEdit }: { branch: Branch; category: StationCategory; onEdit: (d: Draft) => void }) {
  const { catalog } = useAdmin();
  const stations = catalog!.stations.filter((s) => s.branchId === branch.id && s.category === category);
  const own = catalog!.pricingRules.find((r) => r.type === 'BASE_RATE' && r.branchId === branch.id && r.category === category);
  const global = catalog!.pricingRules.find((r) => r.type === 'BASE_RATE' && !r.branchId && r.category === category);
  const rule = own ?? global;
  const hourly = rule?.baseHourlyRate ?? stations[0]?.hourlyRate;
  const extra = rule?.extraControllerRate ?? stations[0]?.extraControllerRate;
  const mixed = new Set(stations.map((s) => s.hourlyRate)).size > 1;

  if (!stations.length && !rule) return <td className="px-3 py-3 text-xs text-subtle">—</td>;

  const edit = () =>
    onEdit(
      own
        ? toDraft(own)
        : toDraft({
            type: 'BASE_RATE',
            name: `${branch.name} ${CATEGORY_LABEL[category]}`,
            branchId: branch.id,
            category,
            baseHourlyRate: hourly ?? null,
            extraControllerRate: extra ?? 0,
          }),
    );

  return (
    <td className="px-3 py-3">
      <button onClick={edit} className="group flex cursor-pointer flex-col items-start text-left" aria-label={`Edit ${CATEGORY_LABEL[category]} rate at ${branch.name}`}>
        <span className="flex items-center gap-1.5 font-mono tabular text-foreground group-hover:text-cyan">
          {hourly != null ? `₹${hourly}/h` : 'Set rate'} <Pencil className="size-3 opacity-0 transition group-hover:opacity-100" />
        </span>
        <span className="text-[11px] text-muted">
          +₹{extra ?? 0}/controller · {stations.length} stn{mixed ? ' · mixed' : ''}
          {!own && global ? ' · chain rate' : ''}
        </span>
      </button>
    </td>
  );
}

function RuleDialog({ draft, onClose, branches }: { draft: Draft | null; onClose: () => void; branches: Branch[] }) {
  const { call, busy } = useAdmin();
  const [d, setD] = useState<Draft | null>(draft);
  useEffect(() => setD(draft), [draft]);
  if (!d) return <Dialog open={false} />;

  const set = (patch: Partial<Draft>) => setD({ ...d, ...patch });
  const windowed = d.type === 'PEAK_HOUR' || d.type === 'HAPPY_HOUR';
  const editingBase = d.type === 'BASE_RATE';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await call<{ stationsUpdated: number }>({ action: 'rule.save', rule: fromDraft(d) }, (res) =>
      res.stationsUpdated ? `Rule saved · ${res.stationsUpdated} station rate${res.stationsUpdated === 1 ? '' : 's'} updated` : 'Rule saved',
    );
    if (r) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={d.id ? `Edit ${RULE_TYPE_LABEL[d.type].toLowerCase()}` : 'New pricing rule'} description="Changes need the manager PIN and apply to new bookings and bills right away." className="max-w-xl">
        <form onSubmit={save} className="space-y-4">
          {!d.id && !editingBase ? (
            <div className="grid grid-cols-3 gap-2">
              {(['PEAK_HOUR', 'HAPPY_HOUR', 'GROUP_PACKAGE'] as const).map((t) => (
                <Chip key={t} active={d.type === t} onClick={() => set({ type: t, adjustmentType: t === 'GROUP_PACKAGE' ? 'FLAT' : 'PERCENT' })}>
                  {RULE_TYPE_LABEL[t]}
                </Chip>
              ))}
            </div>
          ) : null}

          <Field label="Name" htmlFor="rule-name">
            <Input id="rule-name" required maxLength={80} value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder={windowed ? 'Weekend prime time' : 'Party pack'} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Branch" htmlFor="rule-branch">
              <Select id="rule-branch" value={d.branchId} onChange={(e) => set({ branchId: e.target.value })}>
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Station tier" htmlFor="rule-cat">
              <Select id="rule-cat" value={d.category} required={editingBase} onChange={(e) => set({ category: e.target.value })}>
                {editingBase ? null : <option value="">All stations</option>}
                {STATION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {editingBase ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Base hourly rate (₹)" htmlFor="rule-base">
                <Input id="rule-base" type="number" min={1} step="1" required value={d.baseHourlyRate} onChange={(e) => set({ baseHourlyRate: e.target.value })} />
              </Field>
              <Field label="Extra controller (₹/h)" htmlFor="rule-ctrl">
                <Input id="rule-ctrl" type="number" min={0} step="1" value={d.extraControllerRate} onChange={(e) => set({ extraControllerRate: e.target.value })} />
              </Field>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Adjustment" htmlFor="rule-adj-type">
                <Select id="rule-adj-type" value={d.adjustmentType} onChange={(e) => set({ adjustmentType: e.target.value as AdjustmentType })}>
                  {d.type === 'GROUP_PACKAGE' ? (
                    <>
                      <option value="FLAT">Flat ₹ per station-hour</option>
                      <option value="PERCENT">% off the hourly rate</option>
                    </>
                  ) : (
                    <>
                      <option value="PERCENT">{d.type === 'HAPPY_HOUR' ? '% off' : '% on top'}</option>
                      <option value="FLAT">{d.type === 'HAPPY_HOUR' ? '₹ off per hour' : '₹ extra per hour'}</option>
                    </>
                  )}
                </Select>
              </Field>
              <Field
                label={d.type === 'GROUP_PACKAGE' && d.adjustmentType === 'FLAT' ? 'Package rate (₹)' : d.type === 'PEAK_HOUR' ? 'Surcharge' : 'Discount'}
                htmlFor="rule-amount"
                hint={`Shows as ${adjustmentLabel({ type: d.type, adjustmentType: d.adjustmentType, adjustmentValue: fromDraft(d).adjustmentValue })}`}
              >
                <Input id="rule-amount" type="number" min={0} step="any" required value={d.amount} onChange={(e) => set({ amount: e.target.value })} />
              </Field>
            </div>
          )}

          {windowed ? (
            <>
              <Field label="Days" hint="None selected means every day.">
                <div className="flex flex-wrap gap-1.5">
                  {MON_FIRST.map((day) => (
                    <Chip
                      key={day}
                      active={d.daysOfWeek.includes(day)}
                      onClick={() => set({ daysOfWeek: d.daysOfWeek.includes(day) ? d.daysOfWeek.filter((x) => x !== day) : [...d.daysOfWeek, day] })}
                    >
                      {DAY_SHORT[day]}
                    </Chip>
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="From" htmlFor="rule-start">
                  <Input id="rule-start" type="time" value={d.startTime} onChange={(e) => set({ startTime: e.target.value })} />
                </Field>
                <Field label="Until" htmlFor="rule-end" hint="Earlier than From = runs past midnight.">
                  <Input id="rule-end" type="time" value={d.endTime} onChange={(e) => set({ endTime: e.target.value })} />
                </Field>
              </div>
            </>
          ) : null}

          {d.type === 'GROUP_PACKAGE' ? (
            <div className="grid grid-cols-2 gap-4">
              <Field label="Minimum hours" htmlFor="rule-min-h">
                <Input id="rule-min-h" type="number" min={1} max={24} required value={d.minHours} onChange={(e) => set({ minHours: e.target.value })} />
              </Field>
              <Field label="Minimum stations" htmlFor="rule-min-s">
                <Input id="rule-min-s" type="number" min={2} max={50} required value={d.minStations} onChange={(e) => set({ minStations: e.target.value })} />
              </Field>
            </div>
          ) : null}

          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-sm">
            <span>Active</span>
            <Toggle checked={d.active} onChange={(v) => set({ active: v })} label="Rule active" />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save rule
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Quote any station at any time with the live rules, exactly as checkout and the POS compute it. */
function PriceCheck() {
  const { catalog, scope } = useAdmin();
  const stations = useMemo(
    () => (catalog?.stations ?? []).filter((s) => (scope === 'all' || s.branchId === scope) && s.status !== 'MAINTENANCE'),
    [catalog, scope],
  );
  const [stationId, setStationId] = useState('');
  const [day, setDay] = useState('');
  const [time, setTime] = useState('19:00');
  const [hours, setHours] = useState(2);
  const [group, setGroup] = useState(1);

  const station = stations.find((s) => s.id === stationId) ?? stations[0];
  const branch = catalog?.branches.find((b) => b.id === station?.branchId);
  useEffect(() => {
    if (branch && !day) setDay(localDay(branch.timezone));
  }, [branch, day]);

  if (!catalog || !station || !branch) return null;
  const start = day ? zonedToUtc(day, time, branch.timezone) : new Date();
  const quote = bookingQuote({ station, branch, rules: catalog.pricingRules, start, minutes: hours * 60, extraControllers: 0, snacks: [], groupSize: group });

  return (
    <Card className="p-5">
      <SectionTitle icon={<Calculator />} title="Price check" hint="What a customer pays at checkout or the counter, with GST" />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Station" htmlFor="pc-station" className="sm:col-span-2">
            <Select id="pc-station" value={station.id} onChange={(e) => setStationId(e.target.value)}>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {CATEGORY_LABEL[s.category]} · {catalog.branches.find((b) => b.id === s.branchId)?.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date" htmlFor="pc-day">
            <Input id="pc-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <Field label="Start" htmlFor="pc-time">
            <Input id="pc-time" type="time" step={900} value={time} onChange={(e) => setTime(e.target.value || '19:00')} />
          </Field>
          <Field label="Hours">
            <Stepper value={hours} onChange={setHours} min={1} max={12} label="hours" />
          </Field>
          <Field label="Stations together">
            <Stepper value={group} onChange={setGroup} min={1} max={10} label="stations" />
          </Field>
        </div>
        <div className="rounded-xl border border-border bg-background/50 p-4">
          <div className="mb-3 flex gap-2">
            {quote.peak ? <Badge tone="warning">Peak pricing</Badge> : null}
            {quote.deal ? <Badge tone="success">Deal applied</Badge> : null}
            {!quote.peak && !quote.deal ? <Badge>Base rate</Badge> : null}
          </div>
          <ul className="space-y-2 text-sm">
            {quote.lines.map((l) => (
              <li key={l.label}>
                <div className="flex justify-between gap-3">
                  <span>{l.label}</span>
                  <span className="font-mono tabular">{formatINR(l.amount)}</span>
                </div>
                {l.detail ? <p className="text-xs text-muted">{l.detail}</p> : null}
              </li>
            ))}
            <li className="flex justify-between gap-3 border-t border-border pt-2 text-muted">
              <span>GST {Math.round(branch.taxRate * 1000) / 10}%</span>
              <span className="font-mono tabular">{formatINR(quote.tax)}</span>
            </li>
            <li className="flex justify-between gap-3 text-base font-semibold">
              <span>Total</span>
              <span className="font-mono tabular text-cyan">{formatINR(quote.total)}</span>
            </li>
          </ul>
        </div>
      </div>
    </Card>
  );
}