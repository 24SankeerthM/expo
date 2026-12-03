import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";
import { SITE_NAME, safeJsonLd, siteUrl } from "@/lib/site";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { publicUrl } from "@/lib/storage/public-url";
import type { PriceTier } from "@/lib/validation/product";
import { ShowcaseTabs, type ShowcaseVideo } from "@/components/video-player";
import { KybBadges } from "@/components/kyb-badges";
import { RfqForm } from "@/components/rfq-form";
import { Button, buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { TrackVisit } from "@/components/track-visit";
import { requestCall } from "@/app/calls/actions";
import { isEffectivelyLive } from "@/lib/presence";
import { startChat } from "@/app/messages/actions";
import { addToCart, requestCard } from "@/app/buyer/actions";
import { KIND_LABEL, type VideoKind } from "@/lib/video/rules";

type Product = {
  id: string;
  name: string;
  description: string;
  moq: number;
  specs: Record<string, string>;
  price_tiers: PriceTier[];
  catalogue_pdf_key: string | null;
  product_images: { storage_key: string; sort_order: number }[];
};

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: stall } = await supabase
    .from("stalls")
    .select(
      "id, company_id, slug, tagline, about, categories, capacity, export_ready, domestic_ready, status",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (!stall) notFound();

  // Owners see their draft; everyone else only gets published stalls (RLS).
  const { data: company } = await supabase
    .from("public_company_profiles")
    .select(
      "legal_name, city, state, country, is_manufacturer, kyb_status, kyb_tier, business_type, iec_verified",
    )
    .eq("id", stall.company_id)
    .maybeSingle();
  const { data: products } = await supabase
    .from("products")
    .select(
      "id, name, description, moq, specs, price_tiers, catalogue_pdf_key, product_images(storage_key, sort_order)",
    )
    .eq("stall_id", stall.id)
    .order("created_at")
    .returns<Product[]>();

  const { data: vids } = await supabase
    .from("stall_videos")
    .select(
      "id, kind, source, storage_key, external_url, poster_key, caption, product_id, created_at",
    )
    .eq("stall_id", stall.id)
    .eq("status", "approved")
    .order("created_at")
    .returns<
      {
        id: string;
        kind: VideoKind;
        source: "upload" | "youtube" | "vimeo";
        storage_key: string | null;
        external_url: string | null;
        poster_key: string | null;
        caption: string;
        product_id: string | null;
      }[]
    >();
  const toShow = (v: NonNullable<typeof vids>[number], title: string): ShowcaseVideo => ({
    id: v.id,
    source: v.source,
    storageKey: v.storage_key,
    externalUrl: v.external_url,
    posterKey: v.poster_key,
    caption: v.caption,
    title,
  });
  const byKind = (k: VideoKind) => (vids ?? []).filter((v) => v.kind === k);
  const pitchV = byKind("pitch")[0];
  const factoryV = byKind("factory")[0];
  const demos = byKind("product_demo").map((v) =>
    toShow(
      v,
      `${KIND_LABEL.product_demo}: ${(products ?? []).find((p) => p.id === v.product_id)?.name ?? "Product"}`,
    ),
  );

  const { data: presence } = await supabase
    .from("stall_presence")
    .select("is_live_now, last_seen")
    .eq("stall_id", stall.id)
    .maybeSingle();
  const isLive = isEffectivelyLive(presence);
  const { data: auth } = await supabase.auth.getUser();
  let isBuyer = false;
  if (auth.user) {
    const { data: me } = await supabase.from("profiles").select("role").maybeSingle();
    isBuyer = me?.role === "buyer";
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      {stall.status === "draft" && (
        <p className="mb-4 rounded bg-amber-100 p-2 text-sm">Draft: only you can see this stall.</p>
      )}
      <h1 className="text-3xl font-semibold">{company?.legal_name ?? stall.slug}</h1>
      {stall.tagline && <p className="text-muted-foreground mt-1 text-lg">{stall.tagline}</p>}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {company && (
          <KybBadges
            tier={company.kyb_tier as number}
            businessType={company.business_type as string}
            claimsManufacturer={company.is_manufacturer}
            exportReady={stall.export_ready}
            iecVerified={!!company.iec_verified}
          />
        )}
        {stall.domestic_ready && <Badge>Domestic</Badge>}
        {company?.city && <Badge>{[company.city, company.state].filter(Boolean).join(", ")}</Badge>}
        {stall.categories.map((c: string) => (
          <Badge key={c}>{c}</Badge>
        ))}
      </div>
      {stall.status === "published" && (
        <div className="mt-4 flex flex-wrap items-start gap-2">
          {isBuyer ? (
            <>
              <RfqForm stallId={stall.id} slug={stall.slug} defaultQty={1} label="Request quote" />
              <Link
                className={buttonVariants({ size: "sm", variant: "outline" })}
                href={`/stall/${stall.slug}/visit`}
              >
                Book a visit
              </Link>
              {isLive && (
                <form action={requestCall}>
                  <input type="hidden" name="stallId" value={stall.id} />
                  <input type="hidden" name="companyId" value={stall.company_id} />
                  <input type="hidden" name="back" value={`/stall/${stall.slug}`} />
                  <Button size="sm" className="bg-green-600 text-white hover:bg-green-700">
                    Call now (LIVE)
                  </Button>
                </form>
              )}
              <form action={startChat}>
                <input type="hidden" name="companyId" value={stall.company_id} />
                <input type="hidden" name="back" value={`/stall/${stall.slug}`} />
                <Button size="sm" variant="outline">
                  Message
                </Button>
              </form>
              <form action={requestCard}>
                <input type="hidden" name="companyId" value={stall.company_id} />
                <input type="hidden" name="slug" value={stall.slug} />
                <Button size="sm" variant="outline">
                  Exchange cards
                </Button>
              </form>
            </>
          ) : (
            !auth.user && (
              <Link className={buttonVariants({ size: "sm" })} href="/login">
                Sign in as a buyer to request quotes
              </Link>
            )
          )}
        </div>
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            "@context": "https://schema.org",
            "@type": "Organization",
            name: company?.legal_name,
            url: `${siteUrl()}/stall/${stall.slug}`,
            description: stall.tagline || undefined,
            address: company
              ? {
                  "@type": "PostalAddress",
                  addressLocality: company.city,
                  addressRegion: company.state,
                  addressCountry: company.country,
                }
              : undefined,
          }),
        }}
      />
      <TrackVisit stallId={stall.id} />
      <ShowcaseTabs
        stallId={stall.id}
        pitch={pitchV ? toShow(pitchV, KIND_LABEL.pitch) : null}
        factory={factoryV ? toShow(factoryV, KIND_LABEL.factory) : null}
        demos={demos}
      />
      {stall.about && <p className="mt-6 whitespace-pre-line">{stall.about}</p>}

      <h2 className="mt-10 text-xl font-semibold">Products</h2>
      {(products ?? []).length === 0 && (
        <p className="text-muted-foreground mt-2">No products yet.</p>
      )}
      <div className="mt-4 grid gap-6">
        {(products ?? []).map((p) => {
          const images = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order);
          return (
            <article key={p.id} className="rounded-lg border p-4">
              <h3 className="text-lg font-medium">{p.name}</h3>
              <p className="text-muted-foreground text-sm">MOQ {p.moq}</p>
              {images.length > 0 && (
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {images.map((i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={i.storage_key}
                      src={publicUrl(i.storage_key)}
                      alt={p.name}
                      loading="lazy"
                      className="h-32 rounded object-cover"
                    />
                  ))}
                </div>
              )}
              {p.description && <p className="mt-3 text-sm">{p.description}</p>}
              {p.price_tiers.length > 0 && (
                <table className="mt-3 text-sm">
                  <thead>
                    <tr>
                      <th className="pr-6 text-left">Quantity</th>
                      <th className="text-left">Price (Rs)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.price_tiers.map((t) => (
                      <tr key={t.min_qty}>
                        <td className="pr-6">{t.min_qty}+</td>
                        <td>{t.price_inr}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {Object.keys(p.specs).length > 0 && (
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 text-sm">
                  {Object.entries(p.specs).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {isBuyer && stall.status === "published" && (
                <div className="mt-3 flex flex-wrap items-start gap-2">
                  <RfqForm
                    stallId={stall.id}
                    slug={stall.slug}
                    productId={p.id}
                    defaultQty={p.moq}
                    label="Quote for this product"
                  />
                  <form action={addToCart}>
                    <input type="hidden" name="productId" value={p.id} />
                    <input type="hidden" name="slug" value={stall.slug} />
                    <Button size="sm" variant="outline">
                      Add sample to cart
                    </Button>
                  </form>
                </div>
              )}
              {p.catalogue_pdf_key && (
                <a
                  className="mt-3 inline-block text-sm underline"
                  href={publicUrl(p.catalogue_pdf_key)}
                  download
                >
                  Download PDF catalogue
                </a>
              )}
            </article>
          );
        })}
      </div>
    </main>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="bg-muted rounded-full px-2.5 py-1">{children}</span>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createPublicClient();
  const { data: stall } = await supabase
    .from("stalls")
    .select("id, company_id, tagline, about")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (!stall) return { title: "Stall not found", robots: { index: false } };
  const { data: co } = await supabase
    .from("public_company_profiles")
    .select("legal_name, city")
    .eq("id", stall.company_id)
    .maybeSingle();
  const name = co?.legal_name ?? "Exhibitor";
  const description = (stall.tagline || stall.about || `${name} on ${SITE_NAME}`).slice(0, 200);
  const { data: poster } = await supabase
    .from("stall_videos")
    .select("poster_key")
    .eq("stall_id", stall.id)
    .eq("status", "approved")
    .not("poster_key", "is", null)
    .limit(1)
    .maybeSingle();
  const image = poster?.poster_key ? publicUrl(poster.poster_key) : undefined;
  return {
    title: `${name}${co?.city ? `, ${co.city}` : ""} | ${SITE_NAME}`,
    description,
    alternates: { canonical: `${siteUrl()}/stall/${slug}` },
    openGraph: {
      title: name,
      description,
      type: "website",
      url: `${siteUrl()}/stall/${slug}`,
      siteName: SITE_NAME,
      images: image ? [{ url: image }] : undefined,
    },
    twitter: { card: image ? "summary_large_image" : "summary", title: name, description },
  };
}

export default function StallPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
