import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import { resolveReport } from "../safety-actions";

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").single();
  if (me?.role !== "admin") redirect("/login");
  const { data } = await supabase
    .from("user_reports")
    .select("id, reason, details, status, created_at, resolution_note, conversation_id")
    .order("status")
    .order("created_at", { ascending: false })
    .limit(100);
  return (
    <div className="mt-4 grid gap-3">
      {(data ?? []).length === 0 && <p className="text-muted-foreground">No reports.</p>}
      {(data ?? []).map((r) => (
        <article key={r.id as string} className="rounded-lg border p-3 text-sm">
          <div className="flex items-center justify-between">
            <strong className="capitalize">{r.reason as string}</strong>
            <span className={statusCls}>{r.status as string}</span>
          </div>
          <p className="text-muted-foreground text-xs">
            {formatIst(r.created_at as string)} IST · conversation{" "}
            {(r.conversation_id as string).slice(0, 8)}
          </p>
          {r.details && <p className="mt-1">{r.details as string}</p>}
          {r.status === "open" ? (
            <form action={resolveReport} className="mt-2 flex flex-wrap gap-2">
              <input type="hidden" name="reportId" value={r.id as string} />
              <input
                name="note"
                placeholder="Note"
                maxLength={500}
                className={inputCls + " max-w-xs"}
              />
              <Button size="sm" name="status" value="actioned">
                Action taken
              </Button>
              <Button size="sm" variant="outline" name="status" value="dismissed">
                Dismiss
              </Button>
            </form>
          ) : (
            r.resolution_note && (
              <p className="text-muted-foreground mt-1">Note: {r.resolution_note as string}</p>
            )
          )}
        </article>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="User reports">
      <Content />
    </PageFrame>
  );
}
