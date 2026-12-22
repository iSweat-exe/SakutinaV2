import type { Metadata } from "next";
import { Suspense } from "react";
import { Icon, V2Root } from "@/v2";
import { VerifyData } from "./verify-data";

// The link is a secret: no search engine, and no Referer toward the CAPTCHA provider.
export const metadata: Metadata = { title: "Verification", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function VerifyPage({ params }: PageProps<"/verify/[token]">) {
  return (
    <V2Root>
      <main className="vp">
        <span className="svbrand">
          <span className="mark">
            <Icon name="sparkle" />
          </span>
          Sakutina
        </span>
        <Suspense fallback={<div className="vp-skeleton" aria-hidden />}>
          <VerifyData params={params} />
        </Suspense>
      </main>
    </V2Root>
  );
}
