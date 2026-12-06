"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
const slides = [
  { src: "/products-fidex/tshirt-black.jpg", alt: "Black Fidex t-shirt" },
  { src: "/products-fidex/sneakers.jpg", alt: "White canvas sneakers" },
  { src: "/products-fidex/watch.jpg", alt: "Classic wristwatch" },
  { src: "/products-fidex/grooming-set.jpg", alt: "Grooming essentials" },
  { src: "/products-fidex/jeans.jpg", alt: "Denim jeans" },
  { src: "/products-fidex/sunglasses.jpg", alt: "Sunglasses" },
];
export default function Hero() {
  const [active, setActive] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => setActive((n) => (n + 1) % slides.length), 4500); return () => window.clearInterval(timer); }, []);
  return <section className="relative isolate min-h-[340px] overflow-hidden bg-ink md:min-h-[430px]">
    {slides.map((slide, i) => <Image key={slide.src} src={slide.src} alt={slide.alt} fill priority={i === 0} sizes="100vw" className={`object-cover transition-opacity duration-1000 ${active === i ? "opacity-100" : "opacity-0"}`} />)}
    <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/10" />
    <div className="relative z-10 flex min-h-[340px] flex-col justify-center px-5 py-12 text-white md:min-h-[430px] md:px-12"><p className="text-xs font-semibold uppercase tracking-[0.25em] text-white/80">Fidex Store</p><h1 className="display-type mt-3 max-w-2xl text-5xl uppercase leading-[0.98] md:text-7xl">Style. Confidence. Everything you.</h1><p className="mt-4 max-w-md text-sm text-white/80 md:text-base">Discover clothing, accessories and everyday essentials.</p><Link href="/shop" className="mt-7 flex w-fit items-center gap-3 bg-gold px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white hover:text-ink">Shop now <ArrowRight className="h-4 w-4" /></Link></div>
    <div className="absolute bottom-5 right-5 z-20 flex gap-2 md:right-12">{slides.map((slide, i) => <button key={slide.src} type="button" onClick={() => setActive(i)} aria-label={`Show slide ${i + 1}`} aria-current={active === i} className={`h-1.5 rounded-full transition-all ${active === i ? "w-8 bg-white" : "w-3 bg-white/50"}`} />)}</div>
  </section>;
}
