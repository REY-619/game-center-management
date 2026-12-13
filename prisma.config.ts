import { defineConfig } from 'prisma/config';

// DATABASE_URL is read from the environment (a private variable in Fimo, or your shell locally).
// `prisma generate` does not need it, so installs and builds work without a database.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});