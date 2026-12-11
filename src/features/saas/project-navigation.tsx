"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string };

export function ProjectNavigation({ items, onSelect }: { items: NavItem[]; onSelect?: () => void }) {
  const path = usePathname();
  const current = items.filter(item => path === item.href || path.startsWith(item.href + "/"))
    .sort((first, second) => second.href.length - first.href.length)[0];
  return <nav className="workspace-navigation" aria-label="Project">
    {items.map(item => <Link key={item.href} className="workspace-nav-link" href={item.href} onClick={onSelect}
      aria-current={item.href === current?.href ? "page" : undefined}>{item.label}</Link>)}
  </nav>;
}

export function MobileProjectNavigation({ name, items }: { name: string; items: NavItem[] }) {
  const dialogId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => { dialog.current?.close(); }, [path]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 820px)");
    const onChange = (event: MediaQueryListEvent) => { if (!event.matches) dialog.current?.close(); };
    media.addEventListener("change", onChange);
    return () => { media.removeEventListener("change", onChange); };
  }, []);

  return <div className="saas-mobile-menu">
    <button type="button" className="workspace-menu-toggle" aria-label="Open project navigation"
      aria-controls={dialogId} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => { if (!dialog.current?.open) { dialog.current?.showModal(); setOpen(true); } }}>
      <span className="workspace-menu-icon" aria-hidden="true"><span /><span /><span /></span>
    </button>
    <strong>{name}</strong>
    <dialog id={dialogId} ref={dialog} className="workspace-drawer" aria-labelledby={dialogId + "-name"}
      onClose={event => setOpen(event.currentTarget.open)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="workspace-drawer-content">
        <div className="workspace-drawer-heading">
          <h2 id={dialogId + "-name"}>{name}</h2>
          <button type="button" className="workspace-drawer-close" aria-label="Close navigation"
            onClick={() => dialog.current?.close()}><span aria-hidden="true">×</span></button>
        </div>
        <ProjectNavigation items={items} onSelect={() => dialog.current?.close()} />
      </div>
    </dialog>
  </div>;
}
