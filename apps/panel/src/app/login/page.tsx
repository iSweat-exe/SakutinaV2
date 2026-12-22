import type { Metadata } from "next";
import { Suspense } from "react";
import { Icon, V2Root } from "@/v2";
import { LoginButton } from "./login-button";

export const metadata: Metadata = { title: "Login" };

export default function LoginPage() {
  return (
    <V2Root>
      <div className="lgp">
        <main>
          <div className="dial" aria-hidden="true">
            <span className="ticks" />
            <span className="ticks2" />
            <span className="mark">
              <Icon name="sparkle" />
            </span>
          </div>
          <h1>Sakutina</h1>
          <p className="sub">Sign in to manage your servers.</p>
          <span className="gap" />
          <Suspense fallback={<span className="go wait" aria-hidden="true" />}>
            <LoginButton />
          </Suspense>
        </main>
      </div>
    </V2Root>
  );
}
