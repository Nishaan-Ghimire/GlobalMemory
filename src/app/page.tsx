import { redirect } from "next/navigation";

import { getCurrentUser } from "@/server/session";

/** Entry point: send signed-in users to the dashboard, everyone else to sign-in. */
export default async function HomePage() {
  const user = await getCurrentUser();
  redirect(user ? "/dashboard" : "/sign-in");
}