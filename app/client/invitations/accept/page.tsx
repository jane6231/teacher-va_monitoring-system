
'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function AcceptInvitationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const invitationId = searchParams.get('invitation_id');

  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;

    async function verifyUser() {
      if (!invitationId) {
        if (active) {
          setError('Invitation link is invalid.');
          setLoading(false);
        }
        return;
      }

      const supabase = createClient();

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !user) {
        setError(
          'Please sign in using the email address that received the invitation.'
        );
        setLoading(false);
        return;
      }

      setUserEmail(user.email ?? '');
      setLoading(false);
    }

    verifyUser();

    return () => {
      active = false;
    };
  }, [invitationId]);

  async function acceptInvitation() {
    if (!invitationId || accepting) return;

    setAccepting(true);
    setError('');

    const supabase = createClient();

    const { error: acceptError } = await supabase.rpc(
      'portal_accept_existing_invitation',
      {
        p_invitation_id: invitationId,
      }
    );

    if (acceptError) {
      console.error(
        'Invitation acceptance failed:',
        acceptError.code
      );

      setError(
        'We could not accept this invitation. It may have expired, already been used, or belong to another email address.'
      );

      setAccepting(false);
      return;
    }

    setSuccess(true);

    setTimeout(() => {
      router.replace('/client/dashboard');
    }, 2000);
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-gray-50 p-6">
      <section className="w-full max-w-md rounded-2xl border bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold text-gray-900">
            Client Portal Invitation
          </h1>

          <p className="mt-2 text-sm text-gray-500">
            Welcome to your client workspace.
          </p>
        </div>

        {loading && (
          <p className="py-8 text-center text-gray-600">
            Verifying your account...
          </p>
        )}

        {!loading && error && (
          <div
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            role="alert"
          >
            {error}
          </div>
        )}

        {!loading && !error && !success && (
          <>
            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-sm text-gray-500">
                Signed in as
              </p>

              <p className="mt-1 break-all font-medium text-gray-900">
                {userEmail}
              </p>
            </div>

            <p className="my-6 text-sm leading-6 text-gray-600">
              By accepting this invitation, you agree to link
              this account to your client's workspace.
            </p>

            <button
              type="button"
              onClick={acceptInvitation}
              disabled={accepting}
              className="w-full rounded-lg bg-purple-600 px-4 py-3 font-semibold text-white transition hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {accepting
                ? 'Accepting invitation...'
                : 'Accept Invitation'}
            </button>
          </>
        )}

        {success && (
          <div
            className="rounded-lg border border-green-200 bg-green-50 p-5 text-center text-green-800"
            role="status"
          >
            <h2 className="font-semibold">
              Invitation accepted!
            </h2>

            <p className="mt-2 text-sm">
              Your client portal is ready. Redirecting...
            </p>
          </div>
        )}

        {!loading && error && (
          <button
            type="button"
            onClick={() => router.replace('/login')}
            className="mt-5 w-full rounded-lg border border-gray-300 px-4 py-3 font-medium text-gray-700 hover:bg-gray-50"
          >
            Go to Login
          </button>
        )}
      </section>
    </main>
  );
}

