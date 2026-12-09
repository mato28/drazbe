'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

/** Small grey "Kopiraj" icon button that copies `value` to the clipboard. */
export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Kopiraj"
      title="Kopiraj"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => {
            setCopied(false);
          }, 1500);
        });
      }}
      className="flex size-[34px] shrink-0 items-center justify-center rounded-sm bg-page text-ink-2 hover:text-ink"
    >
      {copied ? (
        <Check className="size-4 text-success" aria-hidden />
      ) : (
        <Copy className="size-4" aria-hidden />
      )}
    </button>
  );
}
