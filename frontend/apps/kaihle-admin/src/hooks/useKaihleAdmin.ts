import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@kaihle/auth";

/** Kind of tenant: a real school, or a self-serve workspace (backend `SchoolType`). */
export type SchoolType = "SCHOOL" | "TEACHER_WORKSPACE" | "FAMILY";

export interface School {
  id: string;
  name: string;
  slug: string;
  country: string;
  city: string;
  timezone: string;
  plan_tier: string;
  subscription_status: "ACTIVE" | "TRIAL" | "SUSPENDED";
  joined: string;
  type: SchoolType;
  trial_expires_at: string | null;
  trial_end_date: string | null;
  teacher_count: number;
  student_count: number;
  parent_count: number;
  admin_user_id: string | null;
  admin_email: string | null;
}

/** GET /api/v1/platform/stats. Tenant counts are active rows only, split by `SchoolType`. */
export interface PlatformStats {
  /** Real schools (type SCHOOL) only; workspaces are counted separately. */
  total_schools: number;
  total_teacher_workspaces: number;
  total_family_workspaces: number;
  total_active_students: number;
  total_teachers: number;
  assessments_completed_last_7_days: number;
  generated_at: string;
  mrr: number;
  mrr_growth: number;
  uptime?: number;
  latency_ms?: number;
}

export interface RecentActivity {
  id: string;
  type: string;
  description: string;
  timestamp: string;
}

export interface SchoolAnalytics {
  teacher_count: number;
  student_count: number;
  parent_count: number;
  onboarding_percentage: number;
  onboarded_students: number;
  total_students: number;
  assessments_completed: number;
  avg_mastery: number;
}

export interface SchoolsResponse {
  schools: School[];
}

export function usePlatformStats() {
  return useQuery({
    queryKey: ["platform", "stats"],
    queryFn: async () => {
      const response = await apiClient.get("/api/v1/platform/stats");
      return response.data as PlatformStats;
    },
  });
}

export function useAdminSchools(params?: {
  page_size?: number;
  status?: string;
  type?: SchoolType;
}) {
  return useQuery({
    queryKey: ["admin", "schools", params],
    queryFn: async () => {
      const response = await apiClient.get("/api/v1/schools", { params });
      return response.data as SchoolsResponse;
    },
  });
}

export function useRecentActivity() {
  return useQuery({
    queryKey: ["admin", "activity"],
    queryFn: async () => {
      const response = await apiClient.get("/api/v1/admin/recent-activity");
      return response.data as RecentActivity[];
    },
  });
}

export function useAdminSchool(schoolId: string) {
  return useQuery({
    queryKey: ["admin", "school", schoolId],
    queryFn: async () => {
      const response = await apiClient.get(`/api/v1/schools/${schoolId}`);
      return response.data as School;
    },
    enabled: !!schoolId,
  });
}

export function useSchoolAnalytics(schoolId: string) {
  return useQuery({
    queryKey: ["admin", "school", schoolId, "analytics"],
    queryFn: async () => {
      const response = await apiClient.get(
        `/api/v1/admin/schools/${schoolId}/analytics`,
      );
      return response.data as SchoolAnalytics;
    },
    enabled: !!schoolId,
  });
}

export function useCreateSchool() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      name: string;
      slug: string;
      country: string;
      city: string;
      timezone: string;
      plan_tier: string;
      admin_email: string;
      admin_first_name: string;
      admin_last_name: string;
      admin_password?: string;
    }) => {
      const response = await apiClient.post("/api/v1/schools", data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "schools"] });
    },
  });
}

export function useUpdateSchool() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      id: string;
      data: {
        name?: string;
        country?: string;
        city?: string;
        timezone?: string;
        is_active?: boolean;
      };
    }) => {
      const response = await apiClient.patch(
        `/api/v1/schools/${payload.id}`,
        payload.data,
      );
      return response.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "school", variables.id],
      });
      queryClient.invalidateQueries({ queryKey: ["admin", "schools"] });
    },
  });
}

