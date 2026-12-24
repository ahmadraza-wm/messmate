import { NextResponse } from 'next/server';
import { currentUser, employeeProfiles, hasAdminPermission } from '@/lib/auth';
import { readData, writeData, type Poll } from '@/lib/store';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (user.role === 'admin' && !(await hasAdminPermission('polls'))) return NextResponse.json({ error: 'Poll management permission required.' }, { status: 403 });
  const polls = (await readData()).polls ?? [];
  if (user.role === 'admin') {
    const profiles = await employeeProfiles();
    return NextResponse.json(polls.map(poll => ({ ...poll, voters: Object.entries(poll.votes ?? {}).map(([name, choices]) => ({ name, email: profiles.find(profile => profile.employeeName === name)?.email ?? '', choices })) })));
  }
  if (!user.employeeName) return NextResponse.json({ error: 'Member account required' }, { status: 403 });
  const now = Date.now();
  return NextResponse.json(polls.filter(poll => Date.parse(poll.startsAt) <= now && Date.parse(poll.endsAt) > now).map(({ votes, ...poll }) => ({ ...poll, selected: votes?.[user.employeeName!] ?? [], counts: poll.options.map(option => Object.values(votes ?? {}).filter(choices => choices.includes(option)).length) })));
}

export async function POST(request: Request) {
  if (!(await hasAdminPermission('polls'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const body = await request.json() as Partial<Poll>;
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  const options = Array.isArray(body.options) ? body.options.map(value => String(value).trim()).filter(Boolean) : [];
  const startsAt = typeof body.startsAt === 'string' ? body.startsAt : '';
  const endsAt = typeof body.endsAt === 'string' ? body.endsAt : '';
  if (!question || question.length > 240 || options.length < 2 || options.length > 12 || options.some(option => option.length > 120) || new Set(options.map(option => option.toLowerCase())).size !== options.length || !Number.isFinite(Date.parse(startsAt)) || !Number.isFinite(Date.parse(endsAt)) || Date.parse(endsAt) <= Date.parse(startsAt)) return NextResponse.json({ error: 'Add a question, 2–12 unique options, and a valid end time after the start time.' }, { status: 400 });
  const data = await readData();
  const poll: Poll = { id: crypto.randomUUID(), question, options, multiple: Boolean(body.multiple), startsAt, endsAt, votes: {}, createdAt: new Date().toISOString() };
  data.polls = [...(data.polls ?? []), poll];
  await sendPush(data, 'New mess poll', poll.question);
  await writeData(data);
  return NextResponse.json(poll, { status: 201 });
}
