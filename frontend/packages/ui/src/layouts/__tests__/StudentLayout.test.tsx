import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { StudentLayout } from "../StudentLayout";

const defaultProps = {
  activeNav: "home" as const,
  studentName: "Jane Doe",
  gradeName: "Grade 9",
  curriculumName: "Cambridge IGCSE",
  onLogout: jest.fn(),
};

function renderLayout(overrides = {}) {
  return render(
    <MemoryRouter>
      <StudentLayout {...defaultProps} {...overrides}>
        <div data-testid="children">Test Content</div>
      </StudentLayout>
    </MemoryRouter>,
  );
}

describe("StudentLayout", () => {
  it("renders children content", () => {
    renderLayout();
    expect(screen.getByTestId("children")).toBeInTheDocument();
  });

  it("renders sidebar with logo Kaihle", () => {
    renderLayout();
    expect(screen.getByText("Kaihle")).toBeInTheDocument();
  });

  it("renders HOME navigation section", () => {
    renderLayout();
    expect(screen.getByText("Home")).toBeInTheDocument();
  });

  it("renders nav items: Dashboard, Assessments", () => {
    renderLayout();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/student/dashboard",
    );
    expect(screen.getByRole("link", { name: "Assessments" })).toHaveAttribute(
      "href",
      "/student/assessments",
    );
    // My progress is hidden for the MVP; study plans were removed from the product.
    expect(screen.queryByText("My progress")).not.toBeInTheDocument();
    expect(screen.queryByText("Study plans")).not.toBeInTheDocument();
  });

  it("renders student first name in greeting and full name on avatar", () => {
    renderLayout({ studentName: "Jane Doe" });
    expect(screen.getByText(/, Jane/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Jane Doe — open settings" }),
    ).toBeInTheDocument();
  });

  it("renders logout button", () => {
    renderLayout();
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("calls onLogout when logout button is clicked", () => {
    const onLogout = jest.fn();
    renderLayout({ onLogout });
    screen.getByRole("button", { name: "Log out" }).click();
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("renders classes section when classes prop is provided", () => {
    const classes = [
      {
        id: "cls-1",
        name: "Mathematics 9B",
        subjectName: "Mathematics",
        subjectId: "subj-1",
        teacherName: "Ms Patel",
        diagnosticStatus: "COMPLETED" as const,
        diagnosticAttemptId: null,
      },
    ];
    renderLayout({ classes });
    expect(screen.getByText("My Classes")).toBeInTheDocument();
    expect(screen.getByText("Mathematics 9B")).toBeInTheDocument();
  });

  it("renders active nav item with green dot indicator", () => {
    const { container } = renderLayout({ activeNav: "home" });
    const greenDot = container.querySelector(".bg-brand-primary");
    expect(greenDot).toBeInTheDocument();
  });

  it("renders avatar initials from studentName", () => {
    renderLayout({ studentName: "Jane Doe" });
    expect(screen.getByText("JD")).toBeInTheDocument();
  });

  it("handles single name for initials", () => {
    renderLayout({ studentName: "Madonna" });
    expect(screen.getByText("M")).toBeInTheDocument();
  });

  it("shows grade and curriculum in top nav subtitle", () => {
    const { container } = renderLayout({
      gradeName: "Grade 9",
      curriculumName: "Cambridge IGCSE",
    });
    expect(container.textContent).toContain("Grade 9");
    expect(container.textContent).toContain("Cambridge IGCSE");
  });

  it("renders a class with a pending diagnostic as a labelled link", () => {
    const classes = [
      {
        id: "cls-1",
        name: "Chemistry 10A",
        subjectName: "Chemistry",
        subjectId: "subj-2",
        teacherName: "Mr Okafor",
        diagnosticStatus: "PENDING" as const,
        diagnosticAttemptId: null,
      },
    ];
    renderLayout({ classes });
    expect(screen.getByText("Chemistry 10A")).toBeInTheDocument();
    expect(screen.getByLabelText(/Chemistry 10A/)).toBeInTheDocument();
  });
});
