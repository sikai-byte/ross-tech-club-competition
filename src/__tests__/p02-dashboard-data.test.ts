import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedContext } from "@/lib/auth/session";
import { APPROVED_MILESTONES_DEFAULTS, DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { loadDashboardData } from "@/lib/data/dashboard";
import { createServerSupabaseClient } from "@/lib/supabase/server";

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn() }));

const ctx: AuthenticatedContext = {
  userId: "student-synthetic",
  email: "student.synthetic@umich.edu",
  roles: ["participant"],
  mfaLevel: "aal1",
};

function query(data: unknown, error: Error | null = null) {
  const response = { data, error };
  return Object.assign(Promise.resolve(response), {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(response),
  });
}

function useMilestoneQuery(milestones: ReturnType<typeof query>) {
  const from = vi.fn((name: string) => name === "milestones" ? milestones : query(null));
  vi.mocked(createServerSupabaseClient)
    .mockResolvedValue({ from } as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>);
}

afterEach(() => vi.resetAllMocks());

describe("dashboard milestones", () => {
  it.each([[], null] as const)("shows the approved timeline when Supabase has no approved rows (%j)", async (rows) => {
    useMilestoneQuery(query(rows));
    expect((await loadDashboardData(ctx)).milestones).toEqual(APPROVED_MILESTONES_DEFAULTS);
  });

  it("uses event-scoped approved milestones when Supabase has published rows", async () => {
    const milestones = query([{
      id: "published-milestone",
      title: "Published milestone",
      starts_at: null,
      ends_at: null,
      display_label: "Date to be announced",
      location: null,
      external_url: null,
      sort_order: 10,
    }]);
    useMilestoneQuery(milestones);

    expect((await loadDashboardData(ctx)).milestones).toMatchObject([
      { id: "published-milestone", eventId: DEFAULT_EVENT_ID, publicationStatus: "approved" },
    ]);
    expect(milestones.eq.mock.calls).toEqual([
      ["event_id", DEFAULT_EVENT_ID], ["publication_status", "approved"],
    ]);
  });

  it("does not treat a failed milestone query as an empty timeline", async () => {
    useMilestoneQuery(query(null, new Error("unavailable")));
    await expect(loadDashboardData(ctx)).rejects.toThrow("Unable to load your dashboard.");
  });
});
