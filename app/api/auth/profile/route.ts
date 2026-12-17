import { NextResponse } from 'next/server';
import { currentUser, isAdmin, updateAdminProfile } from '@/lib/auth';

export const runtime = 'nodejs';
export async function PATCH(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const body = await request.json() as { name?: string; email?: string; currentPassword?: string; newPassword?: string };
  const result = await updateAdminProfile(user.username, { name: body.name ?? '', email: body.email ?? '', currentPassword: body.currentPassword ?? '', newPassword: body.newPassword });
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ user: result.user });
}
