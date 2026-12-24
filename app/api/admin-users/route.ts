import { NextResponse } from 'next/server';
import { adminPermissions, createManagedAdmin, isSuperAdmin, managedAdminProfiles, type AdminPermission } from '@/lib/auth';

export const runtime = 'nodejs';

export async function GET() {
  if (!(await isSuperAdmin())) return NextResponse.json({ error: 'Workspace owner access required.' }, { status: 403 });
  return NextResponse.json({ admins: await managedAdminProfiles(), permissions: adminPermissions });
}

export async function POST(request: Request) {
  if (!(await isSuperAdmin())) return NextResponse.json({ error: 'Workspace owner access required.' }, { status: 403 });
  const body = await request.json() as { username?: string; email?: string; name?: string; password?: string; permissions?: AdminPermission[] };
  if (!Array.isArray(body.permissions) || body.permissions.some(permission => !adminPermissions.includes(permission))) return NextResponse.json({ error: 'Choose valid permissions.' }, { status: 400 });
  const result = await createManagedAdmin({ username: body.username ?? '', email: body.email ?? '', name: body.name ?? '', password: body.password ?? '', permissions: body.permissions });
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ account: result.account }, { status: 201 });
}
