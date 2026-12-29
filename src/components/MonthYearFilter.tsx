import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthLabel, MONTH_NAMES_PT, shiftMonthKey } from '../utils/formatters';

interface MonthYearFilterProps {
  monthKey: string; // YYYY-MM
  onChange: (nextMonthKey: string) => void;
}

export function MonthYearFilter({ monthKey, onChange }: MonthYearFilterProps) {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10); // 1..12

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);

  return (
    <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white p-1">
      <button
        type="button"
        onClick={() => onChange(shiftMonthKey(monthKey, -1))}
        aria-label="Mês anterior"
        className="flex h-8 w-8 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#0B1F3A]"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <select
        aria-label="Selecionar mês"
        value={month}
        onChange={(e) => {
          const nextM = String(e.target.value).padStart(2, '0');
          onChange(`${year}-${nextM}`);
        }}
        className="h-8 rounded bg-transparent px-2 text-sm font-medium text-[#0B1F3A] outline-none hover:bg-slate-50 focus:bg-slate-50"
      >
        {MONTH_NAMES_PT.map((name, idx) => (
          <option key={name} value={idx + 1}>
            {name}
          </option>
        ))}
      </select>

      <select
        aria-label="Selecionar ano"
        value={year}
        onChange={(e) => {
          const nextY = e.target.value;
          onChange(`${nextY}-${String(month).padStart(2, '0')}`);
        }}
        className="h-8 rounded bg-transparent px-2 font-mono text-sm font-medium text-[#0B1F3A] outline-none hover:bg-slate-50 focus:bg-slate-50"
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => onChange(shiftMonthKey(monthKey, 1))}
        aria-label={`Próximo mês após ${formatMonthLabel(monthKey)}`}
        className="flex h-8 w-8 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#0B1F3A]"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
