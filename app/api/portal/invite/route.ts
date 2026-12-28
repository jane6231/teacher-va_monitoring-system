
import { createClient } from '@/lib/supabase/server';
import { createClient as adminClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const fail = (error: string, status = 400) =>
    NextResponse.json({ error }, { status });

  const requestOrigin = req.headers.get('origin');

  if (!requestOrigin || requestOrigin !== new URL(req.url).origin) {
    return fail('Invalid origin.', 403);
  }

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

  if (roleError) {
    console.error('VA role verification failed:', roleError);
    return fail('Unable to verify permissions.', 500);
  }

  if (!role) {
    return fail('VA access required.', 403);
  }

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

  if (
    typeof clientId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)
  ) {
    return fail('Invalid client ID.');
  }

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

  const email = client.email?.trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail('A valid client email is required.');
  }

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const siteUrl = process.env.PORTAL_SITE_URL;

  if (!key || !supabaseUrl || !siteUrl) {
    return fail('Invitation service is unavailable.', 503);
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

  const admin = adminClient(supabaseUrl, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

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
      'Unable to reserve invitation. The client or email may already be registered or have a pending invitation.',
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
          'Unable to mark invitation for repair:',
          error.code
        );
      }
    } catch {
      console.error('Invitation repair status update failed.');
    }
  };

  try {
    const {
      data: reservation,
      error: lookupError,
    } = await admin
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
        'Invitation details could not be verified. Administrator review is required.',
        409
      );
    }

    const {
      data: invitation,
      error: inviteError,
    } = await admin.auth.admin.inviteUserByEmail(
      reservation.email,
      { redirectTo }
    );

    if (inviteError || !invitation.user) {
      console.error(
        'Invitation request failed:',
        inviteError?.code
      );

      await markForRepair();

      return fail(
        'Invitation could not be completed. Administrator review is required before retrying.',
        500
      );
    }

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
        'Invitation requires administrator review before account linking can continue.',
        500
      );
    }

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
      message: 'Client invitation requested and account linked successfully.',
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
