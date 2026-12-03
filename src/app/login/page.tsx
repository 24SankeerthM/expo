import { Suspense } from "react";
import { login, sendMagicLink } from "../actions";
import { AuthForm } from "../auth-form";

async function LoginForm({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <AuthForm
      passwordAction={login}
      magicAction={sendMagicLink}
      mode="login"
      linkError={error === "link"}
    />
  );
}

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <Suspense fallback={null}>
      <LoginForm searchParams={searchParams} />
    </Suspense>
  );
}
