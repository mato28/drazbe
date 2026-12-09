'use client';

import { X } from 'lucide-react';
import { useRef } from 'react';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';

/**
 * Photo grid from the design: main photo (2×2) + four tiles; "Vse fotografije" opens every photo.
 * Phones show the main photo only.
 */
export function Gallery({ photoIds, title }: { photoIds: string[]; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const tiles = photoIds.slice(0, 5);
  const alt = (i: number) => `${title} – fotografija ${String(i + 1)}`;
  const openAll = () => dialog.current?.showModal();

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
              onClick={openAll}
              className={cn(
                'relative overflow-hidden bg-placeholder',
                i === 0 ? 'md:col-span-2 md:row-span-2' : 'hidden md:block',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- signed-URL redirect */}
              <img
                src={publicDocumentUrl(id)}
                alt={alt(i)}
                loading={i === 0 ? 'eager' : 'lazy'}
                className="size-full object-cover"
              />
            </button>
          ))
        )}
        {photoIds.length > 1 && (
          <button
            type="button"
            onClick={openAll}
            className="absolute right-3 bottom-3 rounded-md bg-card px-3.5 py-2.5 text-sm font-semibold text-ink hover:bg-hover"
          >
            Vse fotografije
          </button>
        )}
      </div>

      {photoIds.length > 0 && (
        <dialog
          ref={dialog}
          aria-label="Vse fotografije"
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
          className="m-auto max-h-[92dvh] w-[min(1100px,calc(100vw-2rem))] max-w-none rounded-3xl bg-card p-0 backdrop:bg-ink/60"
        >
          <div className="sticky top-0 z-10 flex justify-end bg-card/90 p-3 backdrop-blur">
            <button
              type="button"
              aria-label="Zapri"
              onClick={() => dialog.current?.close()}
              className="flex size-9 items-center justify-center rounded-md bg-page"
            >
              <X className="size-[18px]" aria-hidden />
            </button>
          </div>
          <ul className="grid gap-2 px-3 pb-3">
            {photoIds.map((id, i) => (
              <li key={id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- signed-URL redirect */}
                <img
                  src={publicDocumentUrl(id)}
                  alt={alt(i)}
                  loading="lazy"
                  className="w-full rounded-xl bg-placeholder"
                />
              </li>
            ))}
          </ul>
        </dialog>
      )}
    </>
  );
}
