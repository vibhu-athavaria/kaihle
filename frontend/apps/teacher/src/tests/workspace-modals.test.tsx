/**
 * Unit tests for the teacher app's containers around the shared create modals (ADR-004).
 * The modals are stubs here; their forms are tested in packages/ui.
 */
import React from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CreateClassModal, CreateStudentModal } from "@kaihle/ui";
import { WorkspaceCreateStudentModal } from "../components/workspace/WorkspaceCreateStudentModal";
import { WorkspaceCreateClassModal } from "../components/workspace/WorkspaceCreateClassModal";

const mockCreateUser = jest.fn();
const mockCreateClass = jest.fn();
jest.mock("@kaihle/api-client", () => ({
  useGrades: () => ({ data: [{ id: "g6", name: "Grade 6", level: 6 }] }),
  useCreateUser: () => ({ mutateAsync: mockCreateUser, isPending: false }),
  useMySchoolCurricula: () => ({ data: [], isLoading: false }),
  useSubjects: () => ({ data: [] }),
  useSchoolStudents: () => ({ data: [], isLoading: false }),
  useCreateClass: () => ({ mutateAsync: mockCreateClass }),
}));

const studentModal = CreateStudentModal as unknown as jest.Mock;
const classModal = CreateClassModal as unknown as jest.Mock;

function lastProps(mock: jest.Mock) {
  return mock.mock.calls[mock.mock.calls.length - 1][0];
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient();
  const invalidate = jest.spyOn(client, "invalidateQueries");
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return { invalidate };
}

beforeEach(() => jest.clearAllMocks());

test("test_workspace_create_student_modal_when_rendered_then_uses_teacher_variant", () => {
  renderWithClient(
    <WorkspaceCreateStudentModal
      open
      onOpenChange={jest.fn()}
      learnerNoun="student"
    />,
  );

  expect(lastProps(studentModal)).toMatchObject({
    variant: "teacher",
    learnerNoun: "student",
    open: true,
    grades: [{ id: "g6", name: "Grade 6", level: 6 }],
  });
});

test("test_workspace_create_student_modal_when_created_then_returns_username_and_refreshes_students", async () => {
  mockCreateUser.mockResolvedValue({ id: "u9", username: "aisha-k7m2" });
  const { invalidate } = renderWithClient(
    <WorkspaceCreateStudentModal
      open
      onOpenChange={jest.fn()}
      learnerNoun="student"
    />,
  );

  const result = await lastProps(studentModal).onSubmit({
    first_name: "Aisha",
  });

  // The modal shows this generated username once.
  expect(result).toEqual({ username: "aisha-k7m2" });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ["teacher", "students"],
  });
});

test("test_workspace_create_class_modal_when_rendered_then_owner_is_class_teacher", () => {
  renderWithClient(
    <WorkspaceCreateClassModal
      isOpen
      onClose={jest.fn()}
      learnerNoun="student"
    />,
  );

  const props = lastProps(classModal);
  expect(props.variant).toBe("teacher");
  // user-1 is the signed-in teacher in the @kaihle/auth mock.
  expect(props.ownerTeacherId).toBe("user-1");
  expect(props.teachers).toBeUndefined();
});

test("test_workspace_create_class_modal_when_created_then_refreshes_teacher_queries", () => {
  const { invalidate } = renderWithClient(
    <WorkspaceCreateClassModal
      isOpen
      onClose={jest.fn()}
      learnerNoun="student"
    />,
  );

  lastProps(classModal).onCreated();

  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["teacher"] });
});

test("test_workspace_modals_when_family_workspace_then_pass_child_noun", () => {
  renderWithClient(
    <>
      <WorkspaceCreateStudentModal
        open
        onOpenChange={jest.fn()}
        learnerNoun="child"
      />
      <WorkspaceCreateClassModal
        isOpen
        onClose={jest.fn()}
        learnerNoun="child"
      />
    </>,
  );

  expect(lastProps(studentModal).learnerNoun).toBe("child");
  expect(lastProps(classModal).learnerNoun).toBe("child");
});
