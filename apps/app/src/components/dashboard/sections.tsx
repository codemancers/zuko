'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Briefcase, Radio, Search, Sparkles, UserRound, type LucideIcon } from 'lucide-react';
import { getObjectIcon } from '@/components/records/object-icons';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** `title` is the page heading when it should say more than the tab does. */
export type SectionTab = { label: string; href?: string; title?: string };
export type Section = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Where the sidebar link goes. */
  href: string;
  /** Paths under this prefix belong to the section. */
  prefix: string;
  tabs: SectionTab[];
};

export const sections: Section[] = [
  {
    key: 'ai',
    label: 'AI',
    icon: Sparkles,
    href: '/chat/new',
    prefix: '/chat',
    tabs: [
      { label: 'New chat', href: '/chat/new' },
      { label: 'Your chats', href: '/chat/history' },
      { label: 'Skills' },
    ],
  },
  {
    key: 'prospect',
    label: 'Prospect',
    icon: Search,
    href: '/prospect/prospect',
    prefix: '/prospect',
    tabs: [
      { label: 'Prospects', href: '/prospect/prospect' },
      { label: 'Companies', href: '/prospect/company' },
      { label: 'Campaigns', href: '/prospect/campaign' },
      { label: 'Leads', href: '/prospect/lead' },
    ],
  },
  {
    key: 'reach',
    label: 'Reach',
    icon: Radio,
    href: '/reach/campaign',
    prefix: '/reach',
    tabs: [
      { label: 'Campaigns', href: '/reach/campaign' },
      { label: 'Sequences' },
      { label: 'Channels' },
      { label: 'Meetings' },
    ],
  },
  {
    key: 'crm',
    label: 'CRM',
    icon: Briefcase,
    href: '/records/contact',
    prefix: '/records',
    tabs: [
      { label: 'Contacts', href: '/records/contact' },
      { label: 'Companies', href: '/records/company' },
      { label: 'Deals', href: '/records/deal' },
    ],
  },
  {
    key: 'tasks',
    label: 'Tasks',
    icon: getObjectIcon('task'),
    href: '/tasks/yours',
    prefix: '/tasks',
    tabs: [
      { label: 'Yours', href: '/tasks/yours', title: 'Your tasks' },
      { label: 'Collaborating', href: '/tasks/collaborating', title: 'Tasks you collaborate on' },
      { label: 'All', href: '/tasks/all', title: 'All tasks' },
    ],
  },
  {
    key: 'profile',
    label: 'Profile',
    icon: UserRound,
    href: '/account/profile',
    prefix: '/account',
    tabs: [
      { label: 'Profile', href: '/account/profile' },
      { label: 'Connections', href: '/account/connections' },
    ],
  },
];

export function sectionFor(pathname: string): Section | undefined {
  // Tasks are records, but they are their own section, not a CRM tab.
  if (pathname === '/records/task') return sections.find((s) => s.key === 'tasks');
  return sections.find((s) => pathname === s.prefix || pathname.startsWith(`${s.prefix}/`));
}

/** The tab bar shown above the pages of the section you are in. */
export function SectionTabs() {
  const pathname = usePathname();
  const section = sectionFor(pathname);
  if (!section || section.tabs.length === 0) return null;
  const open = section.tabs.find(
    (t) => t.href && (pathname === t.href || pathname.startsWith(`${t.href}/`)),
  );
  const title = open?.title ?? open?.label ?? section.label;
  return (
    <div className="shrink-0 bg-background">
      <div className="flex items-center gap-3 px-4 pt-6 pb-1 sm:px-6">
        <p className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{title}</p>
      </div>
      <nav
        aria-label={`${section.label} sections`}
        className="mt-4 flex gap-6 overflow-x-auto border-b px-4 sm:px-6"
      >
        {section.tabs.map((tab) => {
          const active =
            !!tab.href && (pathname === tab.href || pathname.startsWith(`${tab.href}/`));
          return tab.href ? (
            <Link
              key={tab.label}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px shrink-0 border-b-2 px-0.5 pb-3 text-sm font-medium transition-colors',
                active
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
            </Link>
          ) : (
            <span
              key={tab.label}
              aria-disabled="true"
              className="-mb-px flex shrink-0 cursor-not-allowed items-center gap-1.5 border-b-2 border-transparent px-0.5 pb-3 text-sm font-medium text-muted-foreground/60"
            >
              {tab.label}
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                Soon
              </Badge>
            </span>
          );
        })}
      </nav>
    </div>
  );
}
