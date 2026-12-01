"use client";

import { useId, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, ComponentType, KeyboardEvent, ReactNode } from "react";

export type AppShellLink = {
  href: string;
  label: ReactNode;
  current?: "page" | "location";
};

export type AppShellLinkProps = ComponentPropsWithoutRef<"a"> & { href: string };

export type AppShellProps = {
  brand: ReactNode;
  links: readonly AppShellLink[];
  account?: ReactNode;
  linkComponent?: ComponentType<AppShellLinkProps> | "a";
  children: ReactNode;
  navigationLabel?: string;
  menuLabel?: string;
  skipLabel?: string;
};

export function AppShell({
  brand,
  links,
  account,
  children,
  linkComponent: Link = "a",
  navigationLabel = "Primary",
  menuLabel = "Menu",
  skipLabel = "Skip to content",
}: AppShellProps) {
  const navigationId = useId();
  const contentId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  function dismissMenu(event: KeyboardEvent<HTMLElement>) {
    const toggle = menuButton.current;
    if (event.defaultPrevented || event.key !== "Escape" || !open || !toggle?.getClientRects().length) return;
    setOpen(false);
    toggle.focus();
  }

  return (
    <>
      <header className="acc-shell-header" onKeyDown={dismissMenu}>
        <a className="acc-skip-link" href={"#" + contentId}>{skipLabel}</a>
        <div className="acc-shell-header-inner">
          <div className="acc-brand">{brand}</div>
          {links.length > 0 && (
            <>
              <button
                className="acc-button acc-menu-toggle"
                data-variant="secondary"
                type="button"
                aria-controls={navigationId}
                aria-expanded={open}
                ref={menuButton}
                onClick={() => setOpen(value => !value)}
              >
                {menuLabel}
              </button>
              <nav className="acc-primary-nav" id={navigationId} aria-label={navigationLabel} data-open={open}>
                {links.map(({ href, label, current }) => (
                  <Link key={href} href={href} aria-current={current} onClick={() => setOpen(false)}>{label}</Link>
                ))}
              </nav>
            </>
          )}
          {account != null && <div className="acc-account">{account}</div>}
        </div>
      </header>
      <main className="acc-shell-content" id={contentId} tabIndex={-1}>{children}</main>
    </>
  );
}
