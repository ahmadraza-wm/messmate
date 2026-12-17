import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { readData } from '@/lib/store';

export const runtime = 'nodejs';
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (user.role !== 'employee' || !user.employeeName) return NextResponse.json({ error: 'Member account required' }, { status: 403 });
  const data = await readData(); const index = data.employees.indexOf(user.employeeName);
  if (index < 0) return NextResponse.json({ error: 'Member record is not available. Contact your admin.' }, { status: 404 });
  if (data.inactiveEmployees?.some(name => name.toLowerCase() === user.employeeName?.toLowerCase())) return NextResponse.json({ error: 'This account is inactive. Contact your admin.' }, { status: 403 });
  const transactions = data.transactions.filter(tx => Number(tx.alloc[index]) !== 0).map(tx => ({ date: tx.date, description: tx.description, amount: Number(tx.alloc[index]) || 0 }));
  const memberBalances = data.employees.map((_, employeeIndex) => data.transactions.reduce((sum, tx) => sum + (Number(tx.alloc[employeeIndex]) || 0), 0));
  const messCredits = memberBalances.reduce((sum, amount) => sum + Math.max(-amount, 0), 0);
  const messDues = memberBalances.reduce((sum, amount) => sum + Math.max(amount, 0), 0);
  const duties = data.duties.filter(duty => duty.name === user.employeeName && (!duty.type || duty.type === 'duty'));
  const paymentReceipts = (data.paymentReceipts ?? []).filter(receipt => receipt.employeeName.toLowerCase() === user.employeeName?.toLowerCase()).map(({ image: _image, ...receipt }) => receipt);
  return NextResponse.json({ profile: { name: user.name, email: user.email }, balance: transactions.reduce((sum, tx) => sum + tx.amount, 0), messCredits, messAvailableBalance: messCredits - messDues, transactions, duties, paymentDetails: data.paymentDetails, paymentReceipts });
}
