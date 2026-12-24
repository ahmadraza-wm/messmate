import { NextResponse } from 'next/server';
import { approveEmployee, hasAdminPermission, removeEmployeeSignup } from '@/lib/auth';

export const runtime = 'nodejs';
type Context = { params: Promise<{ username: string }> };
export async function PATCH(_request: Request, { params }: Context) {
  if (!(await hasAdminPermission('employees'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 403 });
  const { username } = await params; const result = await approveEmployee(decodeURIComponent(username));
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 404 });
  return NextResponse.json(result.account);
}
export async function DELETE(_request: Request, { params }: Context) {
  if (!(await hasAdminPermission('employees'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 403 });
  const { username } = await params; const result = await removeEmployeeSignup(decodeURIComponent(username));
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 404 });
  return NextResponse.json({ ok: true });
}
