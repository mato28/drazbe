'use client';

import {
  LISTED_PHASES,
  PROPERTY_KIND_LABEL,
  PROPERTY_KINDS,
  PUBLIC_PHASE_LABEL,
} from '@domik/shared';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';
import { activeChips, type FilterValues, filtersHref } from './filter-values';

type SetValue = (key: keyof FilterValues, value: string | undefined, commit?: boolean) => void;

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'rounded-full px-3 py-2 text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-brand/25',
        on
          ? 'bg-ink font-semibold text-white'
          : 'border border-border bg-card font-medium text-ink',
      )}
    >
      {children}
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-3 text-[15px] font-bold">{title}</div>
      {children}
    </div>
  );
}

/** "Od / Do" box: small grey caption above a borderless value input. */
function RangeBox({
  id,
  caption,
  value,
  placeholder,
  onChange,
  onCommit,
}: {
  id: string;
  caption: string;
  value: string | undefined;
  placeholder: string;
  onChange: (v: string) => void;
  onCommit: () => void;
}) {
  return (
    <label
      htmlFor={id}
      className="block rounded-lg border border-border bg-card px-3 py-2 focus-within:border-brand"
    >
      <span className="block text-xs text-subtle">{caption}</span>
      <span className="flex items-baseline gap-1 text-[15px] font-semibold">
        <input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          value={value ? value.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value.replace(/\D/g, ''));
          }}
          onBlur={onCommit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onCommit();
            }
          }}
          className="[field-sizing:content] max-w-full min-w-[2ch] bg-transparent num outline-none placeholder:font-medium placeholder:text-subtle"
        />
        {value && <span aria-hidden>€</span>}
      </span>
    </label>
  );
}

