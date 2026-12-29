import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarCheck, ChevronDown, ChevronRight, Layers } from 'lucide-react';
import { Agreement, Installment } from '../types/crm';
import { calculateColchaoSummary } from '../utils/financial';
import {
  formatBRL,
  formatCompactBRL,
  formatDateBR,
  formatMonthLabel,
} from '../utils/formatters';
import { InstallmentStatusLabel, OriginText } from '../components/StatusIndicator';

interface ColchaoPageProps {
  agreements: Agreement[];
  onOpenAgreement: (agreementId: string) => void;
  onPayInstallment: (agreement: Agreement, installment: Installment) => void;
}

export function ColchaoPage({
  agreements,
  onOpenAgreement,
  onPayInstallment,
}: ColchaoPageProps) {
  const [horizon, setHorizon] = useState<3 | 6 | 12>(6);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);

  const colchao = useMemo(
    () => calculateColchaoSummary(agreements, horizon),
    [agreements, horizon],
  );

  const chartData = colchao.monthlyForecast.map((m) => ({
    monthKey: m.monthKey,
    label: formatMonthLabel(m.monthKey, true),
    previsto: m.expectedValue,
    recebidoAntigos: m.receivedInMonthFromOld,
    recebidoNovos: m.receivedInMonthFromNew,
  }));

  const handlePayFromForecast = (agreementId: string, installmentId: string) => {
    const ag = agreements.find((a) => a.id === agreementId);
    const inst = ag?.installments.find((i) => i.id === installmentId);
    if (ag && inst) onPayInstallment(ag, inst);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Projeção de recebimentos futuros provenientes de acordos parcelados
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B1F3A] sm:text-3xl">
            Colchão de Acordos
          </h1>
        </div>
        <div className="inline-flex rounded-md border border-slate-200 bg-white p-1 self-start sm:self-auto">
          {([3, 6, 12] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHorizon(h)}
              className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                horizon === h
                  ? 'bg-[#0B1F3A] text-white'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              Próximos {h} meses
            </button>
          ))}
        </div>
      </div>

      {/* Regra fundamental */}
      <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#0B1F3A]" />
        <p className="leading-relaxed">
          <strong className="text-[#0B1F3A]">Separação financeira rigorosa:</strong> os valores
          previstos abaixo representam dinheiro que <em>ainda poderá entrar</em> e{' '}
          <strong>não são somados</strong> aos valores efetivamente recebidos. Quando uma parcela é
          paga, ela sai automaticamente da previsão e entra no realizado do mês do pagamento. Quando
          um acordo é cancelado, suas parcelas futuras são retiradas da previsão.
        </p>
      </div>

      {/* KPIs Principais do Colchão */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Previsto no mês atual</p>
          <p className="mt-1.5 font-money text-2xl font-bold text-[#0B1F3A]">
            {formatBRL(colchao.currentMonthForecast)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {colchao.currentMonthCount} parcela(s) em aberto · {formatMonthLabel(colchao.currentMonthKey, true)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Previsto para os próximos meses</p>
          <p className="mt-1.5 font-money text-2xl font-bold text-[#1D3B63]">
            {formatBRL(colchao.futureMonthsForecast)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {colchao.futureMonthsCount} parcela(s) futura(s) programada(s)
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Já recebido de acordos antigos</p>
          <p className="mt-1.5 font-money text-2xl font-bold text-[#15803D]">
            {formatBRL(colchao.totalReceivedFromOldAgreements)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Parcelas liquidadas após o mês de origem
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Total de parcelas futuras em aberto</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#0B1F3A]">
            {colchao.totalFutureInstallmentsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Pendentes: {colchao.pendingNotOverdueCount} · Vencidas: {colchao.overdueCount}
          </p>
        </div>
      </div>

      {/* Horizontes 3, 6 e 12 meses + Vencidas e Cancelados */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-[#0B1F3A]">
            Previsão financeira por horizonte
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              { label: 'Próximos 3 meses', value: colchao.horizon3Value, active: horizon === 3, h: 3 as const },
              { label: 'Próximos 6 meses', value: colchao.horizon6Value, active: horizon === 6, h: 6 as const },
              { label: 'Próximos 12 meses', value: colchao.horizon12Value, active: horizon === 12, h: 12 as const },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setHorizon(item.h)}
                className={`rounded-md border p-4 text-left transition-colors ${
                  item.active
                    ? 'border-[#0B1F3A] bg-[#F2F6FB]'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <p className="text-xs text-slate-500">{item.label}</p>
                <p className="mt-1 font-money text-lg font-bold text-[#0B1F3A]">
                  {formatBRL(item.value)}
                </p>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0B1F3A]">
            Situação da carteira aberta
          </h2>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs">
            <span className="text-slate-600">
              Parcelas pendentes no prazo ({colchao.pendingNotOverdueCount})
            </span>
            <span className="font-money font-semibold text-[#0B1F3A]">
              {formatBRL(colchao.pendingNotOverdueValue)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs">
            <span className="text-red-700 font-medium">
              Parcelas vencidas ({colchao.overdueCount})
            </span>
            <span className="font-money font-semibold text-red-700">
              {formatBRL(colchao.overdueValue)}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Acordos cancelados ({colchao.cancelledCount})
            </span>
            <span className="font-money font-medium text-slate-500">
              {formatBRL(colchao.cancelledLostValue)} fora da previsão
            </span>
          </div>
        </div>
      </div>

      {/* Gráfico Mensal Previsto vs Recebido */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-[#0B1F3A]">
            Previsão mensal do colchão ({horizon} meses)
          </h2>
          <p className="text-xs text-slate-500">
            Visualização separada entre o que ainda está previsto para entrar e o que já foi recebido no mês
          </p>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={formatCompactBRL} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={66} />
              <Tooltip
                formatter={(val: unknown, name: unknown) => [formatBRL(Number(val)), String(name)]}
                contentStyle={{ borderRadius: 6, borderColor: '#E2E8F0', fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="previsto" name="Previsto (a receber)" fill="#1D3B63" radius={[4, 4, 0, 0]} maxBarSize={36} />
              <Bar dataKey="recebidoAntigos" name="Já recebido (acordos antigos)" fill="#15803D" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabela Mensal Expansível */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-[#0B1F3A]">
            Detalhamento mensal do colchão
          </h2>
          <span className="text-xs text-slate-500">
            Clique em um mês para visualizar e dar baixa nas parcelas previstas
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {colchao.monthlyForecast.map((month) => {
            const isOpen = expandedMonth === month.monthKey;
            return (
              <div key={month.monthKey}>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedMonth(isOpen ? null : month.monthKey)
                  }
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-50"
                >
                  <div className="flex items-center gap-2.5">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-slate-500" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-500" />
                    )}
                    <span className="font-semibold text-[#0B1F3A]">
                      {month.label}
                    </span>
                    <span className="text-xs text-slate-500">
                      {month.installmentCount}{' '}
                      {month.installmentCount === 1 ? 'parcela prevista' : 'parcelas previstas'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 text-xs">
                    {month.receivedInMonthFromOld > 0 && (
                      <span className="text-emerald-700">
                        Recebido de antigos:{' '}
                        <strong className="font-money">
                          {formatBRL(month.receivedInMonthFromOld)}
                        </strong>
                      </span>
                    )}
                    <span className="text-slate-600">
                      Previsto:{' '}
                      <strong className="font-money text-sm text-[#0B1F3A]">
                        {formatBRL(month.expectedValue)}
                      </strong>
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3">
                    {month.installments.length === 0 ? (
                      <p className="py-2 text-xs text-slate-500">
                        Nenhuma parcela pendente prevista para {month.label}.
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                        <table className="w-full min-w-[700px] text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                            <tr>
                              <th className="px-3.5 py-2 font-medium">Acordo</th>
                              <th className="px-3.5 py-2 font-medium">Cliente</th>
                              <th className="px-3.5 py-2 font-medium">Origem do acordo</th>
                              <th className="px-3.5 py-2 font-medium">Parcela</th>
                              <th className="px-3.5 py-2 font-medium">Vencimento</th>
                              <th className="px-3.5 py-2 font-medium">Status</th>
                              <th className="px-3.5 py-2 text-right font-medium">Valor previsto</th>
                              <th className="px-3.5 py-2 text-right font-medium">Ação</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {month.installments.map((row) => (
                              <tr key={row.installmentId} className="hover:bg-slate-50/70">
                                <td className="px-3.5 py-2.5">
                                  <button
                                    type="button"
                                    onClick={() => onOpenAgreement(row.agreementId)}
                                    className="font-mono font-semibold text-[#0B1F3A] hover:underline"
                                  >
                                    {row.agreementCode}
                                  </button>
                                </td>
                                <td className="px-3.5 py-2.5 font-medium text-slate-800">
                                  {row.clientName}
                                </td>
                                <td className="px-3.5 py-2.5 text-slate-600">
                                  {formatMonthLabel(row.originMonthKey, true)}{' '}
                                  <span aria-hidden="true">·</span>{' '}
                                  <OriginText origin={row.origin} />
                                </td>
                                <td className="px-3.5 py-2.5 text-slate-700">
                                  {row.installmentLabel}
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-slate-700">
                                  {formatDateBR(row.dueDate)}
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <InstallmentStatusLabel status={row.status} />
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-money font-semibold text-[#0B1F3A]">
                                  {formatBRL(row.expectedAmount)}
                                </td>
                                <td className="px-3.5 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handlePayFromForecast(
                                        row.agreementId,
                                        row.installmentId,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded bg-[#15803D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
                                  >
                                    <CalendarCheck className="h-3.5 w-3.5" />
                                    Marcar como pago
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
