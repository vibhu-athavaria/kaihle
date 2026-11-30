# ADR-004 — Workspace Owners Use Shared School-Operation Components
**Date:** November 2026
**Status:** Accepted (Vibhu, 2026-11-30)
**Authors:** Vibhu (product) + Kramer (technical)
**Supersedes:** Nothing. Applies the App Isolation Rule (CONSTITUTION §3) to workspaces (CONSTITUTION §7).

---

## Context

A teacher or family workspace (`schools.type` = `TEACHER_WORKSPACE` or `FAMILY`) is run by
one owner whose role is TEACHER. The backend already lets that owner create classes and
students in their own workspace (`require_school_operator`, plan slices S1 and S2).

In the frontend those two actions exist only in the school-admin app:
`apps/school-admin/src/pages/CreateClassModal.tsx` and `CreateStudentModal.tsx`, with their
data hooks in `apps/school-admin/src/hooks/useSchoolAdmin.ts`.

The owner signs in to the teacher app, because the app is chosen by role (CONSTITUTION §6).
The App Isolation Rule forbids school-admin pages inside `apps/teacher`, and forbids
importing one app from another. So the teacher app cannot reach those modals today.

## Decision

1. **The workspace owner stays a TEACHER and uses the teacher app.** No new role, no
   second app. The backend, not the UI, decides what the owner may do.

2. **School-operation code that two apps need moves to `packages/`.** It is then shared
   code for an action, not a page of another role.
   - Data hooks go to `@kaihle/api-client` (`src/schoolOperations.ts`):
     `useSchoolStudents`, `useSchoolUsers`, `useMySchoolCurricula`, `useGrades`,
     `useSubjects`, `useCreateUser`, `useCreateClass`. Done in slice S4a.
   - The two modals go to `@kaihle/ui` (slices S4b and S4c).

3. **The shared modals are presentational. They take data and callbacks as props and do
   not call data hooks.** Each app wraps them in a small container that calls the hooks
   from `@kaihle/api-client`.
   Reason: `@kaihle/auth` already imports `@kaihle/ui` (`ImpersonationBar`,
   `ResetPasswordRoute`, `ForgotPasswordRoute`), and `@kaihle/api-client` imports
   `@kaihle/auth`. A `ui` component that called an `api-client` hook would create the
   cycle `ui → api-client → auth → ui`. Keeping `ui` free of data access matches every
   existing `ui` component and the frontend API rule (each page fetches what it needs).

4. **The modals take a `variant` (`"school-admin" | "teacher"`)**, like `DashboardLayout`,
   so the teacher app renders gold actions (DESIGN_SYSTEM §5: no green buttons in the
   Teacher role). Added in S5, when the teacher app first renders them. S4 changes no
   behaviour or styling.

5. **Moves are behaviour-preserving.** School-admin keeps its imports through
   re-exports from `useSchoolAdmin.ts` until a later clean-up. Existing tests keep passing
   unchanged; moved code brings its tests with it.

## Options considered

| Option | Why not chosen |
|---|---|
| Put the owner in the school-admin app | The owner is a TEACHER; the app is chosen by role. Would need a role exception in routing and guards, and mixes two design specs. |
| Copy the modals into `apps/teacher` | Two copies of 900 lines that drift. Every fix lands twice. |
| Modals in `@kaihle/ui` calling `@kaihle/api-client` hooks directly | Creates the package cycle described in Decision 3. |
| A new package (e.g. `@kaihle/school-ops`) holding modals and hooks | Works, but adds a package and a CONSTITUTION structure change for two components. Revisit if more school-operation screens are shared. |

## Consequences

- `@kaihle/api-client` now has real hooks and its own jest suite, run in CI and pre-commit.
- Every new SCHOOL_ADMIN-only screen must decide whether workspace owners need it. If yes,
  its data hooks go to `@kaihle/api-client` and its UI to `@kaihle/ui` as above.
- Query keys are unchanged (`["school", "users"]`, `["school", "students-list"]`,
  `["school", "classes"]`), so cache invalidation works the same in both apps.
