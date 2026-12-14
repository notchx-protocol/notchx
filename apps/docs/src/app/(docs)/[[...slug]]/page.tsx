import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/notebook/page';
import { notFound } from 'next/navigation';

import { Home } from '@/components/home';
import { getMDXComponents } from '@/components/mdx';
import { REPO_URL } from '@/lib/layout.shared';
import { source } from '@/lib/source';

import type { Metadata } from 'next';

interface Properties {
  readonly params: Promise<{ slug?: string[] }>;
}

export default async function Page({ params }: Properties) {
  const { slug } = await params;
  if (slug === undefined) {
    return (
      <DocsPage
        full
        tableOfContent={{ enabled: false }}
        tableOfContentPopover={{ enabled: false }}
        breadcrumb={{ enabled: false }}
        footer={{ enabled: false }}
      >
        <Home />
      </DocsPage>
    );
  }
  const page = source.getPage(slug);
  if (page === undefined) {
    notFound();
  }
  const { body: Body, toc } = await page.data.load();
  const markdownUrl = `/llms.mdx${page.url}`;
  return (
    <DocsPage toc={toc}>
      <div className="flex justify-end gap-2">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover
          markdownUrl={markdownUrl}
          githubUrl={`${REPO_URL}/blob/main/apps/docs/content/${page.path}`}
        />
      </div>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <Body components={getMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

export function generateStaticParams() {
  return [{ slug: undefined }, ...source.generateParams()];
}

export async function generateMetadata({ params }: Properties): Promise<Metadata> {
  const { slug } = await params;
  if (slug === undefined) {
    return { title: { absolute: 'NotchX Docs' } };
  }
  const page = source.getPage(slug);
  if (page === undefined) {
    notFound();
  }
  return { title: page.data.title, description: page.data.description };
}
