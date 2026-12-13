'use client';

import { Database, Gamepad2, LayoutDashboard, Lock, LockOpen, MapPin, Monitor, ShieldAlert, Tags } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Logo } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/primitives';
import { api, cn } from '@/lib/utils';

import { type AdminAction, AdminContext, type AdminCtx, type Catalog, type Overview } from './admin-context';
import { BranchesTab, GamesTab, StationsTab } from './catalog-tabs';
import { OverviewTab } from './overview-tab';
import { PricingTab } from './pricing-tab';

type LockState = { unlockedUntil: string | null; defaultPin: boolean };
type Tab = 'overview' | 'pricing' | 'branches' | 'stations' | 'games';

const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'pricing', label: 'Pricing', icon: Tags },
  { id: 'branches', label: 'Branches', icon: MapPin },
  { id: 'stations', label: 'Stations', icon: Monitor },
  { id: 'games', label: 'Games', icon: Gamepad2 },
];

const SCOPE_KEY = 'gz.admin.branch';
const TAB_KEY = 'gz.admin.tab';

export function AdminConsole() {
  const [scope, setScope] = useState<string>('all');
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [lock, setLock] = useState<LockState>({ unlockedUntil: null, defaultPin: false });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // PIN and confirm prompts resolve promises so actions can await the person's answer.
  const [pinPrompt, setPinPrompt] = useState<string | null>(null);
  const pinResolve = useRef<((ok: boolean) => void) | null>(null);
  const [confirmPrompt, setConfirmPrompt] = useState<{ title: string; text: string; action: string; danger?: boolean } | null>(null);
  const confirmResolve = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    const s = localStorage.getItem(SCOPE_KEY);
    const t = localStorage.getItem(TAB_KEY) as Tab | null;
    if (s) setScope(s);
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, []);

  const flash = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    window.setTimeout(() => setToast((cur) => (cur?.msg === msg ? null : cur)), 4000);
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const data = await api<Overview & { lock: LockState }>(`/api/admin?view=overview&branch=${encodeURIComponent(scope)}`);
      setOverview(data);
      setLock(data.lock);
      setLoadError(null);
    } catch (e) {
      const err = e as Error & { status?: number };
      // A branch saved in this browser may have been deleted: fall back to all branches.
      if (err.status === 404 && scope !== 'all') {
        localStorage.removeItem(SCOPE_KEY);
        setScope('all');
        return;
      }
      setLoadError(err.message);
    }
  }, [scope]);

  const loadCatalog = useCallback(async () => {
    try {
      const data = await api<Catalog & { lock: LockState }>('/api/admin?view=catalog');
      setCatalog(data);
      setLock(data.lock);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    const t = window.setInterval(loadOverview, 30_000);
    return () => window.clearInterval(t);
  }, [loadOverview]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const lockLeft = lock.unlockedUntil ? Math.max(0, Math.floor((Date.parse(lock.unlockedUntil) - now) / 1000)) : 0;
  const unlocked = lockLeft > 0;

  const askPin = useCallback((reason: string) => {
    pinResolve.current?.(false);
    setPinPrompt(reason);
    return new Promise<boolean>((resolve) => {
      pinResolve.current = resolve;
    });
  }, []);

  const closePin = (ok: boolean) => {
    pinResolve.current?.(ok);
    pinResolve.current = null;
    setPinPrompt(null);
  };

  const confirm = useCallback<AdminCtx['confirm']>((opts) => {
    confirmResolve.current?.(false);
    setConfirmPrompt(opts);
    return new Promise<boolean>((resolve) => {
      confirmResolve.current = resolve;
    });
  }, []);

  const closeConfirm = (ok: boolean) => {
    confirmResolve.current?.(ok);
    confirmResolve.current = null;
    setConfirmPrompt(null);
  };

  const call = useCallback(
    async <T,>(body: AdminAction, okMessage?: string | ((r: T) => string)): Promise<T | null> => {
      setBusy(true);
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            const result = await api<T>('/api/admin/actions', { json: body });
            if (okMessage) flash(typeof okMessage === 'function' ? okMessage(result) : okMessage);
            await Promise.all([loadOverview(), loadCatalog()]);
            return result;
          } catch (e) {
            const err = e as Error & { code?: string };
            if (err.code === 'PIN_REQUIRED' && attempt === 0) {
              if (await askPin(err.message)) continue;
              return null;
            }
            flash(err.message, 'err');
            return null;
          }
        }
      } finally {
        setBusy(false);
      }
    },
    [askPin, flash, loadCatalog, loadOverview],
  );

  const relock = async () => {
    try {
      await api('/api/admin/unlock', { method: 'DELETE' });
      setLock((l) => ({ ...l, unlockedUntil: null }));
      flash('Manager mode locked');
    } catch (e) {
      flash((e as Error).message, 'err');
    }
  };

  const ctx = useMemo<AdminCtx>(() => ({ call, confirm, busy, catalog, scope }), [call, confirm, busy, catalog, scope]);

  const branches = catalog?.branches ?? overview?.branches ?? [];
  const storage = overview?.storage ?? catalog?.storage;

  const changeScope = (s: string) => {
    setScope(s);
    setOverview(null);
    localStorage.setItem(SCOPE_KEY, s);
  };
  const changeTab = (t: Tab) => {
    setTab(t);
    localStorage.setItem(TAB_KEY, t);
  };

  return (
    <AdminContext.Provider value={ctx}>
      <div className="min-h-screen">
        <header className="sticky top-0 z-30 border-b border-white/5 bg-background/80 backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
            <Logo />
            <Badge tone="cyan" className="hidden sm:inline-flex">Owner Command Center</Badge>
            <div className="relative">
              <label htmlFor="admin-branch" className="sr-only">Branch</label>
              <select
                id="admin-branch"
                value={scope}
                onChange={(e) => changeScope(e.target.value)}
                className="h-9 cursor-pointer appearance-none rounded-lg border border-border bg-surface pl-3 pr-8 text-sm font-medium text-foreground outline-none focus:border-cyan/60"
              >
                <option value="all">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} · {b.city}
                  </option>
                ))}
              </select>
              <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">▾</span>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {storage ? (
                <span
                  className={cn(
                    'hidden items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] uppercase tracking-wider sm:inline-flex',
                    storage === 'postgres' ? 'border-success/30 text-success' : 'border-warning/30 text-warning',
                  )}
                  title={storage === 'postgres' ? 'Live PostgreSQL data' : 'Demo memory: data resets when the server restarts'}
                >
                  <Database className="size-3" />
                  {storage === 'postgres' ? 'Live DB' : 'Demo'}
                </span>
              ) : null}
              {unlocked ? (
                <Button variant="warning" size="sm" onClick={relock} title="Lock manager mode now">
                  <LockOpen /> Manager · {Math.floor(lockLeft / 60)}:{String(lockLeft % 60).padStart(2, '0')}
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => askPin('Unlock manager mode for 15 minutes.')}>
                  <Lock /> Locked
                </Button>
              )}
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-4 sm:px-6" aria-label="Admin sections">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => changeTab(id)}
                aria-current={tab === id ? 'page' : undefined}
                className={cn(
                  'flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition',
                  tab === id ? 'border-cyan text-foreground' : 'border-transparent text-muted hover:text-foreground',
                )}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </nav>
        </header>

        <main className="space-y-6 px-4 py-6 sm:px-6">
          {lock.defaultPin ? (
            <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <p>
                The manager PIN is still the default <span className="font-mono">1234</span>. Set a private <span className="font-mono">MANAGER_PIN</span>{' '}
                variable in project settings before staff use this screen.
              </p>
            </div>
          ) : null}
          {loadError ? (
            <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
              Couldn&apos;t load the dashboard: {loadError}
            </div>
          ) : null}

          {tab === 'overview' ? <OverviewTab data={overview} /> : null}
          {tab === 'pricing' ? <PricingTab /> : null}
          {tab === 'branches' ? <BranchesTab /> : null}
          {tab === 'stations' ? <StationsTab /> : null}
          {tab === 'games' ? <GamesTab /> : null}
        </main>

        <PinDialog
          reason={pinPrompt}
          onCancel={() => closePin(false)}
          onUnlocked={(until) => {
            setLock((l) => ({ ...l, unlockedUntil: until }));
            closePin(true);
          }}
        />

        <Dialog open={!!confirmPrompt} onOpenChange={(o) => !o && closeConfirm(false)}>
          {confirmPrompt ? (
            <DialogContent title={confirmPrompt.title} description={confirmPrompt.text}>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => closeConfirm(false)}>
                  Keep it
                </Button>
                <Button variant={confirmPrompt.danger ? 'danger' : 'default'} onClick={() => closeConfirm(true)}>
                  {confirmPrompt.action}
                </Button>
              </div>
            </DialogContent>
          ) : null}
        </Dialog>

        {toast ? (
          <div
            role="status"
            className={cn(
              'fixed bottom-6 left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 rounded-lg border px-4 py-2.5 text-sm shadow-xl backdrop-blur',
              toast.tone === 'ok' ? 'border-success/30 bg-success/15 text-success' : 'border-danger/30 bg-danger/15 text-danger',
            )}
          >
            {toast.msg}
          </div>
        ) : null}
      </div>
    </AdminContext.Provider>
  );
}

function PinDialog({ reason, onCancel, onUnlocked }: { reason: string | null; onCancel: () => void; onUnlocked: (until: string) => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (reason) {
      setPin('');
      setError(null);
    }
  }, [reason]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin) return;
    setChecking(true);
    try {
      const r = await api<{ unlockedUntil: string }>('/api/admin/unlock', { json: { pin } });
      onUnlocked(r.unlockedUntil);
    } catch (err) {
      setError((err as Error).message);
      setPin('');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Dialog open={!!reason} onOpenChange={(o) => !o && onCancel()}>
      {reason ? (
        <DialogContent title="Manager PIN" description={reason} className="max-w-sm">
          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label htmlFor="mgr-pin">PIN</Label>
              <Input
                id="mgr-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                maxLength={32}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="text-center font-mono text-2xl tracking-[0.5em]"
              />
              {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
            </div>
            <p className="text-xs text-muted">Stays unlocked on this device for 15 minutes.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit" disabled={!pin || checking}>
                <LockOpen /> Unlock
              </Button>
            </div>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}