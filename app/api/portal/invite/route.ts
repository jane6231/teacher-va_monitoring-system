
import { createClient } from '@/lib/supabase/server';
import { createClient as adminClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const fail = (error: string, status = 400) =>
    NextResponse.json({ error }, { status });

  // 1. Verify request origin
  const requestOrigin = req.headers.get('origin');

  if (
    !requestOrigin ||
    requestOrigin !== new URL(req.url).origin
  ) {
    return fail('Invalid origin.', 403);
  }

  // 2. Verify authenticated user
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return fail('Please sign in.', 401);
  }

  // 3. Verify VA role
  const { data: role, error: roleError } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'va')
    .maybeSingle();

  if (roleError) {
    console.error('VA role verification failed:', roleError);
    return fail('Unable to verify permissions.', 500);
  }

  if (!role) {
    return fail('VA access required.', 403);
  }

  // 4. Validate request body
  let body: { clientId?: string };

  try {
    body = await req.json();
  } catch {
    return fail('Invalid request body.');
  }

  const clientId = body.clientId;

  if (
    typeof clientId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)
  ) {
    return fail('Invalid client ID.');
  }

  // 5. Verify client ownership and email
  const { data: client, error: clientError } = await supabase
    .from('va_clients')
    .select('id, email')
    .eq('id', clientId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (clientError) {
    console.error('Client lookup failed:', clientError);
    return fail('Unable to retrieve client.', 500);
  }

  if (!client) {
    return fail('Client not found or access denied.', 404);
  }

  const email = client.email?.trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail('A valid client email is required.');
  }

  // 6. Verify server configuration
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const siteUrl = process.env.PORTAL_SITE_URL;

  if (!key || !supabaseUrl || !siteUrl) {
    console.error('Missing server environment configuration.');
    return fail('Server configuration missing.', 503);
  }

  let redirectTo: string;

  try {
    const configuredUrl = new URL(siteUrl);

    if (
      configuredUrl.protocol !== 'https:' &&
      configuredUrl.hostname !== 'localhost'
    ) {
      return fail('Invalid portal URL configuration.', 503);
    }

    redirectTo = new URL(
      '/auth/update-password',
      configuredUrl.origin
    ).toString();
  } catch {
    return fail('Invalid portal URL configuration.', 503);
  }

  // 7. Create privileged Supabase client
  const admin = adminClient(
    supabaseUrl,
    key,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );

  // 8. Check whether client is already linked
  const { data: existing, error: existingError } = await admin
    .from('portal_accounts')
    .select('client_id')
    .eq('client_id', client.id)
    .maybeSingle();

  if (existingError) {
    console.error('Portal account lookup failed:', existingError);
    return fail('Unable to check existing portal account.', 500);
  }

  if (existing) {
    return fail('This client is already linked.', 409);
  }

  // 9. Send invitation
  const { data: invitation, error: inviteError } =
    await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
    });

  if (inviteError || !invitation.user) {
    console.error('Client invitation failed:', inviteError);
    return fail(
      inviteError?.message || 'Unable to send invitation.',
      400
    );
  }

  // 10. Atomically link client and assign client role
  const { error: linkError } = await admin.rpc(
    'portal_link_invited_account',
    {
      p_owner_id: user.id,
      p_client_id: client.id,
      p_account_id: invitation.user.id,
    }
  );

  if (linkError) {
    console.error('Secure client linking failed:', linkError);

    return fail(
      'Invitation was sent, but account linking failed. Administrator repair is required before retrying.',
      500
    );
  }

  // 11. Success
  return NextResponse.json({
    ok: true,
    message: 'Client invitation sent and account linked successfully.',
  });
}
