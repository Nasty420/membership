"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { whatsappChatUrl } from "@/lib/whatsapp";

const links = [
  { href: "/", label: "Home" },
  { href: "/#about", label: "About" },
  { href: "/#updates", label: "Updates" },
  { href: "/membership-access", label: "Member access" },
];

type Organization = { name: string; logo_url: string | null; support_email?: string | null; support_phone?: string | null; support_message?: string | null };
const defaultOrganization: Organization = { name: "Membership Portal", logo_url: null, support_email: null, support_phone: null, support_message: null };

export function PublicSiteShell({ children, organization: initialOrganization }: { children: ReactNode; organization?: Organization }) {
  const [open, setOpen] = useState(false);
  const [organization, setOrganization] = useState<Organization>(initialOrganization ?? defaultOrganization);

  useEffect(() => {
    if (initialOrganization) return;
    fetch("/api/organization").then((response) => response.ok ? response.json() : null).then((data) => {
      if (data?.name) setOrganization(data);
    }).catch(() => {});
  }, [initialOrganization]);

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f9fc] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-4 lg:px-8">
          <Link href="/" className="group flex items-center gap-3" onClick={() => setOpen(false)}>
            <BrandMark organization={organization} />
            <span>
              <span className="block text-base font-bold tracking-tight text-slate-950">{organization.name}</span>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-700">Our community, connected</span>
            </span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm font-semibold lg:flex">
            {links.map((link) => <Link key={link.href} href={link.href} className="text-slate-600 transition hover:text-sky-700">{link.label}</Link>)}
          </nav>

          <button type="button" aria-label="Toggle navigation" aria-expanded={open} onClick={() => setOpen(!open)} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 text-slate-700 transition hover:bg-slate-50 lg:hidden">
            <span className="sr-only">Menu</span>
            <span className="block w-5"><span className="block h-0.5 bg-current" /><span className="my-1.5 block h-0.5 bg-current" /><span className="block h-0.5 bg-current" /></span>
          </button>
        </div>
        {open && <nav aria-label="Mobile navigation" className="border-t border-slate-100 bg-white px-5 py-4 shadow-lg lg:hidden">{links.map((link) => <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className="block rounded-xl px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-800">{link.label}</Link>)}</nav>}
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="overflow-hidden bg-slate-950 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 lg:grid-cols-2 lg:px-8">
          <div>
            <div className="flex items-center gap-3"><BrandMark organization={organization} compact /><p className="text-lg font-bold text-white">{organization.name}</p></div>
            <p className="mt-5 max-w-md text-sm leading-7 text-slate-400">A welcoming, secure home for organization news, benefits, resources, and member services.</p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:max-w-md sm:justify-self-end">
            <div><p className="text-sm font-bold text-white">Explore</p><div className="mt-4 space-y-3 text-sm">{links.slice(0, 3).map((link) => <Link key={link.href} href={link.href} className="block transition hover:text-sky-300">{link.label}</Link>)}</div></div>
            <div><p className="text-sm font-bold text-white">Member services</p><div className="mt-4 space-y-3 text-sm"><Link href="/membership-access" className="block transition hover:text-sky-300">Account access</Link><SupportDetails organization={organization} /></div></div>
          </div>
        </div>
        <div className="border-t border-white/10"><div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-5 text-xs text-slate-500 sm:flex-row sm:justify-between lg:px-8"><span>© {new Date().getFullYear()} Membership Portal. All rights reserved.</span><span>Built for a stronger community.</span></div></div>
      </footer>
    </div>
  );
}

function SupportDetails({ organization }: { organization: Organization }) {
  if (!organization.support_email && !organization.support_phone && !organization.support_message) return <span className="block text-slate-500">Contact your organization for support.</span>;
  const whatsappUrl = whatsappChatUrl(organization.support_phone);
  return <div className="space-y-2 text-slate-400">{organization.support_message && <p>{organization.support_message}</p>}{organization.support_email && <a className="block break-all transition hover:text-sky-300" href={`mailto:${organization.support_email}`}>{organization.support_email}</a>}{whatsappUrl && <><a className="block transition hover:text-sky-300" href={whatsappUrl} target="_blank" rel="noopener noreferrer">Contact your organization for support</a><a className="block text-xs transition hover:text-sky-300" href={whatsappUrl} target="_blank" rel="noopener noreferrer">WhatsApp: {organization.support_phone}</a></>}</div>;
}

function BrandMark({ organization, compact = false }: { organization: Organization; compact?: boolean }) {
  const size = compact ? "h-10 w-10 rounded-xl" : "h-11 w-11 rounded-2xl";
  if (organization.logo_url) return <img src={organization.logo_url} alt={`${organization.name} logo`} className={`${size} object-cover shadow-lg shadow-sky-700/20`} />;
  return <span className={`grid ${size} place-items-center bg-gradient-to-br from-sky-500 to-blue-800 text-sm font-black tracking-tight text-white shadow-lg shadow-sky-700/20 transition group-hover:-rotate-3`}>{organization.name.slice(0, 2).toUpperCase()}</span>;
}
