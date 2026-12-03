import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardShell } from "../dashboard-shell";

export default function AdminHome() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Admin dashboard">
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Link href="/admin/moderation">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Video moderation</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Approve or reject exhibitor videos.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/expos">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Expos</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Create expos and pavilions, approve applications.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/kyb">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>KYB queue</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Review documents, GPS checks and tiers.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/escrow">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Escrow</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Verify dispatch proofs, resolve disputes, ledger.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/users">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Users</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Accounts and platform numbers.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/companies">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Companies and plans</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                KYB tier and plan per company.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/flags">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Feature flags</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Billing and monetisation switches, action log.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/sponsored">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Sponsored slots</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Banners, featured pavilions, pinned pitches.
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/reports">
            <Card className="hover:bg-muted/50 h-full">
              <CardHeader>
                <CardTitle>Reports</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Review reported conversations.
              </CardContent>
            </Card>
          </Link>
        </div>
      </DashboardShell>
    </Suspense>
  );
}
