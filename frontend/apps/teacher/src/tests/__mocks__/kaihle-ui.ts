/**
 * Jest mock for @kaihle/ui.
 * Provides stub components for unit testing.
 */
import React from "react";

export const Button = ({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  children?: React.ReactNode;
  variant?: string;
  size?: string;
}) => React.createElement("button", props, children);

export const DashboardLayout = ({
  children,
}: {
  children: React.ReactNode;
  variant?: string;
  pageTitle?: string;
  onLogout?: () => void;
  topNavAction?: React.ReactNode;
}) =>
  React.createElement("div", { "data-testid": "dashboard-layout" }, children);

export const ErrorBoundary = ({
  children,
}: {
  children: React.ReactNode;
  role?: string;
}) => React.createElement("div", null, children);

export const EmptyState = ({
  title,
  description,
}: {
  title: string;
  description: string;
  emoji?: string;
  cta?: React.ReactNode;
}) => React.createElement("div", { role: "status" }, title, description);

export const Skeleton = () =>
  React.createElement("div", { className: "animate-pulse" });

export const SkeletonCard = () =>
  React.createElement("div", { className: "animate-pulse" });

export const Badge = ({
  children,
  variant,
}: {
  children: React.ReactNode;
  variant?: string;
}) =>
  React.createElement(
    "span",
    { className: `badge badge-${variant}` },
    children,
  );

export const toast = {
  success: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
};

export const ScoreRing = ({
  score,
  className,
}: {
  score: number | null;
  className?: string;
}) =>
  React.createElement("svg", {
    role: "img",
    "aria-label":
      score !== null ? `${Math.round(score * 100)}%` : "Not assessed",
    className,
  });

// Re-export real implementations — pure React components, no browser APIs needed.
// Real components, not stubs — these are the ones under test. The legend must be real so
// the provisional entry it renders is actually asserted, and it must sit beside the table
// it explains (they ship together from packages/ui).
export { ClassGapMapTable } from "../../../../../packages/ui/src/components/ClassGapMapTable";
export { GapMapLegend } from "../../../../../packages/ui/src/components/GapMapLegend";
export { StudentGapMapTab } from "../../../../../packages/ui/src/components/StudentGapMapTab";

// Props are asserted by the page tests; the form itself is tested in packages/ui.
export const PasswordSetupForm = jest.fn(() => null);

// Props are asserted by the workspace container tests; the modals are tested in packages/ui.
export const CreateStudentModal = jest.fn(() => null);
export const CreateClassModal = jest.fn(() => null);
