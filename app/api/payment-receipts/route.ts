import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { readData, writeData, type PaymentReceipt } from '@/lib/store';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user || user.role !== 'employee' || !user.employeeName) return NextResponse.json({ error: 'Member sign in required' }, { status: 401 });
  const data = await readData();
  const employeeIndex = data.employees.findIndex(name => name.toLowerCase() === user.employeeName?.toLowerCase());
  if (employeeIndex < 0) return NextResponse.json({ error: 'Member account was not found' }, { status: 404 });
  if (data.inactiveEmployees?.some(name => name.toLowerCase() === user.employeeName?.toLowerCase())) return NextResponse.json({ error: 'This member account is inactive' }, { status: 403 });
  let body: { amount?: number; paymentDate?: string; image?: string; remarks?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid receipt details' }, { status: 400 }); }
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return NextResponse.json({ error: 'Enter a valid payment amount' }, { status: 400 });
  if (!body.paymentDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.paymentDate) || Number.isNaN(Date.parse(`${body.paymentDate}T00:00:00`))) return NextResponse.json({ error: 'Choose the payment date' }, { status: 400 });
  const remarks = typeof body.remarks === 'string' ? body.remarks.trim() : '';
  if (remarks.length > 500) return NextResponse.json({ error: 'Remarks must be 500 characters or fewer' }, { status: 400 });
  if (typeof body.image !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.image) || body.image.length > 700_000) return NextResponse.json({ error: 'Upload a PNG, JPG, or WebP receipt under 500 KB' }, { status: 400 });
  const receipt: PaymentReceipt = { id: randomUUID(), employeeName: data.employees[employeeIndex], amount, paymentDate: body.paymentDate, image: body.image, remarks, submittedAt: new Date().toISOString(), status: 'pending' };
  data.paymentReceipts = [...(data.paymentReceipts ?? []), receipt];
  await sendPush(data, 'Payment receipt submitted', `${receipt.employeeName} submitted a receipt for Rs. ${receipt.amount.toLocaleString('en-PK')}.`, '__admin__');
  await writeData(data);
  return NextResponse.json({ receipt: { ...receipt, image: undefined } }, { status: 201 });
}
