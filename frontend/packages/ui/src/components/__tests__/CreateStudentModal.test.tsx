/**
 * Unit tests for the shared CreateStudentModal (ADR-004).
 * Covers: rendering, validation, grade selection, password strength,
 * successful submission, error handling, cancel/reset behaviour, and the
 * workspace (teacher) variant.
 * Moved from apps/school-admin; the hooks the app used are now props.
 */
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CreateStudentModal } from "../CreateStudentModal";
import { toast } from "../../toast";

jest.mock("../../toast", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

const GRADES = [
  { id: "g1", name: "Grade 6" },
  { id: "g2", name: "Grade 7" },
];

function renderModal({
  open = true,
  onSubmit = jest.fn().mockResolvedValue(undefined),
  isSubmitting = false,
  variant,
  learnerNoun,
}: {
  open?: boolean;
  onSubmit?: jest.Mock;
  isSubmitting?: boolean;
  variant?: "school-admin" | "teacher";
  learnerNoun?: "student" | "child";
} = {}) {
  const onOpenChange = jest.fn();
  const common = {
    open,
    onOpenChange,
    grades: GRADES,
    isSubmitting,
    onSubmit,
    learnerNoun,
  };
  const utils = render(
    variant === "teacher" ? (
      <CreateStudentModal {...common} variant="teacher" />
    ) : (
      <CreateStudentModal {...common} variant={variant} />
    ),
  );
  return { ...utils, onOpenChange, onSubmit };
}

/** Fills every field the teacher variant shows, leaving email empty. */
function fillWorkspaceStudent() {
  fireEvent.change(screen.getByPlaceholderText("Aisha"), {
    target: { value: "Aisha" },
  });
  fireEvent.change(screen.getByPlaceholderText("Al-Rashid"), {
    target: { value: "Al-Rashid" },
  });
  fireEvent.change(screen.getByPlaceholderText("Set a temporary password"), {
    target: { value: "Password123!" },
  });
  fireEvent.change(screen.getByPlaceholderText("13"), {
    target: { value: "13" },
  });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "g1" } });
}

