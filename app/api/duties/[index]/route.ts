import { NextResponse } from 'next/server';
import { readData, writeData } from '@/lib/store';
import { isAdmin } from '@/lib/auth';
import { currentDutyCycle, dutyCycleNumber, dutyDayName, isDutyDate, nextDutyDate } from '@/lib/duty-calendar';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';
export async function PATCH(request: Request, { params }: { params: Promise<{ index: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const { index: raw } = await params; const index = Number(raw); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Duty not found' }, { status: 404 });
  if (data.duties[index].type && data.duties[index].type !== 'duty') return NextResponse.json({ error: 'Only duty assignments have completion status' }, { status: 400 });
  if (dutyCycleNumber(data.duties[index]) !== currentDutyCycle(data.duties)) return NextResponse.json({ error: 'Completed roster cycles are read-only.' }, { status: 409 });
  const { status } = await request.json() as { status: string };
  if (!['✅ Completed', '❌ Pending'].includes(status)) return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  data.duties[index].status = status;
  const activeCycle = currentDutyCycle(data.duties);
  const dutyIndices = data.duties.map((duty, dutyIndex) => ({ duty, dutyIndex })).filter(({ duty }) => (!duty.type || duty.type === 'duty') && dutyCycleNumber(duty) === activeCycle);
  let advanced = false;
  if (status === '✅ Completed' && dutyIndices.length > 0 && dutyIndices.every(({ duty }) => duty.status.includes('Completed')) && dutyIndices.every(({ duty }) => Boolean(duty.date && isDutyDate(duty.date)))) {
    const latestDate = dutyIndices.map(({ duty }) => duty.date!).sort().at(-1)!;
    let date = latestDate;
    const nextCycle = activeCycle + 1;
    const nextDuties = [];
    for (const { duty } of dutyIndices.sort((a, b) => a.dutyIndex - b.dutyIndex)) {
      date = nextDutyDate(date);
      nextDuties.push({ date, day: dutyDayName(date), name: duty.name, type: 'duty', note: duty.note, status: '❌ Pending', cycle: nextCycle });
    }
    data.duties.push(...nextDuties);
    advanced = true;
  }
  await writeData(data);
  return NextResponse.json({ duty: data.duties[index], advanced, nextDate: advanced ? data.duties[data.duties.length - dutyIndices.length].date : undefined });
}
export async function PUT(request: Request, { params }: { params: Promise<{ index: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const index = Number((await params).index); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Schedule item not found' }, { status: 404 });
  const body = await request.json() as { date?: string; time?: string; name?: string; type?: string; note?: string };
  const date = body.date?.trim() ?? ''; const time = body.time?.trim() ?? ''; const type = body.type ?? ''; const name = body.name?.trim() ?? '';
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || !['duty', 'holiday', 'public-holiday', 'leave', 'other'].includes(type) || (type === 'duty' && !data.employees.includes(name))) return NextResponse.json({ error: 'Check the date, time, event type, and selected member.' }, { status: 400 });
  const previous = data.duties[index];
  data.duties[index] = { date, time: time || undefined, day: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }), name: name || 'Office', type, note: body.note?.trim() ?? '', status: type === 'duty' ? (data.duties[index].status.includes('Completed') ? '✅ Completed' : '❌ Pending') : 'Scheduled', cycle: type === 'duty' ? (!previous.type || previous.type === 'duty' ? dutyCycleNumber(previous) : currentDutyCycle(data.duties)) : undefined };
  if ((!previous.type || previous.type === 'duty') && type === 'duty' && previous.date !== date) {
    let precedingDate = date;
    for (let dutyIndex = index + 1; dutyIndex < data.duties.length; dutyIndex++) {
      const following = data.duties[dutyIndex];
      if (following.type && following.type !== 'duty') continue;
      if (dutyCycleNumber(following) !== dutyCycleNumber(previous)) continue;
      if (!following.date || !isDutyDate(following.date)) continue;
      following.date = nextDutyDate(precedingDate);
      following.day = dutyDayName(following.date);
      precedingDate = following.date;
    }
  }
  await writeData(data);
  const updated = data.duties[index];
  if (type === 'duty' && (previous.name.toLowerCase() !== updated.name.toLowerCase() || previous.date !== updated.date || previous.time !== updated.time || previous.note !== updated.note || (previous.type && previous.type !== 'duty'))) {
    try { await sendPush(data, 'Mess duty schedule updated', `${updated.day}, ${updated.date}${updated.time ? ` at ${updated.time}` : ''}${updated.note ? ` · ${updated.note}` : ''}`, updated.name); }
    catch (error) { console.error('Duty update saved, but push delivery failed:', error); }
  }
  return NextResponse.json(updated);
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ index: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const index = Number((await params).index); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Schedule item not found' }, { status: 404 });
  data.duties.splice(index, 1); await writeData(data); return NextResponse.json({ ok: true });
}
