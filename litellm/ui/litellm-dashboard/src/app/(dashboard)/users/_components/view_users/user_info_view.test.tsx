import { renderWithProviders as render } from "../../../../../../tests/test-utils";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import UserInfoView from "./user_info_view";

const mockTeamMemberAddCall = vi.fn();
const mockTeamMemberDeleteCall = vi.fn();
const mockTeamListCall = vi.fn();
const mockUserGetInfoV2 = vi.fn();
const mockTeamInfoCall = vi.fn();
const mockUserUpdateUserCall = vi.fn();

const MOCK_USER_DATA = {
  user_id: "user-123",
  user_email: "test@example.com",
  user_alias: "Test Alias",
  user_role: "admin",
  spend: 0,
  max_budget: 100,
  models: [],
  budget_duration: "30d",
  budget_reset_at: null,
  metadata: {},
  created_at: "2025-01-01T00:00:00.000Z",
  updated_at: "2025-01-02T00:00:00.000Z",
  sso_user_id: null,
  teams: ["team-1", "team-2"],
};

const MOCK_USER_DATA_NO_TEAMS = {
  ...MOCK_USER_DATA,
  teams: [],
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/users",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("@/components/networking", () => {
  return {
    serverRootPath: "/",
    userGetInfoV2: (...args: any[]) => mockUserGetInfoV2(...args),
    userDeleteCall: vi.fn(),
    userUpdateUserCall: (...args: unknown[]) => mockUserUpdateUserCall(...args),
    modelAvailableCall: vi.fn().mockResolvedValue({ data: [] }),
    invitationCreateCall: vi.fn(),
    teamInfoCall: (...args: any[]) => mockTeamInfoCall(...args),
    teamListCall: (...args: any[]) => mockTeamListCall(...args),
    teamMemberAddCall: (...args: any[]) => mockTeamMemberAddCall(...args),
    teamMemberDeleteCall: (...args: any[]) => mockTeamMemberDeleteCall(...args),
    getProxyBaseUrl: () => "https://litellm.test",
    getUiPageUrl: (url: string) => url,
  };
});

