'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReveal } from '@/hooks/useReveal';
import './galerie.css';

type Category = 'Transport' | 'Stockage' | 'Livraison' | 'Routes' | 'Chantiers';

interface Photo {
  src: string;
  alt: string;
  title: string;
  /** Optional: the filter bar only shows when at least two categories are used. */
  category?: Category;
  /** Larger tile in the grid. */
  wide?: boolean;
}

const MEDIA = 'https://media.bitumad.mg';

// TODO: replace the generic titles and alt texts with a description of each photo.
const PHOTOS: Photo[] = [
  { src: `${MEDIA}/galerie%20bitumad%201.jpeg`, alt: 'Bitumad — photo de la galerie n°1', title: 'Photo 1' },
  { src: `${MEDIA}/galerie%20bitumad%202.jpeg`, alt: 'Bitumad — photo de la galerie n°2', title: 'Photo 2' },
  { src: `${MEDIA}/galerie%20bitumad%203.jpeg`, alt: 'Bitumad — photo de la galerie n°3', title: 'Photo 3' },
  { src: `${MEDIA}/galerie%20bitumad%204.jpeg`, alt: 'Bitumad — photo de la galerie n°4', title: 'Photo 4' },
  { src: `${MEDIA}/galerie%20bitumad%205.jpeg`, alt: 'Bitumad — photo de la galerie n°5', title: 'Photo 5' },
  { src: `${MEDIA}/bitumad%20galerie%206.jpeg`, alt: 'Bitumad — photo de la galerie n°6', title: 'Photo 6' },
];

const CATEGORIES = Array.from(
  new Set(PHOTOS.map((p) => p.category).filter((c): c is Category => Boolean(c)))
);
const FILTERS: Array<'Tout' | Category> = ['Tout', ...CATEGORIES];
const SHOW_FILTERS = CATEGORIES.length >= 2;

export default function Galerie() {
  useReveal();

  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Tout');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null);

  const visible = filter === 'Tout' ? PHOTOS : PHOTOS.filter((p) => p.category === filter);
  const current = openIndex !== null ? visible[openIndex] : null;

  const close = useCallback(() => {
    setOpenIndex(null);
    lastTrigger.current?.focus();
  }, []);

  const step = useCallback(
    (delta: number) => {
      setOpenIndex((i) => (i === null ? i : (i + delta + visible.length) % visible.length));
    },
    [visible.length]
  );

  useEffect(() => {
    if (openIndex === null) return;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [openIndex, close, step]);

  return (
    <>
      {/* GALERIE */}
      <section className="gal-section">
        <h1 className="visually-hidden">Galerie Bitumad</h1>
        {SHOW_FILTERS && (
        <div className="gal-filters reveal" role="group" aria-label="Filtrer les photos par catégorie">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className="gal-filter"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {f}
              <span className="gal-filter-count">
                {f === 'Tout' ? PHOTOS.length : PHOTOS.filter((p) => p.category === f).length}
              </span>
            </button>
          ))}
        </div>
        )}

        <ul className="gal-grid">
          {visible.map((photo, i) => (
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
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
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
        >
          <button ref={closeRef} type="button" className="gal-lb-close" onClick={close} aria-label="Fermer">
            <svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
          <button type="button" className="gal-lb-nav gal-lb-nav--prev" onClick={() => step(-1)} aria-label="Photo précédente">
            <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <figure className="gal-lb-figure">
            <div className="gal-lb-frame">
              <Image src={current.src} alt={current.alt} fill sizes="100vw" className="gal-lb-img" priority />
            </div>
            <figcaption className="gal-lb-caption">
              {current.category && <span className="gal-caption-cat">{current.category}</span>}
              <span className="gal-lb-title">{current.title}</span>
              <span className="gal-lb-count">
                {openIndex + 1} / {visible.length}
              </span>
            </figcaption>
          </figure>
          <button type="button" className="gal-lb-nav gal-lb-nav--next" onClick={() => step(1)} aria-label="Photo suivante">
            <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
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
