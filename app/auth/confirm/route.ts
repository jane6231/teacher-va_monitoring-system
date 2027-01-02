
import { type EmailOtpType } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const allowedTypes: EmailOtpType[] = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const tokenHash = searchParams.get('token_hash');
  const rawType = searchParams.get('type');

  const errorUrl = request.nextUrl.clone();
  errorUrl.pathname = '/auth/error';
  errorUrl.search = '';
  errorUrl.hash = '';

  if (
    !tokenHash ||
    !rawType ||
    !allowedTypes.includes(rawType as EmailOtpType)
  ) {
    return NextResponse.redirect(errorUrl);
  }

  const type = rawType as EmailOtpType;

  let next = '/dashboard';

  if (type === 'invite' || type === 'recovery') {
    next = '/auth/update-password';
  }

  // Allow only a verified invitation acceptance destination.
  if (type === 'magiclink') {
    const requestedNext = searchParams.get('next');

    if (requestedNext) {
      try {
        const candidate = new URL(
          requestedNext,
          request.nextUrl.origin
        );

        const invitationId =
          candidate.searchParams.get('invitation_id');

        if (
          candidate.origin === request.nextUrl.origin &&
          candidate.pathname === '/client/invitations/accept' &&
          invitationId &&
          UUID_REGEX.test(invitationId)
        ) {
          next =
            '/client/invitations/accept?invitation_id=' +
            encodeURIComponent(invitationId);
        }
      } catch {
        // Fall back to the normal dashboard.
      }
    }
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (error) {
      // Diagnostic logging only: never log token_hash, email, or the full URL.
      console.error('Supabase auth confirmation rejected', {
        type,
        code: error.code ?? null,
        status: error.status ?? null,
        name: error.name ?? null,
      });
      return NextResponse.redirect(errorUrl);
    }

    const redirectTo = request.nextUrl.clone();

    redirectTo.pathname = next.split('?')[0];
    redirectTo.search = next.includes('?')
      ? '?' + next.split('?')[1]
      : '';
    redirectTo.hash = '';

    return NextResponse.redirect(redirectTo);
  } catch (caught) {
    // Keep sensitive request parameters out of server logs.
    console.error('Authentication confirmation threw an exception', {
      name: caught instanceof Error ? caught.name : 'UnknownError',
    });

    return NextResponse.redirect(errorUrl);
  }
}
