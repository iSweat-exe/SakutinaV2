import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon, V2Root } from "@/v2";
import { NotFoundContent } from "./not-found-content";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <V2Root>
      <div className="nfp">
        <header>
          <Link href="/servers" className="svbrand">
            <span className="mark">
              <Icon name="sparkle" />
            </span>
            Sakutina
          </Link>
        </header>
        <main>
          <div className="nfbox">
            <div className="nfnum" role="img" aria-label="Error 404">
              <span>4</span>
              <span>0</span>
              <span>4</span>
            </div>
            <Suspense fallback={<div className="nfwait" aria-hidden="true" />}>
              <NotFoundContent />
            </Suspense>
          </div>
        </main>
      </div>
    </V2Root>
  );
}
