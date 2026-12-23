import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AdminSchools } from "../pages/AdminSchools";
import { apiClient } from "@kaihle/auth";
import type { School } from "../hooks/useKaihleAdmin";

const mockGet = apiClient.get as jest.Mock;

function makeSchool(overrides: Partial<School> = {}): School {
  return {
    id: "school-1",
    name: "Green School",
    slug: "green-school",
    country: "Indonesia",
    city: "Bali",
    timezone: "Asia/Makassar",
    plan_tier: "starter",
    subscription_status: "ACTIVE",
    joined: "2026-11-01T00:00:00Z",
    type: "SCHOOL",
    trial_expires_at: null,
    trial_end_date: null,
    teacher_count: 0,
    student_count: 0,
    parent_count: 0,
    admin_user_id: null,
    admin_email: null,
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminSchools />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockGet.mockReset();
});

test("test_admin_schools_when_rows_have_types_then_each_row_shows_its_type", async () => {
  mockGet.mockResolvedValue({
    data: {
      schools: [
        makeSchool(),
        makeSchool({
          id: "ws-1",
          name: "Ms Rao",
          type: "TEACHER_WORKSPACE",
        }),
        makeSchool({ id: "ws-2", name: "The Lees", type: "FAMILY" }),
      ],
    },
  });

  renderPage();

  const table = await screen.findByRole("table");
  expect(table).toHaveTextContent("Teacher workspace");
  expect(table).toHaveTextContent("Family");
  expect(table).toHaveTextContent("School");
});

test("test_admin_schools_when_families_tab_clicked_then_requests_family_type", async () => {
  mockGet.mockResolvedValue({ data: { schools: [makeSchool()] } });

  renderPage();
  await screen.findByRole("table");

  const typeGroup = screen.getByRole("group", { name: "Filter by type" });
  const familiesTab = screen.getByRole("button", { name: "Families" });
  expect(typeGroup).toContainElement(familiesTab);
  fireEvent.click(familiesTab);

  await waitFor(() =>
    expect(mockGet).toHaveBeenLastCalledWith("/api/v1/schools", {
      params: { page_size: 50, status: undefined, type: "FAMILY" },
    }),
  );
  expect(familiesTab).toHaveAttribute("aria-pressed", "true");
});

test("test_admin_schools_when_all_types_then_no_type_param", async () => {
  mockGet.mockResolvedValue({ data: { schools: [makeSchool()] } });

  renderPage();
  await screen.findByRole("table");

  expect(mockGet).toHaveBeenCalledWith("/api/v1/schools", {
    params: { page_size: 50, status: undefined, type: undefined },
  });
});

test("test_admin_schools_when_family_filter_empty_then_names_families_in_empty_state", async () => {
  mockGet.mockImplementation(
    (_url: string, config: { params: { type?: string } }) =>
      Promise.resolve({
        data: {
          schools: config.params.type === "FAMILY" ? [] : [makeSchool()],
        },
      }),
  );

  renderPage();
  await screen.findByRole("table");
  fireEvent.click(screen.getByRole("button", { name: "Families" }));

  expect(await screen.findByText("No families found")).toBeInTheDocument();
});
