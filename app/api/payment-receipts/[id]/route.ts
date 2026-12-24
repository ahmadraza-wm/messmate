import { NextResponse } from 'next/server';
import { hasAdminPermission } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  if (!(await hasAdminPermission('payments'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 403 });
  let body: { action?: string; adminRemarks?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid verification action' }, { status: 400 }); }
  if (body.action !== 'verify' && body.action !== 'reject') return NextResponse.json({ error: 'Choose verify or reject' }, { status: 400 });
  const adminRemarks = typeof body.adminRemarks === 'string' ? body.adminRemarks.trim() : '';
  if (adminRemarks.length > 500) return NextResponse.json({ error: 'Admin remarks must be 500 characters or fewer' }, { status: 400 });
  const { id } = await context.params;
  const data = await readData();
  const receipt = (data.paymentReceipts ?? []).find(item => item.id === id);
  if (!receipt) return NextResponse.json({ error: 'Payment receipt not found' }, { status: 404 });
  if (receipt.status !== 'pending') return NextResponse.json({ error: 'This receipt has already been reviewed' }, { status: 409 });
  receipt.adminRemarks = adminRemarks;
  if (body.action === 'verify') {
    const employeeIndex = data.employees.findIndex(name => name.toLowerCase() === receipt.employeeName.toLowerCase());
    if (employeeIndex < 0) return NextResponse.json({ error: 'Member account was not found' }, { status: 404 });
    const alloc = data.employees.map((_, index) => index === employeeIndex ? -receipt.amount : 0);
    data.transactions.push({ date: receipt.paymentDate, description: `Verified deposit — ${receipt.employeeName}`, mess: receipt.amount, expense: 0, alloc, kind: 'deposit' });
    receipt.status = 'verified';
    receipt.verifiedAt = new Date().toISOString();
    receipt.transactionDate = receipt.paymentDate;
  } else {
    receipt.status = 'rejected';
    receipt.verifiedAt = new Date().toISOString();
  }
  await sendPush(data, 'Payment receipt update', `Your receipt is ${receipt.status}.${adminRemarks ? ` Admin note: ${adminRemarks}` : ''}`, receipt.employeeName);
  await writeData(data);
  return NextResponse.json({ receipt: { ...receipt, image: undefined } });
}
