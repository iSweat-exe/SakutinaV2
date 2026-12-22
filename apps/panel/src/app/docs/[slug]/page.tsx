import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Article } from "@/components/docs/article";
import { DETAILED_PAGES, DOC_PAGES, docPage } from "@/content/docs";

export function generateStaticParams() {
  return [...DOC_PAGES.filter((page) => !page.href), ...DETAILED_PAGES].map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: PageProps<"/docs/[slug]">): Promise<Metadata> {
  const page = docPage((await params).slug);

  return page ? { title: page.title, description: page.summary } : {};
}

async function DocPageContent({ params }: Pick<PageProps<"/docs/[slug]">, "params">) {
  const page = docPage((await params).slug);

  if (!page) {
    notFound();
  }

  return <Article page={page} />;
}

export default function DocPageRoute({ params }: PageProps<"/docs/[slug]">) {
  return (
    <Suspense fallback={<main className="sheet wide" />}>
      <DocPageContent params={params} />
    </Suspense>
  );
}
