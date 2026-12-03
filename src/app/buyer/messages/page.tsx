import Link from "next/link";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { formatIst } from "@/lib/expo/status";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("conversations")
    .select("id, company_id, last_message_at")
    .order("last_message_at", { ascending: false });
  const rows = data ?? [];
  const names = await companyNameMap(
    supabase,
    rows.map((r) => r.company_id as string),
  );
  const { data: unread } = await supabase
    .from("messages")
    .select("conversation_id")
    .neq("sender_id", auth.user.id)
    .is("read_at", null);
  const count = new Map<string, number>();
  for (const m of unread ?? [])
    count.set(m.conversation_id as string, (count.get(m.conversation_id as string) ?? 0) + 1);
  return (
    <>
      <p className="bg-muted mt-4 rounded-md p-3 text-sm">
        Starting a chat or call shares your name and company with that exhibitor. Withdraw access
        anytime under Privacy.
      </p>
      <ul className="mt-4 divide-y rounded-md border">
        {rows.length === 0 && (
          <li className="text-muted-foreground p-3 text-sm">
            No conversations. Use Message on a stall page.
          </li>
        )}
        {rows.map((r) => (
          <li key={r.id as string}>
            <Link
              href={`/buyer/messages/${r.id}`}
              className="hover:bg-muted/50 flex items-center justify-between p-3 text-sm"
            >
              <span>
                <strong>{names[r.company_id as string] ?? "Exhibitor"}</strong>
                <span className="text-muted-foreground block text-xs">
                  {formatIst(r.last_message_at as string)} IST
                </span>
              </span>
              {!!count.get(r.id as string) && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">
                  {count.get(r.id as string)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Page() {
  return (
    <PageFrame title="Messages">
      <Content />
    </PageFrame>
  );
}
