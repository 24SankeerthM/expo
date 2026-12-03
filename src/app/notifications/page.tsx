import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { markAllRead, openNotification } from "./actions";

async function List() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("notifications")
    .select("id, title, body, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(50);
  const items = data ?? [];
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Notifications</h1>
        {items.some((n) => !n.read_at) && (
          <form action={markAllRead}>
            <Button variant="outline" size="sm">
              Mark all read
            </Button>
          </form>
        )}
      </div>
      {items.length === 0 && <p className="text-muted-foreground">Nothing yet.</p>}
      <ul className="divide-y rounded-md border">
        {items.map((n) => (
          <li key={n.id}>
            <form action={openNotification}>
              <input type="hidden" name="id" value={n.id as string} />
              <button
                className={`hover:bg-muted/50 block w-full p-3 text-left ${n.read_at ? "" : "bg-blue-50"}`}
              >
                <span className="font-medium">{n.title as string}</span>
                {n.body && (
                  <span className="text-muted-foreground block text-sm">{n.body as string}</span>
                )}
                <span className="text-muted-foreground block text-xs">
                  {new Date(n.created_at as string).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                </span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function NotificationsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Suspense fallback={<p>Loading…</p>}>
        <List />
      </Suspense>
    </main>
  );
}
