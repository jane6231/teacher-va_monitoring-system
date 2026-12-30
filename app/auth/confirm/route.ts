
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

  const next =
    type === 'invite' || type === 'recovery'
      ? '/auth/update-password'
      : '/dashboard';

  try {
    const supabase = await createClient();

    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (error) {
      return NextResponse.redirect(errorUrl);
    }

    const redirectTo = request.nextUrl.clone();

    redirectTo.pathname = next;
    redirectTo.search = '';
    redirectTo.hash = '';

    return NextResponse.redirect(redirectTo);
  } catch {
    console.error('Authentication confirmation failed.');

    return NextResponse.redirect(errorUrl);
  }
}
