import { NextResponse } from 'next/server';
import { isAdmin, removeEmployeeProfile, renameEmployeeProfile } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';

export const runtime = 'nodejs';
type Context = { params: Promise<{ index: string }> };
async function getIndex(context: Context) { const index = Number((await context.params).index); return Number.isInteger(index) && index >= 0 ? index : -1; }
export async function PATCH(request: Request, context: Context) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const data = await readData(); const index = await getIndex(context); const body = await request.json() as { name?: string; email?: string; username?: string; password?: string }; const name = body.name?.trim() ?? '';
  if (!data.employees[index]) return NextResponse.json({ error: 'Employee not found' }, { status: 404 });
  if (!name) return NextResponse.json({ error: 'Employee name is required' }, { status: 400 });
  if (data.employees.some((item, i) => i !== index && item.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'That employee already exists' }, { status: 409 });
  const previous = data.employees[index]; data.employees[index] = name;
  data.duties = data.duties.map(duty => duty.name === previous ? { ...duty, name } : duty);
  const profile = await renameEmployeeProfile(previous, name, body.email, body.password, body.username);
  if ('error' in profile) return NextResponse.json({ error: profile.error }, { status: 400 });
  await writeData(data); return NextResponse.json({ name });
}
export async function DELETE(_request: Request, context: Context) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const data = await readData(); const index = await getIndex(context);
  if (!data.employees[index]) return NextResponse.json({ error: 'Employee not found' }, { status: 404 });
  const employeeName = data.employees[index];
  data.employees.splice(index, 1);
  data.transactions = data.transactions.map(tx => ({ ...tx, alloc: tx.alloc.filter((_, i) => i !== index) }));
  data.duties = data.duties.filter(duty => duty.name !== employeeName);
  await removeEmployeeProfile(employeeName);
  await writeData(data); return NextResponse.json({ ok: true });
}
