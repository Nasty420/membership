"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type LandingContent = {
  id: string;
  content_type: "banner" | "member_photo" | "flyer" | "feature_card";
  title: string;
  body: string | null;
  image_url: string | null;
  action_label: string | null;
  action_href: string | null;
};
export type GrandMaster = { id: string; name: string; position: string; active_from: string | null; inactive_on: string | null; description: string | null; image_url: string };

const benefits = [
  { number: "01", title: "Your membership", text: "Keep your profile, benefits, documents, and membership details in one trusted place." },
  { number: "02", title: "Clear account activity", text: "Understand your balance and account activity, then make permitted requests with confidence." },
  { number: "03", title: "Organization updates", text: "Stay close to the moments, announcements, and opportunities that matter to your community." },
];

export function LandingPageContent({ content, grandMasters }: { content: LandingContent[]; grandMasters: GrandMaster[] }) {
  const photos = content.filter((item) => item.content_type === "member_photo");
  const banners = content.filter((item) => item.content_type === "banner");
  const flyers = content.filter((item) => item.content_type === "flyer");
  const cards = content.filter((item) => item.content_type === "feature_card");
  const [photoIndex, setPhotoIndex] = useState(0);

  useEffect(() => {
    if (photos.length < 2) return;
    const timer = window.setInterval(() => setPhotoIndex((index) => (index + 1) % photos.length), 5500);
    return () => window.clearInterval(timer);
  }, [photos.length]);

  const currentPhoto = photos[photoIndex];

  return (
    <>
      {banners.length > 0 && <section aria-label="Featured announcements" className="bg-slate-950 px-5 py-3 lg:px-8"><div className="mx-auto max-w-7xl space-y-3">{banners.map((banner) => <article key={banner.id} className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900 text-white"><img src={banner.image_url!} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" /><div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/75 to-slate-950/10" /><div className="relative flex flex-col gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">Featured</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">{banner.title}</h2>{banner.body && <p className="mt-1 max-w-2xl text-sm text-slate-200">{banner.body}</p>}</div><ContentLink item={banner} dark /></div></article>)}</div></section>}

      <section className="relative isolate overflow-hidden bg-slate-950 text-white">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_82%_18%,rgba(14,165,233,.3),transparent_24rem),radial-gradient(circle_at_10%_85%,rgba(30,64,175,.32),transparent_28rem)]" />
        <div className="mx-auto grid min-h-[610px] max-w-7xl items-center gap-12 px-5 py-20 lg:grid-cols-[1.08fr_.92fr] lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="inline-flex rounded-full border border-sky-300/20 bg-sky-300/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-sky-200">A place to belong</p>
            <h1 className="mt-7 text-5xl font-bold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">Connecting Members and Building Community</h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-slate-300">A modern home for your community—bringing member services, important updates, and shared opportunities together in one place.</p>
            <div className="mt-9 flex flex-wrap gap-3"><Link href="/membership-access" className="rounded-full bg-sky-400 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-xl shadow-sky-500/20 transition hover:-translate-y-0.5 hover:bg-sky-300">Access your membership <span aria-hidden>→</span></Link><a href="#about" className="rounded-full border border-white/20 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-white/10">Explore the portal</a></div>
            <div className="mt-12 flex flex-wrap gap-x-8 gap-y-4 border-t border-white/10 pt-7 text-sm text-slate-300"><span><strong className="mr-2 text-lg text-white">Secure</strong>member access</span><span><strong className="mr-2 text-lg text-white">Simple</strong>account services</span></div>
          </div>
          {currentPhoto ? <div className="relative mx-auto w-full max-w-lg"><div className="absolute -inset-5 -z-10 rounded-[2.25rem] bg-sky-400/20 blur-2xl" /><div className="relative min-h-[425px] overflow-hidden rounded-[2rem] border border-white/15 shadow-2xl"><img src={currentPhoto.image_url!} alt={currentPhoto.title} className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/15 to-transparent" /><div className="absolute inset-x-0 bottom-0 p-7"><p className="text-xl font-bold">{currentPhoto.title}</p>{currentPhoto.body && <p className="mt-2 text-sm leading-6 text-slate-200">{currentPhoto.body}</p>}</div>{photos.length > 1 && <div className="absolute right-5 top-5 flex gap-2">{photos.map((photo, index) => <button key={photo.id} aria-label={`Show ${photo.title}`} onClick={() => setPhotoIndex(index)} className={`h-2.5 rounded-full transition-all ${index === photoIndex ? "w-7 bg-white" : "w-2.5 bg-white/50 hover:bg-white"}`} />)}</div>}</div></div> : <HeroArtwork />}
        </div>
      </section>

      <section id="about" className="scroll-mt-24 px-5 py-20 lg:px-8 lg:py-28"><div className="mx-auto max-w-7xl"><SectionTitle eyebrow="Made for your community" title="The important parts of membership, made beautifully simple." /><div className="mt-12 grid gap-5 md:grid-cols-3">{benefits.map((benefit) => <FeatureCard key={benefit.number} {...benefit} />)}{cards.map((card, index) => <FeatureCard key={card.id} number={`0${index + benefits.length + 1}`} title={card.title} text={card.body ?? ""} item={card} />)}</div></div></section>

      {grandMasters.length > 0 && <GrandMastersCarousel grandMasters={grandMasters} />}

      {flyers.length > 0 && <section id="updates" className="scroll-mt-24 bg-white px-5 py-20 lg:px-8 lg:py-28"><div className="mx-auto max-w-7xl"><SectionTitle eyebrow="From the community" title="News, events, and moments to share." /><div className="mt-12 grid gap-7 md:grid-cols-2 lg:grid-cols-3">{flyers.map((flyer) => <article key={flyer.id} className="group overflow-hidden rounded-3xl border border-slate-100 bg-[#f7f9fc] shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-200/70"><div className="h-56 overflow-hidden"><img src={flyer.image_url!} alt={flyer.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /></div><div className="p-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">Community update</p><h3 className="mt-3 text-xl font-bold tracking-tight text-slate-950">{flyer.title}</h3>{flyer.body && <p className="mt-3 text-sm leading-6 text-slate-600">{flyer.body}</p>}<ContentLink item={flyer} /></div></article>)}</div></div></section>}

      <section className="px-5 py-16 lg:px-8 lg:py-20"><div className="mx-auto flex max-w-7xl flex-col gap-8 overflow-hidden rounded-[2rem] bg-gradient-to-br from-sky-500 to-blue-800 px-7 py-10 text-white shadow-xl shadow-sky-800/20 sm:px-11 sm:py-12 md:flex-row md:items-center md:justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-100">Membership starts here</p><h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Already a member?</h2><p className="mt-3 max-w-xl text-sky-50">Use your organization-issued registration number to reach your personal dashboard.</p></div><Link href="/membership-access" className="shrink-0 rounded-full bg-white px-6 py-3.5 text-center text-sm font-bold text-sky-800 transition hover:-translate-y-0.5 hover:bg-sky-50">Open member access <span aria-hidden>→</span></Link></div></section>
    </>
  );
}

