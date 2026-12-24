import { NextResponse } from 'next/server';
import { readData } from '@/lib/store';
import { currentUser, employeeProfiles, type AdminPermission } from '@/lib/auth';

export const runtime = 'nodejs';
export async function GET() {
  const user = await currentUser();
  if (user?.role !== 'admin') return NextResponse.json({ error: 'Admin sign in required' }, { status: 403 });
  const all = await readData();
  const allowed = (permission: AdminPermission) => !Array.isArray(user.permissions) || user.permissions.includes(permission);
  const canPeople = allowed('employees');
  const canDuty = allowed('duties');
  const canLedger = allowed('ledger');
  const canReports = allowed('reports');
  const canMoney = canLedger || canReports;
  const canPolls = allowed('polls');
  const canPayments = allowed('payments');
  const balanceSummary = canPeople && !canMoney ? [{ date: '', description: 'Member balance summary', mess: 0, expense: 0, alloc: all.employees.map((_, index) => all.transactions.reduce((sum, transaction) => sum + (Number(transaction.alloc[index]) || 0), 0)) }] : [];
  const data = {
    employees: canPeople || canDuty || canLedger || canReports ? all.employees : [],
    transactions: canLedger ? all.transactions : canReports ? all.transactions.map(transaction => ({ ...transaction, description: 'Report record' })) : balanceSummary,
    duties: canDuty ? all.duties : [],
    inactiveEmployees: canPeople ? all.inactiveEmployees : [],
    paymentDetails: canPayments ? all.paymentDetails : undefined,
    paymentReceipts: canPayments ? all.paymentReceipts : [],
    polls: canPolls ? all.polls : [],
    notifications: canPeople ? all.notifications : [],
    holidayCountry: allowed('settings') || canDuty ? all.holidayCountry : 'IE' as const,
  };
  return NextResponse.json({ ...data, employeeProfiles: canPeople ? await employeeProfiles() : [] });
}
