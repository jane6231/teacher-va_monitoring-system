
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';

type PortalRole = 'teacher' | 'va' | 'client';

export async function requireRole(role: PortalRole) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect('/auth/login');
  }

  const {
    data: roleRecords,
    error: roleError,
  } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id);

  if (roleError || !roleRecords) {
    console.error(
      'Account permission verification failed.'
    );

    redirect('/auth/error');
  }

  const roles = roleRecords.map(
    (record) => record.role
  );

  const hasClient = roles.includes('client');
  const hasTeacher = roles.includes('teacher');
  const hasVA = roles.includes('va');

  if (hasClient && (hasTeacher || hasVA)) {
    console.error(
      'Conflicting account permissions detected.'
    );

    redirect('/auth/error');
  }

  if (!roles.includes(role)) {
    redirect('/dashboard');
  }

  if (role === 'client') {
    const {
      data: portalAccount,
      error: portalError,
    } = await supabase
      .from('portal_accounts')
      .select('client_id')
      .eq('account_id', user.id)
      .maybeSingle();

    if (portalError || !portalAccount) {
      console.error(
        'Client portal linkage verification failed.'
      );

      redirect('/auth/error');
    }
  }

  return user;
}
