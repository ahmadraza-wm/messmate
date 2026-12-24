import { NextResponse } from 'next/server';
import { currentUser, hasAdminPermission } from '@/lib/auth';
import { readData, writeData, type UserNotification } from '@/lib/store';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const notifications = (await readData()).notifications ?? [];
  const visible = user.role === 'admin' ? notifications : notifications.filter(item => !item.recipient || (user.employeeName && item.recipient.toLowerCase() === user.employeeName.toLowerCase()));
  return NextResponse.json(visible.map(item => ({ ...item, isRead: item.readBy?.includes(user.username.toLowerCase()) ?? false })));
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  let body: { id?: string; markAll?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }
  const data = await readData();
  const visible = (item: UserNotification) => user.role === 'admin' || !item.recipient || Boolean(user.employeeName && item.recipient.toLowerCase() === user.employeeName.toLowerCase());
  const target = data.notifications?.find(item => item.id === body.id && visible(item));
  if (body.id && !target) return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
  data.notifications = (data.notifications ?? []).map(item => {
    if (!visible(item) || (body.id ? item.id !== body.id : !body.markAll)) return item;
    const readBy = new Set((item.readBy ?? []).map(name => name.toLowerCase()));
    readBy.add(user.username.toLowerCase());
    return { ...item, readBy: [...readBy] };
  });
  await writeData(data);
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  try {
    if (!(await hasAdminPermission('employees'))) return NextResponse.json({ error: 'Admin sign in required' }, { status: 401 });
    let body: { title?: string; message?: string; recipient?: string };
    try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid notification' }, { status: 400 }); }
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const recipient = typeof body.recipient === 'string' ? body.recipient.trim() : '';
    if (!title || title.length > 80 || !message || message.length > 500) return NextResponse.json({ error: 'Add a title (up to 80 characters) and message (up to 500 characters).' }, { status: 400 });
    const data = await readData();
    if (recipient && !data.employees.some(name => name.toLowerCase() === recipient.toLowerCase())) return NextResponse.json({ error: 'Member not found.' }, { status: 404 });
    const notification: UserNotification = { id: crypto.randomUUID(), title, message, ...(recipient ? { recipient } : {}), createdAt: new Date().toISOString() };
    data.notifications = [...(data.notifications ?? []).filter(item => Date.now() - Date.parse(item.createdAt) < 7 * 24 * 60 * 60 * 1000), notification];
    await writeData(data);
    try { await sendPush(data, title, message, recipient || undefined); }
    catch (error) { console.error('Notification saved, but push delivery failed:', error); }
    return NextResponse.json({ ok: true, id: notification.id }, { status: 201 });
  } catch (error) {
    console.error('Failed to save notification:', error);
    return NextResponse.json({ error: 'Could not save the notification. Check server storage configuration and logs.' }, { status: 500 });
  }
}
