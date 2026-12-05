/**
 * Unit tests for the shared CreateClassModal (ADR-004).
 * Covers: no-curricula state, validation, curriculum hand-off to the caller, the
 * grade-filtered student picker, submission payload, error messages and cancel.
 */
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  CreateClassModal,
  type CreateClassModalProps,
} from "../CreateClassModal";

const STUDENTS = [
  {
    id: "s1",
    first_name: "Aisha",
    last_name: "Khan",
    email: "aisha@school.edu",
    username: null,
    grade_level: 9,
    class_count: 0,
  },
  {
    id: "s2",
    first_name: "Ben",
    last_name: "Lee",
    email: "ben@school.edu",
    username: null,
    grade_level: 9,
    class_count: 2,
  },
  {
    id: "s3",
    first_name: "Chen",
    last_name: "Wu",
    email: "chen@school.edu",
    username: null,
    grade_level: 10,
    class_count: 0,
  },
];

/** A school admin's modal. Overrides cannot switch the variant (see renderWorkspaceModal). */
type SchoolAdminModalProps = Extract<
  CreateClassModalProps,
  { variant?: "school-admin" }
>;

function renderModal(overrides: Partial<SchoolAdminModalProps> = {}) {
  const props: SchoolAdminModalProps = {
    isOpen: true,
    onClose: jest.fn(),
    onCreated: jest.fn(),
    curricula: [
      { curriculum_id: "cur1", curriculum_name: "Cambridge" },
      { curriculum_id: "cur2", curriculum_name: "IB" },
    ],
    curriculaLoading: false,
    curriculumId: "cur1",
    onCurriculumChange: jest.fn(),
    grades: [
      { id: "g9", name: "Grade 9", level: 9 },
      { id: "g10", name: "Grade 10", level: 10 },
    ],
    gradesLoading: false,
    subjects: [{ id: "sub1", name: "Mathematics" }],
    teachers: [{ id: "t1", first_name: "Tara", last_name: "Ng" }],
    teachersLoading: false,
    students: STUDENTS,
    studentsLoading: false,
    onSubmit: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  render(<CreateClassModal {...props} />);
  return props;
}

function fillRequiredFields() {
  fireEvent.change(screen.getByLabelText(/class name/i), {
    target: { value: "Maths 9B" },
  });
  fireEvent.change(screen.getByLabelText(/^grade/i), {
    target: { value: "g9" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Mathematics" }));
  fireEvent.change(screen.getByLabelText(/^teacher/i), {
    target: { value: "t1" },
  });
  fireEvent.change(screen.getByLabelText(/academic year/i), {
    target: { value: "2026-2027" },
  });
}

/** A workspace owner's modal: no teacher list, the owner is always the class teacher. */
function renderWorkspaceModal(
  ownerTeacherId = "owner-1",
  learnerNoun?: "student" | "child",
) {
  const props: CreateClassModalProps = {
    isOpen: true,
    onClose: jest.fn(),
    onCreated: jest.fn(),
    curricula: [{ curriculum_id: "cur1", curriculum_name: "Cambridge" }],
    curriculaLoading: false,
    curriculumId: "cur1",
    onCurriculumChange: jest.fn(),
    grades: [{ id: "g9", name: "Grade 9", level: 9 }],
    gradesLoading: false,
    subjects: [{ id: "sub1", name: "Mathematics" }],
    students: STUDENTS,
    studentsLoading: false,
    onSubmit: jest.fn().mockResolvedValue(undefined),
    variant: "teacher",
    ownerTeacherId,
    learnerNoun,
  };
  render(<CreateClassModal {...props} />);
  return props;
}

describe("CreateClassModal", () => {
  test("test_create_class_modal_when_school_has_no_curricula_then_explains_and_closes", () => {
    const props = renderModal({ curricula: [] });

    expect(
      screen.getByText("No curricula assigned to this school yet."),
    ).toBeInTheDocument();
    // The modal's own X button is also labelled "Close"; this is the text button in the body.
    fireEvent.click(screen.getByText("Close", { selector: "button" }));
    expect(props.onClose).toHaveBeenCalled();
  });

  test("test_create_class_modal_when_empty_submit_then_shows_every_required_error", () => {
    const props = renderModal({ curriculumId: "" });

    fireEvent.click(screen.getByRole("button", { name: "Create Class" }));

    expect(screen.getByText("Class name is required")).toBeInTheDocument();
    expect(screen.getByText("Curriculum is required")).toBeInTheDocument();
    expect(screen.getByText("Grade is required")).toBeInTheDocument();
    expect(screen.getByText("Subject is required")).toBeInTheDocument();
    expect(screen.getByText("Teacher is required")).toBeInTheDocument();
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  test("test_create_class_modal_when_academic_year_malformed_then_shows_format_error", () => {
    const props = renderModal();
    fillRequiredFields();
    fireEvent.change(screen.getByLabelText(/academic year/i), {
      target: { value: "2026" },
    });

    fireEvent.click(screen.getByRole("button", { name: /create class/i }));

    expect(screen.getByText("Format: YYYY-YYYY")).toBeInTheDocument();
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  test("test_create_class_modal_when_curriculum_changed_then_tells_caller", () => {
    const props = renderModal();

    fireEvent.change(screen.getByLabelText(/^curriculum/i), {
      target: { value: "cur2" },
    });

    expect(props.onCurriculumChange).toHaveBeenCalledWith("cur2");
  });

  test("test_create_class_modal_when_grade_selected_then_lists_only_that_grades_students", () => {
    renderModal();

    fireEvent.change(screen.getByLabelText(/^grade/i), {
      target: { value: "g9" },
    });

    expect(screen.getByText("Aisha Khan")).toBeInTheDocument();
    expect(screen.getByText("Ben Lee")).toBeInTheDocument();
    expect(screen.queryByText("Chen Wu")).not.toBeInTheDocument();
    expect(screen.getByText("In another class")).toBeInTheDocument();
  });

  test("test_create_class_modal_when_search_typed_then_filters_students", () => {
    renderModal();
    fireEvent.change(screen.getByLabelText(/^grade/i), {
      target: { value: "g9" },
    });

    fireEvent.change(screen.getByPlaceholderText("Search students…"), {
      target: { value: "ben" },
    });

    expect(screen.getByText("Ben Lee")).toBeInTheDocument();
    expect(screen.queryByText("Aisha Khan")).not.toBeInTheDocument();
  });

  test("test_create_class_modal_when_student_has_no_email_then_shows_username_and_search_still_works", () => {
    renderModal({
      students: [
        { ...STUDENTS[0], email: null, username: "aisha-k7m2" },
        STUDENTS[1],
      ],
    });
    fireEvent.change(screen.getByLabelText(/^grade/i), {
      target: { value: "g9" },
    });

    expect(screen.getByText("aisha-k7m2")).toBeInTheDocument();
    // Previously threw on s.email.toLowerCase() for a username-only student.
    fireEvent.change(screen.getByPlaceholderText("Search students…"), {
      target: { value: "aisha" },
    });

    expect(screen.getByText("Aisha Khan")).toBeInTheDocument();
    expect(screen.queryByText("Ben Lee")).not.toBeInTheDocument();
  });

  test("test_create_class_modal_when_no_students_at_grade_then_shows_empty_state", () => {
    renderModal({ students: [] });

    fireEvent.change(screen.getByLabelText(/^grade/i), {
      target: { value: "g9" },
    });

    expect(
      screen.getByText("No students at this grade level yet."),
    ).toBeInTheDocument();
  });

  test("test_create_class_modal_when_valid_with_all_students_selected_then_submits_and_closes", async () => {
    const props = renderModal();
    fillRequiredFields();
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Select all 2 students" }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Create Class (2 students)" }),
    );

    await waitFor(() => expect(props.onCreated).toHaveBeenCalled());
    expect(props.onSubmit).toHaveBeenCalledWith({
      name: "Maths 9B",
      subject_id: "sub1",
      grade_id: "g9",
      curriculum_id: "cur1",
      teacher_id: "t1",
      academic_year: "2026-2027",
      student_ids: ["s1", "s2"],
    });
    expect(props.onClose).toHaveBeenCalled();
  });

  test("test_create_class_modal_when_no_students_selected_then_omits_student_ids", async () => {
    const props = renderModal();
    fillRequiredFields();

    fireEvent.click(screen.getByRole("button", { name: "Create Class" }));

    await waitFor(() => expect(props.onSubmit).toHaveBeenCalled());
    expect(
      (props.onSubmit as jest.Mock).mock.calls[0][0].student_ids,
    ).toBeUndefined();
  });

  test("test_create_class_modal_when_duplicate_name_then_shows_duplicate_message", async () => {
    const props = renderModal({
      onSubmit: jest
        .fn()
        .mockRejectedValue(new Error("Request failed with status code 409")),
    });
    fillRequiredFields();

    fireEvent.click(screen.getByRole("button", { name: "Create Class" }));

    expect(
      await screen.findByText(
        "A class with this name already exists for this school year.",
      ),
    ).toBeInTheDocument();
    expect(props.onCreated).not.toHaveBeenCalled();
  });

  test("test_create_class_modal_when_other_error_then_shows_generic_message", async () => {
    renderModal({
      onSubmit: jest
        .fn()
        .mockRejectedValue(new Error("Request failed with status code 500")),
    });
    fillRequiredFields();

    fireEvent.click(screen.getByRole("button", { name: "Create Class" }));

    expect(
      await screen.findByText("Something went wrong. Please try again."),
    ).toBeInTheDocument();
  });

  test("test_create_class_modal_when_cancelled_then_resets_curriculum_and_closes", () => {
    const props = renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(props.onCurriculumChange).toHaveBeenCalledWith("");
    expect(props.onClose).toHaveBeenCalled();
  });

  describe("teacher variant (workspace owner)", () => {
    test("test_create_class_modal_when_teacher_variant_then_hides_teacher_picker", () => {
      renderWorkspaceModal();

      expect(screen.queryByLabelText(/^teacher/i)).not.toBeInTheDocument();
      expect(screen.getByLabelText(/academic year/i)).toBeInTheDocument();
    });

    test("test_create_class_modal_when_teacher_variant_submitted_then_owner_is_class_teacher", async () => {
      const props = renderWorkspaceModal();
      fireEvent.change(screen.getByLabelText(/class name/i), {
        target: { value: "Maths at home" },
      });
      fireEvent.change(screen.getByLabelText(/^grade/i), {
        target: { value: "g9" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Mathematics" }));

      fireEvent.click(screen.getByRole("button", { name: "Create Class" }));

      await waitFor(() => expect(props.onCreated).toHaveBeenCalled());
      expect(props.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Maths at home",
          teacher_id: "owner-1",
        }),
      );
    });

    test("test_create_class_modal_when_teacher_variant_then_actions_are_gold_not_green", () => {
      renderWorkspaceModal();
      fireEvent.click(screen.getByRole("button", { name: "Mathematics" }));

      // The teacher role never uses green actions (DESIGN_SYSTEM §5).
      const submit = screen.getByRole("button", { name: "Create Class" });
      expect(submit).toHaveClass("bg-brand-gold");
      const chip = screen.getByRole("button", { name: "Mathematics" });
      expect(chip).toHaveClass("bg-brand-gold");
      expect(chip).not.toHaveClass("bg-brand-primary");
    });

    test("test_create_class_modal_when_teacher_variant_empty_submit_then_no_teacher_error", () => {
      renderWorkspaceModal();

      fireEvent.click(screen.getByRole("button", { name: "Create Class" }));

      expect(screen.getByText("Class name is required")).toBeInTheDocument();
      expect(screen.queryByText("Teacher is required")).not.toBeInTheDocument();
    });

    test("test_create_class_modal_when_teacher_variant_owner_id_empty_then_shows_visible_error", () => {
      const props = renderWorkspaceModal("");
      fireEvent.change(screen.getByLabelText(/class name/i), {
        target: { value: "Maths at home" },
      });
      fireEvent.change(screen.getByLabelText(/^grade/i), {
        target: { value: "g9" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Mathematics" }));

      fireEvent.click(screen.getByRole("button", { name: "Create Class" }));

      // There is no teacher field to show the error under, so it must not fail silently.
      expect(
        screen.getByText(
          "Your account is still loading. Try again in a moment.",
        ),
      ).toBeInTheDocument();
      expect(props.onSubmit).not.toHaveBeenCalled();
    });

    test("test_create_class_modal_when_family_workspace_then_picker_says_children", () => {
      renderWorkspaceModal("owner-1", "child");
      fireEvent.change(screen.getByLabelText(/^grade/i), {
        target: { value: "g9" },
      });

      expect(screen.getByText("loads children below")).toBeInTheDocument();
      // The heading also holds the "— 2 available" count, so match part of its text.
      expect(screen.getByText(/Grade 9 Children/)).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText("Search children…"),
      ).toBeInTheDocument();
      expect(screen.queryAllByText(/students/i)).toHaveLength(0);
    });
  });
});
