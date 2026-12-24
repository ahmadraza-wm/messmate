import { NextResponse } from 'next/server';
import { hasAdminPermission } from '@/lib/auth';
import { migrateSeedIntoWorkspace } from '@/lib/store';

export const runtime = 'nodejs';

export async function POST() {
  if (!(await hasAdminPermission('settings'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  try {
    const result = await migrateSeedIntoWorkspace();
    if ('reason' in result) return NextResponse.json({ imported: false, message: 'The spreadsheet migration has already completed.' });
    return NextResponse.json({ imported: true, addedEmployees: result.addedEmployees, addedTransactions: result.addedTransactions, addedDuties: result.addedDuties, message: `Spreadsheet merge complete: ${result.addedEmployees} members, ${result.addedTransactions} transactions, and ${result.addedDuties} duties added.` });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Seed migration failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
