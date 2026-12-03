import { redirect } from "next/navigation";
import { PageFrame, inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { checkout, removeFromCart } from "../actions";

type Item = {
  qty: number;
  products: { id: string; name: string; price_tiers: { price_inr: number }[] } | null;
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("sample_cart_items")
    .select("qty, products(id, name, price_tiers)")
    .returns<Item[]>();
  const items = (data ?? []).filter((i) => i.products);
  const total = items.reduce(
    (t, i) => t + i.qty * (i.products?.price_tiers?.[0]?.price_inr ?? 0),
    0,
  );
  return (
    <div className="mt-4">
      {items.length === 0 && (
        <p className="text-muted-foreground">
          Your sample cart is empty. Add samples from a stall page.
        </p>
      )}
      <ul className="divide-y rounded-md border">
        {items.map((i) => (
          <li key={i.products!.id} className="flex items-center justify-between gap-3 p-3 text-sm">
            <span>
              {i.products!.name} × {i.qty}
            </span>
            <form action={removeFromCart}>
              <input type="hidden" name="productId" value={i.products!.id} />
              <button className="underline">Remove</button>
            </form>
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <>
          <p className="mt-3 text-sm">
            Estimated total (first price tier): <strong>Rs {total}</strong>. One order is created
            per exhibitor.
          </p>
          <form action={checkout} className="mt-4 grid max-w-md gap-3">
            <h2 className="font-medium">Shipping</h2>
            <input name="name" placeholder="Recipient name" required className={inputCls} />
            <textarea
              name="address"
              placeholder="Full address with pincode"
              required
              className={inputCls + " h-20 py-2"}
            />
            <input name="phone" placeholder="Phone" required className={inputCls} />
            <input name="notes" placeholder="Notes (optional)" className={inputCls} />
            <p className="text-muted-foreground text-xs">
              Placing the order shares this address with the exhibitor only after you pay (escrow,
              test mode), and lets them see your identity.
            </p>
            <Button className="w-fit">Place sample order</Button>
          </form>
        </>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Sample cart">
      <Content />
    </PageFrame>
  );
}
