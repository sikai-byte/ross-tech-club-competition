import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CreateTeamForm } from "@/components/teams/create-team-form";
import { createTeam } from "@/lib/teams/actions";

vi.mock("@/lib/teams/actions", () => ({ createTeam: vi.fn() }));

it("keeps partial creation feedback visible when the team workspace replaces the form", async () => {
  const teamId = "created-team";
  const warning = "Could not invite alex@example.test: Enter a student's @umich.edu email address.";
  vi.mocked(createTeam).mockResolvedValue({
    ok: true, teamId, message: "Team created. You are the captain.", warnings: [warning],
  });
  const { rerender } = render(<CreateTeamForm teamId={null} closed={false} directory />);
  const name = screen.getByRole("textbox", { name: "Team name" });
  const emails = screen.getAllByRole("textbox", { name: /^Teammate \d$/ });
  expect(emails).toHaveLength(3);
  expect(emails.every((email) => !(email as HTMLInputElement).required)).toBe(true);
  fireEvent.change(name, { target: { value: "Team Ross" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Teammate 1" }), { target: { value: "alex@example.test" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /show in teammate discovery/i }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
  });
  expect(createTeam).toHaveBeenCalledOnce();
  expect(vi.mocked(createTeam).mock.calls[0]?.[1].getAll("teammateEmail")).toEqual(["alex@example.test", "", ""]);
  rerender(<CreateTeamForm teamId={teamId} closed={false} directory />);
  expect((await screen.findByRole("status")).textContent).toContain("Team created");
  expect(screen.getByRole("alert").textContent).toContain(warning);
  expect(screen.queryByRole("button", { name: "Create team" })).toBeNull();
});
