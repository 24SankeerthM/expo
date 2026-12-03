import { redirect } from "next/navigation";

// proxy.ts redirects /dashboard to the role home; this is a fallback.
export default function Dashboard() {
  redirect("/login");
}
