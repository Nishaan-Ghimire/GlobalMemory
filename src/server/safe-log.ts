/** Log a fixed event/category only: never messages, stacks, SQL, bodies, or headers. */
export function safeErrorLog(event: "mcp_failure" | "api_failure" | "dashboard_failure" | "auth_failure" | "environment_failure", error: unknown) {
  const category = error instanceof Error && error.name === "DatabaseError" ? "database" : "unexpected";
  console.error(JSON.stringify({ event, category }));
}
