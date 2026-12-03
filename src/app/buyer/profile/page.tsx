import { redirect } from "next/navigation";
import { PageFrame, inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatAlias } from "@/lib/deal/states";
import { createClient } from "@/lib/supabase/server";
import { saveBuyerProfile } from "../actions";

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const [{ data: bp }, { data: pr }] = await Promise.all([
    supabase.from("buyer_profiles").select("*").eq("user_id", auth.user.id).maybeSingle(),
    supabase.from("profiles").select("display_name").eq("id", auth.user.id).maybeSingle(),
  ]);
  if (!bp) return <p className="mt-4">Buyer profile not found.</p>;
  const f = (n: string, l: string, v: string, extra = {}) => (
    <label className="grid gap-1 text-sm">
      {l}
      <input name={n} defaultValue={v} className={inputCls} {...extra} />
    </label>
  );
  return (
    <>
      <p className="bg-muted mt-4 rounded-md p-3 text-sm">
        Exhibitors only see: <strong>{formatAlias(bp)}</strong>. Your name, company, phone and email
        stay hidden until you accept a quote, book a visit, pay for samples or approve a card
        exchange. You can withdraw access anytime under Privacy.
      </p>
      <form action={saveBuyerProfile} className="mt-4 grid max-w-md gap-3">
        {f("displayName", "Your name", pr?.display_name ?? "", { required: true })}
        {f("companyName", "Company", bp.company_name)}
        {f("city", "City (shown in your alias)", bp.city)}
        {f("state", "State", bp.state)}
        {f("industry", "Industry (shown in your alias)", bp.industry)}
        {f("phone", "Phone (private)", bp.phone)}
        {f("contactEmail", "Contact email (private)", bp.contact_email)}
        <Button className="w-fit">Save</Button>
      </form>
    </>
  );
}

export default function Page() {
  return (
    <PageFrame title="Buyer profile">
      <Content />
    </PageFrame>
  );
}
