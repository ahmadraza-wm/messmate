import { NextResponse } from 'next/server';
import { hasAdminPermission } from '@/lib/auth';
import { readData, writeData, type Transaction } from '@/lib/store';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';
type Context = { params: Promise<{ index: string }> };
async function getIndex(context: Context) { const index = Number((await context.params).index); return Number.isInteger(index) && index >= 0 ? index : -1; }
export async function PUT(request: Request, context: Context) {
  if (!(await hasAdminPermission('ledger'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const data = await readData(); const index = await getIndex(context); const body = await request.json() as Transaction;
  if (!data.transactions[index]) return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
  if (!body.date || !body.description?.trim() || !Array.isArray(body.alloc) || body.alloc.length !== data.employees.length || body.alloc.some(value => !Number.isFinite(Number(value)))) return NextResponse.json({ error: 'Invalid transaction' }, { status: 400 });
  const kind = body.kind === 'deposit' ? 'deposit' : body.kind;
  const alloc = body.alloc.map(Number);
  if (kind === 'deposit') alloc.forEach((value, employeeIndex) => { alloc[employeeIndex] = -Math.abs(value || 0); });
  const depositAmount = alloc.reduce((sum, value) => sum + Math.abs(value), 0);
  data.transactions[index] = { date: body.date, description: body.description.trim(), mess: kind === 'deposit' ? Math.abs(Number(body.mess) || 0) || depositAmount : Number(body.mess) || 0, expense: Number(body.expense) || 0, alloc, kind };
  await writeData(data);
  await Promise.all(data.employees.map(async (name, employeeIndex) => {
    if (!alloc[employeeIndex]) return;
    try { await sendPush(data, 'Mess account updated', `${data.transactions[index].description} · ${data.transactions[index].date}`, name); }
    catch (error) { console.error(`Transaction saved, but push delivery failed for ${name}:`, error); }
  }));
  return NextResponse.json(data.transactions[index]);
}
export async function DELETE(_request: Request, context: Context) {
  if (!(await hasAdminPermission('ledger'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const data = await readData(); const index = await getIndex(context);
  if (!data.transactions[index]) return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
  data.transactions.splice(index, 1); await writeData(data); return NextResponse.json({ ok: true });
}