export function useUpdateSchoolAdminPassword() {
  return useMutation({
    mutationFn: async (payload: {
      schoolId: string;
      userId: string;
      password: string;
    }) => {
      const response = await apiClient.patch(
        `/api/v1/schools/${payload.schoolId}/users/${payload.userId}`,
        { password: payload.password },
      );
      return response.data;
    },
  });
}

// ---------------------------------------------------------------------------
// School curriculum hooks
// ---------------------------------------------------------------------------

export interface SchoolCurriculum {
  curriculum_id: string;
  curriculum_name: string;
  curriculum_code: string;
  curriculum_description: string | null;
  is_primary: boolean;
  adopted_at: string;
}

export interface GlobalCurriculum {
  id: string;
  name: string;
  code: string;
  description: string | null;
  is_active: boolean;
}

export function useSchoolCurricula(schoolId: string) {
  return useQuery({
    queryKey: ["admin", "school", schoolId, "curricula"],
    queryFn: async () => {
      const response = await apiClient.get(
        `/api/v1/schools/${schoolId}/curricula`,
      );
      return response.data as SchoolCurriculum[];
    },
    enabled: !!schoolId,
  });
}

export function useAllCurricula() {
  return useQuery({
    queryKey: ["curricula"],
    queryFn: async () => {
      const response = await apiClient.get("/api/v1/curricula");
      return response.data as GlobalCurriculum[];
    },
  });
}

export function useAddSchoolCurriculum(schoolId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      curriculum_id: string;
      is_primary: boolean;
    }) => {
      const response = await apiClient.post(
        `/api/v1/schools/${schoolId}/curricula`,
        data,
      );
      return response.data as SchoolCurriculum;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "school", schoolId, "curricula"],
      });
    },
  });
}

export function useRemoveSchoolCurriculum(schoolId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (curriculumId: string) => {
      await apiClient.delete(
        `/api/v1/schools/${schoolId}/curricula/${curriculumId}`,
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "school", schoolId, "curricula"],
      });
    },
    onError: (error) => {
      console.error("Failed to remove curriculum:", error);
    },
  });
}

export function useSetPrimarySchoolCurriculum(schoolId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (curriculumId: string) => {
      const response = await apiClient.patch(
        `/api/v1/schools/${schoolId}/curricula/${curriculumId}/primary`,
      );
      return response.data as SchoolCurriculum;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "school", schoolId, "curricula"],
      });
    },
    onError: (error) => {
      console.error("Failed to set primary curriculum:", error);
    },
  });
}

// ---------------------------------------------------------------------------
// School admin management hooks
// ---------------------------------------------------------------------------

export interface SchoolAdmin {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  permissions: Record<string, boolean> | null;
}

export function useSchoolAdmins(schoolId: string) {
  return useQuery({
    queryKey: ["admin", "school", schoolId, "admins"],
    queryFn: async () => {
      const response = await apiClient.get(
        `/api/v1/schools/${schoolId}/users`,
        { params: { role: "SCHOOL_ADMIN", page_size: 50 } },
      );
      return response.data.users as SchoolAdmin[];
    },
    enabled: !!schoolId,
  });
}

export function useCreateSchoolAdmin(schoolId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      email: string;
      first_name: string;
      last_name: string;
      password: string;
    }) => {
      const response = await apiClient.post(
        `/api/v1/schools/${schoolId}/users`,
        { ...data, role: "SCHOOL_ADMIN" },
      );
      return response.data as SchoolAdmin;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "school", schoolId, "admins"],
      });
    },
  });
}

export function useUpdateAdminPermissions(schoolId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      userId: string;
      permissions: Record<string, boolean>;
    }) => {
      const response = await apiClient.patch(
        `/api/v1/schools/${schoolId}/users/${payload.userId}/permissions`,
        { permissions: payload.permissions },
      );
      return response.data as SchoolAdmin;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "school", schoolId, "admins"],
      });
    },
  });
}

export function useExtendTrial() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      id: string;
      data: { days: number; reason: string };
    }) => {
      const response = await apiClient.post(
        `/api/v1/schools/${payload.id}/extend-trial`,
        payload.data,
      );
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "schools"] });
    },
  });
}
