/**
 * Seeds PostgreSQL with the demo data set (replaces every row):
 * 2 branches · 12 stations · 10 games · menu · pricing rules · members · bookings · 5 live sessions.
 *
 * The app already does this by itself on first connection to an empty database. Run it to start over:
 *   DATABASE_URL=postgres://… pnpm db:seed
 */
import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client';
import { seedDatabase } from '../src/server/postgres';
import { buildSeed } from '../src/server/seed-data';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const db = buildSeed();
  await prisma.$transaction((tx) => seedDatabase(tx, db), { timeout: 60_000 });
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