describe("UserInfoView", () => {
  const defaultProps = {
    userId: "user-123",
    onClose: vi.fn(),
    accessToken: "test-token",
    userRole: null as string | null,
    possibleUIRoles: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUserGetInfoV2.mockResolvedValue(MOCK_USER_DATA);
    mockTeamInfoCall.mockImplementation((_token: string, teamId: string) => {
      const teamMap: Record<string, any> = {
        "team-1": { team_id: "team-1", team_info: { team_alias: "Alpha Team" } },
        "team-2": { team_id: "team-2", team_info: { team_alias: "Beta Team" } },
        "team-3": { team_id: "team-3", team_info: { team_alias: "Gamma Team" } },
      };
      return Promise.resolve(teamMap[teamId] || { team_id: teamId, team_info: { team_alias: null } });
    });
    mockTeamListCall.mockResolvedValue([
      { team_id: "team-1", team_alias: "Alpha Team" },
      { team_id: "team-2", team_alias: "Beta Team" },
      { team_id: "team-3", team_alias: "Gamma Team" },
    ]);
    mockTeamMemberAddCall.mockResolvedValue({});
    mockTeamMemberDeleteCall.mockResolvedValue({});
    mockUserUpdateUserCall.mockResolvedValue({});
  });

  it("should render the loading state", () => {
    render(<UserInfoView {...defaultProps} />);

    expect(screen.getByText("Loading user data...")).toBeInTheDocument();
  });

  it("should render the user email after loading", async () => {
    render(<UserInfoView {...defaultProps} />);

    const emails = await screen.findAllByText("test@example.com");
    expect(emails.length).toBeGreaterThan(0);
    expect(screen.queryByText("Loading user data...")).not.toBeInTheDocument();
  });

  it("should render the user alias after loading", async () => {
    render(<UserInfoView {...defaultProps} />);

    const aliases = await screen.findAllByText("Test Alias");
    expect(aliases.length).toBeGreaterThan(0);
  });

  it.each([
    ["internal_user_viewer", "Internal User Viewer"],
    ["proxy_admin_viewer", "Proxy Admin Viewer"],
  ])("labels the read-only Details role %s", async (user_role, label) => {
    mockUserGetInfoV2.mockResolvedValue({ ...MOCK_USER_DATA, user_role });
    render(<UserInfoView {...defaultProps} initialTab={1} />);

    expect(await screen.findByText(label)).toBeVisible();
  });

  it("shows the saved role in Details without reloading", async () => {
    const user = userEvent.setup();
    mockUserGetInfoV2.mockResolvedValue({ ...MOCK_USER_DATA, user_role: "internal_user" });
    render(
      <UserInfoView
        {...defaultProps}
        userRole="proxy_admin"
        initialTab={1}
        possibleUIRoles={{
          internal_user: { ui_label: "Internal User", description: "" },
          proxy_admin: { ui_label: "Admin", description: "" },
        }}
      />,
    );

    expect(await screen.findByText("Internal User", { exact: true })).toBeVisible();
    await user.click(screen.getByRole("button", { name: /edit settings/i }));
    await user.click(screen.getByRole("combobox", { name: /global proxy role/i }));
    await user.click(await screen.findByRole("option", { name: "Admin", exact: true }));
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await screen.findByRole("button", { name: /edit settings/i });
    expect(mockUserUpdateUserCall).toHaveBeenCalledWith(
      "test-token",
      expect.objectContaining({ user_role: "proxy_admin" }),
      null,
    );
    expect(screen.getByText("Admin", { exact: true })).toBeVisible();
  });

  it("seeds the user rate limits when opening the edit form", async () => {
    mockUserGetInfoV2.mockResolvedValue({
      ...MOCK_USER_DATA,
      tpm_limit: 100000,
      rpm_limit: 50,
    });

    render(<UserInfoView {...defaultProps} userRole="proxy_admin" initialTab={1} startInEditMode />);

    expect(await screen.findByRole("spinbutton", { name: /tpm limit/i })).toHaveValue(100000);
    expect(await screen.findByRole("spinbutton", { name: /rpm limit/i })).toHaveValue(50);
  });

  it("keeps the updated TPM and stored RPM when reopening the edit form", async () => {
    mockUserGetInfoV2.mockResolvedValue({
      ...MOCK_USER_DATA,
      tpm_limit: 100000,
      rpm_limit: 50,
    });

    render(<UserInfoView {...defaultProps} userRole="proxy_admin" initialTab={1} startInEditMode />);

    fireEvent.change(await screen.findByRole("spinbutton", { name: /tpm limit/i }), {
      target: { value: "" },
    });
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => {
      expect(mockUserUpdateUserCall).toHaveBeenCalledTimes(1);
    });

    await userEvent.click(await screen.findByRole("button", { name: /edit settings/i }));

    expect(await screen.findByRole("spinbutton", { name: /tpm limit/i })).toHaveValue(null);
    expect(await screen.findByRole("spinbutton", { name: /rpm limit/i })).toHaveValue(50);
  });

  it("should render overview spend and budget with two decimal places", async () => {
    mockUserGetInfoV2.mockResolvedValue({
      ...MOCK_USER_DATA,
      spend: 98.854,
      max_budget: 3_000_000,
    });

    render(<UserInfoView {...defaultProps} />);

    expect(await screen.findByText("$98.85")).toBeInTheDocument();
    expect(screen.getByText(/of \$3,000,000\.00/)).toBeInTheDocument();
  });

  it("should render teams in a table with team names", async () => {
    render(<UserInfoView {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByText("Alpha Team")).toBeInTheDocument();
      expect(screen.getByText("Beta Team")).toBeInTheDocument();
    });
  });

  it("should link each team name to its team page", async () => {
    render(<UserInfoView {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Alpha Team" })).toHaveAttribute(
        "href",
        expect.stringContaining("/teams?team=team-1"),
      );
      expect(screen.getByRole("link", { name: "Beta Team" })).toHaveAttribute(
        "href",
        expect.stringContaining("/teams?team=team-2"),
      );
    });
  });

  it("should show 'No teams' when user has no teams", async () => {
    mockUserGetInfoV2.mockResolvedValue(MOCK_USER_DATA_NO_TEAMS);
    render(<UserInfoView {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByText("No teams")).toBeInTheDocument();
    });
  });

  it("should show Add Team button for proxy admins", async () => {
    render(<UserInfoView {...defaultProps} userRole="proxy_admin" />);

    await waitFor(() => {
      expect(screen.getByText("Add Team")).toBeInTheDocument();
    });
  });

  it("should not show Add Team button for non-proxy-admins", async () => {
    render(<UserInfoView {...defaultProps} userRole="internal_user" />);

    await waitFor(() => {
      expect(screen.getByText("Alpha Team")).toBeInTheDocument();
    });
    expect(screen.queryByText("Add Team")).not.toBeInTheDocument();
  });

  it("should show delete buttons for proxy admins", async () => {
    render(<UserInfoView {...defaultProps} userRole="proxy_admin" />);

    await waitFor(() => {
      expect(screen.getByText("Alpha Team")).toBeInTheDocument();
    });
    // Should have the Actions column header
    expect(screen.getByText("Actions")).toBeInTheDocument();
  });

  it("should not show delete buttons for non-proxy-admins", async () => {
    render(<UserInfoView {...defaultProps} userRole="internal_user" />);

    await waitFor(() => {
      expect(screen.getByText("Alpha Team")).toBeInTheDocument();
    });
    expect(screen.queryByText("Actions")).not.toBeInTheDocument();
  });

  it("should open the add team modal when Add Team is clicked", async () => {
    const user = userEvent.setup();
    render(<UserInfoView {...defaultProps} userRole="proxy_admin" />);

    await waitFor(() => {
      expect(screen.getByText("Add Team")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Add Team"));

    await waitFor(() => {
      expect(screen.getByText("Add User to Team")).toBeInTheDocument();
    });
    expect(mockTeamListCall).toHaveBeenCalledWith("test-token", null);
  });

  it("should open remove confirmation modal when delete is clicked", async () => {
    const user = userEvent.setup();
    render(<UserInfoView {...defaultProps} userRole="proxy_admin" />);

    await waitFor(() => {
      expect(screen.getByText("Alpha Team")).toBeInTheDocument();
    });

    // Find the row with Alpha Team and click its delete button
    const alphaRow = screen.getByText("Alpha Team").closest("tr")!;
    const deleteButton = within(alphaRow).getByRole("button");
    await user.click(deleteButton);

    await waitFor(() => {
      expect(screen.getByText("Remove from Team")).toBeInTheDocument();
      expect(screen.getByText(/Removing this user from the team will also delete any keys/)).toBeInTheDocument();
    });
  });

  it("should call teamMemberDeleteCall when remove is confirmed", async () => {
    const user = userEvent.setup();
    render(<UserInfoView {...defaultProps} userRole="proxy_admin" />);

    await waitFor(() => {
      expect(screen.getByText("Alpha Team")).toBeInTheDocument();
    });

    // Click delete on Alpha Team
    const alphaRow = screen.getByText("Alpha Team").closest("tr")!;
    const deleteButton = within(alphaRow).getByRole("button");
    await user.click(deleteButton);

    // Confirm deletion
    await waitFor(() => {
      expect(screen.getByText("Remove from Team")).toBeInTheDocument();
    });

    // The DeleteResourceModal's OK button has text "Delete" - find it within the modal
    const modal = screen.getByRole("dialog", { name: "Remove from Team" });
    const deleteConfirmButton = within(modal).getByRole("button", { name: /delete/i });
    await user.click(deleteConfirmButton);

    await waitFor(() => {
      expect(mockTeamMemberDeleteCall).toHaveBeenCalledWith("test-token", "team-1", {
        role: "user",
        user_id: "user-123",
      });
    });
  });

  it("should send the edited user fields without an object_permission when an admin saves", async () => {
    const user = userEvent.setup();
    render(<UserInfoView {...defaultProps} userRole="proxy_admin" initialTab={1} startInEditMode />);

    await user.click(await screen.findByText("Save Changes"));

    await waitFor(() => {
      expect(mockUserUpdateUserCall).toHaveBeenCalledTimes(1);
    });
    const [token, payload, roleArg] = mockUserUpdateUserCall.mock.calls[0];
    expect(token).toBe("test-token");
    expect(roleArg).toBeNull();
    expect(payload.user_id).toBe("user-123");
    expect(payload).not.toHaveProperty("object_permission");
  });
});