/** The filter controls, shared by the desktop sidebar and the mobile sheet. */
function FilterFields({
  idPrefix,
  values,
  set,
  municipalities,
}: {
  idPrefix: string;
  values: FilterValues;
  set: SetValue;
  municipalities: string[];
}) {
  const towns =
    values.kraj && !municipalities.includes(values.kraj)
      ? [values.kraj, ...municipalities]
      : municipalities;

  return (
    <div className="flex flex-col gap-[26px]">
      <div className="flex flex-col gap-4 rounded-[16px] bg-page p-4">
        <div>
          <div className="mb-2.5 text-[13px] font-semibold text-subtle">Vrsta nepremičnine</div>
          <div className="flex flex-wrap gap-1.5">
            {PROPERTY_KINDS.map((k) => (
              <Chip
                key={k}
                on={values.vrsta === k}
                onClick={() => {
                  set('vrsta', values.vrsta === k ? undefined : k, true);
                }}
              >
                {PROPERTY_KIND_LABEL[k]}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <Group title="Cena">
        <div className="grid grid-cols-2 gap-2">
          <RangeBox
            id={`${idPrefix}-cenaOd`}
            caption="Od"
            value={values.cenaOd}
            placeholder=""
            onChange={(v) => {
              set('cenaOd', v || undefined);
            }}
            onCommit={() => {
              set('cenaOd', values.cenaOd, true);
            }}
          />
          <RangeBox
            id={`${idPrefix}-cenaDo`}
            caption="Do"
            value={values.cenaDo}
            placeholder=""
            onChange={(v) => {
              set('cenaDo', v || undefined);
            }}
            onCommit={() => {
              set('cenaDo', values.cenaDo, true);
            }}
          />
        </div>
      </Group>

      <Group title="Lokacija">
        <label
          htmlFor={`${idPrefix}-kraj`}
          className="relative block rounded-lg border border-border bg-card px-3.5 py-2.5 focus-within:border-brand"
        >
          <span className="block text-xs text-subtle">Kraj</span>
          <select
            id={`${idPrefix}-kraj`}
            value={values.kraj ?? ''}
            onChange={(e) => {
              set('kraj', e.target.value || undefined, true);
            }}
            className="w-full appearance-none bg-transparent pr-6 text-[15px] font-medium outline-none"
          >
            <option value="">Vsa Slovenija</option>
            {towns.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-subtle"
          />
        </label>
      </Group>

      <Group title="Status">
        <div className="flex flex-wrap gap-1.5">
          {LISTED_PHASES.map((p) => (
            <Chip
              key={p}
              on={values.stanje === p}
              onClick={() => {
                set('stanje', values.stanje === p ? undefined : p, true);
              }}
            >
              {PUBLIC_PHASE_LABEL[p]}
            </Chip>
          ))}
        </div>
      </Group>

      <Group title="Vrsta dražbe">
        <Segmented
          label="Vrsta dražbe"
          size="sm"
          value={values.nacin ?? ''}
          onChange={(v) => {
            set('nacin', v || undefined, true);
          }}
          options={[
            { value: '', label: 'Vse' },
            { value: 'ASCENDING', label: 'Navzgor' },
            { value: 'DESCENDING', label: 'Navzdol' },
          ]}
        />
      </Group>
    </div>
  );
}

/** Desktop sidebar: every change updates the results at once. */
export function FilterSidebar({
  values: initial,
  municipalities,
}: {
  values: FilterValues;
  municipalities: string[];
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  // Follow the URL when it changes elsewhere (chips, "Počisti vse", back button).
  const [synced, setSynced] = useState(initial);
  if (synced !== initial) {
    setSynced(initial);
    setValues(initial);
  }

  const set: SetValue = (key, value, commit) => {
    const next = { ...values, [key]: value };
    setValues(next);
    if (commit) router.replace(filtersHref(next), { scroll: false });
  };

  return (
    <aside className="hidden w-[280px] shrink-0 rounded-3xl border border-border bg-card p-[22px] min-[860px]:block">
      <div className="mb-[22px] flex items-baseline justify-between">
        <h2 className="text-lg font-bold">Filtri</h2>
        <Link href="/drazbe" scroll={false} className="text-[13px] font-semibold inline-link">
          Počisti
        </Link>
      </div>
      <FilterFields idPrefix="d" values={values} set={set} municipalities={municipalities} />
    </aside>
  );
}

/** Mobile: "Filtri · N" button opening a bottom sheet; changes apply together. */
export function MobileFilters({
  values: applied,
  municipalities,
}: {
  values: FilterValues;
  municipalities: string[];
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState(applied);
  const count = activeChips(applied).length;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onClose = () => {
      document.body.style.overflow = '';
    };
    d.addEventListener('close', onClose);
    return () => {
      d.removeEventListener('close', onClose);
    };
  }, []);

  const open = () => {
    setValues(applied);
    document.body.style.overflow = 'hidden';
    dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();
  const set: SetValue = (key, value) => {
    setValues((v) => ({ ...v, [key]: value }));
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-ink p-3 text-[15px] font-semibold text-white"
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        {count > 0 ? `Filtri · ${count}` : 'Filtri'}
      </button>
      <dialog
        ref={dialog}
        aria-label="Filtri"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="m-0 mt-auto h-[90dvh] max-h-none w-full max-w-none rounded-t-[24px] bg-card p-0 text-ink backdrop:bg-ink/40"
      >
        <div className="flex h-full flex-col">
          <div className="flex justify-center pt-2.5">
            <span aria-hidden className="h-[5px] w-10 rounded-[3px] bg-input" />
          </div>
          <div className="flex items-center justify-between px-5 py-3.5">
            <span className="text-xl font-bold">Filtri</span>
            <button
              type="button"
              aria-label="Zapri"
              onClick={close}
              className="flex size-9 items-center justify-center rounded-md bg-page"
            >
              <X className="size-[18px]" aria-hidden />
            </button>
          </div>
          <div className="flex-1 overflow-auto px-5 pt-2 pb-5">
            <FilterFields idPrefix="m" values={values} set={set} municipalities={municipalities} />
          </div>
          <div className="flex items-center gap-2.5 border-t border-divider px-5 pt-3.5 pb-7">
            <button
              type="button"
              onClick={() => {
                setValues({});
              }}
              className="px-2 py-3.5 text-[15px] font-semibold underline underline-offset-4"
            >
              Počisti
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                router.replace(filtersHref(values), { scroll: false });
              }}
              className="flex-1 rounded-lg bg-ink p-4 text-base font-semibold text-white"
            >
              Prikaži dražbe
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

/** Removable chips for the active filters + "Počisti vse". */
export function ActiveFilterChips({ values }: { values: FilterValues }) {
  const chips = activeChips(values);
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <span
          key={c.key}
          className="inline-flex items-center gap-2 rounded-full bg-ink py-1.5 pr-2 pl-3 text-[13px] font-semibold text-white"
        >
          {c.label}
          <Link
            href={c.href}
            scroll={false}
            aria-label={`Odstrani ${c.label}`}
            className="flex size-5 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
          >
            <X className="size-3" strokeWidth={2.5} aria-hidden />
          </Link>
        </span>
      ))}
      <Link href="/drazbe" scroll={false} className="text-[13px] font-semibold inline-link">
        Počisti vse
      </Link>
    </div>
  );
}
