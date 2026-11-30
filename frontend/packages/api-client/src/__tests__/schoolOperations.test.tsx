/**
 * Tests for the shared school-operation hooks (ADR-004).
 * The HTTP client and the auth store are mocked; React Query runs for real.
 */
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiClient, useAuthStore } from "@kaihle/auth";
import { UserRole } from "@kaihle/types";
import {
  useCreateClass,
  useCreateUser,
  useGrades,
  useMySchoolCurricula,
  useSchoolStudents,
  useSchoolUsers,
} from "../schoolOperations";

jest.mock("@kaihle/auth", () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
  useAuthStore: jest.fn(),
}));

const mockGet = apiClient.get as jest.Mock;
const mockPost = apiClient.post as jest.Mock;
const mockUseAuthStore = useAuthStore as unknown as jest.Mock;

function signedIn(schoolId: string | null) {
  mockUseAuthStore.mockImplementation(
    (selector: (s: { user: { school_id: string | null } }) => unknown) =>
      selector({ user: { school_id: schoolId } }),
  );
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = jest.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { wrapper, invalidate };
}

beforeEach(() => {
  jest.clearAllMocks();
  signedIn("school-1");
});

test("test_use_school_students_when_signed_in_then_lists_students_of_own_school", async () => {
  mockGet.mockResolvedValue({ data: { users: [{ id: "s1" }] } });
  const { wrapper } = setup();

  const { result } = renderHook(() => useSchoolStudents(), { wrapper });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(mockGet).toHaveBeenCalledWith(
    "/api/v1/schools/school-1/users?role=STUDENT&page_size=500",
  );
  expect(result.current.data).toEqual([{ id: "s1" }]);
});

test("test_use_school_users_when_teachers_requested_then_maps_active_flag_to_status", async () => {
  mockGet.mockResolvedValue({
    data: {
      users: [
        {
          id: "t1",
          email: "t@x.com",
          first_name: "T",
          last_name: "One",
          role: "TEACHER",
          is_active: false,
        },
      ],
    },
  });
  const { wrapper } = setup();

  const { result } = renderHook(() => useSchoolUsers(UserRole.TEACHER), {
    wrapper,
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data?.[0]).toMatchObject({
    id: "t1",
    status: "INACTIVE",
    grade_level: null,
  });
});

test("test_use_my_school_curricula_when_no_school_then_does_not_fetch", () => {
  signedIn(null);
  const { wrapper } = setup();

  const { result } = renderHook(() => useMySchoolCurricula(), { wrapper });

  expect(result.current.fetchStatus).toBe("idle");
  expect(mockGet).not.toHaveBeenCalled();
});

test("test_use_grades_when_curriculum_given_then_filters_by_curriculum", async () => {
  mockGet.mockResolvedValue({ data: [] });
  const { wrapper } = setup();

  const { result } = renderHook(() => useGrades("cur-1"), { wrapper });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(mockGet).toHaveBeenCalledWith("/api/v1/grades?curriculum_id=cur-1");
});

test("test_use_create_user_when_created_then_posts_to_own_school_and_refreshes_lists", async () => {
  mockPost.mockResolvedValue({ data: { id: "u1" } });
  const { wrapper, invalidate } = setup();
  const payload = {
    first_name: "A",
    last_name: "B",
    password: "Secure123!",
    role: "STUDENT" as const,
  };

  const { result } = renderHook(() => useCreateUser(), { wrapper });
  await act(() => result.current.mutateAsync(payload));

  expect(mockPost).toHaveBeenCalledWith(
    "/api/v1/schools/school-1/users/create",
    payload,
  );
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["school", "users"] });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ["school", "students-list"],
  });
});

test("test_use_create_user_when_no_school_then_rejects_without_request", async () => {
  signedIn(null);
  const { wrapper } = setup();

  const { result } = renderHook(() => useCreateUser(), { wrapper });

  await expect(
    result.current.mutateAsync({
      first_name: "A",
      last_name: "B",
      password: "Secure123!",
      role: "STUDENT",
    }),
  ).rejects.toThrow("No school_id for current user");
  expect(mockPost).not.toHaveBeenCalled();
});

test("test_use_create_class_when_created_then_posts_to_own_school_and_refreshes_classes", async () => {
  mockPost.mockResolvedValue({
    data: { id: "c1", name: "Maths", academic_year: "2026-2027" },
  });
  const { wrapper, invalidate } = setup();
  const payload = {
    name: "Maths",
    grade_id: "g1",
    subject_id: "sub1",
    curriculum_id: "cur1",
    teacher_id: "t1",
    academic_year: "2026-2027",
  };

  const { result } = renderHook(() => useCreateClass(), { wrapper });
  const created = await act(() => result.current.mutateAsync(payload));

  expect(mockPost).toHaveBeenCalledWith(
    "/api/v1/schools/school-1/classes",
    payload,
  );
  expect(created).toEqual({
    id: "c1",
    name: "Maths",
    academic_year: "2026-2027",
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["school", "classes"] });
});
