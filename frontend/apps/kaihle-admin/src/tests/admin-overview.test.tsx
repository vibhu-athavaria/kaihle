import React from "react";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AdminOverview } from "../pages/AdminOverview";
import { apiClient } from "@kaihle/auth";
import type { PlatformStats } from "../hooks/useKaihleAdmin";

const mockGet = apiClient.get as jest.Mock;

function makeStats(overrides: Partial<PlatformStats> = {}): PlatformStats {
  return {
    total_schools: 4,
    total_teacher_workspaces: 7,
    total_family_workspaces: 2,
    total_active_students: 130,
    total_teachers: 25,
    assessments_completed_last_7_days: 40,
    generated_at: "2026-12-23T00:00:00Z",
    mrr: 0,
    mrr_growth: 0,
    ...overrides,
  };
}

// Each endpoint the page calls gets the shape its hook expects: recent
// activity is an array, the schools list is a paged object.
function mockApi(stats: PlatformStats) {
  const responses: Record<string, unknown> = {
    "/api/v1/platform/stats": stats,
    "/api/v1/admin/recent-activity": [],
  };
  mockGet.mockImplementation((url: string) =>
    Promise.resolve({ data: responses[url] ?? { schools: [] } }),
  );
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminOverview />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// Labels like "Schools" also appear in the sidebar nav, so match on the
// card's data-kpi attribute rather than on visible text alone.
function kpiCard(label: string): HTMLElement {
  const card = document.querySelector(`[data-kpi="${label}"]`);
  if (!(card instanceof HTMLElement)) throw new Error(`no KPI card ${label}`);
  return card;
}

beforeEach(() => {
  mockGet.mockReset();
});

test("test_admin_overview_when_stats_loaded_then_schools_card_counts_real_schools_only", async () => {
  mockApi(makeStats());

  renderPage();

  await screen.findByText("Workspaces");
  expect(within(kpiCard("Schools")).getByText("4")).toBeInTheDocument();
});

test("test_admin_overview_when_stats_loaded_then_workspaces_card_shows_total_and_split", async () => {
  mockApi(makeStats());

  renderPage();

  await screen.findByText("Workspaces");
  const card = kpiCard("Workspaces");
  expect(within(card).getByText("9")).toBeInTheDocument();
  expect(card).toHaveTextContent("7 teachers · 2 families");
});

test("test_admin_overview_when_stats_loaded_then_students_card_shows_active_students", async () => {
  mockApi(makeStats({ total_active_students: 130 }));

  renderPage();

  await screen.findByText("Workspaces");
  expect(within(kpiCard("Students")).getByText("130")).toBeInTheDocument();
});

test("test_admin_overview_when_one_of_each_workspace_then_singular_labels", async () => {
  mockApi(
    makeStats({ total_teacher_workspaces: 1, total_family_workspaces: 1 }),
  );

  renderPage();

  await screen.findByText("Workspaces");
  expect(kpiCard("Workspaces")).toHaveTextContent("1 teacher · 1 family");
});
