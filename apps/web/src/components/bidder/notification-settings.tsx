'use client';

import {
  LOT_CATEGORY_LABEL,
  LOT_TYPES,
  type LotType,
  type NotificationPreferences,
} from '@domik/shared';
import { useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { cn } from '@/lib/utils';

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 border-b border-divider py-3 text-[15px]">
      <span>{label}</span>
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => {
            onChange(e.target.checked);
          }}
        />
        <span
          aria-hidden
          className="h-6 w-[42px] rounded-full bg-[#D4D8E0] transition-colors peer-checked:bg-brand peer-focus-visible:ring-[3px] peer-focus-visible:ring-brand/25 peer-disabled:opacity-50"
        />
        <span
          aria-hidden
          className="absolute top-[3px] left-[3px] size-[18px] rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-[18px]"
        />
      </span>
    </label>
  );
}

/** Profil → Obvestila: each change is saved at once. */
export function NotificationSettings({
  initial,
  disabled,
}: {
  initial: NotificationPreferences;
  /** No bidder profile yet: nothing to save to. */
  disabled: boolean;
}) {
  const [prefs, setPrefs] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const save = (next: NotificationPreferences) => {
    const previous = prefs;
    setPrefs(next);
    setError(null);
    void apiJson<NotificationPreferences>('PUT', '/api/bidder/notifications', next).then((r) => {
      if (r.ok) return;
      setPrefs(previous);
      setError(r.message);
    });
  };

  const toggleCategory = (t: LotType) => {
    const has = prefs.categories.includes(t);
    save({
      ...prefs,
      categories: has ? prefs.categories.filter((c) => c !== t) : [...prefs.categories, t],
    });
  };

  return (
    <div>
      <Toggle
        label="Ko me nekdo preglasi"
        checked={prefs.outbid}
        disabled={disabled}
        onChange={(outbid) => {
          save({ ...prefs, outbid });
        }}
      />
      <Toggle
        label="1 uro pred koncem dražbe"
        checked={prefs.endingSoon}
        disabled={disabled}
        onChange={(endingSoon) => {
          save({ ...prefs, endingSoon });
        }}
      />
      <Toggle
        label="Nove dražbe v izbranih kategorijah"
        checked={prefs.categories.length > 0}
        disabled={disabled}
        onChange={(on) => {
          save({ ...prefs, categories: on ? [...LOT_TYPES] : [] });
        }}
      />
      {prefs.categories.length > 0 && (
        <div
          role="group"
          aria-label="Kategorije"
          className="flex flex-wrap gap-2 border-b border-divider py-3"
        >
          {LOT_TYPES.map((t) => {
            const on = prefs.categories.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                onClick={() => {
                  toggleCategory(t);
                }}
                className={cn(
                  'rounded-full px-3.5 py-2 text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-brand/25',
                  on ? 'bg-ink text-white' : 'border border-border bg-card text-ink',
                )}
              >
                {LOT_CATEGORY_LABEL[t]}
              </button>
            );
          })}
        </div>
      )}
      {error && (
        <p role="alert" className="pt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
