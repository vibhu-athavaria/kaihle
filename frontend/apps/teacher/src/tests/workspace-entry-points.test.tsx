/**
 * Unit tests for the workspace owner's entry points on the Classes and Students pages.
 * Owners create classes and add students; teachers in a real school do not.
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { ClassesPage } from "../pages/classes/ClassesPage";
import { MyStudentsPage } from "../pages/MyStudents";

let mockIsOwner = false;
let mockIsFamily = false;
jest.mock("../hooks/useWorkspace", () => ({
  useWorkspace: () => ({
    isOwner: mockIsOwner,
    workspaceType: mockIsFamily
      ? "FAMILY"
      : mockIsOwner
        ? "TEACHER_WORKSPACE"
        : null,
    learnerNoun: mockIsFamily ? "child" : "student",
    isLoading: false,
  }),
}));

let mockClasses: Array<Record<string, unknown>> = [];
jest.mock("../hooks/useTeacherClasses", () => ({
  useTeacherClasses: () => ({ data: mockClasses, isLoading: false }),
}));
jest.mock("../hooks/useTeacherStudents", () => ({
  useTeacherStudents: () => ({ data: [], isLoading: false }),
}));
jest.mock("../pages/dashboard/ClassCard", () => ({
  ClassCard: ({ className }: { className: string }) => <div>{className}</div>,
  ClassCardSkeleton: () => null,
}));
jest.mock("../components/students/StudentListTable", () => ({
  StudentListTable: ({ learnerNoun }: { learnerNoun: string }) => (
    <div>table noun: {learnerNoun}</div>
  ),
}));
jest.mock("../components/workspace/WorkspaceCreateClassModal", () => ({
  WorkspaceCreateClassModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div>Create class modal</div> : null,
}));
jest.mock("../components/workspace/WorkspaceCreateStudentModal", () => ({
  WorkspaceCreateStudentModal: ({
    open,
    learnerNoun,
  }: {
    open: boolean;
    learnerNoun: string;
  }) => (open ? <div>Add {learnerNoun} modal</div> : null),
}));

beforeEach(() => {
  mockIsOwner = false;
  mockIsFamily = false;
  mockClasses = [];
});

describe("ClassesPage", () => {
  test("test_classes_page_when_owner_has_no_classes_then_offers_create_class", () => {
    mockIsOwner = true;
    render(<ClassesPage />);

    expect(
      screen.getByText("Create your first class to start setting assessments."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create class" }));
    expect(screen.getByText("Create class modal")).toBeInTheDocument();
  });

  test("test_classes_page_when_owner_has_classes_then_create_class_in_header", () => {
    mockIsOwner = true;
    mockClasses = [{ id: "c1", name: "Maths at home" }];
    render(<ClassesPage />);

    expect(screen.getByText("Maths at home")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create class" }),
    ).toBeInTheDocument();
  });

  test("test_classes_page_when_school_teacher_then_no_create_class", () => {
    render(<ClassesPage />);

    expect(
      screen.getByText(
        "Classes will appear here once your school admin creates them.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Create class" }),
    ).not.toBeInTheDocument();
  });
});

describe("MyStudentsPage", () => {
  test("test_students_page_when_owner_then_add_student_opens_modal", () => {
    mockIsOwner = true;
    render(<MyStudentsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Add student" }));

    expect(screen.getByText("Add student modal")).toBeInTheDocument();
  });

  test("test_students_page_when_school_teacher_then_no_add_student", () => {
    render(<MyStudentsPage />);

    expect(
      screen.queryByRole("button", { name: "Add student" }),
    ).not.toBeInTheDocument();
  });

  test("test_students_page_when_family_owner_then_says_children", () => {
    mockIsOwner = true;
    mockIsFamily = true;
    render(<MyStudentsPage />);

    expect(
      screen.getByRole("heading", { name: "Children" }),
    ).toBeInTheDocument();
    expect(screen.getByText("table noun: child")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add child" }));
    expect(screen.getByText("Add child modal")).toBeInTheDocument();
  });
});
