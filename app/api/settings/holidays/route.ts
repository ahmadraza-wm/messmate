import { NextResponse } from 'next/server';
import { hasAdminPermission } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  if (!(await hasAdminPermission('settings'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const body = await request.json() as { country?: string };
  if (body.country !== 'IE' && body.country !== 'US' && body.country !== 'PK') return NextResponse.json({ error: 'Choose Ireland, United States, or Pakistan.' }, { status: 400 });
  const data = await readData();
  data.holidayCountry = body.country;
  await writeData(data);
  return NextResponse.json({ holidayCountry: data.holidayCountry });
}
