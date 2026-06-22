import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { Pool } from 'pg';

async function runMigrations(): Promise<void> {
  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ??
      'postgresql://gateway:gateway_secret@localhost:5432/integration_gateway',
  });

  try {
    const sqlPath = path.join(__dirname, '001_init.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    console.log('Running migrations…');
    await pool.query(sql);
    console.log('✅ Migrations complete');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
