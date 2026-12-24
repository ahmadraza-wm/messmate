import { NextResponse } from 'next/server';
import { readData, writeData } from '@/lib/store';
import { hasAdminPermission } from '@/lib/auth';
import { blockedDutyDates, currentDutyCycle, isPublicHoliday } from '@/lib/duty-calendar';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';
const eventTypes = ['duty', 'holiday', 'public-holiday', 'leave', 'other'];

export async function POST(request: Request) {
  if (!(await hasAdminPermission('duties'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const body = await request.json() as { date?: string; time?: string; name?: string; type?: string; note?: string };
  const date = body.date?.trim();
  const suppliedName = body.name?.trim() ?? '';
  const type = body.type ?? 'duty';
  const time = body.time?.trim() ?? '';
  const parsedDate = date ? new Date(`${date}T00:00:00Z`) : null;
  const validDate = Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date) && parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date);
  if (!validDate || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || !eventTypes.includes(type) || (type === 'duty' && !suppliedName)) {
    return NextResponse.json({ error: 'Date, member, and a valid event type are required' }, { status: 400 });
  }

  const data = await readData();
  if (type === 'duty' && (blockedDutyDates(data.duties).has(date!) || isPublicHoliday(date!, data.holidayCountry))) return NextResponse.json({ error: 'This date is a public holiday. Choose another duty date.' }, { status: 409 });
  if (type === 'duty' && !data.employees.includes(suppliedName)) return NextResponse.json({ error: 'Choose a member from Member Accounts' }, { status: 400 });
  const name = suppliedName || 'Office';
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const duty = { date, time: time || undefined, day, name, type, note: body.note?.trim() ?? '', status: type === 'duty' ? '❌ Pending' : 'Scheduled', cycle: type === 'duty' ? currentDutyCycle(data.duties) : undefined };
  data.duties.push(duty);
  await writeData(data);
  if (type === 'duty') {
    try { await sendPush(data, 'Mess duty scheduled', `${day}, ${date}${duty.time ? ` at ${duty.time}` : ''}${duty.note ? ` · ${duty.note}` : ''}`, name); }
    catch (error) { console.error('Duty saved, but push delivery failed:', error); }
  }
  return NextResponse.json(duty, { status: 201 });
}
