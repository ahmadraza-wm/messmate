import { NextResponse } from 'next/server';
import { hasAdminPermission, createManagedEmployeeAccount } from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!(await hasAdminPermission('employees'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const body = await request.json() as { name?: string; email?: string; username?: string; password?: string };
  const result = await createManagedEmployeeAccount({ name: body.name ?? '', email: body.email ?? '', username: body.username ?? '', password: body.password ?? '' });
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.account, { status: 201 });
}
