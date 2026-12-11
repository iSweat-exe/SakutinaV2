import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DOC_PAGES, docPage, neighbours } from "@/content/docs";

export function generateStaticParams() {
  return DOC_PAGES.map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: PageProps<"/docs/[slug]">): Promise<Metadata> {
  const page = docPage((await params).slug);

  return page ? { title: page.title, description: page.summary } : {};
}

export default async function DocPageRoute({ params }: PageProps<"/docs/[slug]">) {
  const page = docPage((await params).slug);

  if (!page) {
    notFound();
  }

  const { next } = neighbours(page.slug);

  return (
    <div className="grid grid-cols-1 gap-x-10 xl:grid-cols-[minmax(0,1fr)_220px]">
      <article className="min-w-0 max-w-3xl py-10">
        <h1 className="font-display text-4xl font-bold tracking-tight">{page.title}</h1>
        <p className="mt-3 text-lg text-muted-foreground">{page.summary}</p>
        {page.sections.map((section) => (
          <section key={section.id} id={section.id} className="mt-10 scroll-mt-24 border-t pt-8">
            <h2 className="font-display mb-4 text-2xl font-semibold">{section.title}</h2>
            <div className="flex flex-col gap-4">{section.body}</div>
          </section>
        ))}
        {next ? (
          <div className="mt-14 flex justify-end">
            <Link
              href={`/docs/${next.slug}`}
              className="min-w-56 rounded-xl border p-4 text-right transition-colors hover:border-primary/50"
            >
              <span className="block text-xs text-muted-foreground">Next page</span>
              <span className="font-semibold text-primary">{next.title}</span>
            </Link>
          </div>
        ) : null}
      </article>
      <aside className="sticky top-16 hidden h-fit py-10 xl:block">
        <p className="mb-3 text-sm font-semibold">On this page</p>
        <ul className="flex flex-col gap-2 border-l text-sm">
          {page.sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="-ml-px block border-l border-transparent pl-4 text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
