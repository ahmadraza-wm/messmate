import { NextResponse } from 'next/server';
import { hasAdminPermission } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  if (!(await hasAdminPermission('payments'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const body = await request.json() as {
    bankName?: string; accountTitle?: string; accountNumber?: string; iban?: string;
    instructions?: string; qrCode?: string; clearQr?: boolean;
  };
  const clean = (value: unknown, limit: number) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
  const fields = {
    bankName: clean(body.bankName, 100),
    accountTitle: clean(body.accountTitle, 120),
    accountNumber: clean(body.accountNumber, 80),
    iban: clean(body.iban, 80),
    instructions: clean(body.instructions, 300),
  };
  const data = await readData();
  const existingQr = data.paymentDetails?.qrCode;
  let qrCode = body.clearQr ? undefined : existingQr;
  if (body.qrCode) {
    if (body.qrCode.length > 670_000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.qrCode)) {
      return NextResponse.json({ error: 'Use a PNG, JPG, or WebP QR image smaller than 500 KB.' }, { status: 400 });
    }
    qrCode = body.qrCode;
  }
  const paymentDetails = { ...fields, ...(qrCode ? { qrCode } : {}) };
  data.paymentDetails = Object.values(fields).some(Boolean) || qrCode ? paymentDetails : undefined;
  await writeData(data);
  return NextResponse.json({ paymentDetails: data.paymentDetails ?? null });
}
