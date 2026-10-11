/** Reject external, protocol-relative, backslash, and control-character URLs. */
export function safeNextPath(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") && !/[\\\u0000-\u0020]/.test(value) ? value : "/dashboard";
}
