'use client';

import { createContext, useContext } from 'react';

import type { getAdminCatalog, getOverview } from '@/server/admin';

export type Overview = Awaited<ReturnType<typeof getOverview>>;
export type Catalog = Awaited<ReturnType<typeof getAdminCatalog>>;
export type CatalogStation = Catalog['stations'][number];

export type AdminAction = { action: string } & Record<string, unknown>;

export interface AdminCtx {
  /** Runs a dashboard action. Asks for the manager PIN once when the server requires it. */
  call: <T = unknown>(body: AdminAction, okMessage?: string | ((result: T) => string)) => Promise<T | null>;
  /** Asks the person to confirm before something they can't undo. */
  confirm: (opts: { title: string; text: string; action: string; danger?: boolean }) => Promise<boolean>;
  busy: boolean;
  catalog: Catalog | null;
  /** 'all' or a branch id */
  scope: string;
}

export const AdminContext = createContext<AdminCtx | null>(null);

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin outside AdminConsole');
  return ctx;
}