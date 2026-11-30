/**
 * Unit tests for the school-admin CreateStudentModal container.
 * The form itself is tested in packages/ui (CreateStudentModal.test.tsx); this checks that
 * the container hands it the school's grades and the create-user mutation (ADR-004).
 */
import "@testing-library/jest-dom";
import { render } from "@testing-library/react";
import { CreateStudentModal as SharedCreateStudentModal } from "@kaihle/ui";
import CreateStudentModal from "../CreateStudentModal";
import { useCreateUser, useGrades } from "../../hooks/useSchoolAdmin";

jest.mock("../../hooks/useSchoolAdmin");

const mockedUseCreateUser = useCreateUser as jest.MockedFunction<
  typeof useCreateUser
>;
const mockedUseGrades = useGrades as jest.MockedFunction<typeof useGrades>;
const mockedShared = SharedCreateStudentModal as unknown as jest.Mock;

const GRADES = [{ id: "g1", name: "Grade 6", level: 6 }];

function lastProps() {
  return mockedShared.mock.calls[mockedShared.mock.calls.length - 1][0];
}

describe("CreateStudentModal container", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseGrades.mockReturnValue({ data: GRADES } as ReturnType<
      typeof useGrades
    >);
  });

  test("test_create_student_container_when_rendered_then_passes_grades_and_open_state", () => {
    mockedUseCreateUser.mockReturnValue({
      mutateAsync: jest.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useCreateUser>);
    const onOpenChange = jest.fn();

    render(<CreateStudentModal open onOpenChange={onOpenChange} />);

    expect(lastProps()).toMatchObject({
      open: true,
      onOpenChange,
      grades: GRADES,
      isSubmitting: false,
    });
  });

  test("test_create_student_container_when_mutation_pending_then_modal_is_submitting", () => {
    mockedUseCreateUser.mockReturnValue({
      mutateAsync: jest.fn(),
      isPending: true,
    } as unknown as ReturnType<typeof useCreateUser>);

    render(<CreateStudentModal open onOpenChange={jest.fn()} />);

    expect(lastProps().isSubmitting).toBe(true);
  });

  test("test_create_student_container_when_grades_loading_then_passes_empty_list", () => {
    mockedUseGrades.mockReturnValue({ data: undefined } as ReturnType<
      typeof useGrades
    >);
    mockedUseCreateUser.mockReturnValue({
      mutateAsync: jest.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useCreateUser>);

    render(<CreateStudentModal open onOpenChange={jest.fn()} />);

    expect(lastProps().grades).toEqual([]);
  });

  test("test_create_student_container_when_modal_submits_then_calls_create_user", async () => {
    const mutateAsync = jest.fn().mockResolvedValue({ id: "u1" });
    mockedUseCreateUser.mockReturnValue({
      mutateAsync,
      isPending: false,
    } as unknown as ReturnType<typeof useCreateUser>);
    const payload = {
      first_name: "Aisha",
      last_name: "Al-Rashid",
      password: "Password123!",
      role: "STUDENT" as const,
      age: 13,
      grade_id: "g1",
    };

    render(<CreateStudentModal open onOpenChange={jest.fn()} />);
    await lastProps().onSubmit(payload);

    expect(mutateAsync).toHaveBeenCalledWith(payload);
  });

  test("test_create_student_container_when_create_fails_then_rejects_so_modal_shows_error", async () => {
    const error = { response: { data: { detail: "Email taken" } } };
    mockedUseCreateUser.mockReturnValue({
      mutateAsync: jest.fn().mockRejectedValue(error),
      isPending: false,
    } as unknown as ReturnType<typeof useCreateUser>);

    render(<CreateStudentModal open onOpenChange={jest.fn()} />);

    await expect(
      lastProps().onSubmit({
        first_name: "A",
        last_name: "B",
        password: "Password123!",
        role: "STUDENT",
        age: 13,
        grade_id: "g1",
      }),
    ).rejects.toBe(error);
  });
});
