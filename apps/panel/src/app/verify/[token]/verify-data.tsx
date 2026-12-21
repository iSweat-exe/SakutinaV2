import { inspectLink } from "@/lib/verification-bot";
import { VerifyForm } from "./verify-form";
import { Notice } from "./notice";

/** Asks the bot what this link is for. Reads the request: render it inside <Suspense>. */
export async function VerifyData({ params }: Readonly<{ params: Promise<{ token: string }> }>) {
  const { token } = await params;
  const info = /^[A-Za-z0-9_-]{20,128}$/.test(token) ? await inspectLink(token) : ({ state: "invalid" } as const);

  if (info.state === "unavailable") {
    return (
      <Notice
        title="Verification is unavailable"
        text="The verification service is not available right now. Try again in a few minutes."
        tone="warn"
        icon="alert"
      />
    );
  }

  if (info.state === "invalid") {
    return (
      <Notice
        title="This link no longer works"
        text="A verification link works once and lasts 10 minutes. Go back to the verification channel on Discord and press the button again to get a new one."
        icon="clock"
      />
    );
  }

  return <VerifyForm token={token} guildName={info.guildName} guildIcon={info.guildIcon} title={info.title} />;
}
