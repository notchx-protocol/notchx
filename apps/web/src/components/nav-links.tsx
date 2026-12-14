'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { DOCS_URL } from '@/lib/documentation';

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/callers', label: 'Agents' },
  { href: '/ratings', label: 'Ratings' },
  { href: '/actions', label: 'Rating actions' },
  { href: '/track-record', label: 'Track record' },
] as const;

/** Home is the league; token and run pages belong to the ratings. */
function isActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  if (href === '/ratings') {
    return ['/ratings', '/token/', '/runs/'].some((prefix) => pathname.startsWith(prefix));
  }
  return pathname.startsWith(href);
}

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="order-last -mx-4 w-full overflow-x-auto px-4 no-scrollbar sm:-mx-6 sm:px-6 md:order-none md:mx-0 md:w-auto md:px-0"
    >
      <ul className="flex gap-1 text-[13px] whitespace-nowrap">
        {NAV.map((item) => {
          const isCurrent = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isCurrent ? 'page' : undefined}
                className={`flex h-10 items-center rounded-lg px-4 transition focus-visible:outline-2 focus-visible:outline-white ${
                  isCurrent
                    ? 'bg-white/10 text-white'
                    : 'text-white/80 hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
        <li>
          <a
            href={DOCS_URL}
            className="flex h-10 items-center rounded-lg px-4 text-white/80 transition hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
          >
            Docs
          </a>
        </li>
      </ul>
    </nav>
  );
}
