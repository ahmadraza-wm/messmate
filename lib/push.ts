import * as webpush from 'web-push';
import type { MessData, StoredPushSubscription } from '@/lib/store';

export function webPushConfigured() {
  return Boolean(process.env.WEB_PUSH_PUBLIC_KEY && process.env.WEB_PUSH_PRIVATE_KEY && process.env.WEB_PUSH_SUBJECT);
}

export async function sendPush(data: MessData, title: string, message: string, recipient?: string) {
  if (!webPushConfigured()) return;
  webpush.setVapidDetails(process.env.WEB_PUSH_SUBJECT!, process.env.WEB_PUSH_PUBLIC_KEY!, process.env.WEB_PUSH_PRIVATE_KEY!);
  const subscriptions = data.pushSubscriptions ?? [];
  const targets = subscriptions.filter(item => !recipient || item.employeeName.toLowerCase() === recipient.toLowerCase());
  const expired = new Set<string>();
  await Promise.all(targets.map(async item => {
    try { await webpush.sendNotification(item.subscription, JSON.stringify({ title, body: message })); }
    catch (error) {
      if ((error as { statusCode?: number }).statusCode === 404 || (error as { statusCode?: number }).statusCode === 410) expired.add(item.subscription.endpoint);
      else console.error(`Web push delivery failed for ${item.employeeName}:`, error);
    }
  }));
  if (expired.size) data.pushSubscriptions = subscriptions.filter(item => !expired.has(item.subscription.endpoint));
}

export function validSubscription(value: unknown): value is StoredPushSubscription['subscription'] {
  if (!value || typeof value !== 'object') return false;
  const item = value as StoredPushSubscription['subscription'];
  return typeof item.endpoint === 'string' && item.endpoint.startsWith('https://') && typeof item.keys?.p256dh === 'string' && typeof item.keys?.auth === 'string';
}
