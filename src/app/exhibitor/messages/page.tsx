import Link from "next/link";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";

type Row = {
  id: string;
  last_message_at: string;
  buyer_label: string;
  revealed: boolean;
  buyer_name: string | null;
  buyer_company: string | null;
  unread: number;
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("exhibitor_conversations")
    .select("*")
    .order("last_message_at", { ascending: false })
    .returns<Row[]>();
  return (
    <ul className="mt-4 divide-y rounded-md border">
      {(data ?? []).length === 0 && (
        <li className="text-muted-foreground p-3 text-sm">
          No conversations. Buyers start chats from your stall, or open one from an RFQ.
        </li>
      )}
      {(data ?? []).map((r) => (
        <li key={r.id}>
          <Link
            href={`/exhibitor/messages/${r.id}`}
            className="hover:bg-muted/50 flex items-center justify-between p-3 text-sm"
          >
            <span>
              <strong>{r.revealed ? `${r.buyer_name} · ${r.buyer_company}` : r.buyer_label}</strong>
              <span className="text-muted-foreground block text-xs">
                {formatIst(r.last_message_at)} IST
              </span>
            </span>
            {r.unread > 0 && (
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">
                {r.unread}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Page() {
  return (
    <PageFrame title="Messages">
      <Content />
    </PageFrame>
  );
}