describe("CreateStudentModal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("test_create_student_modal_when_open_then_renders_form_fields", () => {
    renderModal();
    expect(screen.getByPlaceholderText("Aisha")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Al-Rashid")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("aisha@school.edu")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Set a temporary password"),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("13")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });

  test("test_create_student_modal_when_closed_then_not_rendered", () => {
    renderModal({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("test_create_student_modal_when_empty_submit_then_shows_validation_errors", () => {
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: /create student/i }));
    expect(screen.getAllByText("Required").length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText("Either email or username is required"),
    ).toBeInTheDocument();
    expect(screen.getByText("At least 8 characters")).toBeInTheDocument();
    expect(screen.getByText("Age between 5 and 25")).toBeInTheDocument();
    expect(screen.getByText("Select a grade")).toBeInTheDocument();
  });

  test("test_create_student_modal_when_short_password_then_shows_password_error", () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText("Set a temporary password"), {
      target: { value: "short" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create student/i }));
    expect(screen.getByText("At least 8 characters")).toBeInTheDocument();
  });

  test("test_create_student_modal_when_password_typed_then_shows_strength_bar", () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText("Set a temporary password"), {
      target: { value: "StrongPass1!" },
    });
    expect(screen.getByText(/strong/i)).toBeInTheDocument();
  });

  test("test_create_student_modal_when_valid_form_then_calls_createUser_and_closes", async () => {
    const { onOpenChange, onSubmit } = renderModal();

    fireEvent.change(screen.getByPlaceholderText("Aisha"), {
      target: { value: "Aisha" },
    });
    fireEvent.change(screen.getByPlaceholderText("Al-Rashid"), {
      target: { value: "Al-Rashid" },
    });
    fireEvent.change(screen.getByPlaceholderText("aisha@school.edu"), {
      target: { value: "aisha@school.edu" },
    });
    fireEvent.change(screen.getByPlaceholderText("Set a temporary password"), {
      target: { value: "Password123!" },
    });
    fireEvent.change(screen.getByPlaceholderText("13"), {
      target: { value: "13" },
    });
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "g1" },
    });

    fireEvent.click(screen.getByRole("button", { name: /create student/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        first_name: "Aisha",
        last_name: "Al-Rashid",
        email: "aisha@school.edu",
        password: "Password123!",
        role: "STUDENT",
        age: 13,
        grade_id: "g1",
      });
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Student Aisha Al-Rashid created",
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test("test_create_student_modal_when_username_only_then_submits_without_email", async () => {
    const { onOpenChange, onSubmit } = renderModal();

    fireEvent.change(screen.getByPlaceholderText("Aisha"), {
      target: { value: "Aisha" },
    });
    fireEvent.change(screen.getByPlaceholderText("Al-Rashid"), {
      target: { value: "Al-Rashid" },
    });
    fireEvent.change(screen.getByPlaceholderText("aisha.rashid"), {
      target: { value: "aisha.rashid" },
    });
    fireEvent.change(screen.getByPlaceholderText("Set a temporary password"), {
      target: { value: "Password123!" },
    });
    fireEvent.change(screen.getByPlaceholderText("13"), {
      target: { value: "13" },
    });
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "g1" },
    });

    fireEvent.click(screen.getByRole("button", { name: /create student/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        first_name: "Aisha",
        last_name: "Al-Rashid",
        username: "aisha.rashid",
        password: "Password123!",
        role: "STUDENT",
        age: 13,
        grade_id: "g1",
      });
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Student Aisha Al-Rashid created",
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test("test_create_student_modal_when_api_error_then_shows_toast_error", async () => {
    renderModal({
      onSubmit: jest
        .fn()
        .mockRejectedValue({ response: { data: { detail: "Email taken" } } }),
    });

    fireEvent.change(screen.getByPlaceholderText("Aisha"), {
      target: { value: "Aisha" },
    });
    fireEvent.change(screen.getByPlaceholderText("Al-Rashid"), {
      target: { value: "Al-Rashid" },
    });
    fireEvent.change(screen.getByPlaceholderText("aisha@school.edu"), {
      target: { value: "aisha@school.edu" },
    });
    fireEvent.change(screen.getByPlaceholderText("Set a temporary password"), {
      target: { value: "Password123!" },
    });
    fireEvent.change(screen.getByPlaceholderText("13"), {
      target: { value: "13" },
    });
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "g1" },
    });

    fireEvent.click(screen.getByRole("button", { name: /create student/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Email taken");
    });
  });

  test("test_create_student_modal_when_cancel_clicked_then_calls_onOpenChange_false", () => {
    const { onOpenChange } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test("test_create_student_modal_when_pending_then_submit_disabled", () => {
    renderModal({ isSubmitting: true });
    const submitBtn = screen.getByRole("button", { name: /creating/i });
    expect(submitBtn).toBeDisabled();
  });

  describe("teacher variant (workspace owner)", () => {
    test("test_create_student_modal_when_teacher_variant_then_hides_username_and_uses_gold", () => {
      renderModal({ variant: "teacher" });

      expect(
        screen.queryByPlaceholderText("aisha.rashid"),
      ).not.toBeInTheDocument();
      // The teacher role never uses green actions.
      const submit = screen.getByRole("button", { name: /create student/i });
      expect(submit).toHaveClass("bg-brand-gold");
      expect(submit).not.toHaveClass("bg-brand-primary");
    });

    test("test_create_student_modal_when_teacher_variant_without_email_then_submits_without_login_fields", async () => {
      const { onSubmit } = renderModal({
        variant: "teacher",
        onSubmit: jest.fn().mockResolvedValue({ username: "aisha-k7m2" }),
      });
      fillWorkspaceStudent();

      fireEvent.click(screen.getByRole("button", { name: /create student/i }));

      // The backend generates the username and rejects an owner-chosen one.
      await waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith({
          first_name: "Aisha",
          last_name: "Al-Rashid",
          password: "Password123!",
          role: "STUDENT",
          age: 13,
          grade_id: "g1",
        }),
      );
    });

    test("test_create_student_modal_when_teacher_variant_with_email_then_submits_lowercased_email", async () => {
      const { onSubmit } = renderModal({
        variant: "teacher",
        onSubmit: jest.fn().mockResolvedValue({ username: "aisha-k7m2" }),
      });
      fillWorkspaceStudent();
      fireEvent.change(screen.getByPlaceholderText("aisha@school.edu"), {
        target: { value: "Aisha@Example.com" },
      });

      fireEvent.click(screen.getByRole("button", { name: /create student/i }));

      await waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith(
          expect.objectContaining({ email: "aisha@example.com" }),
        ),
      );
      expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("username");
    });

    test("test_create_student_modal_when_teacher_variant_created_without_username_then_errors_and_closes", async () => {
      const { onOpenChange } = renderModal({
        variant: "teacher",
        onSubmit: jest.fn().mockResolvedValue({ username: null }),
      });
      fillWorkspaceStudent();

      fireEvent.click(screen.getByRole("button", { name: /create student/i }));

      // The student exists, so the form closes instead of inviting a duplicate.
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("username was not returned"),
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("button", { name: "Done" }),
      ).not.toBeInTheDocument();
    });

    test("test_create_student_modal_when_teacher_variant_created_then_shows_login_details_once", async () => {
      const { onOpenChange } = renderModal({
        variant: "teacher",
        onSubmit: jest.fn().mockResolvedValue({ username: "aisha-k7m2" }),
      });
      fillWorkspaceStudent();

      fireEvent.click(screen.getByRole("button", { name: /create student/i }));

      expect(await screen.findByText("aisha-k7m2")).toBeInTheDocument();
      expect(screen.getByText("Password123!")).toBeInTheDocument();
      // Stays open until the owner has copied the details.
      expect(onOpenChange).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Done" }));

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("test_create_student_modal_when_teacher_variant_reopened_after_done_then_shows_empty_form", async () => {
      const onSubmit = jest.fn().mockResolvedValue({ username: "aisha-k7m2" });
      const { rerender, onOpenChange } = renderModal({
        variant: "teacher",
        onSubmit,
      });
      fillWorkspaceStudent();
      fireEvent.click(screen.getByRole("button", { name: /create student/i }));
      fireEvent.click(await screen.findByRole("button", { name: "Done" }));

      rerender(
        <CreateStudentModal
          open
          onOpenChange={onOpenChange}
          grades={GRADES}
          isSubmitting={false}
          onSubmit={onSubmit}
          variant="teacher"
        />,
      );

      // The password must not survive into the next student's form.
      expect(screen.queryByText("Password123!")).not.toBeInTheDocument();
      expect(screen.getByPlaceholderText("Aisha")).toHaveValue("");
    });

    test("test_create_student_modal_when_teacher_variant_api_error_then_stays_on_form", async () => {
      renderModal({
        variant: "teacher",
        onSubmit: jest.fn().mockRejectedValue({
          response: { data: { detail: "Could not create the student" } },
        }),
      });
      fillWorkspaceStudent();

      fireEvent.click(screen.getByRole("button", { name: /create student/i }));

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Could not create the student",
        ),
      );
      expect(
        screen.queryByRole("button", { name: "Done" }),
      ).not.toBeInTheDocument();
    });

    test("test_create_student_modal_when_family_workspace_then_says_child", async () => {
      renderModal({
        variant: "teacher",
        learnerNoun: "child",
        onSubmit: jest.fn().mockResolvedValue({ username: "aisha-k7m2" }),
      });

      expect(screen.getByText("New Child")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /create student/i }),
      ).not.toBeInTheDocument();
      fillWorkspaceStudent();
      fireEvent.click(screen.getByRole("button", { name: /create child/i }));

      expect(
        await screen.findByText(/Give these login details to the child\./),
      ).toBeInTheDocument();
      expect(toast.success).toHaveBeenCalledWith(
        "Child Aisha Al-Rashid created",
      );
    });
  });
});
