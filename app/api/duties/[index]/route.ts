import { NextResponse } from 'next/server';
import { readData, writeData } from '@/lib/store';
import { isAdmin } from '@/lib/auth';

export const runtime = 'nodejs';
export async function PATCH(request: Request, { params }: { params: Promise<{ index: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const { index: raw } = await params; const index = Number(raw); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Duty not found' }, { status: 404 });
  if (data.duties[index].type && data.duties[index].type !== 'duty') return NextResponse.json({ error: 'Only duty assignments have completion status' }, { status: 400 });
  const { status } = await request.json() as { status: string };
  if (!['✅ Completed', '❌ Pending'].includes(status)) return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  data.duties[index].status = status; await writeData(data); return NextResponse.json(data.duties[index]);
}
export async function PUT(request: Request, { params }: { params: Promise<{ index: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const index = Number((await params).index); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Schedule item not found' }, { status: 404 });
  const body = await request.json() as { date?: string; name?: string; type?: string; note?: string };
  const date = body.date?.trim() ?? ''; const type = body.type ?? ''; const name = body.name?.trim() ?? '';
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || !['duty', 'holiday', 'public-holiday', 'leave', 'other'].includes(type) || (type === 'duty' && !data.employees.includes(name))) return NextResponse.json({ error: 'Check the date, event type, and selected member.' }, { status: 400 });
  data.duties[index] = { date, day: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }), name: name || 'Office', type, note: body.note?.trim() ?? '', status: type === 'duty' ? (data.duties[index].status.includes('Completed') ? '✅ Completed' : '❌ Pending') : 'Scheduled' };
  await writeData(data); return NextResponse.json(data.duties[index]);
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ index: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const index = Number((await params).index); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Schedule item not found' }, { status: 404 });
  data.duties.splice(index, 1); await writeData(data); return NextResponse.json({ ok: true });
}
