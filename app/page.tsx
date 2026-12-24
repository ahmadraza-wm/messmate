'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Duty, MessData, PaymentDetails, PaymentReceipt, Poll, Transaction, UserNotification } from '@/lib/store';
import type { AdminPermission, SessionUser } from '@/lib/auth';
import { currentDutyCycle, dutyCycleNumber, publicHolidays } from '@/lib/duty-calendar';
import BrowserNotifications from './BrowserNotifications';

type Page = 'dashboard' | 'ledger' | 'employees' | 'duties' | 'polls' | 'payments' | 'reports' | 'notifications' | 'settings';
const pages: { id: Page; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' }, { id: 'ledger', label: 'Mess Ledger', icon: '▤' },
  { id: 'employees', label: 'Member Accounts', icon: '♙' }, { id: 'duties', label: 'Mess Duty', icon: '☷' },
  { id: 'reports', label: 'Financial Summary', icon: '▥' }, { id: 'payments', label: 'Payments', icon: '＄' }, { id: 'settings', label: 'Settings', icon: '⚙' },
  { id: 'notifications', label: 'Notifications', icon: '♧' },
];
const money = (n: number) => `Rs. ${Math.abs(n).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
const signed = (n: number) => `${n < 0 ? '−' : ''}${money(n)}`;
const escDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const currentMonth = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; };
const localDateTime = (value: string) => { const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
pages.splice(4, 0, { id: 'polls', label: 'Polls', icon: '◉' });
const monthOptions = Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1).padStart(2, '0'), label: new Date(2020, index, 1).toLocaleString('en', { month: 'long' }) }));
type AdminData = MessData & { employeeProfiles: SessionUser[] };
type EmployeePoll = Omit<Poll, 'votes'> & { active: boolean; selected: string[]; counts: number[] };
type MemberDuty = { index: number; date?: string; time?: string; day: string; name: string; status: string; note?: string; coveredFor?: string };
type EmployeeView = { profile: { name: string; email: string }; balance: number; transactions: { date: string; description: string; amount: number }[]; duties: MemberDuty[]; holidays: { date: string; name: string }[]; paymentDetails?: PaymentDetails; paymentReceipts: Omit<PaymentReceipt, 'image'>[]; polls: EmployeePoll[] };
type AdminPoll = Poll & { voters: { name: string; email: string; choices: string[] }[] };
type AuthMode = 'choose' | 'admin-login' | 'employee-login' | 'admin-setup';
type Theme = 'light' | 'dark';
type MemberPage = 'dashboard' | 'account' | 'duties' | 'payments' | 'polls' | 'notifications' | 'profile';
type DutyRosterTab = 'mine' | 'all';
const memberPageLinks: { id: MemberPage; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' }, { id: 'account', label: 'My account', icon: '▤' },
  { id: 'duties', label: 'Duty schedule', icon: '☷' }, { id: 'payments', label: 'Payments', icon: '↗' },
  { id: 'polls', label: 'Polls', icon: '◉' }, { id: 'notifications', label: 'Notifications', icon: '♧' }, { id: 'profile', label: 'My profile', icon: '♙' },
];
const adminPermissionOptions: { key: AdminPermission; label: string }[] = [
  { key: 'ledger', label: 'Mess ledger' }, { key: 'employees', label: 'Member accounts' }, { key: 'duties', label: 'Duty calendar' },
  { key: 'polls', label: 'Polls' }, { key: 'payments', label: 'Payments' }, { key: 'reports', label: 'Financial summary' }, { key: 'settings', label: 'Workspace settings' },
];

export default function Home() {
  const [data, setData] = useState<AdminData | null>(null);
  const [employeeView, setEmployeeView] = useState<EmployeeView | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<SessionUser | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('choose');
  const [page, setPage] = useState<Page>('dashboard');
  const [dashboardMonth, setDashboardMonth] = useState(() => currentMonth().slice(5, 7));
  const [dashboardYear, setDashboardYear] = useState(() => currentMonth().slice(0, 4));
  const [dashboardFromDate, setDashboardFromDate] = useState('');
  const [dashboardToDate, setDashboardToDate] = useState('');
  const [pageMonth, setPageMonth] = useState('');
  const [pageYear, setPageYear] = useState('');
  const [pageFromDate, setPageFromDate] = useState('');
  const [pageToDate, setPageToDate] = useState('');
  const [query, setQuery] = useState('');
  const [transactionType, setTransactionType] = useState('all');
  const [monthFilter, setMonthFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [allocationQuery, setAllocationQuery] = useState('');
  const [allocationTotal, setAllocationTotal] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [modal, setModal] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<number | null>(null);
  const [employeeModal, setEmployeeModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<number | null>(null);
  const [employeeNamePrefill, setEmployeeNamePrefill] = useState('');
  const [dutyModal, setDutyModal] = useState(false);
  const [pollModal, setPollModal] = useState(false);
  const [editingPoll, setEditingPoll] = useState<AdminPoll | null>(null);
  const [voterPoll, setVoterPoll] = useState<AdminPoll | null>(null);
  const [receiptToView, setReceiptToView] = useState<PaymentReceipt | null>(null);
  const [receiptReviewNotes, setReceiptReviewNotes] = useState<Record<string, string>>({});
  const [editingDuty, setEditingDuty] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [apiLoading, setApiLoading] = useState(false);
  const activeApiRequests = useRef(0);
  const deleteInProgress = useRef(false);
  const [notice, setNotice] = useState('');
  const [theme, setTheme] = useState<Theme>('light');
  const [managedAdmins, setManagedAdmins] = useState<SessionUser[]>([]);
  const [adminUserModal, setAdminUserModal] = useState(false);
  const [editingManagedAdmin, setEditingManagedAdmin] = useState<SessionUser | null>(null);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem('messmate-theme');
    const nextTheme: Theme = savedTheme === 'dark' ? 'dark' : 'light';
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
  }, []);
  function toggleTheme() {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem('messmate-theme', nextTheme);
  }

  async function apiFetch(input: RequestInfo | URL, init?: RequestInit) {
    activeApiRequests.current += 1;
    setApiLoading(true);
    try { return await globalThis.fetch(input, init); }
    finally {
      activeApiRequests.current = Math.max(0, activeApiRequests.current - 1);
      if (activeApiRequests.current === 0) setApiLoading(false);
    }
  }

  async function refresh(role?: 'admin' | 'employee') {
    const activeRole = role ?? authUser?.role;
    const response = await apiFetch(activeRole === 'employee' ? '/api/me' : '/api/data', { cache: 'no-store' });
    if (!response.ok) { if (response.status === 401) { setAuthUser(null); setData(null); setEmployeeView(null); } return; }
    if (activeRole === 'employee') setEmployeeView(await response.json()); else setData(await response.json());
  }
  async function refreshManagedAdmins() {
    const response = await apiFetch('/api/admin-users', { cache: 'no-store' });
    if (response.ok) { const result = await response.json() as { admins: SessionUser[] }; setManagedAdmins(result.admins); }
  }
  useEffect(() => { void (async () => { const response = await apiFetch('/api/auth', { cache: 'no-store' }); const session = await response.json() as { user: SessionUser | null; setupRequired: boolean }; setAuthUser(session.user); setSetupRequired(session.setupRequired); setAuthMode(session.setupRequired ? 'admin-setup' : 'choose'); setAuthReady(true); if (session.user) { await refresh(session.user.role); if (session.user.role === 'admin' && !Array.isArray(session.user.permissions)) await refreshManagedAdmins(); } })(); }, []);
  useEffect(() => {
    if (!authReady || !authUser) return;
    const role = authUser.role;
    const update = () => { if (document.visibilityState === 'visible') void refresh(role); };
    const timer = window.setInterval(update, 15000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); };
  }, [authReady, authUser?.role]);
  useEffect(() => {
    if (authUser?.role !== 'admin') return;
    const permissions = authUser.permissions;
    if (!Array.isArray(permissions)) return;
    const canView = (candidate: Page) => candidate !== 'dashboard' && permissions.includes(candidate as AdminPermission);
    if (!canView(page)) {
      const next = pages.find(item => canView(item.id));
      if (next) setPage(next.id);
    }
  }, [authUser, page]);
  const totals = useMemo(() => {
    if (!data) return null;
    const balances = data.employees.map((_, i) => data.transactions.reduce((sum, tx) => sum + (Number(tx.alloc[i]) || 0), 0));
    const pays = data.employees.map((_, i) => data.transactions.reduce((sum, tx) => sum + Math.min(0, Number(tx.alloc[i]) || 0), 0));
    const deposits = data.transactions.reduce((sum, tx) => sum + (tx.mess >= 0 ? tx.mess : 0), 0);
    const expenses = data.transactions.reduce((sum, tx) => sum + (Number(tx.expense) || 0), 0);
    const charges = balances.reduce((sum, n) => sum + Math.max(n, 0), 0);
    const available = balances.reduce((sum, n) => sum + Math.max(-n, 0), 0);
    const outstanding = balances.reduce((sum, n) => sum + Math.max(n, 0), 0);
    const bankAvailable = available - outstanding;
    return { balances, pays, deposits, expenses, charges, available, outstanding, bankAvailable, totalPay: Math.abs(pays.reduce((a, b) => a + b, 0)) };
  }, [data]);
  const dashboardYears = useMemo(() => [...new Set([String(new Date().getFullYear()), ...(data?.transactions ?? []).map(tx => tx.date.slice(0, 4))])].sort((a, b) => Number(b) - Number(a)), [data]);
  const dashboardTransactions = useMemo(() => data?.transactions.filter(tx => (!dashboardMonth || tx.date.slice(5, 7) === dashboardMonth) && (!dashboardYear || tx.date.slice(0, 4) === dashboardYear) && (!dashboardFromDate || tx.date >= dashboardFromDate) && (!dashboardToDate || tx.date <= dashboardToDate)) ?? [], [data, dashboardMonth, dashboardYear, dashboardFromDate, dashboardToDate]);
  const dashboardTotals = useMemo(() => {
    if (!data) return null;
    const balances = data.employees.map((_, i) => dashboardTransactions.reduce((sum, tx) => sum + (Number(tx.alloc[i]) || 0), 0));
    const pays = dashboardTransactions.reduce((sum, tx) => sum + data.employees.reduce((employeeSum, _, i) => employeeSum + Math.min(0, Number(tx.alloc[i]) || 0), 0), 0);
    const deposits = dashboardTransactions.reduce((sum, tx) => sum + (tx.mess >= 0 ? tx.mess : 0), 0);
    const expenses = dashboardTransactions.reduce((sum, tx) => sum + (Number(tx.expense) || 0), 0);
    const available = balances.reduce((sum, n) => sum + Math.max(-n, 0), 0);
    const outstanding = balances.reduce((sum, n) => sum + Math.max(n, 0), 0);
    return { balances, deposits, expenses, available, outstanding, totalPay: Math.abs(pays), bankAvailable: available - outstanding };
  }, [data, dashboardTransactions]);

  async function addTransaction(form: FormData) {
    if (!data) return;
    setSaving(true);
    const transaction: Transaction = { date: String(form.get('date')), description: String(form.get('description')), mess: Number(form.get('mess')), expense: Number(form.get('expense')), alloc: data.employees.map((_, i) => Number(form.get(`alloc-${i}`)) || 0), kind: String(form.get('kind')) };
    const response = await apiFetch(editingTransaction === null ? '/api/transactions' : `/api/transactions/${editingTransaction}`, { method: editingTransaction === null ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(transaction) });
    setSaving(false);
    if (!response.ok) { setNotice('Could not save transaction. Check the details and try again.'); return; }
    await refresh(); setModal(false); setEditingTransaction(null); setLedgerPage(1); setPage('ledger'); setNotice(editingTransaction === null ? 'Transaction added' : 'Transaction updated');
  }
  async function saveEmployee(form: FormData) {
    const passwordChanged = String(form.get('password') ?? '').length > 0;
    setSaving(true);
    const response = await apiFetch(editingEmployee === null ? '/api/employees' : `/api/employees/${editingEmployee}`, { method: editingEmployee === null ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.get('name'), email: form.get('email'), username: form.get('username'), password: form.get('password') }) });
    const result = await response.json() as { error?: string };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not add member.'); return; }
    await refresh(); setEmployeeModal(false); setEditingEmployee(null); setEmployeeNamePrefill(''); setNotice(editingEmployee === null ? 'Member login created' : passwordChanged ? 'Member details and password updated' : 'Member updated');
  }
  async function saveAdminProfile(form: FormData) {
    setSaving(true);
    const response = await apiFetch('/api/auth/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.get('name'), email: form.get('email'), currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') }) });
    const result = await response.json() as { user?: SessionUser; error?: string };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not update admin profile.'); return; }
    if (result.user) setAuthUser(result.user);
    setNotice('Admin profile updated');
  }
  async function saveHolidayCountry(country: string) {
    setSaving(true);
    const response = await apiFetch('/api/settings/holidays', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country }) });
    const result = await response.json() as { error?: string };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not save holiday country.'); return; }
    await refresh('admin');
    setNotice('Public holiday country updated');
  }
  async function saveManagedAdmin(form: FormData) {
    const permissions = form.getAll('permission').map(String) as AdminPermission[];
    const payload = { name: form.get('name'), email: form.get('email'), username: form.get('username'), password: form.get('password'), permissions };
    setSaving(true);
    const response = await apiFetch(editingManagedAdmin ? `/api/admin-users/${encodeURIComponent(editingManagedAdmin.username)}` : '/api/admin-users', {
      method: editingManagedAdmin ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingManagedAdmin ? { name: payload.name, email: payload.email, newPassword: payload.password || undefined, permissions } : payload),
    });
    const result = await response.json() as { error?: string };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not save admin account.'); return; }
    await refreshManagedAdmins(); setAdminUserModal(false); setEditingManagedAdmin(null); setNotice(editingManagedAdmin ? 'Admin permissions updated' : 'Admin account created');
  }
  async function removeManagedAdminUser(username: string) {
    if (!window.confirm(`Remove admin account “${username}”?`)) return;
    const response = await apiFetch(`/api/admin-users/${encodeURIComponent(username)}`, { method: 'DELETE' });
    const result = await response.json() as { error?: string };
    if (!response.ok) { setNotice(result.error ?? 'Could not remove admin account.'); return; }
    await refreshManagedAdmins(); setNotice('Admin account removed');
  }
  async function savePaymentDetails(form: FormData) {
    setSaving(true);
    const file = form.get('qrCode');
    let qrCode: string | undefined;
    if (file instanceof File && file.size) {
      if (file.size > 500 * 1024) { setSaving(false); setNotice('QR image must be smaller than 500 KB.'); return; }
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setSaving(false); setNotice('Upload a PNG, JPG, or WebP QR image.'); return; }
      qrCode = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read QR image'));
        reader.onerror = () => reject(new Error('Could not read QR image'));
        reader.readAsDataURL(file);
      }).catch(() => '');
      if (!qrCode) { setSaving(false); setNotice('Could not read the QR image. Please try again.'); return; }
    }
    const response = await apiFetch('/api/settings/payment-details', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bankName: form.get('bankName'), accountTitle: form.get('accountTitle'), accountNumber: form.get('accountNumber'), iban: form.get('iban'), instructions: form.get('instructions'), qrCode, clearQr: form.get('clearQr') === 'on' }) });
    const result = await response.json() as { error?: string };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not save payment details.'); return; }
    await refresh('admin'); setNotice('Payment details saved');
  }
  async function runSeedMigration() {
    setSaving(true);
    try {
      const response = await apiFetch('/api/migrations/seed', { method: 'POST' });
      const result = await response.json() as { message?: string; error?: string; imported?: boolean; addedEmployees?: number; addedTransactions?: number; addedDuties?: number };
      if (result.imported) await refresh('admin');
      setNotice(result.message ?? result.error ?? 'Seed migration finished.');
    } catch { setNotice('Could not reach the seed migration endpoint.'); }
    finally { setSaving(false); }
  }
  async function toggleDuty(index: number) {
    if (!data) return;
    const status = data.duties[index].status.includes('Completed') ? '❌ Pending' : '✅ Completed';
    const response = await apiFetch(`/api/duties/${index}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    const result = await response.json() as { advanced?: boolean; nextDate?: string; error?: string };
    if (!response.ok) { setNotice(result.error ?? 'Could not update duty status.'); return; }
    await refresh();
    setNotice(result.advanced ? `Roster complete. The next duty cycle starts ${result.nextDate ? escDate(result.nextDate) : 'on the next working day'}.` : status === '✅ Completed' ? 'Duty marked completed' : 'Duty marked pending');
  }
  async function reviewDuty(index: number, action: 'approve' | 'reject' | 'cover', coverName?: string) {
    const response = await apiFetch(`/api/duties/${index}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, coverName }) });
    const result = await response.json() as { advanced?: boolean; nextDate?: string; error?: string };
    if (!response.ok) { setNotice(result.error ?? 'Could not review duty.'); return; }
    await refresh('admin');
    setNotice(result.advanced ? `Roster approved. Next cycle starts ${result.nextDate ? escDate(result.nextDate) : 'on the next working day'}.` : action === 'approve' ? 'Duty approved and marked completed.' : action === 'cover' ? 'Cover assigned; the absent member was moved to the cover member’s next roster slot.' : 'Duty returned to pending.');
  }
  async function reviewPaymentReceipt(id: string, action: 'verify' | 'reject') {
    const remarks = receiptReviewNotes[id] ?? '';
    const response = await apiFetch(`/api/payment-receipts/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, adminRemarks: remarks }) });
    const result = await response.json() as { error?: string };
    if (!response.ok) { setNotice(result.error ?? 'Could not review payment receipt.'); return; }
    await refresh('admin');
    setNotice(action === 'verify' ? 'Payment verified and member account credited' : 'Payment receipt rejected');
  }
  async function addDuty(form: FormData) {
    setSaving(true);
    const response = await apiFetch(editingDuty === null ? '/api/duties' : `/api/duties/${editingDuty}`, { method: editingDuty === null ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: form.get('date'), time: form.get('time'), name: form.get('name'), type: form.get('type'), note: form.get('note') }) });
    const result = await response.json() as { error?: string };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not save duty entry.'); return; }
    await refresh(); setDutyModal(false); setEditingDuty(null); setNotice(editingDuty === null ? 'Duty added' : 'Schedule item updated');
  }
  async function savePoll(form: FormData) {
    const preserveChoices = Boolean(editingPoll?.voters.length);
    const poll = { question: String(form.get('question') ?? ''), options: preserveChoices ? editingPoll!.options : [0, 1, 2, 3, 4, 5].map(index => String(form.get(`option-${index}`) ?? '').trim()).filter(Boolean), multiple: preserveChoices ? editingPoll!.multiple : form.get('multiple') === 'on', startsAt: new Date(String(form.get('startsAt'))).toISOString(), endsAt: new Date(String(form.get('endsAt'))).toISOString() };
    setSaving(true);
    const response = await apiFetch(editingPoll ? `/api/polls/${editingPoll.id}` : '/api/polls', { method: editingPoll ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(poll) });
    const result = await response.json() as { error?: string };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not save poll.'); return; }
    await refresh('admin'); setPollModal(false); setEditingPoll(null); setNotice(editingPoll ? 'Poll updated' : 'Poll created');
  }
  async function deletePoll(id: string) {
    if (!window.confirm('Delete this poll and its votes? This cannot be undone.')) return;
    const response = await apiFetch(`/api/polls/${id}`, { method: 'DELETE' });
    const result = await response.json() as { error?: string };
    if (!response.ok) { setNotice(result.error ?? 'Could not delete poll.'); return; }
    await refresh('admin'); setNotice('Poll deleted');
  }
  async function removeItem(path: string, label: string) {
    const detail = label === 'member' ? ' Their login, transaction allocations, and assigned duties will also be removed.' : '';
    if (deleteInProgress.current || !window.confirm(`Remove this ${label}?${detail} This cannot be undone.`)) return;
    deleteInProgress.current = true;
    try {
      const response = await apiFetch(path, { method: 'DELETE' }); const result = await response.json() as { error?: string };
      if (!response.ok) { setNotice(result.error ?? `Could not remove ${label}.`); return; }
      await refresh(); setSelected(null); setNotice(`${label[0].toUpperCase()}${label.slice(1)} removed`);
    } catch { setNotice(`Could not reach the server to remove this ${label}.`); }
    finally { deleteInProgress.current = false; }
  }
  async function approveSignup(username: string) {
    const response = await apiFetch(`/api/employee-signups/${encodeURIComponent(username)}`, { method: 'PATCH' }); const result = await response.json() as { error?: string };
    if (!response.ok) { setNotice(result.error ?? 'Could not approve member.'); return; }
    await refresh('admin'); setNotice('Member account approved');
  }
  async function toggleEmployeeStatus(index: number) {
    if (!data) return;
    const name = data.employees[index];
    const isInactive = data.inactiveEmployees?.some(item => item.toLowerCase() === name.toLowerCase()) ?? false;
    const nextActive = isInactive;
    try {
      const response = await apiFetch(`/api/employees/${index}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: nextActive }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) { setNotice(result.error ?? `Could not update ${name}'s status (HTTP ${response.status}).`); return; }
      setData(current => {
        if (!current) return current;
        const inactive = current.inactiveEmployees ?? [];
        const inactiveEmployees = nextActive
          ? inactive.filter(item => item.toLowerCase() !== name.toLowerCase())
          : inactive.some(item => item.toLowerCase() === name.toLowerCase()) ? inactive : [...inactive, name];
        return { ...current, inactiveEmployees };
      });
      await refresh('admin');
      setNotice(`${name} marked ${nextActive ? 'active' : 'inactive'}`);
    } catch (error) {
      setNotice(error instanceof Error ? `Status update failed: ${error.message}` : 'Could not reach the server to update member status.');
    }
  }
  async function submitAuth(form: FormData) {
    setSaving(true);
    const action = authMode === 'admin-setup' ? 'setup-admin' : authMode;
    const response = await apiFetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, identifier: form.get('identifier'), username: form.get('username'), password: form.get('password'), name: form.get('name'), email: form.get('email') }) });
    const result = await response.json() as { user?: SessionUser; error?: string; pending?: boolean };
    setSaving(false);
    if (!response.ok) { setNotice(result.error ?? 'Could not authenticate.'); return; }
    setAuthUser(result.user ?? null); setNotice(''); if (result.user?.role === 'admin') setSetupRequired(false); if (result.user) { await refresh(result.user.role); if (result.user.role === 'admin' && !Array.isArray(result.user.permissions)) await refreshManagedAdmins(); }
  }
  async function logout() { await apiFetch('/api/auth', { method: 'DELETE' }); setAuthUser(null); setData(null); setEmployeeView(null); setNotice(''); setAuthMode('choose'); }
  function exportCSV() {
    if (!data) return;
    const lines = [['Date', 'Description', 'Mess Debit/Credit', 'Expense', ...data.employees], ...data.transactions.map(tx => [tx.date, tx.description, tx.mess, tx.expense, ...tx.alloc])].map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(','));
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })); link.download = 'office-mess-ledger.csv'; link.click(); URL.revokeObjectURL(link.href);
  }

  if (!authReady || (authUser && (authUser.role === 'admin' ? (!data || !totals) : !employeeView))) return <div className="loading"><span className="brand-mark">✦</span> Loading your mess workspace…</div>;
  if (!authUser) return <><ApiProgress active={apiLoading}/><AuthScreen mode={authMode} setMode={setAuthMode} setupRequired={setupRequired} saving={saving} error={notice} onSubmit={submitAuth} /></>;
  if (authUser.role === 'employee' && employeeView) return <><ApiProgress active={apiLoading}/><BrowserNotifications user={authUser}/><EmployeePortal user={authUser} data={employeeView} request={apiFetch} onLogout={logout} onRefresh={() => refresh('employee')} onProfileUpdated={setAuthUser} theme={theme} onToggleTheme={toggleTheme}/></>;
  if (!data || !totals) return <div className="loading"><span className="brand-mark">✦</span> Loading your mess workspace…</div>;
  if (authUser.role === 'admin' && Array.isArray(authUser.permissions) && !authUser.permissions.length) return <main className="loading"><div><span className="brand-mark">✦</span><h2>No workspace permissions</h2><p>Ask the workspace owner to grant access.</p><button className="button secondary" onClick={() => void logout()}>Sign out</button></div></main>;
  if (authUser.role === 'admin' && Array.isArray(authUser.permissions) && (page === 'dashboard' || (page !== 'notifications' && !authUser.permissions.includes(page as AdminPermission)))) return <div className="loading"><span className="brand-mark">✦</span> Loading your permitted workspace…</div>;
  const title = pages.find(item => item.id === page)?.label ?? 'Dashboard';
  const latest = dashboardTransactions.slice(-5).reverse();
  const filteredTx = data.transactions.map((tx, index) => ({ tx, index })).filter(({ tx }) => `${tx.description} ${data.employees.filter((_, i) => tx.alloc[i] !== 0).join(' ')}`.toLowerCase().includes(query.toLowerCase()) && (transactionType === 'all' || (transactionType === 'deposit' ? tx.kind === 'deposit' || tx.description.toLowerCase().includes('deposit') || tx.mess > 0 : tx.expense > 0)) && (!monthFilter || tx.date.slice(0, 7) === monthFilter) && (!fromDate || tx.date >= fromDate) && (!toDate || tx.date <= toDate)).reverse();
  const ledgerPageSize = 15;
  const ledgerPageCount = Math.max(1, Math.ceil(filteredTx.length / ledgerPageSize));
  const currentLedgerPage = Math.min(ledgerPage, ledgerPageCount);
  const visibleTransactions = filteredTx.slice((currentLedgerPage - 1) * ledgerPageSize, currentLedgerPage * ledgerPageSize);
  const filteredEmployees = data.employees.map((name, index) => ({ name, index })).filter(item => item.name.toLowerCase().includes(query.toLowerCase()));
  const activeDutyCycle = currentDutyCycle(data.duties);
  const assignments = data.duties.filter(duty => (!duty.type || duty.type === 'duty') && dutyCycleNumber(duty) === activeDutyCycle);
  const dutyCoverMembers = [...new Set(assignments.map(duty => duty.name))];
  const transactionToEdit = editingTransaction === null ? null : data.transactions[editingTransaction];
  const employeeToEdit = editingEmployee === null ? null : data.employees[editingEmployee];
  const employeeProfileToEdit = employeeToEdit ? data.employeeProfiles.find(profile => profile.employeeName === employeeToEdit) : undefined;
  const pendingProfiles = data.employeeProfiles.filter(profile => profile.role === 'employee' && !profile.approved);
  const dutyToEdit = editingDuty === null ? null : data.duties[editingDuty];
  const completed = assignments.filter(duty => duty.status.includes('Completed')).length;
  const dutyProgress = assignments.length ? Math.round(completed / assignments.length * 100) : 0;
  const viewTotals = dashboardTotals ?? totals;
  const overallTotals = totals ?? dashboardTotals;
  const pageYears = [...new Set([String(new Date().getFullYear()), String(new Date().getFullYear() + 1), ...(data.transactions.map(tx => tx.date.slice(0, 4))), ...data.duties.map(duty => duty.date?.slice(0, 4) ?? '')].filter(Boolean))].sort((a, b) => Number(b) - Number(a));
  const inPageDateRange = (date: string) => (!pageMonth || date.slice(5, 7) === pageMonth) && (!pageYear || date.slice(0, 4) === pageYear) && (!pageFromDate || date >= pageFromDate) && (!pageToDate || date <= pageToDate);
  const pageTransactions = data.transactions.filter(tx => inPageDateRange(tx.date));
  const holidayYears = pageYear ? [Number(pageYear) - 1, Number(pageYear), Number(pageYear) + 1] : [new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1, new Date().getFullYear() + 2];
  const automaticHolidays: { duty: Duty; index: number }[] = [...new Map(holidayYears.flatMap(year => publicHolidays(year, data.holidayCountry ?? 'IE')).map(holiday => [holiday.date, holiday])).values()].map(holiday => ({ duty: { date: holiday.date, day: new Date(`${holiday.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }), name: 'Office', type: 'public-holiday', note: holiday.name, status: 'Scheduled' }, index: -1 }));
  const pageDuties = [...data.duties.map((duty, index) => ({ duty, index })).filter(({ duty }) => !duty.date || inPageDateRange(duty.date)), ...automaticHolidays.filter(({ duty }) => inPageDateRange(duty.date!))];
  const reportBalances = data.employees.map((_, i) => pageTransactions.reduce((sum, tx) => sum + (Number(tx.alloc[i]) || 0), 0));
  const reportPays = data.employees.map((_, i) => pageTransactions.reduce((sum, tx) => sum + Math.min(0, Number(tx.alloc[i]) || 0), 0));
  const reportTotals = {
    deposits: pageTransactions.reduce((sum, tx) => sum + (tx.mess >= 0 ? tx.mess : 0), 0),
    totalPay: Math.abs(reportPays.reduce((sum, amount) => sum + amount, 0)),
    expenses: pageTransactions.reduce((sum, tx) => sum + (Number(tx.expense) || 0), 0),
    outstanding: reportBalances.reduce((sum, amount) => sum + Math.max(amount, 0), 0),
  };

  return <div className="shell"><ApiProgress active={apiLoading}/><BrowserNotifications user={authUser} employees={data.employees}/>
    <aside className="sidebar"><div className="brand"><span className="brand-mark">✦</span><span className="brand-name">Office Mess</span></div><div className="nav-caption">WORKSPACE</div>
      <nav>{pages.filter(item => item.id !== 'settings' && (item.id === 'dashboard' || item.id === 'notifications' ? true : !Array.isArray(authUser.permissions) || authUser.permissions.includes(item.id as AdminPermission))).map(item => <button key={item.id} className={`nav-link ${page === item.id ? 'active' : ''}`} onClick={() => { setPage(item.id); setQuery(''); }}><span className="nav-icon">{item.icon}</span><span className="nav-link-label">{item.label}</span>{item.id === 'notifications' && <NotificationCount/>}</button>)}</nav>
      {(!Array.isArray(authUser.permissions) || authUser.permissions.includes('settings')) && <><div className="nav-caption tools-caption">TOOLS</div><nav><button className={`nav-link ${page === 'settings' ? 'active' : ''}`} onClick={() => setPage('settings')}><span className="nav-icon">⚙</span><span>Settings</span></button></nav></>}
      <div className="sidebar-note"><b>Office Mess Manager</b><br/>Your mess ledger, accounts, and duties in one place.</div>
    </aside>
    <main className="main"><header className="topbar"><div><div className="eyebrow">OFFICE MESS <span>/</span> {title.toUpperCase()}</div><h1>{title}</h1></div><div className="top-actions"><div className="date-chip">◷ <span>Mess workspace</span></div><div className="avatar" title={authUser.name}>{authUser.name.slice(0, 2).toUpperCase()}</div><button className="button secondary theme-toggle" onClick={toggleTheme} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}><span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span><span className="theme-label">{theme === 'light' ? 'Dark' : 'Light'} mode</span></button><button className="button secondary" onClick={() => void logout()}>Sign out</button></div></header>
      {notice && <button className="toast" onClick={() => setNotice('')}>{notice} <span>×</span></button>}
      {page === 'notifications' && <NotificationCenter role="admin"/>}{page === 'polls' && <Panel title="Polls" meta={`${data.polls?.length ?? 0} polls`} action={<button className="button primary" onClick={() => { setEditingPoll(null); setPollModal(true); }}>Create poll</button>}><div className="poll-list">{[...(data.polls ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(poll => { const voters = Object.entries(poll.votes ?? {}).map(([name, choices]) => [name, Array.isArray(choices) ? choices : typeof choices === 'string' ? [choices] : []] as [string, string[]]); const status = Date.now() < Date.parse(poll.startsAt) ? 'Scheduled' : Date.now() < Date.parse(poll.endsAt) ? 'Active' : 'Ended'; const pollVoters = voters.map(([name, choices]) => ({ name, email: data.employeeProfiles.find(profile => profile.employeeName === name)?.email ?? '', choices })); return <article className="poll-card" key={poll.id}><div className="poll-card-head"><div><span className="eyebrow">{poll.multiple ? 'MULTIPLE SELECTION' : 'SINGLE SELECTION'}</span><h3>{poll.question}</h3></div><Status value={status}/></div><div className="poll-card-meta">{new Date(poll.startsAt).toLocaleString()} – {new Date(poll.endsAt).toLocaleString()}</div><div className="poll-options">{poll.options.map(option => { const count = voters.reduce((total, [, choices]) => total + Number(choices.includes(option)), 0); return <span key={option}>{option} · {count} vote{count === 1 ? '' : 's'}</span>; })}</div><div className="poll-card-actions"><button className="button secondary" onClick={() => setVoterPoll({ ...poll, voters: pollVoters })}>View {voters.length} voters</button><button className="mini-action" onClick={() => { setEditingPoll({ ...poll, voters: pollVoters }); setPollModal(true); }}>Edit</button><button className="mini-action danger" onClick={() => void deletePoll(poll.id)}>Delete</button></div></article>; })}{!(data.polls?.length) && <div className="empty-state">No polls yet. Create a poll with a question, choices, and a voting window.</div>}</div></Panel>}
      {page === 'dashboard' && <>
        <section className="welcome dashboard-hero"><div className="dashboard-hero-copy"><span className="welcome-kicker">MESSMATE · OFFICE ACCOUNTS</span><h2>Your mess, all in one view.</h2><p>Track member credits, mess expenses, deposits, and duties without the minus-sign confusion.</p><div className="dashboard-hero-actions"><button className="button hero-primary" onClick={() => { setEditingTransaction(null); setAllocationQuery(''); setModal(true); }}>＋ Add transaction</button><button className="button hero-secondary" onClick={() => setPage('ledger')}>Open mess ledger →</button></div></div><div className="welcome-stat"><strong>{data.employees.length.toString().padStart(2, '0')}</strong><span>Mess members</span><small>{assignments.length} scheduled duties</small></div><div className="welcome-decoration">✦</div></section>
        <div className="toolbar dashboard-filters" aria-label="Filter dashboard by date">
          <label className="date-filter">Month<select className="select" value={dashboardMonth} onChange={event => { setDashboardMonth(event.target.value); setDashboardFromDate(''); setDashboardToDate(''); }}><option value="">All months</option>{monthOptions.map(month => <option key={month.value} value={month.value}>{month.label}</option>)}</select></label>
          <label className="date-filter">Year<select className="select" value={dashboardYear} onChange={event => { setDashboardYear(event.target.value); setDashboardFromDate(''); setDashboardToDate(''); }}><option value="">All years</option>{dashboardYears.map(year => <option key={year} value={year}>{year}</option>)}</select></label>
          <label className="date-filter">From<input type="date" value={dashboardFromDate} onChange={event => { setDashboardMonth(''); setDashboardYear(''); setDashboardFromDate(event.target.value); }}/></label>
          <label className="date-filter">To<input type="date" value={dashboardToDate} onChange={event => { setDashboardMonth(''); setDashboardYear(''); setDashboardToDate(event.target.value); }}/></label>
          <button className="button secondary" onClick={() => { const month = currentMonth(); setDashboardMonth(month.slice(5, 7)); setDashboardYear(month.slice(0, 4)); setDashboardFromDate(''); setDashboardToDate(''); }}>Current month</button>
        </div>
        <div className="stats dashboard-stat-grid"><Stat label="All-time mess deposits" value={money(overallTotals?.deposits ?? 0)} note="Total money deposited" icon="＋"/><Stat label="All-time recorded expenses" value={money(overallTotals?.expenses ?? 0)} note="Mess expenses entered" icon="↗"/><Stat label="Member credit available" value={money(overallTotals?.available ?? 0)} note="Credit remaining across all dates" icon="＄"/><Stat label="Outstanding due" value={money(overallTotals?.outstanding ?? 0)} note="Outstanding member dues across all dates" icon="◷"/><Stat label="Available mess balance" value={signed(overallTotals?.bankAvailable ?? 0)} note="Overall member credit minus outstanding dues" icon="▣"/></div>
        <div className="dashboard-grid dashboard-content-grid"><div><Panel title="Recent activity" action={<button className="text-button" onClick={() => setPage('ledger')}>View ledger <span>→</span></button>}><TransactionTable transactions={latest} compact/></Panel><Panel title="Mess member accounts" action={<button className="text-button" onClick={() => setPage('employees')}>All accounts <span>→</span></button>}>{data.employees.length ? <div className="employee-cards">{data.employees.slice(0, 6).map((name, i) => <div className="employee-card" key={name}><span className="employee-avatar">{name.trim().slice(0, 1).toUpperCase()}</span><div><strong>{name}</strong><small>{viewTotals.balances[i] < 0 ? 'Credit available' : viewTotals.balances[i] > 0 ? 'Amount due' : 'Settled'}</small></div><b className="positive">{money(Math.abs(viewTotals.balances[i]))}</b></div>)}</div> : <div className="empty-state">No member accounts yet.</div>}</Panel></div><div><Panel title="Account overview" meta="All-time totals"><div className="summary-grid"><SummaryTile label="Member credit available" value={money(overallTotals?.available ?? 0)}/><SummaryTile label="Total member credits" value={money(overallTotals?.totalPay ?? 0)}/><SummaryTile label="Total recorded expenses" value={money(overallTotals?.expenses ?? 0)}/><SummaryTile label="Outstanding balance" value={money(overallTotals?.outstanding ?? 0)}/><SummaryTile label="Available mess balance" value={signed(overallTotals?.bankAvailable ?? 0)}/></div></Panel><Panel title="Duty progress" action={<button className="text-button" onClick={() => setPage('duties')}>Open duty list <span>→</span></button>}><div className="progress-heading"><strong>{completed} of {assignments.length} completed</strong><span>{dutyProgress}%</span></div><div className="progress-track"><div style={{ width: `${dutyProgress}%` }}/></div><div className="next-duty"><span className="next-dot"/>Next pending duty <strong>{assignments.find(duty => duty.status.includes('Pending'))?.name ?? 'No duties added yet'}</strong></div></Panel><div className="note-panel"><span>✦</span><p>Start with your member accounts, then add transactions and duty assignments.</p></div></div></div>
      </>}
      {page === 'employees' && <>
        <div className="stats">
          <Stat label="Member accounts" value={String(data.employees.length)} note="All recorded mess members" icon="♙"/>
          <Stat label="Active members" value={String(data.employees.filter(name => !data.inactiveEmployees?.some(item => item.toLowerCase() === name.toLowerCase())).length)} note="Can use their member login" icon="✓"/>
          <Stat label="Pending signups" value={String(pendingProfiles.length)} note="Waiting for admin approval" icon="◷"/>
        </div>
        <Panel title="Member Accounts" meta={`${filteredEmployees.length} of ${data.employees.length} members`} action={<button className="button primary" onClick={() => { setEditingEmployee(null); setEmployeeNamePrefill(''); setEmployeeModal(true); }}>＋ Add member and login</button>}>
          <div className="toolbar"><input className="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search members…"/></div>
          {filteredEmployees.length ? <div className="table-scroll"><table><thead><tr><th>MEMBER</th><th>EMAIL / LOGIN</th><th>ACCOUNT BALANCE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>
            {filteredEmployees.map(({ name, index }) => {
              const profile = data.employeeProfiles.find(item => item.role === 'employee' && item.employeeName?.toLowerCase() === name.toLowerCase());
              const balance = totals.balances[index];
              const inactive = data.inactiveEmployees?.some(item => item.toLowerCase() === name.toLowerCase()) ?? false;
              return <tr key={name}><td><strong>{name}</strong></td><td>{profile ? <>{profile.email}<br/><small>@{profile.username}</small></> : <button className="mini-action" onClick={() => { setEditingEmployee(null); setEmployeeNamePrefill(name); setEmployeeModal(true); }}>Create login</button>}</td><td><div className="account-balance-cell"><span>{money(Math.abs(balance))}</span><Status value={balance < 0 ? 'Credit' : balance > 0 ? 'Due' : 'Settled'}/></div></td><td><Status value={inactive ? 'Inactive' : 'Active'}/></td><td><div className="row-actions"><button className="mini-action" onClick={() => { setEditingEmployee(index); setEmployeeModal(true); }}>Edit</button><button className="mini-action" onClick={() => void toggleEmployeeStatus(index)}>{inactive ? 'Activate' : 'Deactivate'}</button><button className="mini-action danger" onClick={() => void removeItem(`/api/employees/${index}`, 'member')}>Remove</button></div></td></tr>;
            })}
          </tbody></table></div> : <div className="empty-state">{query ? 'No members match your search.' : 'No member accounts yet. Add a member to get started.'}</div>}
        </Panel>
        {pendingProfiles.length > 0 && <Panel title="Signup requests" meta={`${pendingProfiles.length} awaiting approval`}><div className="table-scroll"><table><thead><tr><th>NAME</th><th>EMAIL</th><th>USERNAME</th><th>ACTION</th></tr></thead><tbody>{pendingProfiles.map(profile => <tr key={profile.username}><td>{profile.name}</td><td>{profile.email}</td><td>@{profile.username}</td><td><div className="row-actions"><button className="mini-action" onClick={() => void approveSignup(profile.username)}>Approve</button><button className="mini-action danger" onClick={() => void removeItem(`/api/employee-signups/${encodeURIComponent(profile.username)}`, 'signup request')}>Remove</button></div></td></tr>)}</tbody></table></div></Panel>}
      </>}
      {page === 'ledger' && <Panel title="December mess ledger" meta={`${filteredTx.length} of ${data.transactions.length} entries · page ${currentLedgerPage} of ${ledgerPageCount}`}><div className="ledger-intro"><div><span className="eyebrow">IMPORTED WORKBOOK · DECEMBER</span><p>Daily expenses, deposits, and member account entries.</p></div><span className="ledger-count">{data.transactions.length} entries loaded</span></div><div className="toolbar ledger-toolbar"><input className="search" value={query} onChange={event => { setQuery(event.target.value); setLedgerPage(1); }} placeholder="Search description or member…"/><select className="select" aria-label="Transaction type" value={transactionType} onChange={event => { setTransactionType(event.target.value); setLedgerPage(1); }}><option value="all">All entries</option><option value="deposit">Deposit / credit</option><option value="expense">Expense</option></select><label className="date-filter">Month<input aria-label="Filter by month" type="month" value={monthFilter} onChange={event => { setMonthFilter(event.target.value); setLedgerPage(1); }}/></label><label className="date-filter">From<input aria-label="From date" type="date" value={fromDate} onChange={event => { setFromDate(event.target.value); setLedgerPage(1); }}/></label><label className="date-filter">To<input aria-label="To date" type="date" value={toDate} onChange={event => { setToDate(event.target.value); setLedgerPage(1); }}/></label>{(monthFilter || fromDate || toDate) && <button className="button secondary" onClick={() => { setMonthFilter(''); setFromDate(''); setToDate(''); setLedgerPage(1); }}>Clear dates</button>}<div className="ledger-actions"><button className="button primary" onClick={() => { setEditingTransaction(null); setAllocationQuery(''); setAllocationTotal(0); setModal(true); }}>＋ Add transaction</button><button className="button secondary" onClick={exportCSV}>Export CSV ↓</button></div></div><TransactionTable transactions={visibleTransactions.map(item => item.tx)} allocations={data.employees} indices={visibleTransactions.map(item => item.index)} onEdit={index => { setEditingTransaction(index); setAllocationQuery(''); setAllocationTotal(data.transactions[index].alloc.reduce((sum, amount) => sum + (data.transactions[index].kind === 'deposit' ? Math.abs(Number(amount) || 0) : Number(amount) || 0), 0)); setModal(true); }} onDelete={index => void removeItem(`/api/transactions/${index}`, 'transaction')}/><div className="ledger-pagination"><span>Showing {filteredTx.length ? (currentLedgerPage - 1) * ledgerPageSize + 1 : 0}–{Math.min(currentLedgerPage * ledgerPageSize, filteredTx.length)} of {filteredTx.length} entries</span><div><button className="button secondary" disabled={currentLedgerPage <= 1} onClick={() => setLedgerPage(value => Math.max(1, value - 1))}>← Previous</button><strong>{currentLedgerPage} / {ledgerPageCount}</strong><button className="button secondary" disabled={currentLedgerPage >= ledgerPageCount} onClick={() => setLedgerPage(value => Math.min(ledgerPageCount, value + 1))}>Next →</button></div></div><p className="helper">Member entries are shown as credits or charges. Deposits increase available credit; charges increase the amount due.</p></Panel>}
      {page === 'duties' && <><PageDateFilters month={pageMonth} year={pageYear} fromDate={pageFromDate} toDate={pageToDate} years={pageYears} onMonth={setPageMonth} onYear={setPageYear} onFrom={setPageFromDate} onTo={setPageToDate} onClear={() => { setPageMonth(''); setPageYear(''); setPageFromDate(''); setPageToDate(''); }}/><Panel title="Mess duty calendar" meta={`${pageDuties.length} schedule entries`} action={<button className="button primary" onClick={() => { setEditingDuty(null); setDutyModal(true); }}>＋ Add schedule item</button>}><div className="duty-overview"><div><span>Roster entries</span><strong>{pageDuties.filter(({ duty }) => !duty.type || duty.type === 'duty').length}</strong></div><div><span>Completed</span><strong className="positive">{pageDuties.filter(({ duty }) => (!duty.type || duty.type === 'duty') && duty.status.includes('Completed')).length}</strong></div><div><span>Still pending</span><strong>{pageDuties.filter(({ duty }) => (!duty.type || duty.type === 'duty') && !duty.status.includes('Completed')).length}</strong></div><div className="duty-source"><span>Imported from workbook</span><b>Mess Duty sheet</b></div></div><div className="helper helper-top">Complete the full roster to create the next cycle. Friday, Saturday, and Sunday are skipped by default. Add Holiday or Public holiday dates here; generated duties skip those dates too.</div><div className="table-scroll"><table><thead><tr><th>DATE</th><th>TIME</th><th>DAY</th><th>CYCLE</th><th>MEMBER / EVENT</th><th>TYPE</th><th>NOTES</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{pageDuties.map(({ duty, index }) => { const eventType = duty.type ?? 'duty'; const isDuty = eventType === 'duty'; const isCurrentCycle = isDuty && dutyCycleNumber(duty) === activeDutyCycle; return <tr key={`${duty.date ?? duty.day}-${index}`} className={isCurrentCycle ? 'current-duty-row' : isDuty ? 'past-duty-row' : 'calendar-event-row'}><td>{duty.date ? escDate(duty.date) : '—'}</td><td>{duty.time || '—'}</td><td>{duty.day}</td><td>{isDuty ? dutyCycleNumber(duty) : '—'}</td><td><b>{duty.name}</b>{duty.coveredFor && <small> covering {duty.coveredFor}</small>}</td><td><Status value={({ duty: 'Duty', holiday: 'Holiday', 'public-holiday': 'Public holiday', leave: 'Leave', other: 'Other' } as Record<string, string>)[eventType] ?? 'Duty'}/></td><td>{duty.note || '—'}</td><td><Status value={duty.status.includes('Completed') ? 'Completed' : duty.status.toLowerCase().includes('approval') ? 'Awaiting approval' : isDuty ? 'Pending' : duty.status}/></td><td className="row-actions">{isCurrentCycle && duty.status.toLowerCase().includes('approval') ? <><button className="button success" onClick={() => void reviewDuty(index, 'approve')}>Approve</button><button className="mini-action danger" onClick={() => void reviewDuty(index, 'reject')}>Return</button></> : isCurrentCycle && <button className={`button ${duty.status.includes('Completed') ? 'secondary' : 'success'}`} onClick={() => void toggleDuty(index)}>Mark {duty.status.includes('Completed') ? 'pending' : 'completed'}</button>}{isCurrentCycle && !duty.status.includes('Completed') && !duty.status.toLowerCase().includes('approval') && <select className="select duty-cover-select" aria-label={`Assign cover for ${duty.name}`} value="" onChange={event => { const coverName = event.target.value; if (coverName) void reviewDuty(index, 'cover', coverName); }}><option value="">Assign cover…</option>{dutyCoverMembers.filter(name => name.toLowerCase() !== duty.name.toLowerCase()).map(name => <option key={name} value={name}>{name}</option>)}</select>}{index >= 0 && <><button className="mini-action" onClick={() => { setEditingDuty(index); setDutyModal(true); }}>Edit</button><button className="mini-action danger" onClick={() => void removeItem(`/api/duties/${index}`, 'schedule item')}>Remove</button></>}</td></tr>; })}{pageDuties.length === 0 && <tr><td colSpan={9} className="empty-state">No schedule items match this date range.</td></tr>}</tbody></table></div></Panel></>}
      {page === 'payments' && <>
        <div className="stats payment-summary-stats">
          <Stat label="Receipts submitted" value={String(data.paymentReceipts?.length ?? 0)} note="All member submissions" icon="▤"/>
          <Stat label="Awaiting review" value={String(data.paymentReceipts?.filter(receipt => receipt.status === 'pending').length ?? 0)} note="Need admin action" icon="◷"/>
          <Stat label="Verified" value={String(data.paymentReceipts?.filter(receipt => receipt.status === 'verified').length ?? 0)} note="Credited to member accounts" icon="✓"/>
        </div>
        <Panel title="Member payment receipts" meta={(data.paymentReceipts?.filter(receipt => receipt.status === 'pending').length ?? 0) + ' awaiting review'}>
          {(data.paymentReceipts?.length ?? 0) ? <div className="table-scroll"><table className="payment-receipts-table">
            <thead><tr><th>MEMBER / SUBMITTED</th><th>AMOUNT / PAID</th><th>MEMBER REMARKS</th><th>ADMIN REMARKS</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
            <tbody>{[...(data.paymentReceipts ?? [])].slice().reverse().map(receipt => <tr key={receipt.id}>
              <td><div className="payment-receipt-member"><strong>{receipt.employeeName}</strong><small>Submitted {new Date(receipt.submittedAt).toLocaleString()}</small></div></td>
              <td><strong>{money(receipt.amount)}</strong><small>Paid {escDate(receipt.paymentDate)}</small></td>
              <td>{receipt.remarks ? <p className="payment-receipt-note">{receipt.remarks}</p> : <span className="muted-text">—</span>}</td>
              <td>{receipt.status === 'pending' ? <label className="admin-remarks-field"><span>Review note (optional)</span><textarea value={receiptReviewNotes[receipt.id] ?? receipt.adminRemarks ?? ''} maxLength={500} rows={2} placeholder="Add a note for the member" onChange={event => setReceiptReviewNotes(notes => ({ ...notes, [receipt.id]: event.target.value }))}/></label> : receipt.adminRemarks ? <p className="payment-receipt-note">{receipt.adminRemarks}</p> : <span className="muted-text">—</span>}</td>
              <td><Status value={receipt.status}/></td>
              <td><div className="receipt-row-actions"><button className="button secondary" onClick={() => setReceiptToView(receipt)}>View image</button>{receipt.status === 'pending' && <><button className="button success" onClick={() => void reviewPaymentReceipt(receipt.id, 'verify')}>Verify</button><button className="button secondary" onClick={() => void reviewPaymentReceipt(receipt.id, 'reject')}>Reject</button></>}</div></td>
            </tr>)}</tbody>
          </table></div> : <div className="empty-state">No member payment receipts have been submitted.</div>}
        </Panel>
        <Panel title="Payment details" meta="Shared with members">
          <form className="payment-form" key={JSON.stringify(data.paymentDetails ?? {})} action={savePaymentDetails}>
            <div className="form-grid payment-details-grid">
              <label>Bank name<input name="bankName" defaultValue={data.paymentDetails?.bankName ?? ''} maxLength={100} placeholder="e.g. Meezan Bank"/></label>
              <label>Account title<input name="accountTitle" defaultValue={data.paymentDetails?.accountTitle ?? ''} maxLength={120} placeholder="Name on the account"/></label>
              <label>Account number<input name="accountNumber" defaultValue={data.paymentDetails?.accountNumber ?? ''} maxLength={80}/></label>
              <label>IBAN<input name="iban" defaultValue={data.paymentDetails?.iban ?? ''} maxLength={80} placeholder="PK…"/></label>
              <label className="wide-field">Payment instructions<input name="instructions" defaultValue={data.paymentDetails?.instructions ?? ''} maxLength={300} placeholder="Details members should include with payment"/></label>
              <label className="wide-field">Payment QR code<input name="qrCode" type="file" accept="image/png,image/jpeg,image/webp"/><small className="helper">PNG, JPG, or WebP image up to 500 KB.</small></label>
            </div>
            {data.paymentDetails?.qrCode && <div className="payment-qr-current"><img src={data.paymentDetails.qrCode} alt="Current payment QR code"/><label><input type="checkbox" name="clearQr"/> Remove current QR code</label></div>}
            <div className="profile-actions"><p>Members see these details on their Payments page.</p><button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save payment details'}</button></div>
          </form>
        </Panel>
      </>}
      {page === 'reports' && <><PageDateFilters month={pageMonth} year={pageYear} fromDate={pageFromDate} toDate={pageToDate} years={pageYears} onMonth={setPageMonth} onYear={setPageYear} onFrom={setPageFromDate} onTo={setPageToDate} onClear={() => { setPageMonth(''); setPageYear(''); setPageFromDate(''); setPageToDate(''); }}/><div className="stats"><Stat label="Overall mess deposits" value={money(reportTotals.deposits)} note="Deposits recorded in the mess ledger"/><Stat label="Total member credits" value={money(reportTotals.totalPay)} note="Payments recorded for members"/><Stat label="Total expenses" value={money(reportTotals.expenses)} note="Recorded expense column"/><Stat label="Outstanding balance" value={money(reportTotals.outstanding)} note="Amount due from members"/></div><Panel title="Member-wise financial breakdown" action={<button className="button secondary" onClick={exportCSV}>Export ledger CSV ↓</button>}><div className="table-scroll"><table><thead><tr><th>MEMBER</th><th>NET BALANCE</th><th>DEPOSIT / PAY BILL</th><th>POSITION</th></tr></thead><tbody>{data.employees.map((name, i) => <tr key={name}><td>{name}</td><td>{money(Math.abs(reportBalances[i]))}</td><td>{money(Math.abs(reportPays[i]))}</td><td>{reportBalances[i] < 0 ? 'Credit balance' : reportBalances[i] > 0 ? 'Amount due' : 'Settled'}</td></tr>)}</tbody></table></div></Panel><Panel title="Calculation method"><div className="calculation-list"><p><b>Member net balance</b><span>Member charges minus deposits. Credit and amount due are shown as positive amounts with a clear position label.</span></p><p><b>Outstanding balance</b><span>Total net amount due from members after member credits are applied.</span></p><p><b>Available account balance</b><span>Total net credit remaining across member accounts.</span></p><p><b>Total member credits</b><span>Deposits and payments credited to member accounts.</span></p></div></Panel></>}
      {page === 'settings' && <><Panel title="Admin profile" meta="Single workspace administrator"><form className="profile-form" key={`${authUser.username}-${authUser.email}`} action={saveAdminProfile}><div className="form-grid"><label>Full name<input name="name" defaultValue={authUser.name} required maxLength={80}/></label><label>Email address<input name="email" type="email" defaultValue={authUser.email} required maxLength={160}/></label><label>Username<input value={authUser.username} disabled readOnly/></label><label>Current password<input name="currentPassword" type="password" required autoComplete="current-password" placeholder="Confirm your current password"/></label><label>New password <span className="optional-label">(optional)</span><input name="newPassword" type="password" minLength={8} autoComplete="new-password" placeholder="Leave blank to keep current password"/></label></div><div className="profile-actions"><p>Confirm your current password to change your name, email, or password.</p><button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></div></form></Panel><Panel title="Public holidays" meta="Calendar and roster settings"><div className="form-grid"><label>Country<select value={data.holidayCountry ?? 'IE'} disabled={saving} onChange={event => void saveHolidayCountry(event.target.value)}><option value="IE">Ireland</option><option value="US">United States</option><option value="PK">Pakistan</option></select></label><p className="muted-text">Public holidays for the selected country appear on the calendar and are skipped when the next roster is created. Add extra holidays or office closures from Mess Duty → Add schedule item → Holiday. Pakistan Eid and other moon-sighting dates need to be added after official confirmation.</p></div></Panel>{!Array.isArray(authUser.permissions) && <Panel title="Admin accounts" meta="Create admins and choose their workspace access" action={<button className="button primary" onClick={() => { setEditingManagedAdmin(null); setAdminUserModal(true); }}>＋ Add admin</button>}><div className="table-scroll"><table><thead><tr><th>ADMIN</th><th>EMAIL</th><th>PERMISSIONS</th><th>ACTION</th></tr></thead><tbody>{managedAdmins.map(admin => <tr key={admin.username}><td><strong>{admin.name}</strong><small>{admin.username}</small></td><td>{admin.email}</td><td>{adminPermissionOptions.filter(option => admin.permissions?.includes(option.key)).map(option => option.label).join(', ') || 'No access'}</td><td className="row-actions"><button className="mini-action" onClick={() => { setEditingManagedAdmin(admin); setAdminUserModal(true); }}>Edit access</button><button className="mini-action danger" onClick={() => void removeManagedAdminUser(admin.username)}>Remove</button></td></tr>)}{!managedAdmins.length && <tr><td colSpan={4} className="empty-state">No additional admins yet.</td></tr>}</tbody></table></div><p className="helper">The workspace owner keeps full access. Delegated admins can only open and change the sections selected for them.</p></Panel>}<Panel title="Workspace data" meta="Node.js · Neon Postgres"><div className="settings-copy"><span className="settings-mark">✦</span><div><h3>Office mess records</h3><p>Member accounts, ledger transactions, and duty schedules are saved in the connected workspace data store.</p><p className="muted-text">Only the admin can access full financial and member records.</p></div></div></Panel><Panel title="Initial spreadsheet migration" meta="December ledger and duty roster"><div className="migration-row"><div><strong>Import the bundled December sheet</strong><p>Merges missing workbook rows into the workspace. Existing records stay in place; duplicates are skipped.</p></div><button className="button primary" disabled={saving} onClick={() => void runSeedMigration()}>{saving ? 'Importing…' : 'Run seed import'}</button></div></Panel></>}
    {pollModal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) { setPollModal(false); setEditingPoll(null); } }}><form className="modal" key={editingPoll?.id ?? 'new-poll'} action={savePoll}><div className="modal-heading"><div><span className="eyebrow">POLL SETTINGS</span><h2>{editingPoll ? 'Edit poll' : 'Create poll'}</h2></div><button type="button" className="close-button" onClick={() => { setPollModal(false); setEditingPoll(null); }}>×</button></div><label className="poll-form-question">Question<input name="question" required maxLength={240} defaultValue={editingPoll?.question ?? ''} placeholder="What should we decide?"/></label><div className="poll-form-options">{Array.from({ length: 6 }, (_, index) => <label key={index}>Option {index + 1}<input name={`option-${index}`} required={index < 2} maxLength={120} defaultValue={editingPoll?.options[index] ?? ''} placeholder={`Choice ${index + 1}`} readOnly={Boolean(editingPoll?.voters.length)}/></label>)}</div><div className="form-grid poll-dates"><label>Starts<input name="startsAt" type="datetime-local" required defaultValue={editingPoll ? localDateTime(editingPoll.startsAt) : ''}/></label><label>Ends<input name="endsAt" type="datetime-local" required defaultValue={editingPoll ? localDateTime(editingPoll.endsAt) : ''}/></label></div><label className="poll-multiple"><input name="multiple" type="checkbox" defaultChecked={editingPoll?.multiple ?? false} disabled={Boolean(editingPoll?.voters.length)}/> Allow members to select multiple options</label><div className="helper">{editingPoll?.voters.length ? 'Members have voted. You can edit the question and schedule; existing choices and selection mode stay locked.' : 'Schedule the poll start and end date and time.'}</div><div className="modal-actions"><button type="button" className="button secondary" onClick={() => { setPollModal(false); setEditingPoll(null); }}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save poll'}</button></div></form></div>}
    {voterPoll && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setVoterPoll(null); }}><section className="modal"><div className="modal-heading"><div><span className="eyebrow">POLL VOTES</span><h2>{voterPoll.question}</h2></div><button className="close-button" onClick={() => setVoterPoll(null)}>×</button></div>{voterPoll.voters.length ? <div className="voter-list">{voterPoll.voters.map(voter => <article key={voter.name}><span className="employee-avatar">{voter.name.slice(0, 1).toUpperCase()}</span><div><strong>{voter.name}</strong><small>{voter.email || 'Member'}</small></div><b>{Array.isArray(voter.choices) ? voter.choices.join(', ') : String(voter.choices ?? '—')}</b></article>)}</div> : <div className="empty-state">No members have voted yet.</div>}<div className="modal-actions"><button className="button secondary" onClick={() => setVoterPoll(null)}>Close</button></div></section></div>}
    {receiptToView && <div className="modal-backdrop receipt-image-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setReceiptToView(null); }}><section className="modal receipt-image-modal" role="dialog" aria-modal="true" aria-label={`Payment receipt from ${receiptToView.employeeName}`}><div className="modal-heading"><div><span className="eyebrow">PAYMENT RECEIPT</span><h2>{receiptToView.employeeName}</h2><span className="panel-meta">{money(receiptToView.amount)} · paid {escDate(receiptToView.paymentDate)}</span></div><button className="close-button" onClick={() => setReceiptToView(null)} aria-label="Close receipt image">×</button></div><img src={receiptToView.image} alt={`Full payment receipt from ${receiptToView.employeeName}`}/><div className="modal-actions"><button className="button secondary" onClick={() => setReceiptToView(null)}>Close</button></div></section></div>}
    </main>
    {modal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setModal(false); }}><form className={`modal ${saving ? 'is-saving' : ''}`} key={editingTransaction ?? 'new'} action={addTransaction} onInput={event => { const formData = new FormData(event.currentTarget); setAllocationTotal(data.employees.reduce((sum, _, index) => sum + (Number(formData.get(`alloc-${index}`)) || 0), 0)); }}><div className="modal-heading"><div><span className="eyebrow">NEW RECORD</span><h2>{transactionToEdit ? 'Edit transaction' : 'Add mess transaction'}</h2></div><button type="button" className="close-button" disabled={saving} onClick={() => setModal(false)}>×</button></div><div className="form-grid"><label>Date<input name="date" type="date" defaultValue={transactionToEdit?.date ?? ''} required/></label><label className="wide-field">Description<input name="description" defaultValue={transactionToEdit?.description ?? ''} placeholder="e.g. Lunch, Deposit, Chai" required/></label><label>Transaction type<select name="kind" defaultValue={transactionToEdit?.kind ?? (transactionToEdit?.description.toLowerCase().includes('deposit') ? 'deposit' : 'expense')}><option value="expense">Expense</option><option value="deposit">Deposit</option><option value="adjustment">Adjustment</option></select></label><label>Mess debit / credit<input name="mess" type="number" step="0.01" defaultValue={transactionToEdit?.mess ?? 0}/></label><label>Expense amount<input name="expense" type="number" step="0.01" defaultValue={transactionToEdit?.expense ?? 0}/></label></div><div className="allocation-title"><strong>Member account entries</strong><span>Enter amounts as positive numbers. Deposits add credit; charges add amount due.</span></div><div className="allocation-tools"><input className="search" type="search" aria-label="Search member allocations" value={allocationQuery} onChange={event => setAllocationQuery(event.target.value)} placeholder="Find a member…"/><span>{data.employees.filter(name => name.toLowerCase().includes(allocationQuery.trim().toLowerCase())).length} of {data.employees.length} members</span></div><div className="allocation-grid">{data.employees.map((name, index) => { const matches = name.toLowerCase().includes(allocationQuery.trim().toLowerCase()); const value = transactionToEdit?.kind === 'deposit' ? Math.abs(transactionToEdit.alloc[index] ?? 0) : transactionToEdit?.alloc[index] ?? 0; return <label key={name} hidden={!matches}>{name}<input name={`alloc-${index}`} type="number" step="0.01" defaultValue={value}/></label>; })}{data.employees.every(name => !name.toLowerCase().includes(allocationQuery.trim().toLowerCase())) && <span className="empty-state">No members match this search.</span>}</div><div className="allocation-total"><span>Total member entries</span><strong>{money(allocationTotal)}</strong></div><div className="modal-actions"><button type="button" className="button secondary" disabled={saving} onClick={() => { setModal(false); setEditingTransaction(null); }}>Cancel</button><button className="button primary save-button" disabled={saving}>{saving && <span className="spinner" aria-hidden="true"/>}{saving ? 'Saving transaction…' : transactionToEdit ? 'Save changes' : 'Save transaction'}</button></div>{saving && <p className="saving-note">Saving your entry securely. Please keep this window open.</p>}</form></div>}
    {adminUserModal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) { setAdminUserModal(false); setEditingManagedAdmin(null); } }}><form className="modal admin-user-modal" key={editingManagedAdmin?.username ?? 'new-admin'} action={saveManagedAdmin}><div className="modal-heading"><div><span className="eyebrow">WORKSPACE ADMIN</span><h2>{editingManagedAdmin ? 'Edit admin access' : 'Add admin account'}</h2></div><button type="button" className="close-button" onClick={() => { setAdminUserModal(false); setEditingManagedAdmin(null); }}>×</button></div><div className="form-grid admin-user-fields"><label>Full name<input name="name" defaultValue={editingManagedAdmin?.name ?? ''} required maxLength={80}/></label><label>Email address<input name="email" type="email" defaultValue={editingManagedAdmin?.email ?? ''} required maxLength={160}/></label>{!editingManagedAdmin && <><label>Username<input name="username" minLength={3} maxLength={32} pattern="[A-Za-z0-9_.-]{3,32}" required/></label><label>Temporary password<input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required/></label></>}{editingManagedAdmin && <label>Reset password <span className="optional-label">(optional)</span><input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" placeholder="Leave blank to keep current password"/></label>}</div><fieldset className="admin-permission-fieldset"><legend>Permissions</legend><div className="admin-permission-grid">{adminPermissionOptions.map(option => <label className="admin-permission-card" key={option.key}><input type="checkbox" name="permission" value={option.key} defaultChecked={editingManagedAdmin?.permissions?.includes(option.key)}/><span>{option.label}</span></label>)}</div></fieldset><p className="helper">Permissions control which sections this admin can open and change.</p><div className="modal-actions"><button type="button" className="button secondary" onClick={() => { setAdminUserModal(false); setEditingManagedAdmin(null); }}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : editingManagedAdmin ? 'Save access' : 'Create admin'}</button></div></form></div>}
    {employeeModal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setEmployeeModal(false); }}><form className="modal" style={{ width: 'min(540px, 100%)' }} key={editingEmployee ?? (employeeNamePrefill || 'new')} action={saveEmployee}><div className="modal-heading"><div><span className="eyebrow">MEMBER ACCOUNT</span><h2>{editingEmployee === null ? employeeNamePrefill ? 'Create member login' : 'Add member and login' : 'Edit member'}</h2></div><button type="button" className="close-button" onClick={() => { setEmployeeModal(false); setEditingEmployee(null); }}>×</button></div><div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}><label>Full name<input name="name" defaultValue={employeeToEdit ?? employeeNamePrefill} placeholder="Member full name" autoFocus required maxLength={80}/></label>{editingEmployee === null && <label>Email address<input name="email" type="email" placeholder="member@company.com" required maxLength={160}/></label>}{employeeProfileToEdit && <><label>Email address<input name="email" type="email" defaultValue={employeeProfileToEdit.email} required/></label><label>Login username<input name="username" defaultValue={employeeProfileToEdit.username} minLength={3} maxLength={32} pattern="[A-Za-z0-9_.-]{3,32}" required/></label><label>Reset password<input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" placeholder="Leave blank to keep current password"/></label></>}{editingEmployee === null && <><label>Login username<input name="username" minLength={3} maxLength={32} placeholder="3–32 characters" required/></label><label>Temporary password<input name="password" type="password" minLength={8} placeholder="At least 8 characters" required/></label></>}</div>{editingEmployee === null && <p className="helper">This creates an approved login for the member. Share the username and temporary password with them securely.</p>}{employeeProfileToEdit && <p className="helper">Set a new password to reset this member’s login. Leave it blank to keep the current password.</p>}<div className="modal-actions"><button type="button" className="button secondary" onClick={() => setEmployeeModal(false)}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : editingEmployee === null ? employeeNamePrefill ? 'Create login' : 'Create member' : 'Save changes'}</button></div></form></div>}
    {dutyModal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setDutyModal(false); }}><form className="modal" key={editingDuty ?? 'new'} action={addDuty}><div className="modal-heading"><div><span className="eyebrow">DUTY CALENDAR</span><h2>{dutyToEdit ? 'Edit schedule item' : 'Add schedule item'}</h2></div><button type="button" className="close-button" onClick={() => setDutyModal(false)}>×</button></div><div className="form-grid"><label>Date<input name="date" type="date" defaultValue={dutyToEdit?.date ?? ''} required/></label><label>Duty time<input name="time" type="time" defaultValue={dutyToEdit?.time ?? ''}/></label><label>Member<select name="name" defaultValue={dutyToEdit && data.employees.includes(dutyToEdit.name) ? dutyToEdit.name : ''}><option value="">Office / no member</option>{data.employees.map(name => <option key={name} value={name}>{name}</option>)}</select></label><label>Schedule type<select name="type" defaultValue={dutyToEdit?.type ?? 'duty'}><option value="duty">Mess duty</option><option value="holiday">Holiday</option><option value="public-holiday">Public holiday</option><option value="leave">Leave</option><option value="other">Other event</option></select></label><label className="wide-field">Notes<input name="note" defaultValue={dutyToEdit?.note ?? ''} placeholder="Optional details, e.g. public holiday name" maxLength={240}/></label></div><div className="helper">Duty items need a member selected from Member Accounts. Holiday and other entries can be for the whole office.</div><div className="modal-actions"><button type="button" className="button secondary" onClick={() => { setDutyModal(false); setEditingDuty(null); }}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : dutyToEdit ? 'Save changes' : 'Add to calendar'}</button></div></form></div>}
  </div>;
}

function AuthScreen({ mode, setMode, setupRequired, saving, error, onSubmit }: { mode: AuthMode; setMode: (mode: AuthMode) => void; setupRequired: boolean; saving: boolean; error: string; onSubmit: (form: FormData) => Promise<void> }) {
  const isSetup = mode === 'admin-setup';
  const isLogin = mode === 'admin-login' || mode === 'employee-login';
  const isAdmin = mode === 'admin-login' || isSetup;
  return <main className="auth-page"><div className="auth-art"><div className="auth-brand"><span className="brand-mark">✦</span> MessMate</div><div className="auth-message"><span>OFFICE MESS, MADE SIMPLE</span><h1>Good records make a lighter day.</h1><p>Keep meal expenses, member accounts, and duty schedules together in one tidy workspace.</p><div className="auth-art-card"><div className="auth-card-icon">↗</div><div><b>Everything in its place</b><small>Admin tools · Member accounts · Duty calendar</small></div></div></div><div className="auth-footer">A calmer way to run the office mess.</div></div><section className="auth-form-side"><div className="auth-card"><div className="auth-mobile-brand"><span className="brand-mark">✦</span> MessMate</div>{mode === 'choose' ? <><span className="eyebrow">SECURE WORKSPACE</span><h2>Choose how to continue</h2><p>Sign in as an admin or member.</p>{error && <div className="auth-error auth-notice">{error}</div>}{setupRequired && <button className="role-card role-admin" onClick={() => setMode('admin-setup')}><span className="role-icon">✦</span><span><b>Set up admin account</b><small>First time here? Create the workspace admin.</small></span><strong>→</strong></button>}<button className="role-card role-admin" onClick={() => setMode('admin-login')}><span className="role-icon">⌘</span><span><b>Admin login</b><small>Manage accounts, transactions and duties.</small></span><strong>→</strong></button><button className="role-card" onClick={() => setMode('employee-login')}><span className="role-icon employee-role-icon">♙</span><span><b>Member login</b><small>View your own account and duty schedule.</small></span><strong>→</strong></button></> : <form action={onSubmit}><span className="eyebrow">{isAdmin ? 'ADMIN WORKSPACE' : 'MEMBER PORTAL'}</span><h2>{isSetup ? 'Set up admin account' : isAdmin ? 'Admin login' : 'Member login'}</h2><p>{isSetup ? 'Create the one admin account for this mess workspace.' : isAdmin ? 'Sign in to manage the full workspace.' : 'Sign in to see only your own details.'}</p>{error && <div className="auth-error">{error}</div>}{isSetup && <><label>Full name<input name="name" autoComplete="name" maxLength={80} required placeholder="Your full name"/></label><label>Email address<input name="email" type="email" autoComplete="email" maxLength={160} required placeholder="name@company.com"/></label></>}{isSetup ? <label>Username<input name="username" autoComplete="username" minLength={3} maxLength={32} required placeholder="3–32 characters"/></label> : <label>Email or username<input name="identifier" autoComplete="username" required placeholder="Email address or username"/></label>}<label>Password<input name="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} minLength={8} required placeholder="At least 8 characters"/></label><button className="button primary auth-submit" disabled={saving}>{saving ? 'Please wait…' : isSetup ? 'Create admin account' : 'Sign in'}</button>{!setupRequired && <div className="auth-switch"><button type="button" onClick={() => setMode('choose')}>← Back to role selection</button></div>}</form>}<small className="auth-hint">Member accounts are created by the admin. Contact the admin for your login details.</small></div></section></main>;
}
function MemberDutyCalendar({ duties, holidays, transactions, paymentReceipts, polls }: { duties: MemberDuty[]; holidays: EmployeeView['holidays']; transactions: EmployeeView['transactions']; paymentReceipts: EmployeeView['paymentReceipts']; polls: EmployeePoll[] }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; });
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const eventsByDate = new Map<string, { title: string; detail: string; kind: 'duty' | 'holiday' | 'transaction' | 'receipt' | 'poll'; tone: 'pending' | 'completed' | 'neutral' | 'rejected' }[]>();
  const addEvent = (date: string, event: { title: string; detail: string; kind: 'duty' | 'holiday' | 'transaction' | 'receipt' | 'poll'; tone: 'pending' | 'completed' | 'neutral' | 'rejected' }) => eventsByDate.set(date, [...(eventsByDate.get(date) ?? []), event]);
  for (const duty of duties) if (duty.date) addEvent(duty.date, { title: duty.time ? `Duty · ${duty.time}` : 'Duty', detail: [duty.status.includes('Completed') ? 'Completed' : duty.status.toLowerCase().includes('approval') ? 'Awaiting approval' : 'Pending', duty.name, duty.note].filter(Boolean).join(' · '), kind: 'duty', tone: duty.status.includes('Completed') ? 'completed' : 'pending' });
  for (const holiday of holidays) addEvent(holiday.date, { title: 'Public holiday', detail: holiday.name, kind: 'holiday', tone: 'neutral' });
  for (const transaction of transactions) addEvent(transaction.date, { title: transaction.description || (transaction.amount < 0 ? 'Credit' : 'Charge'), detail: `${money(Math.abs(transaction.amount))} · ${transaction.amount < 0 ? 'Credit' : 'Charge'}`, kind: 'transaction', tone: transaction.amount < 0 ? 'completed' : 'neutral' });
  for (const receipt of paymentReceipts) addEvent(receipt.paymentDate, { title: 'Payment receipt', detail: `${money(receipt.amount)} · ${receipt.status}`, kind: 'receipt', tone: receipt.status === 'verified' ? 'completed' : receipt.status === 'rejected' ? 'rejected' : 'pending' });
  for (const poll of polls) {
    const pollWindow = `Starts ${new Date(poll.startsAt).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })} · Ends ${new Date(poll.endsAt).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}`;
    addEvent(poll.startsAt.slice(0, 10), { title: 'Poll', detail: `${poll.question} · ${pollWindow}`, kind: 'poll', tone: 'neutral' });
  }
  const selectedEvents = eventsByDate.get(selectedDate) ?? [];
  const selectedDateLabel = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const changeMonth = (nextMonth: Date) => {
    setMonth(nextMonth);
    if (!selectedDate.startsWith(`${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}`)) setSelectedDate(`${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`);
  };
  return <section className="panel member-calendar-panel">
    <div className="panel-heading member-calendar-heading"><div><h2>Mess calendar</h2><span className="panel-meta">Transactions, duties, payment receipts, and polls</span></div><div className="member-calendar-controls"><button className="button secondary" aria-label="Previous month" onClick={() => changeMonth(new Date(year, monthIndex - 1, 1))}>‹</button><strong>{month.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</strong><button className="button secondary" aria-label="Next month" onClick={() => changeMonth(new Date(year, monthIndex + 1, 1))}>›</button><button className="button secondary member-calendar-today" onClick={() => { changeMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDate(todayKey); }}>Today</button></div></div>
    <div className="member-calendar-layout"><div className="member-calendar-grid" role="grid" aria-label={`${month.toLocaleDateString('en', { month: 'long', year: 'numeric' })} activity calendar`}>
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <div className="member-calendar-weekday" role="columnheader" key={day}>{day}</div>)}
      {Array.from({ length: totalCells }, (_, index) => {
        const day = index - firstWeekday + 1;
        if (day < 1 || day > daysInMonth) return <div className="member-calendar-day outside" aria-hidden="true" key={`empty-${index}`}/>;
        const date = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayEvents = eventsByDate.get(date) ?? [];
        return <button type="button" className={`member-calendar-day ${date === todayKey ? 'today' : ''} ${date === selectedDate ? 'selected' : ''} ${dayEvents.length ? 'has-duty' : ''}`} aria-label={`${date}${dayEvents.length ? `, ${dayEvents.length} events` : ''}`} aria-pressed={date === selectedDate} onClick={() => setSelectedDate(date)} key={date}>
          <span className="member-calendar-date">{day}</span>
          {dayEvents.slice(0, 2).map((event, eventIndex) => <span className={`member-calendar-event ${event.tone} ${event.kind}`} key={`${date}-${event.kind}-${eventIndex}`} title={`${event.title}: ${event.detail}`}><strong>{event.title}</strong></span>)}
          {dayEvents.length > 2 && <span className="member-calendar-more">+{dayEvents.length - 2} more</span>}
        </button>;
      })}
    </div><aside className="member-calendar-details"><div className="member-calendar-details-heading"><span className="eyebrow">DAY DETAILS</span><strong>{selectedDateLabel}</strong><small>{selectedEvents.length} event{selectedEvents.length === 1 ? '' : 's'}</small></div>{selectedEvents.length ? <div className="member-calendar-event-list">{selectedEvents.map((event, index) => <article className={`member-calendar-detail ${event.tone} ${event.kind}`} key={`${selectedDate}-${event.kind}-${index}`}><span className="member-calendar-detail-mark"/><div><strong>{event.title}</strong><p>{event.detail}</p></div></article>)}</div> : <div className="member-calendar-empty">Nothing scheduled for this day.</div>}</aside></div>
    <div className="member-calendar-legend"><span><i className="pending-dot"/> Pending / upcoming</span><span><i className="completed-dot"/> Completed / verified</span><span><i className="transaction-dot"/> Account entry</span><span><i className="poll-dot"/> Poll</span></div>
  </section>;
}

function EmployeePortal({ user, data, request, onLogout, onRefresh, onProfileUpdated, theme, onToggleTheme }: { user: SessionUser; data: EmployeeView; request: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>; onLogout: () => Promise<void>; onRefresh: () => Promise<void>; onProfileUpdated: (user: SessionUser) => void; theme: Theme; onToggleTheme: () => void }) {
  const [memberPage, setMemberPage] = useState<MemberPage>('dashboard');
  const [dutyRosterTab, setDutyRosterTab] = useState<DutyRosterTab>('mine');
  const [pollDrawer, setPollDrawer] = useState(false);
  const [dutyMessage, setDutyMessage] = useState('');
  const [receiptSending, setReceiptSending] = useState(false);
  const [receiptMessage, setReceiptMessage] = useState('');
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [monthFilter, setMonthFilter] = useState(() => currentMonth().slice(5, 7));
  const [yearFilter, setYearFilter] = useState(() => currentMonth().slice(0, 4));
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const years = [...new Set([String(new Date().getFullYear()), ...data.transactions.map(tx => tx.date.slice(0, 4)), ...data.duties.map(duty => duty.date?.slice(0, 4) ?? '')].filter(Boolean))].sort((a, b) => Number(b) - Number(a));
  const inRange = (date: string) => (!monthFilter || date.slice(5, 7) === monthFilter) && (!yearFilter || date.slice(0, 4) === yearFilter) && (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
  const transactions = data.transactions.filter(tx => inRange(tx.date));
  const duties = data.duties.filter(duty => !duty.date || inRange(duty.date));
  const visibleDuties = dutyRosterTab === 'mine' ? duties.filter(duty => duty.name.toLowerCase() === user.employeeName?.toLowerCase()) : duties;
  const recentTransactions = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const nextDuty = [...data.duties].filter(duty => duty.name.toLowerCase() === user.employeeName?.toLowerCase() && duty.date && duty.date >= new Date().toISOString().slice(0, 10) && !duty.status.includes('Completed')).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0];
  const activePolls = data.polls.filter(poll => poll.active);
  const pollsToVote = activePolls.filter(poll => !poll.selected.length).length;
  const balance = data.balance;
  async function saveMemberProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProfileSaving(true); setProfileMessage('');
    const response = await fetch('/api/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.get('name'), email: form.get('email'), currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') }) });
    const result = await response.json() as { user?: SessionUser; error?: string };
    setProfileSaving(false);
    if (!response.ok || !result.user) { setProfileMessage(result.error ?? 'Could not update your profile.'); return; }
    onProfileUpdated(result.user);
    setProfileEditing(false);
    setProfileMessage('Profile updated successfully.');
    await onRefresh();
  }
  async function submitReceipt(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = form.get('receipt');
    if (!(file instanceof File) || !file.size) { setReceiptMessage('Please attach your payment receipt image.'); return; }
    if (file.size > 500 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setReceiptMessage('Choose a PNG, JPG, or WebP receipt smaller than 500 KB.'); return; }
    setReceiptSending(true); setReceiptMessage('');
    const image = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Unable to read receipt')); reader.onerror = () => reject(new Error('Unable to read receipt')); reader.readAsDataURL(file); }).catch(() => '');
    if (!image) { setReceiptSending(false); setReceiptMessage('Could not read the receipt image. Please try again.'); return; }
    const response = await fetch('/api/payment-receipts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: form.get('amount'), paymentDate: form.get('paymentDate'), remarks: form.get('remarks'), image }) });
    const result = await response.json() as { error?: string };
    setReceiptSending(false);
    if (!response.ok) { setReceiptMessage(result.error ?? 'Could not submit payment receipt.'); return; }
    formElement.reset();
    setReceiptMessage('Receipt submitted. Your account will be credited after admin verification.');
    await onRefresh();
  }

  return <main className="employee-portal member-shell">
    <aside className="member-sidebar"><div className="member-sidebar-brand"><span className="brand-mark">✦</span><span><b>MessMate</b><small>MEMBER PORTAL</small></span></div><div className="nav-caption">WORKSPACE</div><nav aria-label="Member pages">{memberPageLinks.map(item => <button key={item.id} aria-current={memberPage === item.id ? 'page' : undefined} className={`member-nav-link ${memberPage === item.id ? 'active' : ''}`} onClick={() => setMemberPage(item.id)}><span className="nav-icon">{item.icon}</span><span className="nav-link-label">{item.label}</span>{item.id === 'notifications' && <NotificationCount/>}</button>)}</nav><div className="member-sidebar-profile"><span className="employee-avatar">{data.profile.name.slice(0, 1).toUpperCase()}</span><span><b>{data.profile.name}</b><small>Member account</small></span></div></aside>
    <div className="member-main"><header className="employee-topbar"><div className="member-topbar-title"><span className="eyebrow">MEMBER WORKSPACE</span><strong>{memberPageLinks.find(item => item.id === memberPage)?.label}</strong></div><div className="employee-top-actions"><button className="button secondary theme-toggle" onClick={onToggleTheme} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}><span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span><span className="theme-label">{theme === 'light' ? 'Dark' : 'Light'} mode</span></button><button className="button secondary" onClick={() => void onLogout()}>Sign out</button></div></header><div className="member-content">
    {memberPage === 'dashboard' && <>
      <section className="employee-welcome"><div><span className="welcome-kicker">YOUR MESS ACCOUNT</span><h1>Welcome, {data.profile.name}</h1><p>Your balance and latest updates at a glance.</p></div><div className="employee-profile"><span className="employee-avatar">{data.profile.name.slice(0, 1).toUpperCase()}</span><div><b>{data.profile.name}</b><small>{data.profile.email}</small></div></div></section>
      <div className="employee-stats"><div className="stat-card"><div className="stat-top"><span>Account balance</span><i>＄</i></div><strong className={balance > 0 ? 'negative' : 'positive'}>{money(Math.abs(balance))}</strong><small>{balance < 0 ? 'Credit available' : balance > 0 ? 'Amount due' : 'Settled'}</small></div><div className="stat-card"><div className="stat-top"><span>Next duty</span><i>☷</i></div><strong className="member-stat-date">{nextDuty?.date ? escDate(nextDuty.date) : 'None'}</strong><small>{nextDuty?.day ?? 'No upcoming duty assigned'}</small></div><div className="stat-card"><div className="stat-top"><span>Pending receipts</span><i>◷</i></div><strong>{data.paymentReceipts.filter(receipt => receipt.status === 'pending').length}</strong><small>Awaiting admin review</small></div></div>
      <MemberDutyCalendar duties={data.duties} holidays={data.holidays} transactions={data.transactions} paymentReceipts={data.paymentReceipts} polls={data.polls}/>
      <div className="dashboard-grid member-dashboard-grid"><section className="panel"><div className="panel-heading"><h2>Recent account activity</h2><button className="text-button" onClick={() => setMemberPage('account')}>View account <span>→</span></button></div><div className="table-scroll"><table><thead><tr><th>DATE</th><th>DESCRIPTION</th><th>ENTRY</th></tr></thead><tbody>{recentTransactions.length ? recentTransactions.map((tx, i) => <tr key={`${tx.date}-${i}`}><td>{escDate(tx.date)}</td><td>{tx.description}</td><td className={tx.amount < 0 ? 'positive' : ''}>{money(Math.abs(tx.amount))} {tx.amount < 0 ? 'Credit' : 'Charge'}</td></tr>) : <tr><td colSpan={3} className="empty-state">No account entries yet.</td></tr>}</tbody></table></div></section><section className="panel"><div className="panel-heading"><h2>Next duty</h2><button className="text-button" onClick={() => setMemberPage('duties')}>Full schedule <span>→</span></button></div>{nextDuty ? <div className="member-next-duty"><span className="welcome-kicker">{nextDuty.date ? escDate(nextDuty.date) : ''}</span><strong>{nextDuty.day}</strong><span>{nextDuty.note || 'Assigned to you'}</span><Status value={nextDuty.status.includes('Completed') ? 'Completed' : 'Pending'}/></div> : <div className="empty-state">No upcoming duty assigned.</div>}</section></div>
    </>}
    {memberPage === 'polls' && <EmployeePolls polls={data.polls} request={request} onRefresh={onRefresh}/>}{memberPage === 'notifications' && <NotificationCenter role="employee"/>}
    {memberPage === 'profile' && <section className="panel member-profile-panel"><div className="panel-heading"><div><h2>Profile details</h2><span className="panel-meta">Update your contact details and password</span></div>{!profileEditing && <button className="button secondary" onClick={() => { setProfileMessage(''); setProfileEditing(true); }}>Edit profile</button>}</div>{profileEditing ? <form className="profile-form" onSubmit={event => void saveMemberProfile(event)}><div className="form-grid"><label>Full name<input name="name" defaultValue={data.profile.name} required maxLength={80}/></label><label>Email address<input name="email" type="email" defaultValue={data.profile.email} required maxLength={160}/></label><label>Username<input value={user.username} disabled readOnly/><small className="helper">Only the admin can change your username.</small></label><label>Current password<input name="currentPassword" type="password" required autoComplete="current-password" placeholder="Confirm your current password"/></label><label>New password <span className="optional-label">(optional)</span><input name="newPassword" type="password" minLength={8} maxLength={128} autoComplete="new-password" placeholder="Leave blank to keep current password"/></label></div><div className="profile-actions"><p>Your current password is required to save profile changes.</p><div><button type="button" className="button secondary" onClick={() => setProfileEditing(false)}>Cancel</button> <button className="button primary" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'}</button></div></div></form> : <div className="member-profile-summary"><span><small>Full name</small><strong>{data.profile.name}</strong></span><span><small>Email address</small><strong>{data.profile.email}</strong></span><span><small>Username</small><strong>{user.username}</strong></span></div>}{profileMessage && <p className="receipt-message" role="status">{profileMessage}</p>}</section>}
    {(memberPage === 'account' || memberPage === 'duties') && <div className="toolbar member-date-filters" aria-label="Filter member records by date">
      <label className="date-filter">Month<select className="select" value={monthFilter} onChange={event => { setMonthFilter(event.target.value); setFromDate(''); setToDate(''); }}><option value="">All months</option>{monthOptions.map(month => <option key={month.value} value={month.value}>{month.label}</option>)}</select></label>
      <label className="date-filter">Year<select className="select" value={yearFilter} onChange={event => { setYearFilter(event.target.value); setFromDate(''); setToDate(''); }}><option value="">All years</option>{years.map(year => <option key={year} value={year}>{year}</option>)}</select></label>
      <label className="date-filter">From<input type="date" value={fromDate} onChange={event => { setMonthFilter(''); setYearFilter(''); setFromDate(event.target.value); }}/></label>
      <label className="date-filter">To<input type="date" value={toDate} onChange={event => { setMonthFilter(''); setYearFilter(''); setToDate(event.target.value); }}/></label>
      <button className="button secondary" onClick={() => { const month = currentMonth(); setMonthFilter(month.slice(5, 7)); setYearFilter(month.slice(0, 4)); setFromDate(''); setToDate(''); }}>Current month</button>
    </div>}
    {memberPage === 'account' && <section className="panel"><div className="panel-heading"><h2>Account history</h2><span className="panel-meta">Private to your login · {transactions.length} entries</span></div><div className="table-scroll"><table><thead><tr><th>DATE</th><th>DESCRIPTION</th><th>ACCOUNT ENTRY</th></tr></thead><tbody>{transactions.length ? transactions.map((tx, i) => <tr key={`${tx.date}-${i}`}><td>{escDate(tx.date)}</td><td>{tx.description}</td><td className={tx.amount < 0 ? 'positive' : ''}>{money(Math.abs(tx.amount))} {tx.amount < 0 ? 'Credit' : 'Charge'}</td></tr>) : <tr><td colSpan={3} className="empty-state">No account entries for this period.</td></tr>}</tbody></table></div></section>}
    {memberPage === 'duties' && <section className="panel"><div className="panel-heading"><h2>{dutyRosterTab === 'mine' ? 'My duties' : 'All duty roster'}</h2><span className="panel-meta">{visibleDuties.length} duties in selected period</span></div><div className="member-duty-tabs" role="tablist" aria-label="Duty roster view"><button role="tab" aria-selected={dutyRosterTab === 'mine'} className={dutyRosterTab === 'mine' ? 'active' : ''} onClick={() => setDutyRosterTab('mine')}>My duties</button><button role="tab" aria-selected={dutyRosterTab === 'all'} className={dutyRosterTab === 'all' ? 'active' : ''} onClick={() => setDutyRosterTab('all')}>All roster</button></div><div className="helper helper-top">The Submit done button appears on your scheduled duty date. After submitting, it waits for admin approval.</div>{dutyMessage && <p className="receipt-message" role="status">{dutyMessage}</p>}<div className="table-scroll"><table><thead><tr><th>DATE</th><th>DAY</th><th>MEMBER ON DUTY</th><th>STATUS</th><th>NOTE</th><th>ACTION</th></tr></thead><tbody>{visibleDuties.length ? visibleDuties.map(duty => { const mine = duty.name.toLowerCase() === user.employeeName?.toLowerCase(); const pendingReview = duty.status.toLowerCase().includes('approval'); const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date()); const isDutyToday = duty.date === today; return <tr key={duty.index}><td>{duty.date ? escDate(duty.date) : '—'}</td><td>{duty.day}</td><td><strong>{duty.name}</strong>{mine ? ' (You)' : ''}{duty.coveredFor && <small> · covering {duty.coveredFor}</small>}</td><td><Status value={duty.status.includes('Completed') ? 'Completed' : pendingReview ? 'Awaiting approval' : 'Pending'}/></td><td>{duty.note || '—'}</td><td>{mine && isDutyToday && !duty.status.includes('Completed') && <button className="button success" disabled={pendingReview} onClick={async () => { const response = await request(`/api/duties/${duty.index}`, { method: 'PATCH' }); const result = await response.json() as { error?: string }; if (!response.ok) setDutyMessage(result.error ?? 'Could not submit duty.'); else { await onRefresh(); setDutyMessage('Duty submitted to admin for approval.'); } }}>{pendingReview ? 'Awaiting approval' : 'Submit done'}</button>}</td></tr>; }) : <tr><td colSpan={6} className="empty-state">No duties for this period.</td></tr>}</tbody></table></div></section>}
    {memberPage === 'payments' && <>{data.paymentDetails && Object.values(data.paymentDetails).some(Boolean) && <section className="panel member-payment"><div className="panel-heading"><h2>Mess payment details</h2><span className="panel-meta">Use these details to make your payment</span></div><div className="member-payment-content"><div className="payment-fields">{data.paymentDetails.bankName && <div><span>Bank</span><strong>{data.paymentDetails.bankName}</strong></div>}{data.paymentDetails.accountTitle && <div><span>Account title</span><strong>{data.paymentDetails.accountTitle}</strong></div>}{data.paymentDetails.accountNumber && <div><span>Account number</span><strong>{data.paymentDetails.accountNumber}</strong></div>}{data.paymentDetails.iban && <div><span>IBAN</span><strong>{data.paymentDetails.iban}</strong></div>}{data.paymentDetails.instructions && <p>{data.paymentDetails.instructions}</p>}</div>{data.paymentDetails.qrCode && <img className="member-payment-qr" src={data.paymentDetails.qrCode} alt="Scan this QR code to make a mess payment"/>}</div></section>}<section className="panel receipt-submit-panel"><div className="panel-heading"><h2>Submit a payment receipt</h2><span className="panel-meta">Admin verifies before your account is credited</span></div><form className="receipt-form" onSubmit={event => void submitReceipt(event)}><label>Amount paid<input name="amount" type="number" min="1" step="0.01" required placeholder="e.g. 5000"/></label><label>Payment date<input name="paymentDate" type="date" required max={new Date().toISOString().slice(0, 10)}/></label><label>Receipt image<input name="receipt" type="file" accept="image/png,image/jpeg,image/webp" required/><small>PNG, JPG, or WebP up to 500 KB</small></label><label className="receipt-remarks">Remarks (optional)<textarea name="remarks" maxLength={500} placeholder="Add a transaction reference or payment note"/></label><button className="button primary" disabled={receiptSending}>{receiptSending ? 'Submitting…' : 'Submit for verification'}</button></form>{receiptMessage && <p className="receipt-message" role="status">{receiptMessage}</p>}{data.paymentReceipts.length > 0 && <div className="receipt-history"><strong>Submitted receipts</strong>{[...data.paymentReceipts].reverse().map(receipt => <div key={receipt.id}><span>{money(receipt.amount)} · {escDate(receipt.paymentDate)}</span>{receipt.remarks && <small className="receipt-remarks">Remarks: {receipt.remarks}</small>}{receipt.adminRemarks && <small className="receipt-remarks"><b>Admin note:</b> {receipt.adminRemarks}</small>}<Status value={receipt.status}/>{receipt.status === 'verified' && <small>Verified {receipt.verifiedAt ? new Date(receipt.verifiedAt).toLocaleDateString() : ''}</small>}</div>)}</div>}</section></>}
    {memberPage === 'dashboard' && activePolls.length > 0 && <button className="poll-fab" onClick={() => setPollDrawer(true)} aria-label="Open active polls"><span>◉</span><b>Active polls</b>{pollsToVote > 0 && <i>{pollsToVote}</i>}</button>}
    {pollDrawer && <div className="poll-drawer-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPollDrawer(false); }}><aside className="poll-drawer" role="dialog" aria-modal="true" aria-label="Active polls"><div className="poll-drawer-heading"><div><span className="eyebrow">MEMBER POLLS</span><h2>Active polls</h2><p>{pollsToVote ? `${pollsToVote} poll${pollsToVote === 1 ? '' : 's'} need your vote` : 'You have voted in every active poll'}</p></div><button className="close-button" onClick={() => setPollDrawer(false)} aria-label="Close polls">×</button></div><ActivePolls polls={activePolls} request={request} onRefresh={onRefresh}/></aside></div>}
    </div></div>
  </main>;
}
function NotificationCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch('/api/notifications', { cache: 'no-store' });
        if (!response.ok) return;
        const items = await response.json() as { isRead?: boolean }[];
        if (active) setCount(items.filter(item => !item.isRead).length);
      } catch { /* Keep the sidebar usable when notifications cannot load. */ }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15000);
    window.addEventListener('messmate-notifications-updated', refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('messmate-notifications-updated', refresh); };
  }, []);
  return count > 0 ? <span className="notification-count-badge" aria-label={`${count} unread notifications`}>{count > 99 ? '99+' : count}</span> : null;
}

function NotificationCenter({ role }: { role: 'admin' | 'employee' }) {
  const [notifications, setNotifications] = useState<(UserNotification & { isRead: boolean })[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [pageSize, setPageSize] = useState(5);
  useEffect(() => {
    let active = true;
    void fetch('/api/notifications', { cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Could not load notifications');
      return await response.json() as (UserNotification & { isRead: boolean })[];
    }).then(items => { if (active) setNotifications(items); }).catch(() => { if (active) setNotifications([]); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const unreadCount = notifications.filter(item => !item.isRead).length;
  const filtered = [...notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).filter(item => (filter === 'all' || (filter === 'unread' ? !item.isRead : item.isRead)) && `${item.title} ${item.message} ${item.recipient ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  async function markRead(id?: string) {
    setSaving(true);
    try {
      const response = await fetch('/api/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(id ? { id } : { markAll: true }) });
      if (!response.ok) return;
      setNotifications(items => items.map(item => !id || item.id === id ? { ...item, isRead: true } : item));
      window.dispatchEvent(new Event('messmate-notifications-updated'));
    } finally { setSaving(false); }
  }
  return <Panel title="Notifications" meta={`${unreadCount} unread · ${role === 'admin' ? 'Workspace notification history' : 'Messages from your admin'}`}><div className="notification-toolbar"><div className="notification-filters" role="tablist" aria-label="Filter notifications">{(['all', 'unread', 'read'] as const).map(value => <button key={value} role="tab" aria-selected={filter === value} className={filter === value ? 'active' : ''} onClick={() => { setFilter(value); setCurrentPage(1); }}>{value[0].toUpperCase() + value.slice(1)}{value === 'unread' ? ` (${unreadCount})` : ''}</button>)}</div><input className="search notification-search" type="search" value={search} onChange={event => { setSearch(event.target.value); setCurrentPage(1); }} placeholder="Search notifications…" aria-label="Search notifications"/><button className="button secondary" disabled={!unreadCount || saving} onClick={() => void markRead()}>Mark all as read</button></div><div className="notification-list">{loading ? <div className="empty-state">Loading notifications…</div> : visible.length ? visible.map(item => <article className={`notification-item ${item.isRead ? 'is-read' : 'is-unread'}`} key={item.id}><div><strong>{item.title}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></div><p>{item.message}</p><footer>{role === 'admin' && item.recipient && <small>To: {item.recipient}</small>}{!item.isRead && <button className="mini-action" disabled={saving} onClick={() => void markRead(item.id)}>Mark as read</button>}{item.isRead && <small className="read-label">Read</small>}</footer></article>) : <div className="empty-state">{filter === 'unread' ? 'You’re all caught up.' : 'No notifications here.'}</div>}</div>{!loading && filtered.length > 0 && <div className="notification-pagination"><label className="notification-page-size">Per page<select className="select" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setCurrentPage(1); }}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></select></label><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button className="button secondary" disabled={currentPage <= 1} onClick={() => setCurrentPage(page => page - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="button secondary" disabled={currentPage >= pageCount} onClick={() => setCurrentPage(page => page + 1)}>Next</button></div></div>}</Panel>;
}
function EmployeePolls({ polls, request, onRefresh }: { polls: EmployeePoll[]; request: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>; onRefresh: () => Promise<void> }) {
  const active = polls.filter(poll => poll.active);
  const previous = polls.filter(poll => !poll.active && poll.selected.length > 0).sort((a, b) => b.endsAt.localeCompare(a.endsAt));
  return <div className="member-polls-page"><ActivePolls polls={active} request={request} onRefresh={onRefresh}/><section className="panel"><div className="panel-heading"><h2>Previous polls</h2><span className="panel-meta">Polls you voted in</span></div>{previous.length ? <div className="poll-history-list">{previous.map(poll => <article key={poll.id}><div><h3>{poll.question}</h3><small>Ended {new Date(poll.endsAt).toLocaleString()}</small></div><div className="poll-history-choices"><span>Your choice{poll.selected.length > 1 ? 's' : ''}</span><strong>{poll.selected.join(', ')}</strong></div></article>)}</div> : <div className="empty-state">Your completed poll votes will appear here.</div>}</section></div>;
}
function ActivePolls({ polls, request, onRefresh }: { polls: EmployeePoll[]; request: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>; onRefresh: () => Promise<void> }) {
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState('');
  const [messages, setMessages] = useState<Record<string, string>>({});
  const voteQueue = useRef<Record<string, Promise<void>>>({});
  async function saveVote(poll: EmployeePoll, selected: string[]) {
    const previous = voteQueue.current[poll.id] ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(async () => {
      setBusy(poll.id); setMessages(current => ({ ...current, [poll.id]: '' }));
      try {
        const response = await request(`/api/polls/${poll.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choices: selected }) });
        const result = await response.json() as { error?: string };
        if (!response.ok) { setMessages(current => ({ ...current, [poll.id]: result.error ?? 'Could not save your vote.' })); return; }
        setMessages(current => ({ ...current, [poll.id]: selected.length ? 'Your vote has been saved.' : 'Your vote has been cleared.' }));
        await onRefresh();
      } catch { setMessages(current => ({ ...current, [poll.id]: 'Could not save your vote. Please try again.' })); }
      finally { setBusy(value => value === poll.id ? '' : value); }
    });
    voteQueue.current[poll.id] = current;
    await current;
  }
  function selectOption(poll: EmployeePoll, option: string) {
    const selected = choices[poll.id] ?? poll.selected;
    const next = poll.multiple ? selected.includes(option) ? selected.filter(item => item !== option) : [...selected, option] : [option];
    setChoices(current => ({ ...current, [poll.id]: next }));
    void saveVote(poll, next);
  }
  if (!polls.length) return <section className="panel"><div className="panel-heading"><h2>Active polls</h2></div><div className="empty-state">There are no active polls right now.</div></section>;
  return <section className="panel active-polls"><div className="panel-heading"><h2>Active polls</h2><span className="panel-meta">Voting is open now</span></div>{polls.map(poll => { const selected = choices[poll.id] ?? poll.selected; const hasVoted = selected.length > 0; return <article className="member-poll" key={poll.id}><div className="member-poll-heading"><h3>{poll.question}</h3><span>{hasVoted ? 'You can change or clear your vote anytime' : poll.multiple ? 'Choose any that apply' : 'Choose one'}</span></div><div className="member-poll-options">{poll.options.map((option, index) => <label key={option} className={selected.includes(option) ? 'selected' : ''}><input type="checkbox" name={`poll-${poll.id}`} checked={selected.includes(option)} onChange={() => selectOption(poll, option)}/><span>{option}</span><small>{selected.includes(option) ? 'Selected' : 'Choose option'}</small></label>)}</div><div className="member-poll-footer"><span>{busy === poll.id ? 'Saving choice…' : messages[poll.id] || (hasVoted ? `Vote saved · updates close ${new Date(poll.endsAt).toLocaleString()}` : `Select an option to save your vote · ends ${new Date(poll.endsAt).toLocaleString()}`)}</span></div></article>})}</section>;
}
function ApiProgress({ active }: { active: boolean }) { return active ? <div className="api-progress-indicator" role="status" aria-live="polite"><span className="api-progress-spinner"/>Connecting to server…</div> : null; }
function PageDateFilters({ month, year, fromDate, toDate, years, onMonth, onYear, onFrom, onTo, onClear }: { month: string; year: string; fromDate: string; toDate: string; years: string[]; onMonth: (value: string) => void; onYear: (value: string) => void; onFrom: (value: string) => void; onTo: (value: string) => void; onClear: () => void }) {
  return <div className="toolbar page-date-filters" aria-label="Filter by date"><label className="date-filter">Month<select className="select" value={month} onChange={event => onMonth(event.target.value)}><option value="">All months</option>{monthOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="date-filter">Year<select className="select" value={year} onChange={event => onYear(event.target.value)}><option value="">All years</option>{years.map(item => <option key={item} value={item}>{item}</option>)}</select></label><label className="date-filter">From<input type="date" value={fromDate} onChange={event => onFrom(event.target.value)}/></label><label className="date-filter">To<input type="date" value={toDate} onChange={event => onTo(event.target.value)}/></label>{(month || year || fromDate || toDate) && <button className="button secondary" onClick={onClear}>Clear dates</button>}</div>;
}
function Stat({ label, value, note, icon = '◦' }: { label: string; value: string; note: string; icon?: string }) { return <div className="stat-card"><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{note}</small></div>; }
function Panel({ title, meta, action, children }: { title: string; meta?: string; action?: React.ReactNode; children: React.ReactNode }) { return <section className="panel"><div className="panel-heading"><h2>{title}</h2>{action ?? (meta && <span className="panel-meta">{meta}</span>)}</div>{children}</section>; }
function SummaryTile({ label, value }: { label: string; value: string }) { return <div className="summary-tile"><span>{label}</span><strong>{value}</strong></div>; }
function Status({ value }: { value: string }) { const normalized = value.toLowerCase(); const tone = normalized.includes('completed') || normalized.includes('positive') || normalized.includes('credit') || normalized.includes('settled') || normalized === 'active' || normalized === 'verified' ? 'status-green' : normalized.includes('negative') || normalized.includes('due') || normalized === 'inactive' || normalized.includes('reject') ? 'status-red' : 'status-orange'; return <span className={`status ${tone}`}>{value}</span>; }
function TransactionTable({ transactions, allocations, compact = false, indices, onEdit, onDelete }: { transactions: Transaction[]; allocations?: string[]; compact?: boolean; indices?: number[]; onEdit?: (index: number) => void; onDelete?: (index: number) => void }) { return <div className="table-scroll"><table className={onEdit ? 'ledger-table' : undefined}><thead><tr><th>DATE</th><th>DESCRIPTION</th><th>MESS DEBIT / CREDIT</th><th>EXPENSE</th>{!compact && <th>MEMBER ALLOCATIONS</th>}{onEdit && <th>ACTIONS</th>}</tr></thead><tbody>{transactions.length ? transactions.map((tx, i) => { const entries = tx.alloc.map((amount, index) => amount ? `${allocations?.[index]}: ${money(Math.abs(amount))} ${amount < 0 ? 'credit' : 'charge'}` : null).filter((entry): entry is string => Boolean(entry)); return <tr key={`${tx.date}-${indices?.[i] ?? i}`}><td>{escDate(tx.date)}</td><td>{tx.description}</td><td>{signed(tx.mess)}</td><td>{money(tx.expense)}</td>{!compact && <td className="alloc-cell">{entries.length ? <details className="allocation-details"><summary><span className="allocation-summary-closed">View {entries.length} allocation{entries.length === 1 ? '' : 's'}</span><span className="allocation-summary-open">Hide allocations</span></summary><div>{entries.join(' · ')}</div></details> : '—'}</td>}{onEdit && <td className="row-actions"><button className="mini-action" onClick={() => onEdit(indices?.[i] ?? i)}>Edit</button><button className="mini-action danger" onClick={() => onDelete?.(indices?.[i] ?? i)}>Remove</button></td>}</tr>; }) : <tr><td colSpan={compact ? 4 : onEdit ? 6 : 5} className="empty-state">No transactions found.</td></tr>}</tbody></table></div>; }
