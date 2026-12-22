"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/v2/icon";

/** The browser's back button, for pages that have nowhere better to send the visitor. */
export function GoBack() {
  const router = useRouter();
  return (
    <button type="button" className="btn soft" onClick={() => router.back()}>
      <Icon name="enter" />
      Go back
    </button>
  );
}
