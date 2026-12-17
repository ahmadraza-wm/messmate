import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/auth';
import { migrateSeedIntoEmptyWorkspace } from '@/lib/store';

export const runtime = 'nodejs';

export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  try {
    const result = await migrateSeedIntoEmptyWorkspace();
    if (!result.imported) return NextResponse.json({ ...result, message: 'Workspace already contains data. Seed was not imported.' }, { status: 409 });
    return NextResponse.json({ ...result, message: 'December ledger and duty roster imported.' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Seed migration failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
