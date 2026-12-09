import "server-only";
import { HttpError } from "@/lib/api";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { isAdminEmail, parseAdminEmails } from "@/lib/admin-shared";

export * from "@/lib/admin-shared";

export function getAdminEmails(): string[] {
  return parseAdminEmails(process.env.ADMIN_EMAILS);
}

export function isAdminUser(user: CurrentUser | null | undefined): boolean {
  return isAdminEmail(user, getAdminEmails());
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!isAdminUser(user) || !user) {
    throw new HttpError(403, "Forbidden");
  }
  return user;
}
