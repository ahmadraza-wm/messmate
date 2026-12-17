import { promises as fs } from 'node:fs';
import path from 'node:path';
import { assertStorageConfigured, getStoredJson, hasDatabase, setStoredJson } from '@/lib/persistence';

export type Transaction = { date: string; description: string; mess: number; expense: number; alloc: number[] };
export type Duty = { date?: string; day: string; name: string; status: string; type?: string; note?: string };
export type MessData = { employees: string[]; transactions: Transaction[]; duties: Duty[] };
const dataDir = process.env.MESSMATE_DATA_DIR || path.join(process.cwd(), 'data');
const dataPath = path.join(dataDir, 'mess.json');
const seedPath = path.join(process.cwd(), 'data', 'seed.json');

export async function readData(): Promise<MessData> {
  assertStorageConfigured();
  if (hasDatabase()) {
    const stored = await getStoredJson<MessData>('messmate:workspace');
    if (stored) return stored;
    const seed = JSON.parse(await fs.readFile(seedPath, 'utf8')) as MessData;
    await setStoredJson('messmate:workspace', seed);
    return seed;
  }
  try { return JSON.parse(await fs.readFile(dataPath, 'utf8')) as MessData; }
  catch { const seed = await fs.readFile(seedPath, 'utf8'); await fs.writeFile(dataPath, seed); return JSON.parse(seed) as MessData; }
}
export async function writeData(data: MessData) {
  assertStorageConfigured();
  if (hasDatabase()) { await setStoredJson('messmate:workspace', data); return; }
  await fs.mkdir(path.dirname(dataPath), { recursive: true });
  await fs.writeFile(dataPath, JSON.stringify(data, null, 2));
}
