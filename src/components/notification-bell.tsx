import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export async function NotificationBell() {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return (
    <Link
      href="/notifications"
      className="relative px-2 text-sm"
      aria-label={`Notifications, ${count ?? 0} unread`}
    >
      Alerts
      {!!count && (
        <span className="ml-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}
