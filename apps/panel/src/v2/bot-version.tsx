import { getBotHealth } from "@/lib/bot-health";

/** The running bot's version and commit, under the brand in the sidebar. Its line is reserved while unknown. */
export async function BotVersion() {
  const health = await getBotHealth();
  const version = health.state === "unreachable" ? null : health.version;
  const commit = health.state === "unreachable" ? null : health.commit;
  return <small className="ver">{version ? `${version}${commit ? ` - ${commit.slice(0, 7)}` : ""}` : "\u00a0"}</small>;
}
