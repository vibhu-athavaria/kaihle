# Feature: Authentication

## 1. Purpose

Authentication handles user account creation, login, and session management. Accounts can be created by Kaihle Admin (for School Admin) or School Admin (for Teacher, Student, Parent) via two flows: **invitation** (magic link) or **direct creation** (admin-set password). All non-parent users must complete onboarding (learning profile + per-class diagnostics) before full access.

Supported roles: STUDENT, TEACHER, SCHOOL_ADMIN, PARENT, KAIHLE_ADMIN.

## 2. Flows (high level)

### 2.1 Account creation – Invitation (magic link)

- Kaihle Admin creates a school and invites a School Admin via `POST /schools/{school_id}/users` (invite).
- School Admin invites Teachers and Parents via the same endpoint.
- User is created with `is_active = TRUE` and a random unusable password hash.
- A magic link email is sent. The link contains a JWT token (type: `magic_link`).
- User clicks link → `GET /auth/magic-link/verify?token={token}` validates token, marks it used, returns a **new** magic-link JWT with `scope: "password_setup"` plus the `user` (same shape as the login response), so the frontend knows which app's setup page to open.
- Known gap (2026-12-01): invite emails still link straight to the API endpoint, which returns JSON. Only the teacher app mounts the `/verify` route (`MagicLinkVerifyRoute`, workspaces slice S5b), and the workspace welcome email links to `{TEACHER_APP_URL}/verify?token=…`. Invites need each role's app to mount `/verify` and the invite email to link to it.
- Frontend uses this JWT to call `POST /auth/set-password` to set a real password, receiving full-access JWT + refresh token.

### 2.2 Account creation – Direct (admin-set password)

- Kaihle Admin or School Admin calls `POST /schools/{school_id}/users/create` with an explicit password.
- User is created with `is_active = TRUE`, `must_change_password = TRUE`, and the admin-set password.
- A welcome email is sent with login credentials.
- On first login, user must change password (enforced by `must_change_password` flag).
- Login ids: `users.username` is globally unique (`users_username_unique`). In a real school the admin chooses it; a student needs an email or a username (422 otherwise). In a workspace (TEACHER_WORKSPACE or FAMILY) the owner may not send one: the service generates `firstname-xxxx` (first name folded to ASCII, max 12 characters, plus 4 characters without 0, o, 1 or l), retries on collision, and returns it once in the 201 response. A workspace student's username cannot be changed afterwards (403).

### 2.3 Password setup (from magic link)

1. User clicks magic link and lands on the app's `/verify` route (`MagicLinkVerifyRoute`), which calls the verify endpoint once (the token is single-use), stores the scoped JWT with no refresh token, and opens `/{role}/setup-password`.
2. Frontend posts new password to `POST /auth/set-password` with the scoped JWT.
3. Backend validates token scope/type, hashes password, issues full-access JWT + refresh token.
4. User is redirected to role-specific app.

### 2.4 Normal login and refresh

- `POST /auth/login` with email/password → returns access + refresh JWTs.
- `POST /auth/refresh` rotates refresh token, returns new access token.

### 2.5 Forgot / reset password

1. User enters email on forgot password page → `POST /auth/forgot-password`.
2. System sends password reset email with link containing a `PASSWORD_RESET` token.
3. Link directs to `/reset-password?token={token}`.
4. User submits new password → `POST /auth/reset-password`.
5. Backend validates token, hashes new password, invalidates all existing refresh tokens for the user.

## 3. Backend responsibilities

> Real implementation paths.

- Routes: `backend/app/api/v1/routes/auth.py`
  - `POST /auth/register` – KAIHLE_ADMIN only: create a user with any role in any school (inactive, no tokens).
  - `POST /auth/signup/workspace` – public self-serve signup for a teacher or family workspace, behind `WORKSPACE_SIGNUP_ENABLED` (404 when off). Always 202 with the same body; emails a `password_setup` magic link. Guarded before any DB work by a Redis rate limit per IP and per email (429 with `Retry-After`) and a server-side Cloudflare Turnstile check of the body's `captcha_token` (400). Redis or Turnstile down: 503. See `rate_limit_service.py`, `captcha_service.py`, `core/client_ip.py`. The emailed link is `{TEACHER_APP_URL}/verify?token=…`.
  - `GET /auth/signup/curricula` – public list of active curricula (id, name, code) for the signup form, behind the same flag (404 when off). Rate limited per IP (`SIGNUP_CURRICULA_RATE_LIMIT_*`, default 60/min, 429 with `Retry-After`); fails closed with 503 if Redis is down.
  - `POST /auth/login` – email/password login.
  - `POST /auth/magic-link` – send magic link email.
  - `GET /auth/magic-link/verify?token={token}` – validate magic link, return scoped JWT and the user.
  - `POST /auth/set-password` – set password using magic-link scoped JWT.
  - `POST /auth/refresh` – refresh access token.
  - `POST /auth/forgot-password` – send password reset email.
  - `POST /auth/reset-password` – reset password with reset token.
  - `POST /auth/logout` – invalidate refresh token.
  - `POST /auth/change-password` – change password (full-access token required).

