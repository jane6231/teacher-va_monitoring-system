
import { createClient } from '@/lib/supabase/server';
import { createClient as adminClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const fail = (error: string, status = 400) =>
    NextResponse.json({ error }, { status });

  // 1. Validate request origin.
  const requestOrigin = req.headers.get('origin');

  if (!requestOrigin || requestOrigin !== new URL(req.url).origin) {
    return fail('Invalid origin.', 403);
  }

  // 2. Authenticate the VA.
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return fail('Please sign in.', 401);
  }

  const { data: role, error: roleError } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'va')
    .maybeSingle();

  if (roleError || !role) {
    return fail(
      roleError ? 'Unable to verify permissions.' : 'VA access required.',
      roleError ? 500 : 403
    );
  }

  // 3. Validate request body.
  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return fail('Invalid request body.');
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail('Invalid request body.');
  }

  const clientId = (body as { clientId?: unknown }).clientId;

  if (typeof clientId !== 'string' || !UUID_REGEX.test(clientId)) {
    return fail('Invalid client ID.');
  }

  // 4. Retrieve client owned by this VA.
  const { data: client, error: clientError } = await supabase
    .from('va_clients')
    .select('id, email')
    .eq('id', clientId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (clientError) {
    console.error('Client lookup failed:', clientError.code);
    return fail('Unable to retrieve client.', 500);
  }

  if (!client) {
    return fail('Client not found or access denied.', 404);
  }

  const email = client.email?.trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail('A valid client email is required.');
  }

  // 5. Verify server environment.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const siteUrl = process.env.PORTAL_SITE_URL;

  if (!key || !supabaseUrl || !siteUrl) {
    return fail('Invitation service is unavailable.', 503);
  }

  let baseUrl: URL;

  try {
    baseUrl = new URL(siteUrl);

    if (
      baseUrl.protocol !== 'https:' &&
      baseUrl.hostname !== 'localhost'
    ) {
      return fail('Invalid portal URL configuration.', 503);
    }
  } catch {
    return fail('Invalid portal URL configuration.', 503);
  }

  const admin = adminClient(supabaseUrl, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // 6. Reserve invitation.
  const {
    data: invitationId,
    error: reservationError,
  } = await admin.rpc('portal_reserve_invitation', {
    p_owner_id: user.id,
    p_client_id: clientId,
  });

  if (reservationError || !invitationId) {
    console.error(
      'Invitation reservation failed:',
      reservationError?.code
    );

    return fail(
      'Unable to reserve invitation. Check whether the client is already linked or has a pending invitation.',
      409
    );
  }

  const markForRepair = async () => {
    try {
      const { error } = await admin.rpc(
        'portal_mark_invitation_for_repair',
        {
          p_invitation_id: invitationId,
        }
      );

      if (error) {
        console.error(
          'Invitation repair update failed:',
          error.code
        );
      }
    } catch {
      console.error('Invitation repair update failed.');
    }
  };

  try {
    // 7. Verify reservation.
    const { data: reservation, error: lookupError } = await admin
      .from('portal_invitations')
      .select('email, status')
      .eq('id', invitationId)
      .single();

    if (
      lookupError ||
      !reservation ||
      reservation.status !== 'pending' ||
      reservation.email !== email
    ) {
      await markForRepair();

      return fail(
        'Invitation verification failed. Administrator review is required.',
        409
      );
    }

    // 8. Determine whether account already exists.
    const {
      data: existingAccountId,
      error: accountLookupError,
    } = await admin.rpc('portal_find_existing_account', {
      p_email: email,
    });

    if (accountLookupError) {
      console.error(
        'Existing account lookup failed:',
        accountLookupError.code
      );

      await markForRepair();

      return fail(
        'Unable to verify client account. Administrator review is required.',
        500
      );
    }

    // 9. Existing account: send magic link.
    if (existingAccountId) {
      if (!UUID_REGEX.test(existingAccountId)) {
        await markForRepair();

        return fail('Invalid account lookup result.', 500);
      }

      const next = new URL(
        '/client/invitations/accept',
        baseUrl.origin
      );

      next.searchParams.set('invitation_id', invitationId);

      const confirmationUrl = new URL(
        '/auth/confirm',
        baseUrl.origin
      );

      confirmationUrl.searchParams.set(
        'next',
        next.pathname + next.search
      );

      const { error: otpError } =
        await admin.auth.signInWithOtp({
          email,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: confirmationUrl.toString(),
          },
        });

      if (otpError) {
        console.error(
          'Existing account magic-link request failed:',
          otpError.code
        );

        await markForRepair();

        return fail(
          'Unable to send client authentication email. Administrator review is required before retrying.',
          500
        );
      }

      return NextResponse.json({
        ok: true,
        type: 'existing_account',
        message:
          'Authentication link sent. The client must sign in and accept the portal invitation.',
      });
    }

    // 10. New account: send Supabase invitation.
    const passwordUrl = new URL(
      '/auth/update-password',
      baseUrl.origin
    );

    const {
      data: invitation,
      error: inviteError,
    } = await admin.auth.admin.inviteUserByEmail(
      email,
      {
        redirectTo: passwordUrl.toString(),
      }
    );

    if (inviteError || !invitation.user) {
      console.error(
        'New account invitation failed:',
        inviteError?.code
      );

      await markForRepair();

      return fail(
        'Client invitation could not be completed. Administrator review is required.',
        500
      );
    }

    // 11. Record the newly invited account.
    const { error: recordError } = await admin.rpc(
      'portal_record_invited_account',
      {
        p_invitation_id: invitationId,
        p_account_id: invitation.user.id,
      }
    );

    if (recordError) {
      console.error(
        'Invited account recording failed:',
        recordError.code
      );

      await markForRepair();

      return fail(
        'Invitation requires administrator review before linking can continue.',
        500
      );
    }

    // 12. Complete new-account linking.
    const { error: completionError } = await admin.rpc(
      'portal_complete_invitation',
      {
        p_invitation_id: invitationId,
        p_account_id: invitation.user.id,
      }
    );

    if (completionError) {
      console.error(
        'Invitation completion failed:',
        completionError.code
      );

      await markForRepair();

      return fail(
        'Invitation was requested, but account linking requires administrator review.',
        500
      );
    }

    return NextResponse.json({
      ok: true,
      type: 'new_account',
      message:
        'Client invitation sent and account linked successfully.',
    });
  } catch {
    console.error('Unexpected invitation workflow failure.');

    await markForRepair();

    return fail(
      'Invitation could not be completed. Administrator review is required.',
      500
    );
  }
}
