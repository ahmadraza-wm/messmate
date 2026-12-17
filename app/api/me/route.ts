import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { readData } from '@/lib/store';

export const runtime = 'nodejs';
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (user.role !== 'employee' || !user.employeeName) return NextResponse.json({ error: 'Employee account required' }, { status: 403 });
  const data = await readData(); const index = data.employees.indexOf(user.employeeName);
  if (index < 0) return NextResponse.json({ error: 'Employee record is not available. Contact your admin.' }, { status: 404 });
  const transactions = data.transactions.filter(tx => Number(tx.alloc[index]) !== 0).map(tx => ({ date: tx.date, description: tx.description, amount: Number(tx.alloc[index]) || 0 }));
  const duties = data.duties.filter(duty => duty.name === user.employeeName && (!duty.type || duty.type === 'duty'));
  return NextResponse.json({ profile: { name: user.name, email: user.email }, balance: transactions.reduce((sum, tx) => sum + tx.amount, 0), transactions, duties });
}
