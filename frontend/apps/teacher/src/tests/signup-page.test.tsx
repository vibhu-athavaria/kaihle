/**
 * Unit tests for the public SignupPage (workspaces plan slice S5c).
 * apiClient is the @kaihle/auth jest stub; React Query runs for real. The Turnstile
 * widget is replaced by a button that "solves" it, and the site key is mocked.
 */
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { apiClient } from "@kaihle/auth";
import { SignupPage } from "../pages/SignupPage";

let mockSiteKey = "site-key";
jest.mock("../config", () => ({
  get TURNSTILE_SITE_KEY() {
    return mockSiteKey;
  },
}));

const mockWidgetProps: { resetKey: number }[] = [];
jest.mock("../components/signup/TurnstileWidget", () => ({
  TurnstileWidget: (props: {
    resetKey: number;
    onToken: (t: string | null) => void;
  }) => {
    mockWidgetProps.push(props);
    return (
      <button type="button" onClick={() => props.onToken("captcha-token")}>
        Solve captcha
      </button>
    );
  },
}));

const mockGet = apiClient.get as jest.Mock;
const mockPost = apiClient.post as jest.Mock;

const CURRICULA = [{ id: "cur-1", name: "Cambridge", code: "cambridge" }];

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SignupPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function fillForm() {
  await screen.findByRole("option", { name: "Cambridge" });
  fireEvent.click(screen.getByLabelText(/I'm a parent/));
  fireEvent.change(screen.getByLabelText("First name"), {
    target: { value: "Ana" },
  });
  fireEvent.change(screen.getByLabelText("Last name"), {
    target: { value: "Lim" },
  });
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "ana@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Country"), {
    target: { value: "Singapore" },
  });
  fireEvent.change(screen.getByLabelText("Curriculum"), {
    target: { value: "cur-1" },
  });
}

const createButton = () =>
  screen.getByRole("button", { name: "Create account" });

beforeEach(() => {
  jest.clearAllMocks();
  mockWidgetProps.length = 0;
  mockSiteKey = "site-key";
  mockGet.mockResolvedValue({ data: CURRICULA });
});

test("test_signup_page_when_form_completed_then_posts_signup_and_shows_check_email", async () => {
  mockPost.mockResolvedValue({ data: { message: "ok" } });
  renderPage();
  await fillForm();
  fireEvent.click(screen.getByRole("button", { name: "Solve captcha" }));

  fireEvent.click(createButton());

  expect(await screen.findByText("Check your email")).toBeInTheDocument();
  expect(mockGet).toHaveBeenCalledWith("/api/v1/auth/signup/curricula");
  expect(mockPost).toHaveBeenCalledWith("/api/v1/auth/signup/workspace", {
    kind: "family",
    first_name: "Ana",
    last_name: "Lim",
    email: "ana@example.com",
    country: "Singapore",
    city: undefined,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    curriculum_id: "cur-1",
    captcha_token: "captcha-token",
  });
});

test("test_signup_page_when_captcha_not_solved_then_create_disabled", async () => {
  renderPage();
  await fillForm();

  expect(createButton()).toBeDisabled();
});

test("test_signup_page_when_required_fields_empty_then_shows_errors_and_does_not_post", async () => {
  renderPage();
  await screen.findByRole("option", { name: "Cambridge" });
  fireEvent.click(screen.getByRole("button", { name: "Solve captcha" }));

  fireEvent.click(createButton());

  expect(await screen.findByText("Enter your first name")).toBeInTheDocument();
  expect(
    screen.getByText("Choose a curriculum", { selector: "p" }),
  ).toBeInTheDocument();
  expect(mockPost).not.toHaveBeenCalled();
});

test("test_signup_page_when_rate_limited_then_shows_detail_and_resets_captcha", async () => {
  mockPost.mockRejectedValue({
    response: {
      status: 429,
      data: { detail: "Too many signup attempts. Please try again later." },
    },
  });
  renderPage();
  await fillForm();
  fireEvent.click(screen.getByRole("button", { name: "Solve captcha" }));

  fireEvent.click(createButton());

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Too many signup attempts. Please try again later.",
  );
  // Turnstile tokens are single-use: the widget is reset for the next attempt.
  expect(mockWidgetProps[mockWidgetProps.length - 1].resetKey).toBe(1);
});

test("test_signup_page_when_validation_error_list_then_shows_fallback", async () => {
  mockPost.mockRejectedValue({
    response: { status: 422, data: { detail: [{ msg: "bad timezone" }] } },
  });
  renderPage();
  await fillForm();
  fireEvent.click(screen.getByRole("button", { name: "Solve captcha" }));

  fireEvent.click(createButton());

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Something went wrong. Please check the form and try again.",
  );
});

test("test_signup_page_when_signup_switched_off_then_shows_not_open", async () => {
  mockGet.mockRejectedValue({ response: { status: 404 } });

  renderPage();

  expect(
    await screen.findByText("Sign-up is not open yet"),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Create account" })).toBeNull();
});

test("test_signup_page_when_curricula_fail_then_shows_load_error", async () => {
  mockGet.mockRejectedValue({ response: { status: 500 } });

  renderPage();

  expect(
    await screen.findByText("We could not load the sign-up form"),
  ).toBeInTheDocument();
});

test("test_signup_page_when_site_key_missing_then_shows_unavailable_without_request", async () => {
  mockSiteKey = "";

  renderPage();

  expect(screen.getByText("Sign-up is not available")).toBeInTheDocument();
  expect(mockGet).not.toHaveBeenCalled();
});
