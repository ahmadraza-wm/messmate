import { NextResponse } from 'next/server';
import { clearSession, createFirstAdmin, currentUser, employeeSignupEnabled, setSession, verifyAccount, type SessionUser } from '@/lib/auth';

export const runtime = 'nodejs';
export async function GET() { return NextResponse.json({ user: await currentUser(), setupRequired: !(await employeeSignupEnabled()) }); }
export async function POST(request: Request) {
  const body = await request.json() as { username?: string; identifier?: string; password?: string; action?: string; email?: string; name?: string };
  const username = body.username?.trim() ?? ''; const identifier = body.identifier?.trim() ?? username; const password = body.password ?? ''; let account: SessionUser | undefined;
  if (body.action === 'setup-admin') {
    const result = await createFirstAdmin({ username, password, email: body.email ?? '', name: body.name ?? '' });
    if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
    account = result.account;
  } else if (body.action === 'employee-signup') {
    return NextResponse.json({ error: 'Member accounts can only be created by the admin.' }, { status: 403 });
  } else if (body.action === 'admin-login' || body.action === 'employee-login') {
    const verified = await verifyAccount(identifier, password, body.action === 'admin-login' ? 'admin' : 'employee');
    if (verified === 'pending') return NextResponse.json({ error: 'Your account is waiting for admin approval.' }, { status: 403 });
    if (verified === 'inactive') return NextResponse.json({ error: 'This account is inactive. Contact your admin.' }, { status: 403 });
    account = verified ?? undefined;
    if (!account) return NextResponse.json({ error: 'Username or password is incorrect for this login.' }, { status: 401 });
  } else return NextResponse.json({ error: 'Select admin or member sign in.' }, { status: 400 });
  if (!account) return NextResponse.json({ error: 'Could not create account.' }, { status: 500 });
  await setSession(account.username);
  return NextResponse.json({ user: account });
}
export async function DELETE() { await clearSession(); return NextResponse.json({ ok: true }); }
