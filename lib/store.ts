import { promises as fs } from 'node:fs';
import path from 'node:path';
import { assertStorageConfigured, getStoredJson, hasDatabase, setStoredJson } from '@/lib/persistence';

export type Transaction = { date: string; description: string; mess: number; expense: number; alloc: number[]; kind?: string };
export type Duty = { date?: string; time?: string; day: string; name: string; status: string; type?: string; note?: string; cycle?: number; coveredFor?: string };
export type PaymentDetails = { bankName?: string; accountTitle?: string; accountNumber?: string; iban?: string; instructions?: string; qrCode?: string };
export type PaymentReceipt = { id: string; employeeName: string; amount: number; paymentDate: string; image: string; remarks?: string; adminRemarks?: string; submittedAt: string; status: 'pending' | 'verified' | 'rejected'; verifiedAt?: string; transactionDate?: string };
export type Poll = { id: string; question: string; options: string[]; multiple: boolean; startsAt: string; endsAt: string; votes: Record<string, string[]>; createdAt: string };
export type UserNotification = { id: string; title: string; message: string; recipient?: string; createdAt: string; readBy?: string[] };
export type StoredPushSubscription = { employeeName: string; subscription: { endpoint: string; expirationTime?: number | null; keys: { p256dh: string; auth: string } } };
export type MessData = { employees: string[]; transactions: Transaction[]; duties: Duty[]; holidayCountry?: 'IE' | 'US' | 'PK'; inactiveEmployees?: string[]; paymentDetails?: PaymentDetails; paymentReceipts?: PaymentReceipt[]; polls?: Poll[]; notifications?: UserNotification[]; pushSubscriptions?: StoredPushSubscription[] };
const dataDir = process.env.MESSMATE_DATA_DIR || path.join(process.cwd(), 'data');
const dataPath = path.join(dataDir, 'mess.json');
const seedPath = path.join(process.cwd(), 'data', 'seed.json');
const seedImportKey = 'messmate:migration:december-sheet-v3';
const localSeedMarker = path.join(dataDir, '.december-sheet-v3-imported');

