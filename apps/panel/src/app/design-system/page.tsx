import Link from "next/link";
import { PageHeader, Section } from "@/v2";

export default function DesignSystemPage() {
  return (
    <>
      <PageHeader title="Design system" description="The reference for the new panel: tokens, shell and components, in light and dark." />
      <Section title="Contents" caption="Everything here is built from design/panel-v2/AGENTS.md.">
        <div className="feed">
          <Link className="row" href="/design-system/tokens">
            <span className="grow">
              <b>Tokens</b>
              <small>Colours, type scale, radii, shadows.</small>
            </span>
          </Link>
          <Link className="row" href="/design-system/components">
            <span className="grow">
              <b>Components</b>
              <small>Buttons, switch, segmented, dropdown, banner, toasts, auto-save, skeleton, empty state.</small>
            </span>
          </Link>
          <Link className="row" href="/design-system/data">
            <span className="grow">
              <b>Data and overlays</b>
              <small>Charts, data table, expandable rows, date picker, inputs, tooltip, dialog.</small>
            </span>
          </Link>
        </div>
      </Section>
    </>
  );
}
