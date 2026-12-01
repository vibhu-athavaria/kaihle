import { useMutation, useQuery } from "@tanstack/react-query";
import { apiClient } from "@kaihle/auth";

export type WorkspaceKind = "teacher" | "family";

export interface SignupCurriculumOption {
  id: string;
  name: string;
  code: string;
}

/** Body of POST /api/v1/auth/signup/workspace (backend WorkspaceSignupRequest). */
export interface WorkspaceSignupPayload {
  kind: WorkspaceKind;
  first_name: string;
  last_name: string;
  email: string;
  country: string;
  timezone: string;
  city?: string;
  curriculum_id: string;
  captcha_token: string;
}

/**
 * GET /api/v1/auth/signup/curricula — public. 404 means signup is switched off
 * (WORKSPACE_SIGNUP_ENABLED), so it is not retried. `enabled` lets the page skip the
 * call when it cannot offer signup anyway.
 */
export function useSignupCurricula(enabled: boolean) {
  return useQuery<SignupCurriculumOption[]>({
    queryKey: ["signup", "curricula"],
    queryFn: async () => {
      const res = await apiClient.get<SignupCurriculumOption[]>(
        "/api/v1/auth/signup/curricula",
      );
      return res.data;
    },
    enabled,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

/** POST /api/v1/auth/signup/workspace — always 202 with the same message on success. */
export function useWorkspaceSignup() {
  return useMutation({
    mutationFn: async (payload: WorkspaceSignupPayload) => {
      const res = await apiClient.post<{ message: string }>(
        "/api/v1/auth/signup/workspace",
        payload,
      );
      return res.data;
    },
  });
}