function normalizeWorkspace(data: Partial<MessData> | null | undefined): MessData {
  const polls = Array.isArray(data?.polls) ? data.polls.map(poll => {
    const rawVotes = poll && typeof poll.votes === 'object' && poll.votes !== null ? poll.votes as Record<string, unknown> : {};
    const votes = Object.fromEntries(Object.entries(rawVotes).map(([name, choices]) => [name, Array.isArray(choices) ? choices.filter((choice): choice is string => typeof choice === 'string') : typeof choices === 'string' ? [choices] : []]));
    return { ...poll, votes };
  }) : [];
  return { employees: Array.isArray(data?.employees) ? data.employees : [], transactions: Array.isArray(data?.transactions) ? data.transactions : [], duties: Array.isArray(data?.duties) ? data.duties : [], holidayCountry: data?.holidayCountry === 'US' || data?.holidayCountry === 'PK' ? data.holidayCountry : 'IE', inactiveEmployees: Array.isArray(data?.inactiveEmployees) ? data.inactiveEmployees : [], paymentDetails: data?.paymentDetails && typeof data.paymentDetails === 'object' ? data.paymentDetails : undefined, paymentReceipts: Array.isArray(data?.paymentReceipts) ? data.paymentReceipts : [], polls, notifications: Array.isArray(data?.notifications) ? data.notifications : [], pushSubscriptions: Array.isArray(data?.pushSubscriptions) ? data.pushSubscriptions : [] };
}
function hasSeedData(data: MessData) { return Boolean(data.employees.length || data.transactions.length || data.duties.length); }
function employeeKey(name: string) { return name.trim().toLocaleLowerCase(); }
function remapTransaction(transaction: Transaction, fromEmployees: string[], toEmployees: string[]): Transaction {
  const source = new Map(fromEmployees.map((name, index) => [employeeKey(name), Number(transaction.alloc[index]) || 0]));
  return { ...transaction, alloc: toEmployees.map(name => source.get(employeeKey(name)) ?? 0) };
}
function transactionSignature(transaction: Transaction, employees: string[]) {
  const amount = (value: number) => Math.round((Number(value) || 0) * 100) / 100;
  return JSON.stringify([transaction.date, transaction.description.trim().toLocaleLowerCase(), amount(transaction.mess), amount(transaction.expense), ...employees.map((_, index) => amount(transaction.alloc[index]))]);
}
function dutySignature(duty: Duty) { return JSON.stringify([duty.date ?? '', duty.name.trim().toLocaleLowerCase(), duty.type ?? 'duty']); }
function mergeSeedData(currentData: MessData, seedData: MessData) {
  const current = normalizeWorkspace(currentData);
  const seed = normalizeWorkspace(seedData);
  normalizeDepositRows(current);
  normalizeDepositRows(seed);

  const employees = [...current.employees];
  const knownEmployees = new Set(employees.map(employeeKey));
  for (const name of seed.employees) if (!knownEmployees.has(employeeKey(name))) { employees.push(name); knownEmployees.add(employeeKey(name)); }

  const transactions = current.transactions.map(transaction => remapTransaction(transaction, current.employees, employees));
  const existingTransactionCounts = new Map<string, number>();
  for (const transaction of transactions) {
    const signature = transactionSignature(transaction, employees);
    existingTransactionCounts.set(signature, (existingTransactionCounts.get(signature) ?? 0) + 1);
  }
  let addedTransactions = 0;
  for (const transaction of seed.transactions) {
    const mapped = remapTransaction(transaction, seed.employees, employees);
    const signature = transactionSignature(mapped, employees);
    const existing = existingTransactionCounts.get(signature) ?? 0;
    if (existing > 0) { existingTransactionCounts.set(signature, existing - 1); continue; }
    transactions.push(mapped);
    addedTransactions += 1;
  }
  transactions.sort((a, b) => a.date.localeCompare(b.date));

  const duties = current.duties.map(duty => ({ ...duty }));
  const existingDutyCounts = new Map<string, number>();
  for (const duty of duties) {
    const signature = dutySignature(duty);
    existingDutyCounts.set(signature, (existingDutyCounts.get(signature) ?? 0) + 1);
  }
  let addedDuties = 0;
  for (const duty of seed.duties) {
    const signature = dutySignature(duty);
    const existing = existingDutyCounts.get(signature) ?? 0;
    if (existing > 0) { existingDutyCounts.set(signature, existing - 1); continue; }
    duties.push({ ...duty });
    addedDuties += 1;
  }
  duties.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

  const inactiveEmployees = employees.filter(name => current.inactiveEmployees?.some(inactive => employeeKey(inactive) === employeeKey(name)));
  const merged = { employees, transactions, duties, inactiveEmployees, paymentDetails: current.paymentDetails, paymentReceipts: current.paymentReceipts, notifications: current.notifications, pushSubscriptions: current.pushSubscriptions };
  normalizeDepositRows(merged);
  return { data: merged, addedEmployees: employees.length - current.employees.length, addedTransactions, addedDuties };
}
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
    const storedValue = await getStoredJson<Partial<MessData>>('messmate:workspace');
    const stored = storedValue ? normalizeWorkspace(storedValue) : null;
    const migrated = await getStoredJson<boolean>(seedImportKey);
    if (stored) {
      if (!migrated) {
        const seed = await readSeed();
        const result = mergeSeedData(stored, seed);
        await setStoredJson('messmate:workspace', result.data);
        await setStoredJson(seedImportKey, true);
        return result.data;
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
      const seed = await readSeed();
      const merged = mergeSeedData(data, seed).data;
      await fs.writeFile(dataPath, JSON.stringify(merged, null, 2));
      await fs.writeFile(localSeedMarker, 'imported\n');
      return merged;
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

export async function migrateSeedIntoWorkspace() {
  assertStorageConfigured();
  if (hasDatabase() && await getStoredJson<boolean>(seedImportKey)) return { imported: false, reason: 'already-imported' as const };
  if (!hasDatabase()) {
    try { await fs.access(localSeedMarker); return { imported: false, reason: 'already-imported' as const }; }
    catch { /* run the one-time local merge */ }
  }
  const current = hasDatabase() ? normalizeWorkspace(await getStoredJson<Partial<MessData>>('messmate:workspace')) : await readLocalWorkspace();
  const seed = await readSeed();
  if (!hasSeedData(seed)) throw new Error('The bundled seed file contains no data.');
  const result = mergeSeedData(current, seed);
  await writeData(result.data);
  if (hasDatabase()) await setStoredJson(seedImportKey, true);
  else {
    await fs.mkdir(path.dirname(localSeedMarker), { recursive: true });
    await fs.writeFile(localSeedMarker, 'imported\n');
  }
  return { imported: true, ...result };
}

async function readLocalWorkspace(): Promise<MessData> {
  try { return normalizeWorkspace(JSON.parse(await fs.readFile(dataPath, 'utf8')) as Partial<MessData>); }
  catch { return { employees: [], transactions: [], duties: [] }; }
}
