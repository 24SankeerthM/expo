"use server";

import { cookies } from "next/headers";

export async function dismissFlash() {
  (await cookies()).delete("flash");
}
