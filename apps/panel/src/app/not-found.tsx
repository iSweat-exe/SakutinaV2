import type { Metadata } from "next";
import Link from "next/link";
import { Icon, V2Root } from "@/v2";
import { Button } from "@/v2/primitives";
import { GoBack } from "./go-back";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <V2Root>
      <div className="solo">
        <main>
          <span className="brandrow">
            <span className="mark">
              <Icon name="sparkle" />
            </span>
            Sakutina
          </span>
          <div className="nf">
            <span className="big">404</span>
            <h1>This page does not exist</h1>
            <p>The link may be broken, or the page may have moved. Pick up where you left off from one of these.</p>
            <div className="acts">
              <Button href="/v2/servers">Back to your servers</Button>
              <GoBack />
            </div>
          </div>
          <div className="feed">
            <Link href="/login" className="row pick">
              <span className="tile">
                <Icon name="user" />
              </span>
              <span className="grow">
                <b>Sign in again</b>
                <small>If the page asked you to sign in, start over from here.</small>
              </span>
              <Icon name="right" className="go" />
            </Link>
          </div>
        </main>
      </div>
    </V2Root>
  );
}
