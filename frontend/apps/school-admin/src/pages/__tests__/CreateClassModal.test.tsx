/**
 * Unit tests for the school-admin CreateClassModal container.
 * The form itself is tested in packages/ui (CreateClassModal.test.tsx); this checks that the
 * container hands it the school's data, reloads grades and subjects for the chosen
 * curriculum, and wires submit to the create-class mutation (ADR-004).
 */
import "@testing-library/jest-dom";
import { act, render } from "@testing-library/react";
import { CreateClassModal as SharedCreateClassModal } from "@kaihle/ui";
import { CreateClassModal } from "../CreateClassModal";
import {
  useCreateClass,
  useGrades,
  useMySchoolCurricula,
  useSchoolStudents,
  useSchoolUsers,
  useSubjects,
} from "../../hooks/useSchoolAdmin";

jest.mock("../../hooks/useSchoolAdmin");

const mockedShared = SharedCreateClassModal as unknown as jest.Mock;
const mutateAsync = jest.fn();

function query<T>(data: T, isLoading = false) {
  return { data, isLoading } as never;
}

function lastProps() {
  return mockedShared.mock.calls[mockedShared.mock.calls.length - 1][0];
}

function renderContainer() {
  const onClose = jest.fn();
  const onCreated = jest.fn();
  render(<CreateClassModal isOpen onClose={onClose} onCreated={onCreated} />);
  return { onClose, onCreated };
}

beforeEach(() => {
  jest.clearAllMocks();
  (useMySchoolCurricula as jest.Mock).mockReturnValue(
    query([{ curriculum_id: "cur1", curriculum_name: "Cambridge" }]),
  );
  (useGrades as jest.Mock).mockReturnValue(query(undefined));
  (useSubjects as jest.Mock).mockReturnValue(query(undefined));
  (useSchoolUsers as jest.Mock).mockReturnValue(query([], true));
  (useSchoolStudents as jest.Mock).mockReturnValue(query([]));
  (useCreateClass as jest.Mock).mockReturnValue({ mutateAsync });
});

test("test_create_class_container_when_rendered_then_passes_school_data_and_callbacks", () => {
  const { onClose, onCreated } = renderContainer();

  expect(lastProps()).toMatchObject({
    isOpen: true,
    onClose,
    onCreated,
    curricula: [{ curriculum_id: "cur1", curriculum_name: "Cambridge" }],
    curriculaLoading: false,
    curriculumId: "",
    teachers: [],
    teachersLoading: true,
    students: [],
  });
  expect(useSchoolUsers).toHaveBeenCalledWith("TEACHER");
});

test("test_create_class_container_when_no_curriculum_then_loads_unfiltered_grades_and_subjects", () => {
  renderContainer();

  expect(useGrades).toHaveBeenLastCalledWith(undefined);
  expect(useSubjects).toHaveBeenLastCalledWith(undefined);
});

test("test_create_class_container_when_curriculum_chosen_then_loads_its_grades_and_subjects", () => {
  renderContainer();

  act(() => lastProps().onCurriculumChange("cur1"));

  expect(lastProps().curriculumId).toBe("cur1");
  expect(useGrades).toHaveBeenLastCalledWith("cur1");
  expect(useSubjects).toHaveBeenLastCalledWith("cur1");
});

test("test_create_class_container_when_modal_submits_then_calls_create_class", async () => {
  mutateAsync.mockResolvedValue({ id: "c1" });
  const payload = {
    name: "Maths 9B",
    subject_id: "sub1",
    grade_id: "g9",
    curriculum_id: "cur1",
    teacher_id: "t1",
    academic_year: "2026-2027",
  };
  renderContainer();

  await lastProps().onSubmit(payload);

  expect(mutateAsync).toHaveBeenCalledWith(payload);
});

test("test_create_class_container_when_create_fails_then_rejects_so_modal_shows_error", async () => {
  const error = new Error("Request failed with status code 409");
  mutateAsync.mockRejectedValue(error);
  renderContainer();

  await expect(lastProps().onSubmit({})).rejects.toBe(error);
});
