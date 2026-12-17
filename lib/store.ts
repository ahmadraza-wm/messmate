import { promises as fs } from 'node:fs';
import path from 'node:path';
import { assertStorageConfigured, getStoredJson, hasDatabase, setStoredJson } from '@/lib/persistence';

export type Transaction = { date: string; description: string; mess: number; expense: number; alloc: number[]; kind?: string };
export type Duty = { date?: string; day: string; name: string; status: string; type?: string; note?: string; cycle?: number };
export type MessData = { employees: string[]; transactions: Transaction[]; duties: Duty[] };
const dataDir = process.env.MESSMATE_DATA_DIR || path.join(process.cwd(), 'data');
const dataPath = path.join(dataDir, 'mess.json');
const seedPath = path.join(process.cwd(), 'data', 'seed.json');
const seedImportKey = 'messmate:migration:december-sheet-v1';
const localSeedMarker = path.join(dataDir, '.december-sheet-v1-imported');

function isEmptyWorkspace(data: MessData) { return !data.employees.length && !data.transactions.length && !data.duties.length; }
function hasSeedData(data: MessData) { return Boolean(data.employees.length || data.transactions.length || data.duties.length); }
async function readSeed(): Promise<MessData> {
  const seed = JSON.parse(await fs.readFile(seedPath, 'utf8')) as MessData;
  normalizeDepositRows(seed);
  return seed;
}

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
    const migrated = await getStoredJson<boolean>(seedImportKey);
    if (stored) {
      if (!migrated) {
        if (isEmptyWorkspace(stored)) {
          const seed = await readSeed();
          if (hasSeedData(seed)) { await setStoredJson('messmate:workspace', seed); await setStoredJson(seedImportKey, true); return seed; }
        }
        await setStoredJson(seedImportKey, true);
      }
      if (normalizeDepositRows(stored)) await setStoredJson('messmate:workspace', stored);
      return stored;
    }
    const seed = await readSeed();
    await setStoredJson('messmate:workspace', seed);
    await setStoredJson(seedImportKey, true);
    return seed;
  }
  try {
    const data = JSON.parse(await fs.readFile(dataPath, 'utf8')) as MessData;
    let migrated = false;
    try { await fs.access(localSeedMarker); migrated = true; } catch { /* first local seed import */ }
    if (!migrated) {
      if (isEmptyWorkspace(data)) {
        const seed = await readSeed();
        if (hasSeedData(seed)) { await fs.writeFile(dataPath, JSON.stringify(seed, null, 2)); await fs.writeFile(localSeedMarker, 'imported\n'); return seed; }
      }
      await fs.writeFile(localSeedMarker, 'imported\n');
    }
    if (normalizeDepositRows(data)) await fs.writeFile(dataPath, JSON.stringify(data, null, 2));
    return data;
  } catch {
    const data = await readSeed();
    await fs.mkdir(path.dirname(dataPath), { recursive: true });
    await fs.writeFile(dataPath, JSON.stringify(data, null, 2));
    await fs.writeFile(localSeedMarker, 'imported\n');
    return data;
  }
}
export async function writeData(data: MessData) {
  assertStorageConfigured();
  if (hasDatabase()) { await setStoredJson('messmate:workspace', data); return; }
  await fs.mkdir(path.dirname(dataPath), { recursive: true });
  await fs.writeFile(dataPath, JSON.stringify(data, null, 2));
}
