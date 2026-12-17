import { NextResponse } from 'next/server';
import { readData } from '@/lib/store';
import { isAdmin, employeeProfiles } from '@/lib/auth';

export const runtime = 'nodejs';
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 403 });
  return NextResponse.json({ ...await readData(), employeeProfiles: await employeeProfiles() });
}
