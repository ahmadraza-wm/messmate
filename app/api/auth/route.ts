import { NextResponse } from 'next/server';
import { clearSession, createEmployeeAccount, createFirstAdmin, currentUser, employeeSignupEnabled, setSession, verifyAccount, type SessionUser } from '@/lib/auth';

export const runtime = 'nodejs';
export async function GET() { return NextResponse.json({ user: await currentUser(), setupRequired: !(await employeeSignupEnabled()) }); }
export async function POST(request: Request) {
  const body = await request.json() as { username?: string; password?: string; action?: string; email?: string; name?: string };
  const username = body.username?.trim() ?? ''; const password = body.password ?? ''; let account: SessionUser | undefined;
  if (body.action === 'setup-admin') {
    const result = await createFirstAdmin({ username, password, email: body.email ?? '', name: body.name ?? '' });
    if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
    account = result.account;
  } else if (body.action === 'employee-signup') {
    const result = await createEmployeeAccount({ username, password, email: body.email ?? '', name: body.name ?? '' });
    if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ pending: true }, { status: 202 });
  } else if (body.action === 'admin-login' || body.action === 'employee-login') {
    const verified = await verifyAccount(username, password, body.action === 'admin-login' ? 'admin' : 'employee');
    if (verified === 'pending') return NextResponse.json({ error: 'Your signup is waiting for admin approval.' }, { status: 403 });
    account = verified ?? undefined;
    if (!account) return NextResponse.json({ error: 'Username or password is incorrect for this login.' }, { status: 401 });
  } else return NextResponse.json({ error: 'Select admin or employee sign in.' }, { status: 400 });
  if (!account) return NextResponse.json({ error: 'Could not create account.' }, { status: 500 });
  await setSession(account.username);
  return NextResponse.json({ user: account });
}
export async function DELETE() { await clearSession(); return NextResponse.json({ ok: true }); }
