import { createHmac, pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { cookies } from 'next/headers';
import { readData, writeData } from '@/lib/store';
import { assertStorageConfigured, getStoredJson, hasDatabase, setStoredJson } from '@/lib/persistence';

export type AccountRole = 'admin' | 'employee';
export type AdminPermission = 'ledger' | 'employees' | 'duties' | 'polls' | 'payments' | 'reports' | 'settings';
export const adminPermissions: AdminPermission[] = ['ledger', 'employees', 'duties', 'polls', 'payments', 'reports', 'settings'];
export type Account = { username: string; email: string; name: string; role: AccountRole; employeeName?: string; approved?: boolean; permissions?: AdminPermission[]; salt: string; hash: string };
export type SessionUser = Pick<Account, 'username' | 'email' | 'name' | 'role' | 'employeeName' | 'approved' | 'permissions'>;
const dataDir = process.env.MESSMATE_DATA_DIR || path.join(process.cwd(), 'data');
const usersPath = path.join(dataDir, 'users.json');
const cookieName = 'messmate_session';
const sessionLifetimeSeconds = 24 * 60 * 60;
const sessionLifetimeMs = sessionLifetimeSeconds * 1000;
const secret = process.env.MESSMATE_SESSION_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'messmate-local-development-secret-change-before-deploy');

