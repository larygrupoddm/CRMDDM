import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';
import { Agreement } from '../types/crm';
import { calculateMonthlyGoalSummary, calculateMonthlyReport } from '../utils/financial';
import { getMonthlyGoalTarget } from '../utils/goalStorage';
import {
  formatBRL,
  formatCpf,
  formatDateBR,
  formatMonthLabel,
  maskCpf,
} from '../utils/formatters';
import {
  exportMonthlyPaymentsToCsv,
  exportMonthlyPaymentsToExcel,
} from '../utils/exporters';
import { MonthYearFilter } from '../components/MonthYearFilter';
import { OriginText } from '../components/StatusIndicator';

interface RelatoriosPageProps {
  agreements: Agreement[];
  selectedMonthKey: string;
  onChangeMonth: (monthKey: string) => void;
  onOpenAgreement: (agreementId: string) => void;
}

export function RelatoriosPage({
  agreements,
  selectedMonthKey,
  onChangeMonth,
  onOpenAgreement,
}: RelatoriosPageProps) {
  const [showFullCpf, setShowFullCpf] = useState(false);

  const report = useMemo(
    () => calculateMonthlyReport(agreements, selectedMonthKey),
    [agreements, selectedMonthKey],
  );

  const goalTarget = getMonthlyGoalTarget(selectedMonthKey);
  const goalSummary = useMemo(
    () => calculateMonthlyGoalSummary(agreements, selectedMonthKey, goalTarget),
    [agreements, selectedMonthKey, goalTarget],
  );

  const monthLabel = formatMonthLabel(selectedMonthKey, false);

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Fechamento mensal de produção e recebimentos efetivos · {monthLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B1F3A] sm:text-3xl">
            Relatórios
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <MonthYearFilter monthKey={selectedMonthKey} onChange={onChangeMonth} />
          <button
            type="button"
            onClick={() => setShowFullCpf((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {showFullCpf ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showFullCpf ? 'Mascarar CPF' : 'Mostrar CPF'}
          </button>
          <button
            type="button"
            onClick={() =>
              exportMonthlyPaymentsToExcel(selectedMonthKey, report.payments, showFullCpf)
            }
            disabled={report.payments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportMonthlyPaymentsToCsv(selectedMonthKey, report.payments, showFullCpf)
            }
            disabled={report.payments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5 text-slate-600" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5 text-slate-600" />
            Imprimir
          </button>
        </div>
      </div>

      {/* Os 8 Indicadores de Fechamento Mensal */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">1. Acordos fechados no mês</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A]">
            {report.closedCount}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">2. Valor total negociado no mês</p>
          <p className="mt-1 font-money text-xl font-bold text-[#0B1F3A]">
            {formatBRL(report.totalNegotiated)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">3. Pagos integralmente</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#15803D]">
            {report.paidFullCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Dos fechados no mês</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">4. Parcialmente pagos</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700">
            {report.partiallyPaidCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Dos fechados no mês</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">5. Cancelados / Devolvidos</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-600">
            {report.cancelledCount}{' '}
            <span className="text-base font-semibold text-indigo-700">
              / {report.returnedCount}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Dos fechados no mês</p>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4">
          <p className="text-xs font-medium text-emerald-800">
            6. Meta realizada (recebido no mês)
          </p>
          <p className="mt-1 font-money text-xl font-bold text-[#15803D]">
            {formatBRL(report.receivedTotal)}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-800">
            Novos: {formatBRL(report.receivedFromNew)} · Antigos:{' '}
            {formatBRL(report.receivedFromOld)}
          </p>
          {goalSummary.targetAmount > 0 ? (
            <p className="mt-0.5 text-[11px] font-medium text-emerald-900">
              {goalSummary.progressPercent.toFixed(1).replace('.', ',')}% da meta de{' '}
              {formatBRL(goalSummary.targetAmount)}
            </p>
          ) : (
            <p className="mt-0.5 text-[10px] text-emerald-800/80">
              Conta pela data efetiva do pagamento
            </p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">7. Previsto p/ próximos meses</p>
          <p className="mt-1 font-money text-xl font-bold text-[#1D3B63]">
            {formatBRL(report.forecastNextMonths)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Após {monthLabel}</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">8. Total de parcelas em atraso</p>
          <p className="mt-1 font-mono text-2xl font-bold text-red-700">
            {report.overdueInstallmentsCount}
          </p>
          <p className="mt-0.5 font-money text-[11px] text-red-700">
            {formatBRL(report.overdueInstallmentsValue)}
          </p>
        </div>
      </div>

      {/* Relatório Detalhado de Pagamentos Efetivos */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0B1F3A]">
              Detalhamento de pagamentos recebidos em {monthLabel}
            </h2>
            <p className="text-xs text-slate-500">
              Identificação exata do acordo, mês de origem e parcela paga (novos e antigos somados corretamente)
            </p>
          </div>
          <span className="font-money text-sm font-bold text-[#15803D]">
            {formatBRL(report.receivedTotal)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Data pagamento</th>
                <th className="px-4 py-3">Acordo</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">CPF</th>
                <th className="px-4 py-3">Mês de origem</th>
                <th className="px-4 py-3">Classificação</th>
                <th className="px-4 py-3">Parcela</th>
                <th className="px-4 py-3">Canal</th>
                <th className="px-4 py-3 text-right">Valor recebido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {report.payments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-10 text-center text-sm text-slate-500">
                    Nenhum pagamento efetivo registrado em {monthLabel}.
                  </td>
                </tr>
              ) : (
                report.payments.map((row) => (
                  <tr key={row.installmentId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-medium text-[#0B1F3A] whitespace-nowrap">
                      {formatDateBR(row.paymentDate)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenAgreement(row.agreementId)}
                        className="font-mono font-semibold text-[#0B1F3A] hover:underline"
                      >
                        {row.agreementCode}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {row.clientName}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {showFullCpf ? formatCpf(row.clientCpf) : maskCpf(row.clientCpf)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {formatMonthLabel(row.originMonthKey, false)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          row.isFromPreviousMonth
                            ? 'text-emerald-700'
                            : 'text-[#0B1F3A]'
                        }`}
                      >
                        {row.isFromPreviousMonth ? 'Acordo anterior' : 'Acordo do mês'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {row.installmentLabel}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <OriginText origin={row.origin} />
                    </td>
                    <td className="px-4 py-3 text-right font-money font-semibold text-[#15803D] whitespace-nowrap">
                      {formatBRL(row.receivedAmount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {report.payments.length > 0 && (
              <tfoot className="border-t border-slate-200 bg-slate-50">
                <tr>
                  <td colSpan={8} className="px-4 py-3 text-right text-xs font-semibold text-slate-700">
                    Total recebido em {monthLabel} ({report.payments.length} parcela(s)):
                  </td>
                  <td className="px-4 py-3 text-right font-money text-sm font-bold text-[#15803D] whitespace-nowrap">
                    {formatBRL(report.receivedTotal)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
}
