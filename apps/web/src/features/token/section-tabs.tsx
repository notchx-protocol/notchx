'use client';

import { useEffect, useState } from 'react';

interface Section {
  readonly id: string;
  readonly label: string;
}

/** Sticky in-page tabs, as on a Morpho vault: the section in view is marked in the accent. */
export function SectionTabs({ sections }: { readonly sections: readonly Section[] }) {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActive(entry.target.id);
          }
        }
      },
      { rootMargin: '-180px 0px -55% 0px' },
    );
    for (const section of sections) {
      const element = document.querySelector(`#${CSS.escape(section.id)}`);
      if (element !== null) {
        observer.observe(element);
      }
    }
    return () => {
      observer.disconnect();
    };
  }, [sections]);

  return (
    <nav
      aria-label="Sections"
      className="sticky top-28 z-10 mt-20 border-b-[0.5px] border-white/[0.08] bg-panel md:top-[70px]"
    >
      <ul className="flex gap-5 overflow-x-auto text-[15px] no-scrollbar">
        {sections.map((section) => {
          const isActive = active === section.id;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={isActive ? 'location' : undefined}
                className={`relative flex h-16 items-center whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-white ${
                  isActive
                    ? 'text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-accent'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {section.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
