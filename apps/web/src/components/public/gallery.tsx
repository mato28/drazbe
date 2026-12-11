'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';

/** Tile spans in the 4×2 desktop grid, by photo count (the main photo is always 2×2). */
const TILE_LAYOUT: Record<number, string[]> = {
  2: ['md:col-span-2 md:row-span-2', 'md:col-span-2 md:row-span-2'],
  3: ['md:col-span-2 md:row-span-2', 'md:col-span-2', 'md:col-span-2'],
  4: ['md:col-span-2 md:row-span-2', 'md:col-span-2', '', ''],
  5: ['md:col-span-2 md:row-span-2', '', '', '', ''],
};

const roundButton =
  'flex items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white';

/**
 * Photo grid from the design: main photo (2×2) + up to four tiles; phones show the main photo.
 * Any photo (or "Vse fotografije") opens a full-screen viewer: one photo at a time, arrows,
 * thumbnails, keyboard (←/→/Esc) and swipe.
 */
export function Gallery({ photoIds, title }: { photoIds: string[]; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const [index, setIndex] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const count = photoIds.length;
  const tiles = photoIds.slice(0, 5);
  const layout = TILE_LAYOUT[tiles.length] ?? [];
  const alt = (i: number) => `${title} – fotografija ${String(i + 1)}`;

  const open = (i: number) => {
    setIndex(i);
    dialog.current?.showModal();
    setOpen(true);
  };
  const close = () => {
    dialog.current?.close();
  };
  const go = (step: number) => {
    setIndex((i) => (i + step + count) % count);
  };
  const current = photoIds[index];

  // The page behind the viewer does not scroll.
  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Keep the current thumbnail in view.
  useEffect(() => {
    thumbs.current?.children[index]?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [index]);

  return (
    <>
      <div
        className={cn(
          'relative mt-4 grid h-[clamp(260px,42vw,480px)] gap-2 overflow-hidden rounded-3xl',
          tiles.length > 1 && 'md:grid-cols-4 md:grid-rows-2',
        )}
      >
        {tiles.length === 0 ? (
          <div className="bg-placeholder" />
        ) : (
          tiles.map((id, i) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                open(i);
              }}
              aria-label={`Odpri ${alt(i)}`}
              className={cn(
                'relative overflow-hidden bg-placeholder',
                i > 0 && 'hidden md:block',
                layout[i],
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- signed-URL redirect */}
              <img
                src={publicDocumentUrl(id)}
                alt=""
                loading={i === 0 ? 'eager' : 'lazy'}
                className="size-full object-cover transition-transform duration-300 hover:scale-[1.02]"
              />
            </button>
          ))
        )}
        {count > 1 && (
          <button
            type="button"
            onClick={() => {
              open(0);
            }}
            className="absolute right-3 bottom-3 rounded-md bg-card px-3.5 py-2.5 text-sm font-semibold text-ink hover:bg-hover"
          >
            Vse fotografije
          </button>
        )}
      </div>

      {count > 0 && (
        <dialog
          ref={dialog}
          aria-label={`Fotografije: ${title}`}
          onClose={() => {
            setOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') go(-1);
            if (e.key === 'ArrowRight') go(1);
          }}
          className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#0e1b3d]/90 p-0 text-white backdrop-blur-xl backdrop:bg-transparent open:flex open:flex-col"
        >
          <div className="flex items-center justify-between px-4 pt-4 sm:px-6">
            <p aria-live="polite" className="text-sm font-medium text-white/80 num">
              {index + 1} / {count}
            </p>
            <button
              type="button"
              autoFocus
              aria-label="Zapri"
              onClick={close}
              className={cn(roundButton, 'size-10')}
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>

          <div
            className="relative flex min-h-0 flex-1 items-center justify-center px-4 py-4 sm:px-20"
            onClick={(e) => {
              if (e.target === e.currentTarget) close();
            }}
            onTouchStart={(e) => {
              touchX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const start = touchX.current;
              const end = e.changedTouches[0]?.clientX;
              touchX.current = null;
              if (start === null || end === undefined || Math.abs(end - start) < 40) return;
              go(end < start ? 1 : -1);
            }}
          >
            {current && (
              // eslint-disable-next-line @next/next/no-img-element -- signed-URL redirect
              <img
                key={current}
                src={publicDocumentUrl(current)}
                alt={alt(index)}
                className="max-h-full max-w-full rounded-lg object-contain select-none"
                draggable={false}
              />
            )}
            {count > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Prejšnja fotografija"
                  onClick={() => {
                    go(-1);
                  }}
                  className={cn(roundButton, 'absolute left-3 size-11 max-sm:hidden sm:left-5')}
                >
                  <ChevronLeft className="size-6" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="Naslednja fotografija"
                  onClick={() => {
                    go(1);
                  }}
                  className={cn(roundButton, 'absolute right-3 size-11 max-sm:hidden sm:right-5')}
                >
                  <ChevronRight className="size-6" aria-hidden />
                </button>
              </>
            )}
          </div>

          {count > 1 && (
            <div
              ref={thumbs}
              className="flex shrink-0 [scrollbar-width:none] justify-center-safe gap-2 overflow-x-auto px-4 pb-5"
            >
              {photoIds.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  aria-label={alt(i)}
                  aria-current={i === index}
                  onClick={() => {
                    setIndex(i);
                  }}
                  className={cn(
                    'h-14 w-20 shrink-0 overflow-hidden rounded-md transition-opacity sm:h-16 sm:w-24',
                    i === index
                      ? 'opacity-100 ring-2 ring-white ring-offset-2 ring-offset-[#0e1b3d]'
                      : 'opacity-50 hover:opacity-80',
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed-URL redirect */}
                  <img
                    src={publicDocumentUrl(id)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </dialog>
      )}
    </>
  );
}
