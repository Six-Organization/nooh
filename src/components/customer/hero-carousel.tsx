"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

type Slide = { src: string; title: string };

const INTERVAL_MS = 3000;

/**
 * Hero landing: satu foto per layar, geser otomatis tiap 3 detik (loop mulus).
 * Berhenti saat disorot mouse / tab tidak terlihat. Bisa di-swipe di HP.
 * Klik foto → /katalog.
 */
export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const count = slides.length;
  // Track = slide asli + salinan slide pertama di ujung → loop tanpa "balik mundur".
  const track = count > 1 ? [...slides, slides[0]] : slides;
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const swiped = useRef(false);

  const go = useCallback(
    (next: number) => {
      setAnimate(true);
      setIndex(((next % (count + 1)) + count + 1) % (count + 1));
    },
    [count]
  );

  // Auto-geser.
  useEffect(() => {
    if (count < 2 || paused) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") go(index + 1);
    }, INTERVAL_MS);
    return () => clearInterval(t);
  }, [count, paused, index, go]);

  // Sampai di salinan slide pertama → lompat diam-diam ke slide 0.
  function onTransitionEnd() {
    if (index === count) {
      setAnimate(false);
      setIndex(0);
    }
  }

  // Nyalakan lagi animasi setelah lompatan tanpa animasi.
  useEffect(() => {
    if (animate) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => setAnimate(true))
    );
    return () => cancelAnimationFrame(id);
  }, [animate]);

  if (count === 0) return null;
  const active = index % count;

  return (
    <div
      className="group relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        touchX.current = e.touches[0].clientX;
        swiped.current = false;
        setPaused(true);
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        setPaused(false);
        if (start == null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 40) {
          swiped.current = true;
          if (dx < 0) go(index + 1);
          else go(index === 0 ? count - 1 : index - 1);
        }
      }}
    >
      <div className="absolute -inset-3 -z-10 rounded-[26px] bg-[color:var(--gold)] opacity-10 blur-2xl" />
      <div className="overflow-hidden rounded-[22px] border border-[color:var(--line-strong)] p-2 shadow-[0_30px_70px_-30px_rgba(0,0,0,0.6)]">
        <Link
          href="/katalog"
          aria-label="Lihat katalog"
          onClickCapture={(e) => {
            // Swipe di HP jangan dianggap klik.
            if (swiped.current) {
              e.preventDefault();
              swiped.current = false;
            }
          }}
          className="block overflow-hidden rounded-[14px]"
        >
          <div
            className={`flex ${
              animate
                ? "transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:duration-0"
                : ""
            }`}
            style={{ transform: `translateX(-${index * 100}%)` }}
            onTransitionEnd={onTransitionEnd}
          >
            {track.map((s, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={s.src}
                alt={i < count ? s.title : ""}
                aria-hidden={i % count !== active || i === count}
                draggable={false}
                className="aspect-square w-full shrink-0 select-none object-cover"
              />
            ))}
          </div>
          <span className="btn-gold-grad absolute bottom-12 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold shadow-lg transition group-hover:-translate-y-0.5">
            Lihat Katalog <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </div>

      {count > 1 && (
        <div className="absolute inset-x-0 bottom-5 flex justify-center gap-1.5">
          {slides.map((s, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Foto ${i + 1}: ${s.title}`}
              aria-current={i === active}
              onClick={() => go(i)}
              className={`h-1.5 rounded-full transition-all ${
                i === active
                  ? "w-5 bg-[color:var(--gold-hi)]"
                  : "w-1.5 bg-white/60 hover:bg-white"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
