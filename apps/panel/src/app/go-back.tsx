"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/v2/primitives";

/** The browser's back button, for pages that have nowhere better to send the visitor. */
export function GoBack() {
  const router = useRouter();
  return (
    <Button variant="soft" onClick={() => router.back()}>
      Go back
    </Button>
  );
}
