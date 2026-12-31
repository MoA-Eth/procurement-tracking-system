import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SettingsManagementView } from "./SettingsManagementView";
import type { AuthUser } from "@/lib/authTypes";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/workspace/settings",
}));

const mockDirectorUser: AuthUser = {
  id: "director-1",
  email: "director@moa.gov.et",
  username: "director",
  displayName: "Director Mohammed",
  role: "DIRECTOR",
};

const mockAdminUser: AuthUser = {
  id: "admin-1",
  email: "admin@moa.gov.et",
  username: "admin",
  displayName: "System Admin",
  role: "ADMIN",
};

describe("SettingsManagementView", () => {
  it("renders the settings header and lookup classification description", () => {
    const html = renderToStaticMarkup(
      <SettingsManagementView currentUser={mockDirectorUser} />,
    );

    expect(html).toContain("Settings &amp; Lookup Configurations");
    expect(html).toContain(
      "Manage project short codes, acronyms, and global procurement classifications.",
    );
  });

  it("renders all category tabs including Funding Types and Base Currencies with counter badges", () => {
    const html = renderToStaticMarkup(
      <SettingsManagementView currentUser={mockDirectorUser} />,
    );

    expect(html).toContain("Project Short Codes");
    expect(html).toContain("Sectors");
    expect(html).toContain("Funding Sources");
    expect(html).toContain("Funding Types");
    expect(html).toContain("Procurement Methods");
    expect(html).toContain("Base Currencies");
  });

  it("renders the Add action button and table structure", () => {
    const html = renderToStaticMarkup(
      <SettingsManagementView currentUser={mockDirectorUser} />,
    );

    expect(html).toContain("Add Project Short Code");
    expect(html).toContain("Status");
    expect(html).toContain("Actions");
  });

  it("shows the API settings submenu to administrators", () => {
    const html = renderToStaticMarkup(
      <SettingsManagementView currentUser={mockAdminUser} />,
    );

    expect(html).toContain(">API</button>");
    expect(html).not.toContain("Executive Dashboard API");
  });

  it("shows SMS settings as a tab to administrators", () => {
    const html = renderToStaticMarkup(
      <SettingsManagementView currentUser={mockAdminUser} />,
    );

    expect(html).toContain(">SMS</button>");
  });

  it("does not show the API settings submenu to directors", () => {
    const html = renderToStaticMarkup(
      <SettingsManagementView currentUser={mockDirectorUser} />,
    );

    expect(html).not.toContain(">API</button>");
    expect(html).toContain(">System</button>");
  });

  it("does not show SMS settings to directors", () => {
    const html = renderToStaticMarkup(
      <SettingsManagementView currentUser={mockDirectorUser} />,
    );

    expect(html).not.toContain(">SMS</button>");
  });
});
