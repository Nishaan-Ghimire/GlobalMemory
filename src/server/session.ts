import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";

/**
 * The authenticated user, or null. This is the only place server components and
 * actions learn who the caller is.
 */
export async function getCurrentUser() {
  const supabase = await getDb();
  // getUser validates the JWT with Supabase Auth; never trust getSession().user.
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return {
    id: data.user.id,
    email: data.user.email ?? "",
    name: typeof data.user.user_metadata?.name === "string" ? data.user.user_metadata.name : data.user.email?.split("@")[0] ?? "Member",
  };
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** For pages that must not render without a session. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}
