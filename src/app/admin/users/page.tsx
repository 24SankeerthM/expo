import { PageFrame, inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";

async function Content({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await createClient();
  const [{ data: users, error }, { data: stats }] = await Promise.all([
    supabase.rpc("admin_list_users", { p_q: (q ?? "").slice(0, 100), p_limit: 100 }),
    supabase.rpc("admin_platform_stats"),
  ]);
  if (error) return <p className="mt-4 text-sm">{error.message}</p>;
  return (
    <div className="mt-4 grid gap-6 text-sm">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {((stats ?? []) as { metric: string; n: number }[]).map((s) => (
          <li key={s.metric} className="rounded border p-2">
            <p className="text-muted-foreground text-xs">{s.metric}</p>
            <p className="text-xl font-semibold">{s.n}</p>
          </li>
        ))}
      </ul>
      <form className="flex max-w-md gap-2">
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder="Search email or name"
          className={inputCls}
        />
        <Button size="sm">Search</Button>
      </form>
      <table className="w-full text-left text-xs">
        <thead>
          <tr>
            <th>Email</th>
            <th>Name</th>
            <th>Role</th>
            <th>Joined</th>
          </tr>
        </thead>
        <tbody>
          {(
            (users ?? []) as {
              id: string;
              email: string;
              role: string;
              full_name: string;
              created_at: string;
            }[]
          ).map((u) => (
            <tr key={u.id} className="border-t">
              <td>{u.email}</td>
              <td>{u.full_name}</td>
              <td>{u.role}</td>
              <td>{formatIst(u.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export default function Page(props: PageProps<"/admin/users">) {
  return (
    <PageFrame title="Users">
      <Content searchParams={props.searchParams} />
    </PageFrame>
  );
}
