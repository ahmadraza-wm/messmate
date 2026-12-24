import { NextResponse } from 'next/server';
import { adminPermissions, isSuperAdmin, removeManagedAdmin, updateManagedAdmin, type AdminPermission } from '@/lib/auth';

export const runtime = 'nodejs';
type Context = { params: Promise<{ username: string }> };

export async function PATCH(request: Request, context: Context) {
  if (!(await isSuperAdmin())) return NextResponse.json({ error: 'Workspace owner access required.' }, { status: 403 });
  const body = await request.json() as { name?: string; email?: string; permissions?: AdminPermission[]; newPassword?: string };
  if (body.permissions && (!Array.isArray(body.permissions) || body.permissions.some(permission => !adminPermissions.includes(permission)))) return NextResponse.json({ error: 'Choose valid permissions.' }, { status: 400 });
  const result = await updateManagedAdmin((await context.params).username, body);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ account: result.account });
}

export async function DELETE(_request: Request, context: Context) {
  if (!(await isSuperAdmin())) return NextResponse.json({ error: 'Workspace owner access required.' }, { status: 403 });
  const result = await removeManagedAdmin((await context.params).username);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 404 });
  return NextResponse.json({ ok: true });
}
