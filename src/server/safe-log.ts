/** Log a fixed event/category only: never messages, stacks, SQL, bodies, or headers. */
export function safeErrorLog(event: "api_failure" | "dashboard_failure" | "auth_failure" | "environment_failure", error: unknown) {
  const category = error instanceof Error && ["PrismaClientInitializationError", "PrismaClientKnownRequestError"].includes(error.name) ? "database" : "unexpected";
  console.error(JSON.stringify({ event, category }));
}
