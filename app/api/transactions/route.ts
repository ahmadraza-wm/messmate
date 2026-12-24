import { NextResponse } from 'next/server';
import { readData, writeData, type Transaction } from '@/lib/store';
import { hasAdminPermission } from '@/lib/auth';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  if (!(await hasAdminPermission('ledger'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const body = await request.json() as Transaction;
  const data = await readData();
  if (!body.date || !body.description?.trim() || !Array.isArray(body.alloc) || body.alloc.length !== data.employees.length) return NextResponse.json({ error: 'Invalid transaction' }, { status: 400 });
  const kind = body.kind === 'deposit' ? 'deposit' : body.kind;
  const alloc = body.alloc.map(Number);
  if (kind === 'deposit') alloc.forEach((value, index) => { alloc[index] = -Math.abs(value || 0); });
  const depositAmount = alloc.reduce((sum, value) => sum + Math.abs(value), 0);
  const transaction = { date: body.date, description: body.description.trim(), mess: kind === 'deposit' ? Math.abs(Number(body.mess) || 0) || depositAmount : Number(body.mess) || 0, expense: Number(body.expense) || 0, alloc, kind };
  data.transactions.push(transaction);
  await writeData(data);
  await Promise.all(data.employees.map(async (name, index) => {
    if (!transaction.alloc[index]) return;
    try { await sendPush(data, 'Mess account updated', `${transaction.description} · ${transaction.date}`, name); }
    catch (error) { console.error(`Transaction saved, but push delivery failed for ${name}:`, error); }
  }));
  return NextResponse.json(transaction, { status: 201 });
}
