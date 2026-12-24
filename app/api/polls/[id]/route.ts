import { NextResponse } from 'next/server';
import { currentUser, hasAdminPermission } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';

export const runtime = 'nodejs';
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const user = await currentUser();
  if (!user || user.role !== 'employee' || !user.employeeName) return NextResponse.json({ error: 'Member sign in required' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json() as { choices?: unknown };
  const data = await readData();
  const poll = (data.polls ?? []).find(item => item.id === id);
  if (!poll) return NextResponse.json({ error: 'Poll not found' }, { status: 404 });
  const now = Date.now();
  if (Date.parse(poll.startsAt) > now || Date.parse(poll.endsAt) <= now) return NextResponse.json({ error: 'This poll is not accepting votes now.' }, { status: 409 });
  const choices = Array.isArray(body.choices) ? [...new Set(body.choices.filter((value): value is string => typeof value === 'string'))] : [];
  if (choices.some(choice => !poll.options.includes(choice)) || (!poll.multiple && choices.length > 1)) return NextResponse.json({ error: 'Choose a valid option for this poll.' }, { status: 400 });
  if (choices.length) poll.votes[user.employeeName] = choices;
  else delete poll.votes[user.employeeName];
  await writeData(data);
  return NextResponse.json({ ok: true });
}

export async function PUT(request: Request, context: Context) {
  if (!(await hasAdminPermission('polls'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json() as { question?: string; options?: string[]; multiple?: boolean; startsAt?: string; endsAt?: string };
  const question = body.question?.trim() ?? '';
  const options = Array.isArray(body.options) ? body.options.map(value => value.trim()).filter(Boolean) : [];
  if (!question || question.length > 240 || options.length < 2 || options.length > 12 || options.some(option => option.length > 120) || new Set(options.map(option => option.toLowerCase())).size !== options.length || !Number.isFinite(Date.parse(body.startsAt ?? '')) || !Number.isFinite(Date.parse(body.endsAt ?? '')) || Date.parse(body.endsAt!) <= Date.parse(body.startsAt!)) return NextResponse.json({ error: 'Add a question, 2–12 unique options, and a valid end time after the start time.' }, { status: 400 });
  const data = await readData(); const poll = (data.polls ?? []).find(item => item.id === id);
  if (!poll) return NextResponse.json({ error: 'Poll not found' }, { status: 404 });
  if (Object.keys(poll.votes).length && ((options.some(option => !poll.options.includes(option)) || poll.options.some(option => !options.includes(option))) || Boolean(body.multiple) !== poll.multiple)) return NextResponse.json({ error: 'Options and selection mode cannot be changed after members have voted.' }, { status: 409 });
  Object.assign(poll, { question, options, multiple: Boolean(body.multiple), startsAt: body.startsAt, endsAt: body.endsAt });
  await writeData(data); return NextResponse.json(poll);
}

export async function DELETE(_request: Request, context: Context) {
  if (!(await hasAdminPermission('polls'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
  const { id } = await context.params; const data = await readData();
  if (!(data.polls ?? []).some(poll => poll.id === id)) return NextResponse.json({ error: 'Poll not found' }, { status: 404 });
  data.polls = data.polls!.filter(poll => poll.id !== id); await writeData(data);
  return NextResponse.json({ ok: true });
}
