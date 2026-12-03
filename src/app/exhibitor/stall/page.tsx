import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { setPublished } from "../actions";
import { isEffectivelyLive } from "@/lib/presence";
import { GoLive } from "../go-live";
import { StallForm } from "./stall-form";

async function Content() {
  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("id, legal_name").maybeSingle();
  if (!company) {
    return (
      <p className="mt-6">
        Create your{" "}
        <Link className="underline" href="/exhibitor/company">
          company profile
        </Link>{" "}
        first.
      </p>
    );
  }
  const { data: stall } = await supabase
    .from("stalls")
    .select("id, slug, tagline, about, categories, capacity, export_ready, domestic_ready, status")
    .eq("company_id", company.id)
    .maybeSingle();
  const { data: categories } = await supabase.from("categories").select("slug, name").order("name");
  const { data: presence } = stall
    ? await supabase
        .from("stall_presence")
        .select("is_live_now, last_seen")
        .eq("stall_id", stall!.id)
        .maybeSingle()
    : { data: null };
  return (
    <div className="mt-6 grid gap-8">
      {stall && (
        <GoLive
          initialLive={isEffectivelyLive(presence)}
          canGoLive={stall.status === "published"}
        />
      )}
      {stall && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">
            Status: <strong>{stall.status}</strong>
          </span>
          <form action={setPublished}>
            <input
              type="hidden"
              name="publish"
              value={stall.status === "published" ? "false" : "true"}
            />
            <Button variant="outline" size="sm">
              {stall.status === "published" ? "Unpublish" : "Publish"}
            </Button>
          </form>
          <Link
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            href={`/stall/${stall.slug}`}
          >
            View stall
          </Link>
          <Link
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            href="/exhibitor/stall/products"
          >
            Manage products
          </Link>
          <Link
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            href="/exhibitor/stall/videos"
          >
            Videos
          </Link>
        </div>
      )}
      <StallForm stall={stall} categories={categories ?? []} companyName={company.legal_name} />
    </div>
  );
}

export default function StallPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="My stall">
        <Suspense fallback={null}>
          <Content />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
