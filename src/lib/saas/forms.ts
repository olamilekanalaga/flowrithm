export const employeeRoles = {
  site_manager: "Site Manager",
  procurement: "Procurement",
  traffic_marshal: "Traffic Marshal",
  supervisor: "Supervisor",
  finance: "Finance",
  commercial: "Commercial",
} as const;

export function formText(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === "string" ? value.trim() : "";
}

export function safeNext(input: string | undefined, fallback = "/app") {
  if (input === "/register" || input === "/reset-password" || input === "/app" || /^\/join\/[a-zA-Z0-9_-]{16,160}$/.test(input ?? "")) {
    return input!;
  }
  return fallback;
}

export function authPath(path: string, params: Record<string, string>) {
  return path + "?" + new URLSearchParams(params).toString();
}

export function isInvitation(token: string) {
  return /^[a-zA-Z0-9_-]{16,160}$/.test(token);
}

export function roleLabel(role: string) {
  if (role === "company_admin") return "Company Admin";
  return employeeRoles[role as keyof typeof employeeRoles] ?? "Project member";
}