async function writeUsers(users: Account[]) {
  assertStorageConfigured();
  if (hasDatabase()) { await setStoredJson('messmate:users', users); return; }
  await fs.mkdir(path.dirname(usersPath), { recursive: true }); await fs.writeFile(usersPath, JSON.stringify(users, null, 2));
}
function hashPassword(password: string, salt: string) { return pbkdf2Sync(password, salt, 180000, 64, 'sha512').toString('hex'); }
async function bootstrapAdminIfConfigured(users: Account[]) {
  if (users.length) return users;
  const username = process.env.MESSMATE_ADMIN_USERNAME?.trim() ?? '';
  const email = process.env.MESSMATE_ADMIN_EMAIL?.trim().toLowerCase() ?? '';
  const name = process.env.MESSMATE_ADMIN_NAME?.trim() ?? '';
  const password = process.env.MESSMATE_ADMIN_PASSWORD ?? '';
  if (!validIdentity(username, email, password) || !name || name.length > 80) return users;
  const salt = randomBytes(16).toString('hex');
  const account: Account = { username, email, name, role: 'admin', approved: true, salt, hash: hashPassword(password, salt) };
  await writeUsers([account]);
  return [account];
}
async function readUsers(): Promise<Account[]> {
  assertStorageConfigured();
  if (hasDatabase()) {
    const stored = await getStoredJson<Account[]>('messmate:users');
    const users = await bootstrapAdminIfConfigured(stored ?? []);
    if (!stored && !users.length) await setStoredJson('messmate:users', []);
    return users;
  }
  let users: Account[]; let needsInitialization = false;
  try { users = JSON.parse(await fs.readFile(usersPath, 'utf8')) as Account[]; }
  catch { users = []; needsInitialization = true; }
  const bootstrapped = await bootstrapAdminIfConfigured(users);
  if (!bootstrapped.length && needsInitialization) { await fs.mkdir(path.dirname(usersPath), { recursive: true }); await fs.writeFile(usersPath, '[]\n'); }
  return bootstrapped;
}
function signature(value: string) {
  if (!secret) throw new Error('Set MESSMATE_SESSION_SECRET in Vercel before signing in.');
  return createHmac('sha256', secret).update(value).digest('hex');
}
function publicAccount(account: Account): SessionUser {
  const permissions = account.permissions === undefined ? undefined : Array.isArray(account.permissions) ? account.permissions.filter(permission => adminPermissions.includes(permission)) : [];
  return { username: account.username, email: account.email, name: account.name, role: account.role, employeeName: account.employeeName, approved: account.approved, permissions };
}
function validIdentity(username: string, email: string, password: string) { return /^[a-zA-Z0-9_.-]{3,32}$/.test(username) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160 && password.length >= 8 && password.length <= 128; }
async function addAccount(details: { username: string; email: string; name: string; password: string; role: AccountRole; employeeName?: string; approved?: boolean; permissions?: AdminPermission[] }) {
  const users = await readUsers();
  if (users.some(user => user.username.toLowerCase() === details.username.toLowerCase())) return { error: 'That username is already in use.' };
  if (users.some(user => user.email.toLowerCase() === details.email.toLowerCase())) return { error: 'That email is already registered.' };
  const salt = randomBytes(16).toString('hex');
  users.push({ username: details.username, email: details.email, name: details.name, role: details.role, employeeName: details.employeeName, approved: details.role === 'admin' || details.approved, permissions: details.permissions, salt, hash: hashPassword(details.password, salt) });
  await writeUsers(users);
  return { account: publicAccount(users[users.length - 1]) };
}
export async function createFirstAdmin(details: { username: string; email: string; name: string; password: string }) {
  if (!validIdentity(details.username, details.email, details.password) || !details.name.trim()) return { error: 'Enter your name, a valid email, a 3–32 character username, and a password of at least 8 characters.' };
  if ((await readUsers()).some(user => user.role === 'admin')) return { error: 'The admin account has already been set up.' };
  return addAccount({ ...details, name: details.name.trim(), email: details.email.trim().toLowerCase(), role: 'admin' });
}
export async function createManagedAdmin(details: { username: string; email: string; name: string; password: string; permissions: AdminPermission[] }) {
  const name = details.name.trim(), email = details.email.trim().toLowerCase();
  const permissions = [...new Set(details.permissions)].filter(permission => adminPermissions.includes(permission));
  if (!validIdentity(details.username, email, details.password) || !name || name.length > 80) return { error: 'Enter a full name, valid email, username, and password of at least 8 characters.' };
  return addAccount({ ...details, name, email, role: 'admin', approved: true, permissions });
}
export async function managedAdminProfiles() { return (await readUsers()).filter(user => user.role === 'admin' && Array.isArray(user.permissions)).map(publicAccount); }
export async function updateManagedAdmin(username: string, details: { name?: string; email?: string; permissions?: AdminPermission[]; newPassword?: string }) {
  const users = await readUsers(), account = users.find(user => user.role === 'admin' && user.username.toLowerCase() === username.toLowerCase());
  if (!account || !Array.isArray(account.permissions)) return { error: 'Managed admin account not found.' };
  const name = details.name?.trim() ?? account.name, email = details.email?.trim().toLowerCase() ?? account.email;
  if (!name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return { error: 'Enter a valid name and email.' };
  if (users.some(user => user.username !== account.username && user.email.toLowerCase() === email)) return { error: 'That email is already registered.' };
  if (details.newPassword && (details.newPassword.length < 8 || details.newPassword.length > 128)) return { error: 'New password must be 8–128 characters.' };
  account.name = name; account.email = email;
  if (details.permissions) account.permissions = [...new Set(details.permissions)].filter(permission => adminPermissions.includes(permission));
  if (details.newPassword) { account.salt = randomBytes(16).toString('hex'); account.hash = hashPassword(details.newPassword, account.salt); }
  await writeUsers(users); return { account: publicAccount(account) };
}
export async function removeManagedAdmin(username: string) {
  const users = await readUsers(), account = users.find(user => user.role === 'admin' && user.username.toLowerCase() === username.toLowerCase());
  if (!account || !Array.isArray(account.permissions)) return { error: 'Managed admin account not found.' };
  await writeUsers(users.filter(user => user !== account)); return { ok: true as const };
}
export async function createEmployeeAccount(details: { username: string; email: string; name: string; password: string }) {
  const name = details.name.trim(); const email = details.email.trim().toLowerCase();
  if (!validIdentity(details.username, email, details.password) || !name || name.length > 80) return { error: 'Enter your full name, a valid email, a 3–32 character username, and a password of at least 8 characters.' };
  const users = await readUsers();
  if (!users.some(user => user.role === 'admin')) return { error: 'The admin workspace must be set up before members can register.' };
  if (users.some(user => user.role === 'employee' && user.name.toLowerCase() === name.toLowerCase())) return { error: 'A member account already exists for that name. Ask the admin for help.' };
  return addAccount({ ...details, name, email, role: 'employee' });
}
export async function createManagedEmployeeAccount(details: { username: string; email: string; name: string; password: string }) {
  const name = details.name.trim(); const email = details.email.trim().toLowerCase();
  if (!validIdentity(details.username, email, details.password) || !name || name.length > 80) return { error: 'Enter a full name, valid email, username, and password of at least 8 characters.' };
  const users = await readUsers();
  if (users.some(user => user.role === 'employee' && user.name.toLowerCase() === name.toLowerCase())) return { error: 'A member login already exists for that name.' };
  const data = await readData(); const existingName = data.employees.find(employee => employee.toLowerCase() === name.toLowerCase());
  const result = await addAccount({ ...details, name, email, role: 'employee', employeeName: existingName ?? name, approved: true });
  if ('account' in result && !existingName) { data.employees.push(name); data.transactions = data.transactions.map(transaction => ({ ...transaction, alloc: [...transaction.alloc, 0] })); await writeData(data); }
  return result;
}
export async function verifyAccount(identifier: string, password: string, role: AccountRole): Promise<SessionUser | 'pending' | 'inactive' | null> {
  const normalized = identifier.trim().toLowerCase();
  const user = (await readUsers()).find(item => item.role === role && (item.username.toLowerCase() === normalized || item.email.toLowerCase() === normalized));
  if (!user) return null;
  const expected = Buffer.from(user.hash, 'hex'); const actual = Buffer.from(hashPassword(password, user.salt), 'hex');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  if (role === 'employee' && !user.approved) return 'pending';
  if (role === 'employee' && user.employeeName) {
    const data = await readData();
    if (data.inactiveEmployees?.some(name => name.toLowerCase() === user.employeeName?.toLowerCase())) return 'inactive';
  }
  return publicAccount(user);
}
export async function employeeProfiles() { return (await readUsers()).filter(user => user.role === 'employee').map(publicAccount); }
export async function approveEmployee(username: string) {
  const users = await readUsers(); const account = users.find(user => user.role === 'employee' && user.username === username);
  if (!account) return { error: 'Member signup not found.' };
  if (account.approved && account.employeeName) return { account: publicAccount(account) };
  const data = await readData(); const existingName = data.employees.find(employee => employee.toLowerCase() === account.name.toLowerCase());
  const employeeName = existingName ?? account.name;
  if (!existingName) { data.employees.push(employeeName); data.transactions = data.transactions.map(transaction => ({ ...transaction, alloc: [...transaction.alloc, 0] })); }
  account.employeeName = employeeName; account.approved = true;
  await writeData(data); await writeUsers(users);
  return { account: publicAccount(account) };
}
export async function removeEmployeeSignup(username: string) {
  const users = await readUsers(); const account = users.find(user => user.role === 'employee' && user.username === username);
  if (!account) return { error: 'Member signup not found.' };
  if (account.approved) return { error: 'This member is active. Remove the member from Member Accounts instead.' };
  await writeUsers(users.filter(user => user.username !== username)); return { ok: true as const };
}
export async function renameEmployeeProfile(previousName: string, name: string, email?: string, newPassword?: string, username?: string) {
  const users = await readUsers(); const account = users.find(user => user.role === 'employee' && user.employeeName === previousName);
  if (!account) return { ok: true as const };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };
  if (newPassword && (newPassword.length < 8 || newPassword.length > 128)) return { error: 'New member password must be 8–128 characters.' };
  const nextUsername = username?.trim() || account.username;
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(nextUsername)) return { error: 'Username must be 3–32 characters and use only letters, numbers, dots, dashes, or underscores.' };
  const nextEmail = email?.trim().toLowerCase() || account.email;
  if (users.some(user => user.username !== account.username && user.username.toLowerCase() === nextUsername.toLowerCase())) return { error: 'That username is already in use.' };
  if (users.some(user => user.username !== account.username && user.email.toLowerCase() === nextEmail.toLowerCase())) return { error: 'That email is already registered.' };
  account.name = name; account.employeeName = name; account.email = nextEmail; account.username = nextUsername;
  if (newPassword) { account.salt = randomBytes(16).toString('hex'); account.hash = hashPassword(newPassword, account.salt); }
  await writeUsers(users); return { ok: true as const };
}
export async function removeEmployeeProfile(employeeName: string) {
  const users = await readUsers(); await writeUsers(users.filter(user => !(user.role === 'employee' && user.employeeName === employeeName)));
}
export async function updateAdminProfile(username: string, details: { name: string; email: string; currentPassword: string; newPassword?: string }) {
  const users = await readUsers(); const account = users.find(user => user.role === 'admin' && user.username === username);
  if (!account) return { error: 'Admin account not found.' };
  const name = details.name.trim(); const email = details.email.trim().toLowerCase();
  if (!name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return { error: 'Enter a valid name and email.' };
  if (!details.currentPassword || !verifyPassword(account, details.currentPassword)) return { error: 'Current password is incorrect.' };
  if (users.some(user => user.username !== username && user.email.toLowerCase() === email)) return { error: 'That email is already registered.' };
  if (details.newPassword && (details.newPassword.length < 8 || details.newPassword.length > 128)) return { error: 'New password must be 8–128 characters.' };
  account.name = name; account.email = email;
  if (details.newPassword) { account.salt = randomBytes(16).toString('hex'); account.hash = hashPassword(details.newPassword, account.salt); }
  await writeUsers(users); return { user: publicAccount(account) };
}
export async function updateEmployeeProfile(username: string, details: { name: string; email: string; currentPassword: string; newPassword?: string }) {
  const users = await readUsers(); const account = users.find(user => user.role === 'employee' && user.username === username);
  if (!account) return { error: 'Member account not found.' };
  const name = details.name.trim(); const email = details.email.trim().toLowerCase();
  if (!name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return { error: 'Enter a valid name and email.' };
  if (!details.currentPassword || !verifyPassword(account, details.currentPassword)) return { error: 'Current password is incorrect.' };
  if (users.some(user => user.username !== username && user.email.toLowerCase() === email)) return { error: 'That email is already registered.' };
  if (details.newPassword && (details.newPassword.length < 8 || details.newPassword.length > 128)) return { error: 'New password must be 8–128 characters.' };
  const previousName = account.employeeName ?? account.name;
  account.name = name; account.email = email; account.employeeName = name;
  if (details.newPassword) { account.salt = randomBytes(16).toString('hex'); account.hash = hashPassword(details.newPassword, account.salt); }
  await writeUsers(users);
  return { user: publicAccount(account), previousName, name };
}
function verifyPassword(account: Account, password: string) {
  const expected = Buffer.from(account.hash, 'hex'); const actual = Buffer.from(hashPassword(password, account.salt), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export async function setSession(username: string) {
  const payload = Buffer.from(JSON.stringify({ username, expires: Date.now() + sessionLifetimeMs })).toString('base64url');
  const jar = await cookies();
  jar.set(cookieName, `${payload}.${signature(payload)}`, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: sessionLifetimeSeconds });
}
export async function clearSession() { (await cookies()).delete(cookieName); }
export async function currentUser(): Promise<SessionUser | null> {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value) return null;
  const [payload, supplied] = value.split('.');
  if (!payload || !supplied) return null;
  const expected = Buffer.from(signature(payload)); const actual = Buffer.from(supplied);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { username: string; expires?: number };
    if (session.expires !== undefined && session.expires <= Date.now()) return null;
    const user = (await readUsers()).find(account => account.username === session.username);
    if (!user) return null;
    if (user.role === 'employee' && user.employeeName) {
      const data = await readData();
      if (data.inactiveEmployees?.some(name => name.toLowerCase() === user.employeeName?.toLowerCase())) {
        await clearSession();
        return null;
      }
    }
    await setSession(user.username);
    return publicAccount(user);
  } catch { return null; }
}
export async function isAuthenticated() { return Boolean(await currentUser()); }
export async function isAdmin() { return (await currentUser())?.role === 'admin'; }
export async function hasAdminPermission(permission: AdminPermission) {
  const user = await currentUser();
  return Boolean(user?.role === 'admin' && (user.permissions === undefined || (Array.isArray(user.permissions) && user.permissions.includes(permission))));
}
export async function isSuperAdmin() {
  const user = await currentUser();
  return Boolean(user?.role === 'admin' && user.permissions === undefined);
}
export async function employeeSignupEnabled() { return (await readUsers()).some(user => user.role === 'admin'); }
