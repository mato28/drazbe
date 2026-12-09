import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface Column {
  label: string;
  align?: 'left' | 'right' | 'center';
}

const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' } as const;

/** White rounded table card from the portal design (12 px headers, 15 px rows). */
export function DataTable({ columns, children }: { columns: Column[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.label}
                className={cn(
                  'border-b border-border px-4 py-3 text-xs font-semibold whitespace-nowrap text-subtle',
                  ALIGN[c.align ?? 'left'],
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>td]:border-b-0">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({
  align = 'left',
  className,
  children,
}: {
  align?: Column['align'];
  className?: string;
  children: ReactNode;
}) {
  return (
    <td className={cn('border-b border-divider px-4 py-3.5 text-[15px]', ALIGN[align], className)}>
      {children}
    </td>
  );
}

/** First cell: bold link with a grey second line. */
export function TitleCell({
  href,
  title,
  sub,
}: {
  href: string;
  title: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <>
      <Link href={href} className="font-semibold text-ink hover:text-link">
        {title}
      </Link>
      {sub && <div className="mt-0.5 text-[13px] text-subtle">{sub}</div>}
    </>
  );
}
