import { NextResponse } from 'next/server';
import { hasAdminPermission, removeEmployeeProfile, renameEmployeeProfile } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';

export const runtime = 'nodejs';
type Context = { params: Promise<{ index: string }> };
async function getIndex(context: Context) { const index = Number((await context.params).index); return Number.isInteger(index) && index >= 0 ? index : -1; }
export async function PATCH(request: Request, context: Context) {
  if (!(await hasAdminPermission('employees'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const data = await readData(); const index = await getIndex(context); const body = await request.json() as { name?: string; email?: string; username?: string; password?: string; active?: boolean };
  if (!data.employees[index]) return NextResponse.json({ error: 'Member not found' }, { status: 404 });
  if (typeof body.active === 'boolean') {
    const name = data.employees[index];
    const inactive = data.inactiveEmployees ?? [];
    data.inactiveEmployees = body.active ? inactive.filter(item => item.toLowerCase() !== name.toLowerCase()) : inactive.some(item => item.toLowerCase() === name.toLowerCase()) ? inactive : [...inactive, name];
    await writeData(data);
    return NextResponse.json({ name, active: body.active });
  }
  const name = body.name?.trim() ?? '';
  if (!name) return NextResponse.json({ error: 'Member name is required' }, { status: 400 });
  if (data.employees.some((item, i) => i !== index && item.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'That member already exists' }, { status: 409 });
  const previous = data.employees[index]; data.employees[index] = name;
  data.inactiveEmployees = (data.inactiveEmployees ?? []).map(item => item === previous ? name : item);
  data.duties = data.duties.map(duty => duty.name === previous ? { ...duty, name } : duty);
  const profile = await renameEmployeeProfile(previous, name, body.email, body.password, body.username);
  if ('error' in profile) return NextResponse.json({ error: profile.error }, { status: 400 });
  await writeData(data); return NextResponse.json({ name });
}
export async function DELETE(_request: Request, context: Context) {
  if (!(await hasAdminPermission('employees'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const data = await readData(); const index = await getIndex(context);
  if (!data.employees[index]) return NextResponse.json({ error: 'Member not found' }, { status: 404 });
  const employeeName = data.employees[index];
  data.employees.splice(index, 1);
  data.inactiveEmployees = (data.inactiveEmployees ?? []).filter(name => name.toLowerCase() !== employeeName.toLowerCase());
  data.transactions = data.transactions.map(tx => ({ ...tx, alloc: tx.alloc.filter((_, i) => i !== index) }));
  data.duties = data.duties.filter(duty => duty.name !== employeeName);
  await removeEmployeeProfile(employeeName);
  await writeData(data); return NextResponse.json({ ok: true });
}
