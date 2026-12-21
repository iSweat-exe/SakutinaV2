import { Icon, type IconName } from "@/v2/icon";

type Tone = "ok" | "warn" | "bad";

/** A full-page outcome: verified, a link that no longer works, an outage. */
export function Notice({
  title,
  text,
  tone = "bad",
  icon = "shield",
}: Readonly<{ title: string; text: string; tone?: Tone; icon?: IconName }>) {
  return (
    <section className="vp-notice" role={tone === "bad" ? "alert" : "status"}>
      <span className={`vp-seal ${tone}`}>
        <Icon name={icon} size={30} />
      </span>
      <h1>{title}</h1>
      <p>{text}</p>
    </section>
  );
}
