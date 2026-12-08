import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinanceSettingsView } from "./FinanceSettingsView";
import type { AuthUser } from "@/lib/authTypes";

const mockCurrentUser: AuthUser = {
  id: "user-1",
  email: "finance@moa.gov.et",
  username: "finance",
  displayName: "Finance Officer",
  role: "FINANCE",
};

describe("FinanceSettingsView", () => {
  it("renders the loading state initially", () => {
    const html = renderToStaticMarkup(
      <FinanceSettingsView currentUser={mockCurrentUser} />,
    );

    expect(html).toContain("Loading settings");
  });
});
