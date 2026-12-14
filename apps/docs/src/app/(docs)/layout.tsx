import { DocsLayout } from 'fumadocs-ui/layouts/notebook';
import { FullSearchTrigger } from 'fumadocs-ui/layouts/shared/slots/search-trigger';

import { baseOptions } from '@/lib/layout.shared';
import { source } from '@/lib/source';

import type { ReactNode } from 'react';

/** The title and links across the top, search and every section in one sidebar below. */
export default function Layout({ children }: { readonly children: ReactNode }) {
  const { nav, ...options } = baseOptions();
  return (
    <DocsLayout
      {...options}
      nav={{ ...nav, mode: 'top' }}
      searchToggle={{ enabled: false }}
      sidebar={{ banner: <FullSearchTrigger className="w-full rounded-full" /> }}
      tree={source.getPageTree()}
    >
      {children}
    </DocsLayout>
  );
}
