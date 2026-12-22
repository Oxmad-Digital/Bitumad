'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReveal } from '@/hooks/useReveal';
import { PHOTOS, type Category } from './photos';
import './galerie.css';

/** Photos shown at first and added by each "Voir plus" (divisible by 1, 2 and 3 columns). */
const PAGE_SIZE = 12;
/** Minimum horizontal finger travel, in px, to count as a swipe in the viewer. */
const SWIPE_MIN = 50;

const CATEGORIES = Array.from(
  new Set(PHOTOS.map((p) => p.category).filter((c): c is Category => Boolean(c)))
);
const FILTERS: Array<'Tout' | Category> = ['Tout', ...CATEGORIES];
const SHOW_FILTERS = CATEGORIES.length >= 2;

const TILE_SIZES = '(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 33vw';

export default function Galerie() {
  useReveal({ heroSelector: '.gal-hero' });

  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Tout');
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const focusFrom = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const filtered = filter === 'Tout' ? PHOTOS : PHOTOS.filter((p) => p.category === filter);
  const shown = filtered.slice(0, shownCount);
  const remaining = filtered.length - shown.length;
  const current = openIndex !== null ? filtered[openIndex] : null;
  const total = filtered.length;

  function changeFilter(f: (typeof FILTERS)[number]) {
    setFilter(f);
    setShownCount(PAGE_SIZE);
  }

  function showMore() {
    focusFrom.current = shownCount;
    setShownCount((n) => n + PAGE_SIZE);
  }

  // After "Voir plus", move keyboard focus to the first new photo.
  useEffect(() => {
    if (focusFrom.current === null) return;
    gridRef.current
      ?.querySelectorAll<HTMLButtonElement>('.gal-tile')
      [focusFrom.current]?.focus({ preventScroll: true });
    focusFrom.current = null;
  }, [shownCount]);

  const close = useCallback(() => {
    // If the viewer went past the photos already shown, grow the grid up to the last one seen.
    if (openIndex !== null && openIndex >= shownCount) {
      setShownCount(Math.ceil((openIndex + 1) / PAGE_SIZE) * PAGE_SIZE);
    }
    setOpenIndex(null);
    lastTrigger.current?.focus();
  }, [openIndex, shownCount]);

  // The viewer browses every photo of the current filter, not only those already shown.
  const step = useCallback(
    (delta: number) => {
      setOpenIndex((i) => (i === null ? i : (i + delta + total) % total));
    },
    [total]
  );

  // Focus and page scroll lock: only when the viewer opens or closes.
  const isOpen = openIndex !== null;
  useEffect(() => {
    if (!isOpen) return;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, close, step]);

  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }

  function onTouchEnd(e: React.TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    else if (dy > SWIPE_MIN * 2 && Math.abs(dy) > Math.abs(dx)) close();
  }

  const neighbours =
    openIndex !== null && filtered.length > 1
      ? [filtered[(openIndex + 1) % filtered.length], filtered[(openIndex - 1 + filtered.length) % filtered.length]]
      : [];

  return (
    <>
      {/* PAGE HERO */}
      <div className="gal-hero">
        <div className="gal-hero-bg" />
        <div className="gal-hero-grid" />
        <div className="gal-hero-content">
          <div className="gal-eyebrow reveal reveal-delay-1">Galerie photos</div>
          <h1 className="gal-title reveal reveal-delay-2">
            LA GALERIE <em>BITUMAD</em>
          </h1>
          <p className="gal-lead reveal reveal-delay-3">
            Découvrez en images l&apos;activité de Bitumad sur le terrain, partout à Madagascar.
          </p>
        </div>
      </div>

      {/* GALERIE */}
      <section className="gal-section" aria-labelledby="gal-section-title">
        <header className="gal-section-head reveal">
          <div className="eyebrow">
            En images · {PHOTOS.length} photos
          </div>
          <h2 id="gal-section-title" className="gal-section-title">
            Sur le terrain
          </h2>
          <p className="gal-section-lead">
            Une sélection de photos prises sur le terrain. Touchez ou cliquez sur une image pour l&apos;agrandir.
          </p>
        </header>

        {SHOW_FILTERS && (
          <div className="gal-filters" role="group" aria-label="Filtrer les photos par catégorie">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className="gal-filter"
                aria-pressed={filter === f}
                onClick={() => changeFilter(f)}
              >
                {f}
                <span className="gal-filter-count">
                  {f === 'Tout' ? PHOTOS.length : PHOTOS.filter((p) => p.category === f).length}
                </span>
              </button>
            ))}
          </div>
        )}

        <ul className="gal-grid" ref={gridRef}>
          {shown.map((photo, i) => (
            <li key={photo.src} className={`gal-item${photo.wide ? ' gal-item--wide' : ''}`}>
              <button
                type="button"
                className="gal-tile"
                onClick={(e) => {
                  lastTrigger.current = e.currentTarget;
                  setOpenIndex(i);
                }}
                aria-label={`Agrandir : ${photo.title}`}
              >
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  fill
                  sizes={photo.wide ? '(max-width: 640px) 100vw, 66vw' : TILE_SIZES}
                  className="gal-img"
                />
                <span className="gal-caption">
                  {photo.category && <span className="gal-caption-cat">{photo.category}</span>}
                  <span className="gal-caption-title">{photo.title}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        {filtered.length > PAGE_SIZE && (
          <div className="gal-more">
            <p className="gal-more-count" aria-live="polite">
              {shown.length} photos sur {filtered.length}
            </p>
            {remaining > 0 && (
              <button type="button" className="gal-more-btn" onClick={showMore}>
                Voir plus de photos
                <span className="gal-filter-count">+{Math.min(remaining, PAGE_SIZE)}</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* LIGHTBOX */}
      {current && openIndex !== null && (
        <div
          className="gal-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={current.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <button ref={closeRef} type="button" className="gal-lb-close" onClick={close} aria-label="Fermer">
            <svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
          {filtered.length > 1 && (
            <button type="button" className="gal-lb-nav gal-lb-nav--prev" onClick={() => step(-1)} aria-label="Photo précédente">
              <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg>
            </button>
          )}
          <figure className="gal-lb-figure">
            <div className="gal-lb-frame">
              <Image key={current.src} src={current.src} alt={current.alt} fill sizes="100vw" className="gal-lb-img" priority />
              {/* Loads the next and previous photos in advance so browsing feels instant. */}
              {neighbours.map((p) => (
                <Image key={`pre-${p.src}`} src={p.src} alt="" fill sizes="100vw" className="gal-lb-img gal-lb-preload" loading="eager" aria-hidden="true" />
              ))}
            </div>
            <figcaption className="gal-lb-caption">
              {current.category && <span className="gal-caption-cat">{current.category}</span>}
              <span className="gal-lb-title">{current.title}</span>
              <span className="gal-lb-count">
                {openIndex + 1} / {filtered.length}
              </span>
            </figcaption>
          </figure>
          {filtered.length > 1 && (
            <button type="button" className="gal-lb-nav gal-lb-nav--next" onClick={() => step(1)} aria-label="Photo suivante">
              <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
            </button>
          )}
        </div>
      )}

      {/* CTA BANNER */}
      <div className="gal-cta reveal">
        <div className="gal-cta-text">
          <h2>UN CHANTIER<br />EN PRÉPARATION ?</h2>
          <p>Demandez votre devis : nous livrons partout à Madagascar.</p>
        </div>
        <Link href="/#devis" className="gal-cta-btn">
          Obtenir un devis
        </Link>
      </div>
    </>
  );
}
