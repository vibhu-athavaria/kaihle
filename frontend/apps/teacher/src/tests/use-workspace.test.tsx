/**
 * Unit tests for useWorkspace: reads workspace ownership from /users/me.
 */
import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { apiClient } from "@kaihle/auth";
import { useWorkspace } from "../hooks/useWorkspace";

const mockGet = apiClient.get as jest.Mock;

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => mockGet.mockReset());

test("test_use_workspace_when_owner_then_reports_type_and_ownership", async () => {
  mockGet.mockResolvedValue({
    data: { workspace_type: "TEACHER_WORKSPACE", is_workspace_owner: true },
  });

  const { result } = renderHook(() => useWorkspace(), { wrapper });

  await waitFor(() => expect(result.current.isOwner).toBe(true));
  expect(result.current.workspaceType).toBe("TEACHER_WORKSPACE");
  expect(result.current.learnerNoun).toBe("student");
  expect(mockGet).toHaveBeenCalledWith("/api/v1/schools/school-1/users/me");
});

test("test_use_workspace_when_family_owner_then_learner_noun_is_child", async () => {
  mockGet.mockResolvedValue({
    data: { workspace_type: "FAMILY", is_workspace_owner: true },
  });

  const { result } = renderHook(() => useWorkspace(), { wrapper });

  await waitFor(() => expect(result.current.learnerNoun).toBe("child"));
  expect(result.current.workspaceType).toBe("FAMILY");
});

test("test_use_workspace_when_real_school_teacher_then_not_owner", async () => {
  mockGet.mockResolvedValue({
    data: { workspace_type: null, is_workspace_owner: false },
  });

  const { result } = renderHook(() => useWorkspace(), { wrapper });

  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.isOwner).toBe(false);
  expect(result.current.workspaceType).toBeNull();
});

test("test_use_workspace_when_request_fails_then_owner_controls_stay_hidden", async () => {
  mockGet.mockRejectedValue(new Error("500"));

  const { result } = renderHook(() => useWorkspace(), { wrapper });

  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.isOwner).toBe(false);
});
