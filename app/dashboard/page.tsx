
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Role = "teacher" | "va" | "client";

export default function DashboardSelector() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    async function loadAccount() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (!active) return;

        if (authError || !user) {
          router.replace("/auth/login");
          return;
        }

        setEmail(user.email ?? "");

        const { data, error: roleError } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id);

        if (!active) return;

        if (roleError) {
          setError(
            "Unable to load account permissions. Please try again."
          );
          setLoading(false);
          return;
        }

        const validRoles = (data ?? [])
          .map((item) => item.role)
          .filter(
            (role): role is Role =>
              role === "teacher" ||
              role === "va" ||
              role === "client"
          );

        const hasClient = validRoles.includes("client");
        const hasTeacher = validRoles.includes("teacher");
        const hasVA = validRoles.includes("va");

        if (hasClient && (hasTeacher || hasVA)) {
          setRoles([]);
          setError(
            "Your account has conflicting permissions. Please contact the administrator."
          );
          setLoading(false);
          return;
        }

        if (hasClient) {
          router.replace("/client/dashboard");
          return;
        }

        setRoles(validRoles);
        setLoading(false);
      } catch {
        if (!active) return;

        setError(
          "Unable to load your account. Please try again."
        );
        setLoading(false);
      }
    }

    loadAccount();

    return () => {
      active = false;
    };
  }, [router]);

  const handleSignOut = async () => {
    if (signingOut) return;

    setSigningOut(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();

      if (error) {
        setError("Unable to sign out. Please try again.");
        return;
      }

      router.replace("/auth/login");
      router.refresh();
    } catch {
      setError("Unable to sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        Loading your account...
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-pink-50 via-white to-purple-50 flex items-center justify-center p-6">
      <div className="w-full max-w-3xl">

        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold text-gray-900">
            Welcome Back! ✨
          </h1>

          <p className="text-gray-500 mt-2">
            {email}
          </p>

          {!error && roles.length > 0 && (
            <p className="text-gray-600 mt-4">
              Which dashboard would you like to open?
            </p>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="text-center text-red-600 mb-5"
          >
            {error}
          </p>
        )}

        {!error && (
          <div className="grid md:grid-cols-2 gap-6">

            {roles.includes("teacher") && (
              <button
                onClick={() =>
                  router.push("/teacher-dashboard")
                }
                className="bg-white p-8 rounded-2xl border border-teal-100 shadow-sm hover:shadow-lg hover:-translate-y-1 transition text-left"
              >
                <div className="text-5xl mb-5">🍎</div>

                <h2 className="text-xl font-bold text-gray-900">
                  Online Teacher
                </h2>

                <p className="text-gray-500 mt-2 text-sm">
                  Manage students, classes, schedules,
                  books, and payments.
                </p>

                <span className="inline-block mt-6 text-teal-700 font-semibold">
                  Open Teacher Dashboard →
                </span>
              </button>
            )}

            {roles.includes("va") && (
              <button
                onClick={() =>
                  router.push("/va/dashboard")
                }
                className="bg-white p-8 rounded-2xl border border-purple-100 shadow-sm hover:shadow-lg hover:-translate-y-1 transition text-left"
              >
                <div className="text-5xl mb-5">💼</div>

                <h2 className="text-xl font-bold text-gray-900">
                  Virtual Assistant
                </h2>

                <p className="text-gray-500 mt-2 text-sm">
                  Manage clients, tasks, projects,
                  time tracking, and invoices.
                </p>

                <span className="inline-block mt-6 text-purple-700 font-semibold">
                  Open VA Dashboard →
                </span>
              </button>
            )}

          </div>
        )}

        {!error && roles.length === 0 && (
          <p className="text-center text-gray-500 mt-8">
            No dashboard permissions are assigned to
            this account. Please contact the administrator.
          </p>
        )}

        <div className="text-center mt-10">
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            className="text-sm text-gray-500 hover:text-gray-900 underline disabled:opacity-50"
          >
            {signingOut ? "Signing out..." : "Sign Out"}
          </button>
        </div>

      </div>
    </main>
  );
}
