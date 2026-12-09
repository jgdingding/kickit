import { describe, expect, it } from "vitest";
import { isAdminEmail, parseAdminEmails } from "@/lib/admin-shared";

describe("admin-shared", () => {
  it("parses comma-separated admin emails case-insensitively", () => {
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails("  ")).toEqual([]);
    expect(parseAdminEmails("Justin@Gmail.com, second@example.com ,")).toEqual([
      "justin@gmail.com",
      "second@example.com",
    ]);
  });

  it("grants admin only to Google-verified accounts whose email is allowlisted", () => {
    const allowlist = parseAdminEmails("admin@gmail.com, cohost@gmail.com");

    expect(isAdminEmail(null, allowlist)).toBe(false);
    expect(isAdminEmail({ hasGoogle: false, email: "admin@gmail.com" }, allowlist)).toBe(false);
    expect(isAdminEmail({ hasGoogle: true, email: null }, allowlist)).toBe(false);
    expect(isAdminEmail({ hasGoogle: true, email: "other@gmail.com" }, allowlist)).toBe(false);
    expect(isAdminEmail({ hasGoogle: true, email: "ADMIN@gmail.com" }, allowlist)).toBe(true);
    expect(isAdminEmail({ hasGoogle: true, email: "admin@gmail.com" }, [])).toBe(false);
  });
});
