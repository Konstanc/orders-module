import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';
import { seedDatabase } from './seed.js';

try {
  process.loadEnvFile();
} catch {
  // DATABASE_URL may be provided through the environment instead of a .env file.
}

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required to run the database seed');
}

const pool = new Pool({ connectionString: databaseUrl });
const db = drizzle(pool, { schema });

try {
  const { customerCount, couponCount, productCount, priceListCount } =
    await seedDatabase(db);
  console.log(
    `Seeded ${customerCount} customers, ${couponCount} discount coupons, ${productCount} products and ${priceListCount} prices.`,
  );
} finally {
  await pool.end();
}
