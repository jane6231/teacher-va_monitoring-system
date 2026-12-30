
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

const invitationPath =
  /^\/client\/invitations\/accept\?invitation_id=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;

  const tokenHash = searchParams.get('token_hash');
  const rawType = searchParams.get('type');
  const requestedNext = searchParams.get('next');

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

  if (type === 'magiclink') {
    if (
      !requestedNext ||
      !invitationPath.test(requestedNext)
    ) {
      return NextResponse.redirect(errorUrl);
    }

    next = requestedNext;
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (error) {
      console.error(
        'Authentication confirmation failed:',
        error.code
      );

      return NextResponse.redirect(errorUrl);
    }

    const redirectTo = request.nextUrl.clone();

    redirectTo.pathname = next.split('?')[0];

    const queryString = next.includes('?')
      ? next.split('?')[1]
      : '';

    redirectTo.search = queryString
      ? `?${queryString}`
      : '';

    redirectTo.hash = '';

    return NextResponse.redirect(redirectTo);
  } catch {
    console.error('Authentication confirmation failed.');

    return NextResponse.redirect(errorUrl);
  }
}
