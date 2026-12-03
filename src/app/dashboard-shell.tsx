import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function DashboardShell({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("display_name, role").single();
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground mt-2">
        Signed in as {profile?.display_name || data.user.email} ({profile?.role})
      </p>
      {children}
    </main>
  );
}
