/**
 * Unit tests for the teacher PasswordSetupPage (CONSTITUTION Rule 10).
 * The form is tested in packages/ui; this checks the page wires it to set-password,
 * styles it for Teacher, and lands on the dashboard.
 */
import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useAuth } from "@kaihle/auth";
import { PasswordSetupForm } from "@kaihle/ui";
import { PasswordSetupPage } from "../pages/PasswordSetupPage";

const mockedForm = PasswordSetupForm as unknown as jest.Mock;
const setPassword = jest.fn();

function lastProps() {
  return mockedForm.mock.calls[mockedForm.mock.calls.length - 1][0];
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/teacher/setup-password"]}>
      <Routes>
        <Route path="/teacher/setup-password" element={<PasswordSetupPage />} />
        <Route path="/teacher/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  (useAuth as jest.Mock).mockReturnValue({ setPassword });
});

test("test_teacher_password_setup_page_when_rendered_then_uses_gold_teacher_form", () => {
  renderPage();

  expect(lastProps()).toMatchObject({
    logoLabel: "Teacher Portal",
    buttonClassName: "bg-brand-gold hover:bg-brand-gold-dark",
    isLoading: false,
    error: null,
  });
});

test("test_teacher_password_setup_page_when_password_set_then_opens_dashboard", async () => {
  setPassword.mockResolvedValue({ id: "teacher-1" });
  renderPage();

  await act(() => lastProps().onSubmit("Secure123!"));

  expect(setPassword).toHaveBeenCalledWith("Secure123!");
  expect(screen.getByText("Dashboard")).toBeInTheDocument();
});

test("test_teacher_password_setup_page_when_api_rejects_then_shows_its_detail", async () => {
  setPassword.mockRejectedValue({
    response: { data: { detail: "Password already set" } },
  });
  renderPage();

  await act(() => lastProps().onSubmit("Secure123!"));

  expect(lastProps().error).toBe("Password already set");
  expect(lastProps().isLoading).toBe(false);
});

test("test_teacher_password_setup_page_when_error_has_no_detail_then_shows_fallback", async () => {
  setPassword.mockRejectedValue(new Error("Network Error"));
  renderPage();

  await act(() => lastProps().onSubmit("Secure123!"));

  expect(lastProps().error).toBe("Something went wrong. Please try again.");
});
