import { NextResponse } from 'next/server';
import { currentUser, updateEmployeeProfile } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';
import { publicHolidays } from '@/lib/duty-calendar';

export const runtime = 'nodejs';
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (user.role !== 'employee' || !user.employeeName) return NextResponse.json({ error: 'Member account required' }, { status: 403 });
  const data = await readData(); const index = data.employees.indexOf(user.employeeName);
  if (index < 0) return NextResponse.json({ error: 'Member record is not available. Contact your admin.' }, { status: 404 });
  if (data.inactiveEmployees?.some(name => name.toLowerCase() === user.employeeName?.toLowerCase())) return NextResponse.json({ error: 'This account is inactive. Contact your admin.' }, { status: 403 });
  const transactions = data.transactions.filter(tx => Number(tx.alloc[index]) !== 0).map(tx => ({ date: tx.date, description: tx.description, amount: Number(tx.alloc[index]) || 0 }));
  const duties = data.duties.map((duty, index) => ({ ...duty, index })).filter(duty => !duty.type || duty.type === 'duty');
  const paymentReceipts = (data.paymentReceipts ?? []).filter(receipt => receipt.employeeName.toLowerCase() === user.employeeName?.toLowerCase()).map(({ image: _image, ...receipt }) => receipt);
  const now = Date.now();
  const polls = (data.polls ?? []).map(({ votes, ...poll }) => ({ ...poll, active: Date.parse(poll.startsAt) <= now && Date.parse(poll.endsAt) > now, selected: votes?.[user.employeeName!] ?? [], counts: poll.options.map(option => Object.values(votes ?? {}).filter(choices => choices.includes(option)).length) }));
  const holidayYears = [new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1, new Date().getFullYear() + 2];
  const holidays = [
    ...holidayYears.flatMap(year => publicHolidays(year, data.holidayCountry ?? 'IE')),
    ...data.duties.filter(duty => (duty.type === 'holiday' || duty.type === 'public-holiday') && duty.date).map(duty => ({ date: duty.date!, name: duty.note || (duty.type === 'holiday' ? 'Office holiday' : 'Public holiday') })),
  ];
  return NextResponse.json({ profile: { name: user.name, email: user.email }, balance: transactions.reduce((sum, tx) => sum + tx.amount, 0), transactions, duties, holidays, paymentDetails: data.paymentDetails, paymentReceipts, polls });
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (user.role !== 'employee' || !user.employeeName) return NextResponse.json({ error: 'Member account required' }, { status: 403 });
  const body = await request.json() as { name?: string; email?: string; currentPassword?: string; newPassword?: string };
  const data = await readData();
  const previousName = user.employeeName;
  if (data.inactiveEmployees?.some(name => name.toLowerCase() === previousName.toLowerCase())) return NextResponse.json({ error: 'This account is inactive. Contact your admin.' }, { status: 403 });
  if (!data.employees.some(name => name.toLowerCase() === previousName.toLowerCase())) return NextResponse.json({ error: 'Member record is not available. Contact your admin.' }, { status: 404 });
  if (data.employees.some(name => name.toLowerCase() !== previousName.toLowerCase() && name.toLowerCase() === body.name?.trim().toLowerCase())) return NextResponse.json({ error: 'That member name is already in use.' }, { status: 409 });
  const result = await updateEmployeeProfile(user.username, { name: body.name ?? '', email: body.email ?? '', currentPassword: body.currentPassword ?? '', newPassword: body.newPassword });
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  data.employees = data.employees.map(name => name.toLowerCase() === previousName.toLowerCase() ? result.name : name);
  data.inactiveEmployees = (data.inactiveEmployees ?? []).map(name => name.toLowerCase() === previousName.toLowerCase() ? result.name : name);
  data.duties = data.duties.map(duty => duty.name.toLowerCase() === previousName.toLowerCase() ? { ...duty, name: result.name } : duty);
  data.paymentReceipts = (data.paymentReceipts ?? []).map(receipt => receipt.employeeName.toLowerCase() === previousName.toLowerCase() ? { ...receipt, employeeName: result.name } : receipt);
  data.polls = (data.polls ?? []).map(poll => {
    if (!poll.votes?.[previousName]) return poll;
    const votes = { ...poll.votes, [result.name]: poll.votes[previousName] };
    delete votes[previousName];
    return { ...poll, votes };
  });
  await writeData(data);
  return NextResponse.json({ user: result.user });
}
