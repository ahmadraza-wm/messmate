import { NextResponse } from 'next/server';
import { readData, writeData, type Transaction } from '@/lib/store';
import { isAdmin } from '@/lib/auth';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const body = await request.json() as Transaction;
  const data = await readData();
  if (!body.date || !body.description?.trim() || !Array.isArray(body.alloc) || body.alloc.length !== data.employees.length) return NextResponse.json({ error: 'Invalid transaction' }, { status: 400 });
  const transaction = { date: body.date, description: body.description.trim(), mess: Number(body.mess) || 0, expense: Number(body.expense) || 0, alloc: body.alloc.map(Number) };
  data.transactions.push(transaction); await writeData(data);
  return NextResponse.json(transaction, { status: 201 });
}
