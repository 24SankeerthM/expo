export const ROLES = ["buyer", "exhibitor", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** Roles a user may pick at signup. Admin is never self-assignable. */
export const SIGNUP_ROLES = ["buyer", "exhibitor"] as const;

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

export function homeFor(role: Role): string {
  return `/${role}`;
}

const PROTECTED: Record<string, Role> = {
  "/buyer": "buyer",
  "/exhibitor": "exhibitor",
  "/admin": "admin",
};

export type GuardResult = { action: "allow" } | { action: "redirect"; to: string };

/** Pure route guard used by proxy.ts. role is null when signed out. */
export function guard(pathname: string, role: Role | null): GuardResult {
  const authPage = pathname === "/login" || pathname === "/signup";
  if (authPage && role) return { action: "redirect", to: homeFor(role) };
  if (pathname === "/dashboard") {
    return { action: "redirect", to: role ? homeFor(role) : "/login" };
  }
  const prefix = Object.keys(PROTECTED).find((p) => pathname === p || pathname.startsWith(p + "/"));
  if (!prefix) return { action: "allow" };
  if (!role) return { action: "redirect", to: "/login" };
  if (PROTECTED[prefix] !== role && role !== "admin") {
    return { action: "redirect", to: homeFor(role) };
  }
  return { action: "allow" };
}
