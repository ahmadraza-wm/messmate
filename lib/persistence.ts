import { neon } from '@neondatabase/serverless';

type Sql = ReturnType<typeof neon>;
let client: Sql | null = null;
let schema: Promise<unknown> | null = null;

export function hasDatabase() { return Boolean(process.env.DATABASE_URL); }

export function assertStorageConfigured() {
  if (process.env.VERCEL && !hasDatabase()) throw new Error('DATABASE_URL is required on Vercel. Connect a Postgres provider in the Vercel Marketplace.');
}

function getClient() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to use Postgres storage.');
  if (!client) client = neon(process.env.DATABASE_URL);
  return client;
}

async function ensureSchema(sql: Sql) {
  if (!schema) schema = sql`CREATE TABLE IF NOT EXISTS messmate_store (key TEXT PRIMARY KEY, value JSONB NOT NULL)`;
  await schema;
}

export async function getStoredJson<T>(key: string): Promise<T | null> {
  const sql = getClient(); await ensureSchema(sql);
  const rows = await sql`SELECT value FROM messmate_store WHERE key = ${key} LIMIT 1` as unknown as { value: T }[];
  return rows[0]?.value ?? null;
}

export async function setStoredJson<T>(key: string, value: T) {
  const sql = getClient(); await ensureSchema(sql);
  await sql`INSERT INTO messmate_store (key, value) VALUES (${key}, ${JSON.stringify(value)}::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}
