import { dismissFlash } from "@/app/flash-actions";
import { readFlash } from "@/lib/flash";

export async function FlashBanner() {
  const f = await readFlash();
  if (!f) return null;
  return (
    <div
      role={f.t === "err" ? "alert" : "status"}
      className={`mx-auto mt-3 flex max-w-6xl items-center justify-between rounded-md px-4 py-2 text-sm ${
        f.t === "err" ? "bg-red-100 text-red-900" : "bg-green-100 text-green-900"
      }`}
    >
      <span>{f.m}</span>
      <form action={dismissFlash}>
        <button className="underline">Dismiss</button>
      </form>
    </div>
  );
}
