'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { ChevronRight, PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react';
import { CommandMenuTrigger } from '@/components/dashboard/command-menu';
import { Brand } from '@/components/brand';
import { OrgSwitcher } from '@/components/dashboard/org-switcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { sectionFor, sections, type Section } from '@/components/dashboard/sections';
import { cn } from '@/lib/utils';

const STORAGE_KEY = 'zuko:sidebar-collapsed';

function LinkItem({
  label,
  icon: Icon,
  href,
  active,
  collapsed,
  onNavigate,
}: {
  label: string;
  icon: LucideIcon;
  href: string;
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? label : undefined}
        className={cn(
          'flex h-8 items-center gap-2 rounded-md px-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
          active
            ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
            : 'text-sidebar-foreground/80',
          collapsed && 'justify-center px-0',
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        {collapsed ? (
          <span className="sr-only">{label}</span>
        ) : (
          <span className="flex-1 truncate">{label}</span>
        )}
      </Link>
    </li>
  );
}

function ExpandableLinkItem({
  section,
  pathname,
  active,
  onNavigate,
}: {
  section: Section;
  pathname: string;
  active: boolean;
  onNavigate?: () => void;
}) {
  const [expanded, setExpanded] = useState(active);
  const links = section.links ?? [];

  return (
    <li>
      <div
        className={cn(
          'flex h-8 items-center gap-2 rounded-md pr-1 pl-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
          active && !expanded
            ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
            : 'text-sidebar-foreground/80',
        )}
      >
        <Link
          href={section.href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className="flex h-full flex-1 items-center gap-2"
        >
          <section.icon className="size-4 shrink-0" aria-hidden />
          <span className="flex-1 truncate">{section.label}</span>
        </Link>
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-label={expanded ? `Collapse ${section.label}` : `Expand ${section.label}`}
          className="flex size-6 shrink-0 items-center justify-center rounded hover:bg-sidebar-border"
        >
          <ChevronRight className={cn('size-3.5 transition-transform', expanded && 'rotate-90')} aria-hidden />
        </button>
      </div>
      {expanded && (
        <ul className="mt-0.5 space-y-0.5 border-l border-sidebar-border py-0.5 pl-3.5">
          {links.map((link) => {
            const linkActive =
              !!link.href && (pathname === link.href || pathname.startsWith(`${link.href}/`));
            return (
              <li key={link.label}>
                {link.href ? (
                  <Link
                    href={link.href}
                    onClick={onNavigate}
                    aria-current={linkActive ? 'page' : undefined}
                    className={cn(
                      'flex h-7 items-center rounded-md px-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                      linkActive
                        ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                        : 'text-sidebar-foreground/80',
                    )}
                  >
                    <span className="flex-1 truncate">{link.label}</span>
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="flex h-7 cursor-not-allowed items-center gap-1.5 px-2 text-sm text-sidebar-foreground/50"
                  >
                    <span className="flex-1 truncate">{link.label}</span>
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                      Soon
                    </Badge>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false; // Storage can be unavailable; start expanded.
  }
}

function writeCollapsed(value: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Ignore: the preference simply won't persist.
  }
  listeners.forEach((listener) => listener());
}

export function Sidebar({
  mobile = false,
  onNavigate,
}: { mobile?: boolean; onNavigate?: () => void } = {}) {
  const pathname = usePathname();
  const current = sectionFor(pathname);
  // Server render and hydration use the expanded default, then the stored preference applies.
  const preference = useSyncExternalStore(subscribe, readCollapsed, () => false);
  const collapsed = !mobile && preference;
  const toggle = () => writeCollapsed(!collapsed);

  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      className={cn(
        'min-h-0 shrink-0 flex-col border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 motion-reduce:transition-none',
        mobile ? 'flex h-full w-full' : 'hidden border-r md:flex',
        !mobile && (collapsed ? 'w-14' : 'w-60'),
      )}
    >
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-sidebar-border',
          collapsed ? 'justify-center' : 'justify-between pr-2 pl-4',
        )}
      >
        {collapsed ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-label="Expand sidebar"
            aria-expanded={false}
          >
            <ToggleIcon aria-hidden />
          </Button>
        ) : (
          <>
            <Brand />
            {!mobile && (
              <Button
                variant="ghost"
                size="icon"
                onClick={toggle}
                aria-label="Collapse sidebar"
                aria-expanded
              >
                <ToggleIcon aria-hidden />
              </Button>
            )}
          </>
        )}
      </div>
      <div className="shrink-0 border-b border-sidebar-border p-3">
        <OrgSwitcher collapsed={collapsed} onNavigate={onNavigate} />
      </div>
      {!mobile && (
        <div className="px-3 pt-3">
          <CommandMenuTrigger collapsed={collapsed} />
        </div>
      )}
      <nav aria-label="Main" className="flex-1 overflow-y-auto p-3">
        <ul className="space-y-0.5">
          {sections.map((section) =>
            section.links && section.links.length > 0 && !collapsed ? (
              <ExpandableLinkItem
                key={section.key}
                section={section}
                pathname={pathname}
                active={current?.key === section.key}
                onNavigate={onNavigate}
              />
            ) : (
              <LinkItem
                key={section.key}
                label={section.label}
                icon={section.icon}
                href={section.href}
                active={current?.key === section.key}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            ),
          )}
        </ul>
      </nav>
    </aside>
  );
}
