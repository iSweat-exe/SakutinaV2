import type { Metadata } from "next";
import { Suspense } from "react";
import { ShieldCheck } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { LoginButton } from "./login-button";

export const metadata: Metadata = { title: "Login" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col items-center justify-center gap-6 p-6 text-center">
      <IconTile icon={ShieldCheck} tint="blue" size="lg" />
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Sakutina</h1>
        <p className="text-sm text-muted-foreground">Sign in to manage your servers.</p>
      </div>
      <Suspense fallback={<div className="h-10 w-full rounded-md bg-muted" aria-hidden />}>
        <LoginButton />
      </Suspense>
    </main>
  );
}
