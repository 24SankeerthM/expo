"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormState } from "./actions";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function AuthForm({
  passwordAction,
  magicAction,
  mode,
  linkError,
}: {
  passwordAction: Action;
  magicAction: Action;
  mode: "login" | "signup";
  linkError?: boolean;
}) {
  const [useMagic, setUseMagic] = useState(false);
  const [pState, pAction, pPending] = useActionState(passwordAction, undefined);
  const [mState, mAction, mPending] = useActionState(magicAction, undefined);
  const state = useMagic ? mState : pState;
  const pending = useMagic ? mPending : pPending;
  const showProfile = mode === "signup";

  return (
    <Card className="mx-auto mt-10 w-full max-w-sm">
      <CardHeader>
        <CardTitle>{mode === "login" ? "Log in" : "Create account"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={useMagic ? mAction : pAction} className="flex flex-col gap-3">
          {showProfile && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="displayName">Your name</Label>
                <Input id="displayName" name="displayName" required={!useMagic} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="role">I am a</Label>
                <select
                  id="role"
                  name="role"
                  defaultValue="buyer"
                  className="border-input h-9 rounded-md border bg-transparent px-3 text-sm"
                >
                  <option value="buyer">Buyer</option>
                  <option value="exhibitor">Exhibitor</option>
                </select>
              </div>
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" required />
          </div>
          {!useMagic && (
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" name="password" type="password" required />
            </div>
          )}
          {linkError && (
            <p role="alert" className="text-destructive text-sm">
              That sign-in link is invalid or expired.
            </p>
          )}
          {state?.error && (
            <p role="alert" className="text-destructive text-sm">
              {state.error}
            </p>
          )}
          {state?.message && <p className="text-sm text-green-700">{state.message}</p>}
          <Button disabled={pending}>
            {pending
              ? "Please wait…"
              : useMagic
                ? "Email me a link"
                : mode === "login"
                  ? "Log in"
                  : "Sign up"}
          </Button>
          <Button type="button" variant="link" onClick={() => setUseMagic((v) => !v)}>
            {useMagic ? "Use a password instead" : "Email me a magic link instead"}
          </Button>
          <Link className="text-sm underline" href={mode === "login" ? "/signup" : "/login"}>
            {mode === "login" ? "Need an account? Sign up" : "Have an account? Log in"}
          </Link>
        </form>
      </CardContent>
    </Card>
  );
}
