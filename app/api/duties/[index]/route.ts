import { NextResponse } from 'next/server';
import { readData, writeData } from '@/lib/store';
import { currentUser, hasAdminPermission } from '@/lib/auth';
import { blockedDutyDates, currentDutyCycle, dutyCycleNumber, dutyDayName, isDutyDate, isPublicHoliday, nextDutyDate } from '@/lib/duty-calendar';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';
export async function PATCH(request: Request, { params }: { params: Promise<{ index: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const { index: raw } = await params; const index = Number(raw); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Duty not found' }, { status: 404 });
  if (data.duties[index].type && data.duties[index].type !== 'duty') return NextResponse.json({ error: 'Only duty assignments have completion status' }, { status: 400 });
  let body: { status?: string; action?: string; coverName?: string } = {};
  try {
    const rawBody = await request.text();
    if (rawBody.trim()) body = JSON.parse(rawBody) as { status?: string; action?: string; coverName?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const status = body.status;
  if (user.role === 'employee') {
    if (!user.employeeName || data.duties[index].name.toLowerCase() !== user.employeeName.toLowerCase()) return NextResponse.json({ error: 'You can only submit your own duty.' }, { status: 403 });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
    if (data.duties[index].date !== today) return NextResponse.json({ error: 'You can submit this duty only on its scheduled date.' }, { status: 409 });
    if (data.duties[index].status.includes('Completed') || data.duties[index].status.includes('approval')) return NextResponse.json({ error: 'This duty is already submitted or completed.' }, { status: 409 });
    data.duties[index].status = '⏳ Awaiting approval';
    await writeData(data);
    try { await sendPush(data, 'Duty completion submitted', `${data.duties[index].name} submitted the ${data.duties[index].day} duty for approval.`, '__admin__'); }
    catch (error) { console.error('Duty submission saved, but push delivery failed:', error); }
    return NextResponse.json({ duty: data.duties[index] });
  }
  if (user.role !== 'admin' || !(await hasAdminPermission('duties'))) return NextResponse.json({ error: 'Duty management permission required.' }, { status: 403 });
  if (dutyCycleNumber(data.duties[index]) !== currentDutyCycle(data.duties)) return NextResponse.json({ error: 'Completed roster cycles are read-only.' }, { status: 409 });
  if (body.action === 'cover') {
    const coverName = body.coverName?.trim() ?? '';
    const duty = data.duties[index];
    const cycleDuties = data.duties.map((item, dutyIndex) => ({ duty: item, dutyIndex })).filter(({ duty: item }) => (!item.type || item.type === 'duty') && dutyCycleNumber(item) === dutyCycleNumber(duty)).sort((a, b) => a.dutyIndex - b.dutyIndex);
    if (!coverName || !data.employees.includes(coverName) || !cycleDuties.some(item => item.duty.name.toLowerCase() === coverName.toLowerCase()) || coverName.toLowerCase() === duty.name.toLowerCase()) return NextResponse.json({ error: 'Choose a different member already scheduled in this duty roster.' }, { status: 400 });
    if (duty.status.includes('Completed') || duty.status.toLowerCase().includes('approval')) return NextResponse.json({ error: 'Only a pending duty can be reassigned to a cover member.' }, { status: 409 });
    const currentPosition = cycleDuties.findIndex(item => item.dutyIndex === index);
    const nextCoverDuty = cycleDuties.slice(currentPosition + 1).find(item => item.duty.name.toLowerCase() === coverName.toLowerCase() && !item.duty.status.includes('Completed'));
    const absentName = duty.name;
    duty.name = coverName;
    duty.coveredFor = absentName;
    duty.status = '❌ Pending';
    if (nextCoverDuty) { nextCoverDuty.duty.name = absentName; nextCoverDuty.duty.coveredFor = undefined; }
    await writeData(data);
    try { await sendPush(data, 'Duty cover assigned', `${duty.day}${duty.date ? `, ${duty.date}` : ''}: you are covering ${absentName}'s duty.`, coverName); }
    catch (error) { console.error('Duty cover saved, but push delivery failed:', error); }
    return NextResponse.json({ duty, swapped: Boolean(nextCoverDuty), movedDutyIndex: nextCoverDuty?.dutyIndex });
  }
  const approved = body.action === 'approve';
  if (body.action && !['approve', 'reject'].includes(body.action)) return NextResponse.json({ error: 'Invalid review action' }, { status: 400 });
  if (body.action === 'approve' && !data.duties[index].status.toLowerCase().includes('approval')) return NextResponse.json({ error: 'This duty has not been submitted for approval.' }, { status: 409 });
  const nextStatus = body.action ? (approved ? '✅ Completed' : '❌ Pending') : status;
  if (!nextStatus || !['✅ Completed', '❌ Pending'].includes(nextStatus)) return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  data.duties[index].status = nextStatus!;
  const activeCycle = currentDutyCycle(data.duties);
  const dutyIndices = data.duties.map((duty, dutyIndex) => ({ duty, dutyIndex })).filter(({ duty }) => (!duty.type || duty.type === 'duty') && dutyCycleNumber(duty) === activeCycle);
  let advanced = false;
  if (nextStatus === '✅ Completed' && dutyIndices.length > 0 && dutyIndices.every(({ duty }) => duty.status.includes('Completed')) && dutyIndices.every(({ duty }) => Boolean(duty.date && isDutyDate(duty.date)))) {
    const latestDate = dutyIndices.map(({ duty }) => duty.date!).sort().at(-1)!;
    let date = latestDate;
    const nextCycle = activeCycle + 1;
    const nextDuties = [];
    const holidays = blockedDutyDates(data.duties);
    for (const { duty } of dutyIndices.sort((a, b) => a.dutyIndex - b.dutyIndex)) {
      date = nextDutyDate(date, holidays, data.holidayCountry);
      nextDuties.push({ date, day: dutyDayName(date), name: duty.name, type: 'duty', note: duty.note, status: '❌ Pending', cycle: nextCycle });
    }
    data.duties.push(...nextDuties);
    advanced = true;
  }
  await writeData(data);
  if (body.action) {
    const reviewedDuty = data.duties[index];
    try { await sendPush(data, approved ? 'Duty approved' : 'Duty returned for review', `${reviewedDuty.day}${reviewedDuty.date ? `, ${reviewedDuty.date}` : ''}: your duty is ${approved ? 'approved and marked complete' : 'pending again'}.`, reviewedDuty.name); }
    catch (error) { console.error('Duty review saved, but push delivery failed:', error); }
  }
  return NextResponse.json({ duty: data.duties[index], advanced, nextDate: advanced ? data.duties[data.duties.length - dutyIndices.length].date : undefined });
}
export async function PUT(request: Request, { params }: { params: Promise<{ index: string }> }) {
  if (!(await hasAdminPermission('duties'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const index = Number((await params).index); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Schedule item not found' }, { status: 404 });
  const body = await request.json() as { date?: string; time?: string; name?: string; type?: string; note?: string };
  const date = body.date?.trim() ?? ''; const time = body.time?.trim() ?? ''; const type = body.type ?? ''; const name = body.name?.trim() ?? '';
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || !['duty', 'holiday', 'public-holiday', 'leave', 'other'].includes(type) || (type === 'duty' && !data.employees.includes(name))) return NextResponse.json({ error: 'Check the date, time, event type, and selected member.' }, { status: 400 });
  const previous = data.duties[index];
  if (type === 'duty' && (blockedDutyDates(data.duties.filter((_, dutyIndex) => dutyIndex !== index)).has(date) || isPublicHoliday(date, data.holidayCountry))) return NextResponse.json({ error: 'This date is a public holiday. Choose another duty date.' }, { status: 409 });
  data.duties[index] = { date, time: time || undefined, day: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }), name: name || 'Office', type, note: body.note?.trim() ?? '', status: type === 'duty' ? (data.duties[index].status.includes('Completed') ? '✅ Completed' : '❌ Pending') : 'Scheduled', cycle: type === 'duty' ? (!previous.type || previous.type === 'duty' ? dutyCycleNumber(previous) : currentDutyCycle(data.duties)) : undefined };
  if ((!previous.type || previous.type === 'duty') && type === 'duty' && previous.date !== date) {
    let precedingDate = date;
    for (let dutyIndex = index + 1; dutyIndex < data.duties.length; dutyIndex++) {
      const following = data.duties[dutyIndex];
      if (following.type && following.type !== 'duty') continue;
      if (dutyCycleNumber(following) !== dutyCycleNumber(previous)) continue;
      if (!following.date || !isDutyDate(following.date)) continue;
      following.date = nextDutyDate(precedingDate, blockedDutyDates(data.duties), data.holidayCountry);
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
  if (!(await hasAdminPermission('duties'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const index = Number((await params).index); const data = await readData();
  if (!Number.isInteger(index) || !data.duties[index]) return NextResponse.json({ error: 'Schedule item not found' }, { status: 404 });
  data.duties.splice(index, 1); await writeData(data); return NextResponse.json({ ok: true });
}
