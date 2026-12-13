/**
 * Seeds PostgreSQL from the same snapshot the built-in store uses:
 * 2 branches · 12 stations · 10 games · menu · pricing rules · members · bookings · 5 live sessions.
 *
 *   pnpm exec prisma db push && pnpm exec tsx prisma/seed.ts
 */
import { PrismaClient } from '@prisma/client';

import { buildSeed } from '../src/server/seed-data';

const prisma = new PrismaClient();

async function main() {
  const db = buildSeed();

  await prisma.$transaction([
    prisma.payment.deleteMany(),
    prisma.session.deleteMany(),
    prisma.booking.deleteMany(),
    prisma.walletTransaction.deleteMany(),
    prisma.user.deleteMany(),
    prisma.menuItem.deleteMany(),
    prisma.pricingRule.deleteMany(),
    prisma.station.deleteMany(),
    prisma.game.deleteMany(),
    prisma.branch.deleteMany(),
  ]);

  await prisma.branch.createMany({ data: db.branches });
  await prisma.game.createMany({ data: db.games });
  await prisma.station.createMany({ data: db.stations });
  await prisma.menuItem.createMany({ data: db.menu.map((m) => ({ ...m, branchId: null })) });
  await prisma.pricingRule.createMany({ data: db.pricingRules });
  await prisma.user.createMany({ data: db.users });
  await prisma.walletTransaction.createMany({
    data: db.walletTransactions.map((t) => ({ ...t, createdAt: new Date(t.createdAt) })),
  });
  await prisma.booking.createMany({
    data: db.bookings.map(({ createdAt, startTime, endTime, ...b }) => ({
      ...b,
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      createdAt: new Date(createdAt),
    })),
  });
  for (const { payments, actualStartTime, scheduledEndTime, pausedAt, endedAt, ...s } of db.sessions) {
    await prisma.session.create({
      data: {
        ...s,
        actualStartTime: new Date(actualStartTime),
        scheduledEndTime: scheduledEndTime ? new Date(scheduledEndTime) : null,
        pausedAt: pausedAt ? new Date(pausedAt) : null,
        endedAt: endedAt ? new Date(endedAt) : null,
        payments: { create: payments.map(({ method, amount }) => ({ method, amount })) },
      },
    });
  }

  console.log(
    `Seeded ${db.branches.length} branches, ${db.stations.length} stations, ${db.games.length} games, ` +
      `${db.bookings.length} bookings, ${db.sessions.length} live sessions.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());