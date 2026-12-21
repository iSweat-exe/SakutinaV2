import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyData } from "./verify-data";

// The link is a secret: no search engine, and no Referer toward the CAPTCHA provider.
export const metadata: Metadata = { title: "Verification", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function VerifyPage({ params }: PageProps<"/verify/[token]">) {
  return (
    <div className="app-shell app-shell-single">
      <main className="panel flex min-h-0 flex-col items-center overflow-y-auto bg-background">
        <Suspense fallback={<div className="mt-24 h-10 w-full max-w-lg rounded-md bg-muted" aria-hidden />}>
          <VerifyData params={params} />
        </Suspense>
      </main>
    </div>
  );
}
