import Link from "next/link";
import { groupOf, hrefOf, neighbours } from "@/content/docs";
import type { DocPage } from "@/content/docs/types";
import { Icon } from "@/v2/icon";
import { Toc } from "./toc";

export function Article({ page }: Readonly<{ page: DocPage }>) {
  const { previous, next } = neighbours(page.slug);
  const toc = page.sections.map(({ id, title }) => ({ id, title }));

  return (
    <main className={toc.length ? "sheet" : "sheet wide"}>
      <article className="body">
        <span className="crumb">{groupOf(page)}</span>
        <h1 className="tt">
          <Icon name="doc" />
          <span>{page.title}</span>
        </h1>
        <p className="lead">{page.summary}</p>
        {page.custom}
        {page.sections.map((section) => (
          <section key={section.id}>
            <h2 id={section.id}>{section.title}</h2>
            {section.body}
          </section>
        ))}
        <div className="pager">
          {previous && (
            <Link className="pg" href={hrefOf(previous)}>
              <small>Previous</small>
              <b>{previous.title}</b>
            </Link>
          )}
          {next && (
            <Link className="pg nx" href={hrefOf(next)}>
              <small>Next</small>
              <b>{next.title}</b>
            </Link>
          )}
        </div>
      </article>
      {toc.length > 0 && <Toc items={toc} />}
    </main>
  );
}
