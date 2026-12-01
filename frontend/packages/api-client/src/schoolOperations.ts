// Data hooks for school operations: creating classes and students in the caller's school.
//
// Shared by the school-admin app and, in a teacher or family workspace, by the workspace
// owner in the teacher app (ADR-004). The backend decides who may call each endpoint
// (require_school_operator); these hooks only read school_id from the signed-in user.
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, useAuthStore } from "@kaihle/auth";
import { UserRole, type UserRole as UserRoleType } from "@kaihle/types";

// ── types ────────────────────────────────────────────────────────────────────

export interface SchoolUser {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRoleType;
  status: "ACTIVE" | "INVITED" | "INACTIVE";
  grade_level?: number | null;
}

export interface StudentListItem {
  id: string;
  first_name: string;
  last_name: string;
  // Null for a username-only student (backend StudentListItem.email is optional).
  email: string | null;
  username: string | null;
  is_active: boolean;
  last_login_at: string | null;
  worst_mastery: number | null;
  class_count: number;
  needs_work_class_count: number;
  diagnostic_completed: boolean;
  grade_level: number | null;
  grade_name: string | null;
}

export interface Grade {
  id: string;
  name: string;
  level: number;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
}

export interface SchoolCurriculumItem {
  curriculum_id: string;
  curriculum_name: string;
  curriculum_code: string;
  curriculum_description: string | null;
  is_primary: boolean;
  adopted_at: string;
}

export interface UserDirectCreatePayload {
  first_name: string;
  last_name: string;
  email?: string;
  username?: string;
  password: string;
  role: "STUDENT" | "TEACHER" | "PARENT";
  age?: number;
  grade_id?: string;
  class_ids?: string[];
  student_ids?: string[];
}

export interface CreateClassPayload {
  name: string;
  grade_id: string;
  subject_id: string;
  curriculum_id: string;
  teacher_id: string;
  academic_year: string;
  student_ids?: string[];
}

// ── queries ──────────────────────────────────────────────────────────────────

export function useSchoolStudents(showInactive: boolean = false) {
  const schoolId = useAuthStore((state) => state.user?.school_id);
  return useQuery({
    queryKey: ["school", "students-list", schoolId, showInactive],
    queryFn: async () => {
      const params = new URLSearchParams({ role: "STUDENT", page_size: "500" });
      if (showInactive) params.set("is_active", "false");
      const res = await apiClient.get(
        `/api/v1/schools/${schoolId}/users?${params}`,
      );
      const raw = res.data?.users ?? res.data;
      return raw as StudentListItem[];
    },
    enabled: !!schoolId,
  });
}

export function useSchoolUsers(
  role:
    | typeof UserRole.TEACHER
    | typeof UserRole.STUDENT
    | typeof UserRole.PARENT,
  showInactive: boolean = false,
) {
  const schoolId = useAuthStore((state) => state.user?.school_id);
  return useQuery({
    queryKey: ["school", "users", role, schoolId, showInactive],
    queryFn: async () => {
      const params = new URLSearchParams({ role, page_size: "500" });
      if (showInactive) params.set("is_active", "false");
      const res = await apiClient.get(
        `/api/v1/schools/${schoolId}/users?${params}`,
      );
      const rawUsers = res.data?.users ?? res.data;

      const users: SchoolUser[] = (rawUsers || []).map(
        (user: {
          id: string;
          email: string;
          first_name: string;
          last_name: string;
          role: string;
          is_active: boolean;
          grade_level?: number | null;
        }) => ({
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
          status: user.is_active ? ("ACTIVE" as const) : ("INACTIVE" as const),
          grade_level: user.grade_level ?? null,
        }),
      );

      return users;
    },
    enabled: !!schoolId,
  });
}

export function useMySchoolCurricula() {
  const schoolId = useAuthStore((state) => state.user?.school_id);
  return useQuery({
    queryKey: ["school", "curricula", schoolId],
    queryFn: async () => {
      const res = await apiClient.get(`/api/v1/schools/${schoolId}/curricula`);
      return res.data as SchoolCurriculumItem[];
    },
    enabled: !!schoolId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useGrades(curriculumId?: string) {
  return useQuery({
    queryKey: ["grades", curriculumId ?? "all"],
    queryFn: async () => {
      const url = curriculumId
        ? `/api/v1/grades?curriculum_id=${curriculumId}`
        : "/api/v1/grades";
      const res = await apiClient.get(url);
      return res.data as Grade[];
    },
    staleTime: Infinity,
    // Only fire the curriculum-filtered query once a curriculum is actually selected.
    // Without this guard the hook immediately fetches ALL grades on mount (curriculumId=undefined)
    // and the curriculum-specific fetch fires correctly on selection anyway.
    enabled: curriculumId ? !!curriculumId : true,
  });
}

export function useSubjects(curriculumId?: string) {
  return useQuery({
    queryKey: ["subjects", curriculumId ?? "all"],
    queryFn: async () => {
      const url = curriculumId
        ? `/api/v1/subjects?curriculum_id=${curriculumId}`
        : "/api/v1/subjects";
      const res = await apiClient.get(url);
      return res.data as Subject[];
    },
    staleTime: Infinity,
  });
}

// ── mutations ────────────────────────────────────────────────────────────────

export function useCreateUser() {
  const schoolId = useAuthStore((state) => state.user?.school_id);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: UserDirectCreatePayload) => {
      if (!schoolId) throw new Error("No school_id for current user");
      const res = await apiClient.post(
        `/api/v1/schools/${schoolId}/users/create`,
        data,
      );
      return res.data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["school", "users"] }),
        queryClient.invalidateQueries({
          queryKey: ["school", "students-list"],
        }),
      ]);
    },
  });
}

export function useCreateClass() {
  const schoolId = useAuthStore((state) => state.user?.school_id);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: CreateClassPayload) => {
      if (!schoolId) throw new Error("No school_id for current user");
      const res = await apiClient.post(
        `/api/v1/schools/${schoolId}/classes`,
        data,
      );
      return res.data as { id: string; name: string; academic_year: string };
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["school", "classes"] }),
  });
}
