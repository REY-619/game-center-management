import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { PRICING_RULE_TYPES, STATION_CATEGORIES } from '@/lib/domain';
import {
  assignGames,
  cancelBooking,
  deleteBranch,
  deleteGame,
  deletePricingRule,
  deleteStation,
  refundSession,
  saveBranch,
  saveGame,
  savePricingRule,
  saveStation,
  setMaintenance,
} from '@/server/admin';
import { managerUntil } from '@/server/admin-auth';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';

const id = z.string().min(1).max(64);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, 'Use HH:MM');
const money = z.number().min(0).max(100_000);
const name = z.string().trim().min(1).max(80);

const Action = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('branch.save'),
    branch: z.object({
      id: id.optional(),
      name,
      city: name,
      address: z.string().trim().min(1).max(200),
      timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
      open: hhmm,
      close: hhmm,
      taxPercent: z.number().min(0).max(50),
    }),
  }),
  z.object({ action: z.literal('branch.delete'), id }),
  z.object({
    action: z.literal('station.save'),
    station: z.object({
      id: id.optional(),
      branchId: id,
      name,
      category: z.enum(STATION_CATEGORIES),
      specs: z.string().trim().max(200).default(''),
      hourlyRate: money.optional(),
      extraControllerRate: money.optional(),
      maintenance: z.boolean().default(false),
      installedGames: z.array(id).max(500).default([]),
    }),
  }),
  z.object({ action: z.literal('station.maintenance'), id, on: z.boolean() }),
  z.object({ action: z.literal('station.delete'), id }),
  z.object({
    action: z.literal('game.save'),
    game: z.object({
      id: id.optional(),
      title: name,
      genre: name,
      platforms: z.array(z.enum(STATION_CATEGORIES)).min(1).max(5),
      maxPlayers: z.number().int().min(1).max(64),
      coverImage: z.union([z.url({ protocol: /^https?$/ }).max(500), z.literal(''), z.null()]).default(null),
      stationIds: z.array(id).max(500).optional(),
    }),
  }),
  z.object({ action: z.literal('game.delete'), id }),
  z.object({
    action: z.literal('game.assign'),
    gameIds: z.array(id).min(1).max(200),
    stationIds: z.array(id).min(1).max(500),
    mode: z.enum(['add', 'remove']),
  }),
  z.object({
    action: z.literal('rule.save'),
    rule: z.object({
      id: id.optional(),
      branchId: id.nullable(),
      category: z.enum(STATION_CATEGORIES).nullable(),
      name,
      type: z.enum(PRICING_RULE_TYPES),
      adjustmentType: z.enum(['PERCENT', 'FLAT']),
      adjustmentValue: z.number().min(-100_000).max(100_000),
      baseHourlyRate: money.nullable(),
      extraControllerRate: money.nullable(),
      minHours: z.number().int().min(1).max(24).nullable(),
      minStations: z.number().int().min(2).max(50).nullable(),
      startTime: hhmm.nullable(),
      endTime: hhmm.nullable(),
      daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7),
      active: z.boolean(),
    }),
  }),
  z.object({ action: z.literal('rule.delete'), id }),
  z.object({ action: z.literal('session.refund'), id }),
  z.object({ action: z.literal('booking.cancel'), id }),
]);

export const POST = (req: Request) =>
  handle(async () => {
    const a = Action.parse(await req.json());
    const ctx = { manager: (await managerUntil()) != null };
    const result = await run(a, ctx);
    // Booking, POS and dashboard read live data; drop any cached render of them.
    for (const path of ['/', '/pos', '/admin']) revalidatePath(path);
    return result;
  });

function run(a: z.infer<typeof Action>, ctx: { manager: boolean }) {
  switch (a.action) {
    case 'branch.save':
      return saveBranch(a.branch, ctx);
    case 'branch.delete':
      return deleteBranch(a.id, ctx);
    case 'station.save':
      return saveStation(a.station, ctx);
    case 'station.maintenance':
      return setMaintenance(a.id, a.on);
    case 'station.delete':
      return deleteStation(a.id, ctx);
    case 'game.save':
      return saveGame({ ...a.game, coverImage: a.game.coverImage || null });
    case 'game.delete':
      return deleteGame(a.id, ctx);
    case 'game.assign':
      return assignGames(a);
    case 'rule.save':
      return savePricingRule(a.rule, ctx);
    case 'rule.delete':
      return deletePricingRule(a.id, ctx);
    case 'session.refund':
      return refundSession(a.id, ctx);
    case 'booking.cancel':
      return cancelBooking(a.id, ctx);
  }
}
