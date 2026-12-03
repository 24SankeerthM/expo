import Link from "next/link";
import { Suspense } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { homeFor, isRole } from "@/lib/roles";
import { logout } from "@/app/actions";
import { NotificationBell } from "@/components/notification-bell";

async function UserNav() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return (
      <>
        <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Log in
        </Link>
        <Link href="/signup" className={buttonVariants({ size: "sm" })}>
          Sign up
        </Link>
      </>
    );
  }
  const { data: profile } = await supabase.from("profiles").select("role").single();
  const role = isRole(profile?.role) ? profile.role : null;
  return (
    <>
      {role && (
        <Link href={homeFor(role)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Dashboard
        </Link>
      )}
      <NotificationBell />
      <form action={logout}>
        <Button variant="outline" size="sm">
          Log out
        </Button>
      </form>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="font-semibold">
          Video Expo
        </Link>
        <nav className="flex items-center gap-2">
          <Suspense fallback={null}>
            <UserNav />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
