import { FormEvent, useEffect, useState } from 'react';
import { Check, Pencil, Target, X } from 'lucide-react';
import { MonthlyGoalSummary } from '../utils/financial';
import {
  formatBRL,
  formatMonthLabel,
  parseCurrencyInput,
} from '../utils/formatters';

interface MonthlyGoalCardProps {
  goal: MonthlyGoalSummary;
  onSaveTarget: (targetAmount: number) => void;
}

export function MonthlyGoalCard({ goal, onSaveTarget }: MonthlyGoalCardProps) {
  const [editing, setEditing] = useState(false);
  const [rawTarget, setRawTarget] = useState('');

  useEffect(() => {
    setEditing(false);
    setRawTarget(goal.targetAmount > 0 ? goal.targetAmount.toFixed(2).replace('.', ',') : '');
  }, [goal.monthKey, goal.targetAmount]);

  const monthLabel = formatMonthLabel(goal.monthKey, false);
  const barWidth = Math.min(100, Math.max(0, goal.progressPercent));
  const goalReached = goal.targetAmount > 0 && goal.realizedAmount >= goal.targetAmount;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseCurrencyInput(rawTarget);
    onSaveTarget(parsed > 0 ? parsed : 0);
    setEditing(false);
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#0B1F3A] text-white">
            <Target className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#0B1F3A]">
              Meta do mês · {monthLabel}
            </h2>
            <p className="text-xs text-slate-500">
              Considera somente boletos efetivamente pagos em {monthLabel} (ex.: acordo feito em
              29/11 e pago em 01/12 conta para a meta de dezembro).
            </p>
          </div>
        </div>

        {!editing ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1.5 self-start rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:self-auto whitespace-nowrap shrink-0"
          >
            <Pencil className="h-3.5 w-3.5" />
            {goal.targetAmount > 0 ? 'Alterar meta' : 'Definir meta'}
          </button>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500">
                R$
              </span>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={rawTarget}
                onChange={(e) => setRawTarget(e.target.value)}
                placeholder="0,00"
                className="w-32 rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#15803D] focus:ring-2 focus:ring-[#15803D]/15"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md bg-[#15803D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534]"
            >
              <Check className="h-3.5 w-3.5" />
              Salvar
            </button>
            <button
              type="button"
              onClick={() => {
                setRawTarget(
                  goal.targetAmount > 0 ? goal.targetAmount.toFixed(2).replace('.', ',') : '',
                );
                setEditing(false);
              }}
              aria-label="Cancelar edição da meta"
              className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">Realizado para a meta</p>
          <p className="mt-1 font-money text-2xl font-bold text-[#15803D]">
            {formatBRL(goal.realizedAmount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            <strong className="font-mono text-[#0B1F3A]">{goal.paidCount}</strong> boleto(s) pago(s) no mês
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">De acordos de meses anteriores</p>
          <p className="mt-1 font-money text-lg font-semibold text-[#0B1F3A]">
            {formatBRL(goal.fromPreviousMonthsAmount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            <strong className="font-mono">{goal.fromPreviousMonthsCount}</strong> boleto(s) pago(s) neste mês
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">De acordos fechados no mês</p>
          <p className="mt-1 font-money text-lg font-semibold text-[#0B1F3A]">
            {formatBRL(goal.fromCurrentMonthAmount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            <strong className="font-mono">{goal.fromCurrentMonthCount}</strong> boleto(s) pago(s) neste mês
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">Meta definida</p>
          <p className="mt-1 font-money text-lg font-semibold text-slate-800">
            {goal.targetAmount > 0 ? formatBRL(goal.targetAmount) : 'Não definida'}
          </p>
          {goal.targetAmount > 0 ? (
            <p
              className={`mt-0.5 text-[11px] font-medium ${
                goalReached ? 'text-[#15803D]' : 'text-slate-600'
              }`}
            >
              {goalReached
                ? `Meta atingida (+${formatBRL(goal.exceededAmount)})`
                : `Faltam ${formatBRL(goal.remainingAmount)}`}
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] text-slate-500">
              Clique em &quot;Definir meta&quot; para acompanhar o %
            </p>
          )}
        </div>
      </div>

      {goal.targetAmount > 0 && (
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">
              Progresso da meta de {monthLabel}
            </span>
            <span
              className={`font-mono font-bold ${
                goalReached ? 'text-[#15803D]' : 'text-[#0B1F3A]'
              }`}
            >
              {goal.progressPercent.toFixed(1).replace('.', ',')}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                goalReached ? 'bg-[#15803D]' : 'bg-[#0B1F3A]'
              }`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