- User management routes: `backend/app/api/v1/routes/users.py`
  - `POST /schools/{school_id}/users` – invite user (magic link flow).
  - `POST /schools/{school_id}/users/create` – create user with admin-set password.

- Services:
  - `backend/app/services/auth_service.py`
    - `register(...)` – create inactive user.
    - `login(...)` – verify credentials, issue tokens.
    - `send_magic_link(...)` – generate and email magic link.
    - `verify_magic_link(...)` – validate magic link, issue full-access tokens.
    - `verify_magic_link_for_setup(...)` – validate magic link, return scoped JWT and the user (for password setup).
    - `set_password_from_scoped_token(...)` – set password using magic-link JWT.
    - `refresh_access_token(...)` – rotate refresh token.
    - `reset_password(...)` – validate reset token, set new password, invalidate refresh tokens.
    - `send_password_reset_email(...)` – generate and email reset link.
  - `backend/app/services/user_service.py`
    - `invite_user(...)` – create user with unusable password, send magic link.
    - `create_user_direct(...)` – create user with admin-set password, send welcome email.

- Data:
  - `users` table: `email`, `hashed_password`, `role`, `school_id`, `is_active`, `must_change_password`.
  - `auth_tokens` table: `token_hash`, `type` (MAGIC_LINK, REFRESH, PASSWORD_RESET), `expires_at`, `used_at`.
  - `student_profiles.is_learning_profile_complete` – global onboarding gate.
  - `class_enrollments.onboarding_diagnostic_status` – per-class diagnostic gate.

Invariants:
- Magic link tokens are single-use with TTL; verification marks them used.
- Password reset invalidates all existing refresh tokens for the user.
- `must_change_password` forces password change on next login (for direct-creation users).
- All writes respect `school_id` multi-tenancy (CONSTITUTION Rule 3).

## 4. Frontend responsibilities

- Shared auth package (`frontend/packages/auth`):
  - `PasswordSetupRoute` – validates `scope: "password_setup"` JWT, allows access to setup-password pages.
  - `MagicLinkVerifyRoute` – the `/verify` landing page of a magic-link email; prop `setupPath` is the app's setup-password page. Mounted in the teacher app.
  - `ResetPasswordRoute` – validates password reset token, allows access to reset-password page.
  - `OnboardingRoute` – enforces learning profile completion before dashboard access.
  - `useAuth`, `tokenStore` – JWT storage, refresh, and role-based route guards.

- Auth forms (`frontend/packages/ui`):
  - `PasswordSetupForm`, `ResetPasswordForm`, `ForgotPasswordForm`, `LoginForm`.

- Role-specific apps:
  - Each app (`student`, `teacher`, `school-admin`, `kaihle-admin`) has login and password setup/reset routes.
  - Teacher app `/signup` (`apps/teacher/src/pages/SignupPage.tsx`, public): workspace signup form for a teacher or family. Loads curricula from `GET /auth/signup/curricula` and posts to `POST /auth/signup/workspace` with a Cloudflare Turnstile token (`components/signup/TurnstileWidget.tsx`, site key `VITE_TURNSTILE_SITE_KEY`). Without a site key the page says sign-up is not available and makes no request; a 404 from the curricula call means the flag is off. The widget resets after every failed submit because Turnstile tokens are single-use.
  - After password setup or login, redirect to role-specific dashboard.

## 5. Tests

- Backend:
  - Unit tests for `auth_service` (login, magic link, password setup, refresh, reset, change password).
  - Unit tests for `user_service` (invite, direct create).
  - Integration tests for auth routes (multi-tenancy, token validation, password reset flow).
  - Tests for token invalidation on password reset and logout.

- Frontend:
  - Tests for login, magic link, password setup, and reset flows.
  - Tests for onboarding gate (dashboard inaccessible until learning profile complete).

## 6. Implementation notes

- 2026‑12‑02 – Teacher `/signup` page with Turnstile (workspaces S5c). Production needs `VITE_TURNSTILE_SITE_KEY` in the teacher app's build env before the flag is turned on; docker-compose defaults it to Cloudflare's always-pass test key.
- 2026‑05‑07 – UPDATE: Aligned with actual implementation. Two account creation flows: invitation (magic link) and direct (admin-set password). Magic link verification returns a scoped JWT for password setup. Password reset invalidates refresh tokens.
- 2026‑05‑07 – INITIAL DOCUMENT
  - Notes: Paths updated to match real modules (`auth_service.py`, `user_service.py`, `auth.py`, `users.py`).