import { useQuery } from "@tanstack/react-query";
import { apiClient, useAuth } from "@kaihle/auth";
import { learnerNounFor, type LearnerNoun } from "@kaihle/types";

// A self-serve workspace (workspaces plan, D1). Null for a teacher in a real school.
export type WorkspaceType = "TEACHER_WORKSPACE" | "FAMILY";

interface MeWorkspaceFields {
  workspace_type: WorkspaceType | null;
  is_workspace_owner: boolean;
}

export interface WorkspaceContext {
  workspaceType: WorkspaceType | null;
  /** True for the owner of a workspace, who runs its classes and students. */
  isOwner: boolean;
  /** "child" in a family workspace, where the owner is a parent; otherwise "student". */
  learnerNoun: LearnerNoun;
  isLoading: boolean;
}

/**
 * Whether the signed-in teacher owns a workspace. Owner-only controls stay hidden while
 * loading or if the request fails; the backend enforces the same rule
 * (require_school_operator), so hiding is a convenience, not the guard.
 */
export function useWorkspace(): WorkspaceContext {
  const { user } = useAuth();
  const schoolId = user?.school_id ?? null;
  const { data, isLoading } = useQuery({
    queryKey: ["workspace-context", schoolId],
    queryFn: async () => {
      const res = await apiClient.get<MeWorkspaceFields>(
        `/api/v1/schools/${schoolId}/users/me`,
      );
      return res.data;
    },
    enabled: !!schoolId,
    // Workspace type and ownership do not change during a session.
    staleTime: Infinity,
  });

  const workspaceType = data?.workspace_type ?? null;
  return {
    workspaceType,
    isOwner: data?.is_workspace_owner ?? false,
    learnerNoun: learnerNounFor(workspaceType),
    isLoading,
  };
}
