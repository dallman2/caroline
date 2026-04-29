import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { logger } from '@caroline/shared';
import * as schema from './schema';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  logger.error('Unexpected error on idle database client', { error: err });
});

export const db = drizzle(pool, { schema });
