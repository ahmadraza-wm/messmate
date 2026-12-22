'use client';

import { useEffect, useState } from 'react';
import type { SessionUser } from '@/lib/auth';

type Snapshot = { polls?: { id: string; question: string }[]; transactions?: { date: string; description: string; alloc?: number[]; amount?: number }[]; duties?: { date?: string; time?: string; day: string; name: string; status: string }[]; paymentReceipts?: { id: string; employeeName?: string; status: string; amount?: number }[] };

export default function BrowserNotifications({ user, employees = [] }: { user: SessionUser; employees?: string[] }) {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [composer, setComposer] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');
  useEffect(() => {
    if (!('Notification' in window)) { setPermission('unsupported'); return; }
    setPermission(Notification.permission);
    void fetch('/api/push').then(response => response.ok ? response.json() : null).then(data => { if (data?.subscribed) setPushEnabled(true); }).catch(() => {});
    let previous: Snapshot | null = null;
    let stopped = false;
    const key = `messmate-notification-snapshot-${user.role}-${user.employeeName ?? user.username}`;
    const read = async () => {
      try {
        const response = await fetch(user.role === 'admin' ? '/api/data' : '/api/me', { cache: 'no-store' });
        if (!response.ok || stopped) return;
        const next = await response.json() as Snapshot;
        if (!previous) {
          const saved = localStorage.getItem(key);
          if (saved) previous = JSON.parse(saved) as Snapshot;
          else { previous = next; localStorage.setItem(key, JSON.stringify(next)); return; }
        }
        const send = (title: string, body: string) => {
          if (Notification.permission === 'granted') new Notification(title, { body, icon: '/icon.svg', tag: `${title}:${body}` });
        };
        const dutyKey = (duty: NonNullable<Snapshot['duties']>[number]) => `${duty.date ?? duty.day}|${duty.time ?? ''}|${duty.name}|${duty.status}`;
        const oldDuties = new Set((previous.duties ?? []).map(dutyKey));
        for (const duty of next.duties ?? []) if (!oldDuties.has(dutyKey(duty)) && (user.role === 'admin' || duty.name.toLowerCase() === user.employeeName?.toLowerCase())) send('Mess duty schedule updated', `${duty.day}${duty.date ? `, ${duty.date}` : ''}${duty.time ? ` at ${duty.time}` : ''}: ${duty.name} · ${duty.status}`);
        previous = next;
        localStorage.setItem(key, JSON.stringify(next));
      } catch { /* Keep notification checks quiet if the network is unavailable. */ }
    };
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void read(); }, 15000);
    const syncPermission = () => setPermission(Notification.permission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => { stopped = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', syncPermission); };
  }, [user.role, user.employeeName, user.username]);

  async function enable() {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) { setPermission('unsupported'); return; }
    const nextPermission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    setPermission(nextPermission);
    if (nextPermission !== 'granted') return;
    try {
      const response = await fetch('/api/push');
      const data = await response.json() as { publicKey?: string; configured?: boolean };
      if (!response.ok || !data.configured || !data.publicKey) { setResult('Push keys are not configured on the server.'); setComposer(user.role === 'admin'); return; }
      const registration = await navigator.serviceWorker.register('/sw.js');
      const base64Key = data.publicKey.replace(/-/g, '+').replace(/_/g, '/');
      const applicationServerKey = Uint8Array.from(atob(base64Key + '='.repeat((4 - base64Key.length % 4) % 4)), character => character.charCodeAt(0));
      const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      const saved = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subscription.toJSON() }) });
      if (!saved.ok) throw new Error('Could not save browser subscription.');
      setPushEnabled(true);
      setResult('Push notifications enabled on this browser.');
    } catch { setResult('Could not enable push notifications. Check browser permission and connection.'); }
  }
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSending(true); setResult('');
    try {
      const response = await fetch('/api/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: form.get('title'), message: form.get('message'), recipient: form.get('recipient') }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) { setResult(data.error ?? 'Could not send notification.'); return; }
      formElement.reset(); setResult('Notification sent.');
    } catch { setResult('Could not reach the server.'); }
    finally { setSending(false); }
  }
  return <>
    {permission !== 'unsupported' && !pushEnabled && <div className="push-enable-wrap"><button type="button" className="browser-notification-enable" onClick={() => void enable()}>{permission === 'denied' ? 'Notifications blocked' : 'Enable push notifications'}</button>{result && <small role="status">{result}</small>}</div>}
    {user.role === 'admin' && <div className="custom-notification-box"><button type="button" className="button secondary" onClick={() => setComposer(value => !value)}>{composer ? 'Close sender' : 'Send custom notification'}</button>{composer && <form onSubmit={event => void send(event)}><label>Title<input name="title" maxLength={80} required placeholder="Notification title"/></label><label>Message<textarea name="message" maxLength={500} required placeholder="Write a message for members"/></label><label>Send to<select name="recipient"><option value="">All members</option>{employees.map(name => <option key={name} value={name}>{name}</option>)}</select></label><button className="button primary" disabled={sending}>{sending ? 'Sending…' : 'Send notification'}</button>{result && <small role="status">{result}</small>}</form>}</div>}
  </>;
}
