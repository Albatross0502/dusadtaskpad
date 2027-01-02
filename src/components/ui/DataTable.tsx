import type { ReactNode } from 'react';
import { Surface } from './StateDisplay';

interface DataTableProps {
  headers: { key: string; label: string; align?: 'left' | 'right' | 'center'; className?: string }[];
  children: ReactNode;
  empty?: ReactNode;
  hasRows?: boolean;
  className?: string;
}

export function DataTable({
  headers,
  children,
  empty,
  hasRows = true,
  className = '',
}: DataTableProps) {
  return (
    <Surface className={`overflow-hidden ${className}`}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-sage-500 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
              {headers.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`whitespace-nowrap px-4 py-3 ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                  } ${col.className ?? ''}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          {hasRows && <tbody className="divide-y divide-sage-300 text-sage-800">{children}</tbody>}
        </table>
      </div>
      {!hasRows && empty}
    </Surface>
  );
}