function HeroArtwork() { return <div className="relative mx-auto grid aspect-[1.02] w-full max-w-lg place-items-center overflow-hidden rounded-[2rem] border border-white/10 bg-white/[.06] p-7 shadow-2xl"><div className="absolute -right-20 -top-16 h-64 w-64 rounded-full bg-sky-400/30 blur-3xl" /><div className="absolute -bottom-20 -left-16 h-64 w-64 rounded-full bg-blue-600/35 blur-3xl" /><div className="relative w-full rounded-2xl border border-white/15 bg-slate-950/35 p-6 backdrop-blur"><div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-[.16em] text-sky-200">Member space</span><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /></div><div className="mt-8 h-3 w-3/5 rounded-full bg-white/90" /><div className="mt-3 h-2 w-full rounded-full bg-white/20" /><div className="mt-2 h-2 w-4/5 rounded-full bg-white/20" /><div className="mt-8 grid grid-cols-2 gap-3"><span className="h-24 rounded-xl border border-white/10 bg-white/10" /><span className="h-24 rounded-xl border border-white/10 bg-sky-400/15" /></div></div><p className="absolute bottom-7 text-center text-sm font-medium text-slate-300">Your community&apos;s digital home.</p></div>; }
function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) { return <div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700">{eyebrow}</p><h2 className="mt-4 text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">{title}</h2></div>; }
function FeatureCard({ number, title, text, item }: { number: string; title: string; text: string; item?: LandingContent }) { return <article className="group rounded-3xl border border-slate-200 bg-white p-7 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-sky-200 hover:shadow-xl hover:shadow-slate-200/70"><p className="text-sm font-black tracking-widest text-sky-600">{number}</p><h3 className="mt-10 text-xl font-bold tracking-tight text-slate-950">{title}</h3>{text && <p className="mt-3 text-sm leading-6 text-slate-600">{text}</p>}{item && <ContentLink item={item} />}</article>; }
function GrandMastersCarousel({ grandMasters }: { grandMasters: GrandMaster[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const visibleMasters = getCarouselMasters(grandMasters, activeIndex);
  const featuredIndex = Math.floor(visibleMasters.length / 2);
  const move = (direction: number) => setActiveIndex((index) => (index + direction + grandMasters.length) % grandMasters.length);
  const handleTouchEnd = (event: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(distance) < 36) return;
    move(distance < 0 ? 1 : -1);
  };

  return <section className="overflow-hidden bg-slate-950 py-20 text-white lg:py-28"><div className="mx-auto max-w-7xl px-5 lg:px-8"><p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">Honouring our leadership</p><div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><h2 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">Grand Masters who shaped our story.</h2><p className="max-w-sm text-sm leading-6 text-slate-300">Meet the leaders whose service continues to guide this organization.</p></div></div><div className="grand-masters-viewport mt-12" onTouchStart={(event) => { touchStartX.current = event.touches[0].clientX; }} onTouchEnd={handleTouchEnd}><div className="grand-masters-track">{visibleMasters.map((master, index) => <article key={master.id} className={`grand-master-card group ${index === featuredIndex ? "grand-master-card-featured" : ""} ${visibleMasters.length === 5 && (index === 0 || index === 4) ? "grand-master-card-mobile-hidden" : ""}`}><img src={master.image_url} alt={master.name} className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-105" /><div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" /><div className="absolute inset-x-0 bottom-0 p-4 sm:p-5"><p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-300">{master.position}</p><h3 className="mt-2 text-lg font-bold sm:text-xl">{master.name}</h3><p className="mt-2 text-xs font-medium text-slate-200">{formatService(master.active_from, master.inactive_on)}</p>{master.description && <p className="mt-3 line-clamp-2 text-sm leading-5 text-slate-200">{master.description}</p>}</div></article>)}</div></div>{grandMasters.length > 1 && <div className="mx-auto mt-8 flex max-w-7xl items-center justify-center gap-4 px-5 lg:px-8"><button type="button" onClick={() => move(-1)} className="grand-masters-nav" aria-label="Show previous Grand Master">←</button><div className="flex gap-2" aria-label="Grand Masters carousel position">{grandMasters.map((master, index) => <button key={master.id} type="button" onClick={() => setActiveIndex(index)} aria-label={`Show ${master.name}`} aria-current={index === activeIndex ? "true" : undefined} className={`h-2 rounded-full transition-none ${index === activeIndex ? "w-7 bg-sky-300" : "w-2 bg-white/35 hover:bg-white/70"}`} />)}</div><button type="button" onClick={() => move(1)} className="grand-masters-nav" aria-label="Show next Grand Master">→</button></div>}</section>;
}
function getCarouselMasters(grandMasters: GrandMaster[], activeIndex: number) {
  const offsets = grandMasters.length <= 5
    ? Array.from({ length: grandMasters.length }, (_, index) => index - Math.floor(grandMasters.length / 2))
    : [-2, -1, 0, 1, 2];
  return offsets.map((offset) => grandMasters[(activeIndex + offset + grandMasters.length) % grandMasters.length]);
}
function formatService(activeFrom: string | null, inactiveOn: string | null) { if (!activeFrom && !inactiveOn) return "Service dates to be added"; const start = activeFrom ? new Date(`${activeFrom}T00:00:00`).getFullYear() : "—"; const end = inactiveOn ? new Date(`${inactiveOn}T00:00:00`).getFullYear() : "Present"; return `Active ${start} – ${end}`; }
function ContentLink({ item, dark = false }: { item: LandingContent; dark?: boolean }) { if (!item.action_label || !item.action_href) return null; const className = dark ? "inline-flex shrink-0 rounded-full bg-white px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-sky-100" : "mt-6 inline-flex text-sm font-bold text-sky-700 transition hover:text-sky-950"; const label = <>{item.action_label} <span className="ml-1" aria-hidden>→</span></>; return item.action_href.startsWith("/") ? <Link href={item.action_href} className={className}>{label}</Link> : <a href={item.action_href} target="_blank" rel="noreferrer" className={className}>{label}</a>; }
