import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, Link } from "react-router-dom";
import { MagicLinkVerifyRoute } from "../MagicLinkVerifyRoute";
import { useAuthStore } from "../tokenStore";

// Mocked with a factory so the real apiClient module is never loaded. It reads
// import.meta.env, which cannot be compiled under this package's CommonJS jest
// transform.
const mockGet = jest.fn();
jest.mock("../apiClient", () => ({
  apiClient: { get: (...args: unknown[]) => mockGet(...args) },
}));

const VERIFY_URL = "/api/v1/auth/magic-link/verify";

const verifyResponse = {
  data: {
    setup_token: "scoped-setup-token",
    token_type: "bearer",
    requires_password_setup: true,
    user: {
      id: "teacher-1",
      email: "ana@example.com",
      username: "ana",
      first_name: "Ana",
      role: "TEACHER",
      school_id: "workspace-1",
      permissions: null,
    },
  },
};

function renderAt(url: string, strict = false) {
  const tree = (
    <MemoryRouter initialEntries={[url]}>
      <Link to="/verify?token=second-token">Open second link</Link>
      <Routes>
        <Route
          path="/verify"
          element={<MagicLinkVerifyRoute setupPath="/teacher/setup-password" />}
        />
        <Route
          path="/teacher/setup-password"
          element={<div>Setup password page</div>}
        />
        <Route path="/login" element={<div>Login page</div>} />
      </Routes>
    </MemoryRouter>
  );
  return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
}

describe("MagicLinkVerifyRoute", () => {
  beforeEach(() => {
    mockGet.mockReset();
    useAuthStore.getState().clearTokens();
  });

  test("test_magic_link_verify_when_token_valid_then_stores_scoped_session_and_opens_setup", async () => {
    mockGet.mockResolvedValue(verifyResponse);

    renderAt("/verify?token=abc123");

    expect(await screen.findByText("Setup password page")).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith(VERIFY_URL, {
      params: { token: "abc123" },
      // A bad link must not trigger the refresh-or-sign-out interceptor.
      skipAuthRefresh: true,
    });
    const state = useAuthStore.getState();
    expect(state.accessToken).toBe("scoped-setup-token");
    // The scoped session must not be refreshable: set-password issues the real pair.
    expect(state.refreshToken).toBeNull();
    expect(state.user?.role).toBe("TEACHER");
    expect(state.isAuthenticated).toBe(true);
  });

  test("test_magic_link_verify_when_token_rejected_then_shows_error_and_stores_nothing", async () => {
    mockGet.mockRejectedValue(new Error("401"));

    renderAt("/verify?token=used-token");

    expect(await screen.findByText("Link no longer valid")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  test("test_magic_link_verify_when_token_missing_then_shows_error_without_request", async () => {
    renderAt("/verify");

    expect(
      await screen.findByText("This link is missing its token."),
    ).toBeInTheDocument();
    expect(mockGet).not.toHaveBeenCalled();
  });

  test("test_magic_link_verify_when_strict_mode_then_verifies_once", async () => {
    mockGet.mockResolvedValue(verifyResponse);

    renderAt("/verify?token=abc123", true);

    await waitFor(() =>
      expect(screen.getByText("Setup password page")).toBeInTheDocument(),
    );
    // The token is single-use: a second call would fail and show the error page.
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  test("test_magic_link_verify_when_new_token_while_mounted_then_verifies_it", async () => {
    mockGet
      .mockRejectedValueOnce(new Error("401"))
      .mockResolvedValueOnce(verifyResponse);
    renderAt("/verify?token=used-token");
    expect(await screen.findByText("Link no longer valid")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Open second link" }));

    expect(await screen.findByText("Setup password page")).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet).toHaveBeenLastCalledWith(VERIFY_URL, {
      params: { token: "second-token" },
      skipAuthRefresh: true,
    });
  });

  test("test_magic_link_verify_when_superseded_request_settles_last_then_its_result_is_ignored", async () => {
    let resolveFirst: (value: typeof verifyResponse) => void = () => {};
    mockGet
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockRejectedValueOnce(new Error("401"));
    renderAt("/verify?token=first-token");

    fireEvent.click(screen.getByRole("link", { name: "Open second link" }));
    expect(await screen.findByText("Link no longer valid")).toBeInTheDocument();

    // The first link's response arrives after the second link's.
    resolveFirst(verifyResponse);

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(screen.getByText("Link no longer valid")).toBeInTheDocument();
    expect(screen.queryByText("Setup password page")).not.toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  test("test_magic_link_verify_when_pending_then_shows_status_spinner", () => {
    mockGet.mockReturnValue(new Promise(() => {}));

    renderAt("/verify?token=abc123");

    expect(
      screen.getByRole("status", { name: "Verifying link" }),
    ).toBeInTheDocument();
  });
});
