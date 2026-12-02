import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiClient } from "./apiClient";
import { useAuthStore, type User } from "./tokenStore";

export interface MagicLinkVerifyRouteProps {
  /** This app's password setup page, e.g. "/teacher/setup-password". */
  setupPath: string;
}

interface MagicLinkVerifyResponse {
  setup_token: string;
  token_type: string;
  requires_password_setup: boolean;
  user: User;
}

/**
 * Drop-in route element for /verify — the landing point of a magic-link email.
 *
 * Trades the token in the query string for a session scoped to password setup
 * (CONSTITUTION Rule 10), then sends the user to this app's setup page. The
 * scoped session has no refresh token: it can only call /auth/set-password,
 * which returns the full session.
 *
 * Mounted OUTSIDE the auth guards — the visitor is not signed in yet.
 */
export function MagicLinkVerifyRoute({ setupPath }: MagicLinkVerifyRouteProps) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const setTokens = useAuthStore((s) => s.setTokens);
  const [error, setError] = useState<string | null>(null);

  const token = searchParams.get("token") ?? "";
  // The token is single-use, so each token must be verified exactly once even though
  // React 18 StrictMode double-invokes effects in development. Tracking the token (not
  // a boolean) lets a second link opened in the same tab still be verified.
  const attemptedToken = useRef<string | null>(null);

  useEffect(() => {
    if (attemptedToken.current === token) return;
    attemptedToken.current = token;
    setError(null);

    if (!token) {
      setError("This link is missing its token.");
      return;
    }

    apiClient
      .get<MagicLinkVerifyResponse>("/api/v1/auth/magic-link/verify", {
        params: { token },
        // A bad link must not sign out a session already open in this browser.
        skipAuthRefresh: true,
      })
      .then(({ data }) => {
        // A newer link was opened while this one was in flight: its result wins.
        if (attemptedToken.current !== token) return;
        setTokens(data.setup_token, null, data.user, false);
        navigate(setupPath, { replace: true });
      })
      .catch(() => {
        if (attemptedToken.current !== token) return;
        setError(
          "This link is invalid, has expired, or has already been used.",
        );
      });
  }, [token, setupPath, navigate, setTokens]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <div className="mb-4 text-4xl">🔗</div>
          <h1 className="mb-2 font-display text-xl font-bold text-brand-ink">
            Link no longer valid
          </h1>
          {/* No retry: the token is single-use, so retrying it could never succeed. */}
          <p className="mb-6 font-sans text-sm text-brand-body">{error}</p>
          <Link
            to="/login"
            className="font-sans text-sm font-semibold text-brand-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
          >
            Go to sign in
          </Link>
        </div>
      </div>
    );
  }

  // A full-page spinner is the correct pattern here: this is magic-link token
  // verification, the documented exception in DESIGN_SYSTEM §10.
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div
        className="h-8 w-8 animate-spin rounded-full border-2 border-brand-primary border-t-transparent"
        role="status"
        aria-label="Verifying link"
      />
    </div>
  );
}
