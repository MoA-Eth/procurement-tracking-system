import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/lib/authTypes";
import { SupplierAccountsView } from "./SupplierAccountsView";

const currentUser: AuthUser = {
  id: "finance-user",
  email: "finance@moa.gov.et",
  username: "finance",
  displayName: "Finance Officer",
  role: "FINANCE",
};

describe("SupplierAccountsView", () => {
  it("renders supplier search and loading surfaces", () => {
    const html = renderToStaticMarkup(
      <SupplierAccountsView currentUser={currentUser} />,
    );

    expect(html).toContain("Supplier accounts");
    expect(html).toContain("Search name or TIN");
    expect(html).toContain("closure requests");
    expect(html).toContain("Loading accounts");
  });
});