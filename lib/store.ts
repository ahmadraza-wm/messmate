import { promises as fs } from 'node:fs';
import path from 'node:path';
import { assertStorageConfigured, getStoredJson, hasDatabase, setStoredJson } from '@/lib/persistence';

export type Transaction = { date: string; description: string; mess: number; expense: number; alloc: number[]; kind?: string };
export type Duty = { date?: string; day: string; name: string; status: string; type?: string; note?: string };
export type MessData = { employees: string[]; transactions: Transaction[]; duties: Duty[] };
const dataDir = process.env.MESSMATE_DATA_DIR || path.join(process.cwd(), 'data');
const dataPath = path.join(dataDir, 'mess.json');
const seedPath = path.join(process.cwd(), 'data', 'seed.json');

function normalizeDepositRows(data: MessData) {
  let changed = false;
  data.transactions = data.transactions.map(transaction => {
    const isLegacyDeposit = !transaction.kind && /\bdeposit\b/i.test(transaction.description);
    if (transaction.kind !== 'deposit' && !isLegacyDeposit) return transaction;
    const alloc = transaction.alloc.map(value => -Math.abs(Number(value) || 0));
    const deposited = transaction.alloc.reduce((sum, value) => sum + Math.abs(Number(value) || 0), 0);
    const mess = Math.abs(Number(transaction.mess) || 0) || deposited;
    if (transaction.kind !== 'deposit' || transaction.mess !== mess || transaction.alloc.some((value, index) => Number(value) !== alloc[index])) changed = true;
    return { ...transaction, kind: 'deposit', mess, alloc };
  });
  return changed;
}

export async function readData(): Promise<MessData> {
  assertStorageConfigured();
  if (hasDatabase()) {
    const stored = await getStoredJson<MessData>('messmate:workspace');
    if (stored) { if (normalizeDepositRows(stored)) await setStoredJson('messmate:workspace', stored); return stored; }
    const seed = JSON.parse(await fs.readFile(seedPath, 'utf8')) as MessData;
    normalizeDepositRows(seed);
    await setStoredJson('messmate:workspace', seed);
    return seed;
  }
  try {
    const data = JSON.parse(await fs.readFile(dataPath, 'utf8')) as MessData;
    if (normalizeDepositRows(data)) await fs.writeFile(dataPath, JSON.stringify(data, null, 2));
    return data;
  } catch {
    const data = JSON.parse(await fs.readFile(seedPath, 'utf8')) as MessData;
    normalizeDepositRows(data); await fs.writeFile(dataPath, JSON.stringify(data, null, 2)); return data;
  }
}
export async function writeData(data: MessData) {
  assertStorageConfigured();
  if (hasDatabase()) { await setStoredJson('messmate:workspace', data); return; }
  await fs.mkdir(path.dirname(dataPath), { recursive: true });
  await fs.writeFile(dataPath, JSON.stringify(data, null, 2));
}
