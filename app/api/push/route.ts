import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { readData, writeData } from '@/lib/store';
import { validSubscription, webPushConfigured } from '@/lib/push';

export const runtime = 'nodejs';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const data = await readData();
  const employeeName = user.role === 'admin' ? '__admin__' : user.employeeName;
  const subscribed = Boolean(employeeName && data.pushSubscriptions?.some(item => item.employeeName.toLowerCase() === employeeName.toLowerCase()));
  return NextResponse.json({ publicKey: process.env.WEB_PUSH_PUBLIC_KEY ?? '', configured: webPushConfigured(), subscribed });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user || (user.role === 'employee' && !user.employeeName)) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  let body: { subscription?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 }); }
  const subscription = body.subscription;
  if (!validSubscription(subscription)) return NextResponse.json({ error: 'Invalid browser subscription' }, { status: 400 });
  const data = await readData();
  const subscriptions = data.pushSubscriptions ?? [];
  data.pushSubscriptions = [...subscriptions.filter(item => item.subscription.endpoint !== subscription.endpoint), { employeeName: user.role === 'admin' ? '__admin__' : user.employeeName!, subscription }];
  await writeData(data);
  return NextResponse.json({ ok: true });
}
