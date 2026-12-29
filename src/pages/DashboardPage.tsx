import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus } from 'lucide-react';
import { ActivePage, Agreement, AgreementStatus } from '../types/crm';
import {
  calculateDashboardSummary,
  calculateMonthlyGoalSummary,
} from '../utils/financial';
import { formatBRL, formatCompactBRL, formatMonthLabel } from '../utils/formatters';
import { getMonthlyGoalTarget, saveMonthlyGoalTarget } from '../utils/goalStorage';
import { MonthYearFilter } from '../components/MonthYearFilter';
import { MonthlyGoalCard } from '../components/MonthlyGoalCard';

interface DashboardPageProps {
  agreements: Agreement[];
  selectedMonthKey: string;
  onChangeMonth: (monthKey: string) => void;
  onAddAgreement: () => void;
  onNavigate: (page: ActivePage) => void;
}

const STATUS_COLORS: Record<AgreementStatus, string> = {
  PAGO: '#15803D',
  PARCIALMENTE_PAGO: '#D97706',
  NAO_PAGO: '#64748B',
  EM_ATRASO: '#DC2626',
  CANCELADO: '#94A3B8',
  DEVOLVIDO: '#4338CA',
};

const ORIGIN_COLORS: Record<'VOZ' | 'CHAT', string> = {
  VOZ: '#0B1F3A',
  CHAT: '#15803D',
};

export function DashboardPage({
  agreements,
  selectedMonthKey,
  onChangeMonth,
  onAddAgreement,
  onNavigate,
}: DashboardPageProps) {
  const [goalTarget, setGoalTarget] = useState<number>(() =>
    getMonthlyGoalTarget(selectedMonthKey),
  );

  useEffect(() => {
    setGoalTarget(getMonthlyGoalTarget(selectedMonthKey));
  }, [selectedMonthKey]);

  const summary = useMemo(
    () => calculateDashboardSummary(agreements, selectedMonthKey),
    [agreements, selectedMonthKey],
  );

  const goalSummary = useMemo(
    () => calculateMonthlyGoalSummary(agreements, selectedMonthKey, goalTarget),
    [agreements, selectedMonthKey, goalTarget],
  );

  const handleSaveGoalTarget = (nextTarget: number) => {
    saveMonthlyGoalTarget(selectedMonthKey, nextTarget);
    setGoalTarget(nextTarget);
  };

  const nonZeroStatusData = summary.statusDistribution.filter((d) => d.count > 0);
  const monthLabel = formatMonthLabel(selectedMonthKey, false);

  return (
    <div className="space-y-6">
      {/* Header do Dashboard */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Visão financeira consolidada · {monthLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B1F3A] sm:text-3xl">
            Dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MonthYearFilter monthKey={selectedMonthKey} onChange={onChangeMonth} />
          <button
            type="button"
            onClick={onAddAgreement}
            className="inline-flex items-center gap-2 rounded-md bg-[#15803D] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#166534] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Adicionar acordo
          </button>
        </div>
      </div>

      {/* Meta do mês (Regime de Caixa — pela data real do pagamento) */}
      <MonthlyGoalCard goal={goalSummary} onSaveTarget={handleSaveGoalTarget} />

      {/* Estado vazio amigável */}
      {agreements.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-16 text-center">
          <h2 className="text-lg font-semibold text-[#0B1F3A]">
            Nenhum acordo cadastrado ainda
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            Cadastre seu primeiro acordo financeiro para acompanhar produção mensal, recebimentos
            efetivos, inadimplência e a evolução do colchão de acordos.
          </p>
          <button
            type="button"
            onClick={onAddAgreement}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#15803D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#166534]"
          >
            <Plus className="h-4 w-4" />
            Adicionar primeiro acordo
          </button>
        </div>
      ) : (
        <>
          {/* 4 Grupos de Indicadores — Produção, Recebimentos, Inadimplência, Colchão */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* PRODUÇÃO */}
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-semibold text-[#0B1F3A]">Produção do mês</h2>
                <span className="text-xs text-slate-500">
                  Pela data da negociação
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-xs text-slate-500">Valor total negociado</p>
                  <p className="mt-1 font-money text-xl font-bold text-[#0B1F3A]">
                    {formatBRL(summary.productionValue)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Acordos realizados</p>
                  <p className="mt-1 font-mono text-xl font-bold text-[#0B1F3A]">
                    {summary.productionCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Ticket médio</p>
                  <p className="mt-1 font-money text-xl font-semibold text-slate-800">
                    {formatBRL(summary.averageTicket)}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>
                    À vista:{' '}
                    <strong className="font-mono text-[#0B1F3A]">
                      {summary.cashAgreementCount}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Parcelados:{' '}
                    <strong className="font-mono text-[#0B1F3A]">
                      {summary.installmentAgreementCount}
                    </strong>
                  </span>
                </div>
              </div>
            </section>

            {/* RECEBIMENTOS */}
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-semibold text-[#15803D]">
                  Recebimentos efetivos
                </h2>
                <span className="text-xs text-slate-500">
                  Pela data real do pagamento
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-xs text-slate-500">Total recebido no mês</p>
                  <p className="mt-1 font-money text-xl font-bold text-[#15803D]">
                    {formatBRL(summary.receivedTotalMonth)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Parcelas pagas</p>
                  <p className="mt-1 font-mono text-xl font-bold text-[#0B1F3A]">
                    {summary.paidInstallmentsCountMonth}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">De meses anteriores</p>
                  <p className="mt-1 font-money text-lg font-semibold text-emerald-700">
                    {formatBRL(summary.receivedFromPreviousMonths)}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>
                    De acordos fechados no mês:{' '}
                    <strong className="font-money text-[#0B1F3A]">
                      {formatBRL(summary.receivedFromCurrentMonthAgreements)}
                    </strong>
                  </span>
                </div>
              </div>
            </section>

            {/* COLCHÃO */}
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-semibold text-[#0B1F3A]">
                  Colchão de acordos (previsão)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('colchao')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline whitespace-nowrap"
                >
                  Ver colchão completo
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-xs text-slate-500">Total previsto a receber</p>
                  <p className="mt-1 font-money text-lg font-bold text-[#0B1F3A]">
                    {formatBRL(summary.colchaoTotalForecast)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Próximo mês</p>
                  <p className="mt-1 font-money text-base font-semibold text-slate-800">
                    {formatBRL(summary.colchaoNextMonthForecast)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Próximos 3 meses</p>
                  <p className="mt-1 font-money text-base font-semibold text-slate-800">
                    {formatBRL(summary.colchaoNext3MonthsForecast)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Parcelas abertas</p>
                  <p className="mt-1 font-mono text-base font-semibold text-[#0B1F3A]">
                    {summary.colchaoPendingInstallmentsCount}
                  </p>
                </div>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                Valores previstos não são somados aos recebimentos efetivos para evitar duplicidade.
              </p>
            </section>

            {/* INADIMPLÊNCIA E CANCELAMENTOS */}
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-semibold text-red-700">
                  Inadimplência e cancelamentos
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('pendencias')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline whitespace-nowrap"
                >
                  Ver pendências
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-500">Acordos em atraso</p>
                  <p className="mt-1 font-mono text-lg font-bold text-red-700">
                    {summary.overdueAgreementsCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Cancelados (total)</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-700">
                    {summary.cancelledAgreementsTotalCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Pendente total</p>
                  <p className="mt-1 font-money text-base font-semibold text-slate-800">
                    {formatBRL(summary.pendingReceivableTotal)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Perdido em cancel.</p>
                  <p className="mt-1 font-money text-base font-semibold text-red-700">
                    {formatBRL(summary.lostValueCancelledTotal)}
                  </p>
                </div>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                Em atraso vencido: <span className="font-money font-semibold text-red-700">{formatBRL(summary.overdueReceivableTotal)}</span> · Devolvidos: <strong className="font-mono text-indigo-700">{summary.returnedAgreementsTotalCount}</strong> · Cancelados no mês: <strong className="font-mono text-slate-700">{summary.cancelledAgreementsCount}</strong> ({formatBRL(summary.lostValueCancelledMonth)})
              </p>
            </section>
          </div>

          {/* 6 Gráficos Interativos */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Gráfico 1: Produção por mês */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-[#0B1F3A]">
                  1. Produção de acordos por mês
                </h3>
                <p className="text-xs text-slate-500">
                  Valor total negociado em cada mês de origem
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={formatCompactBRL} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={64} />
                    <Tooltip
                      formatter={(val: unknown) => [formatBRL(Number(val)), 'Produção']}
                      contentStyle={{ borderRadius: 6, borderColor: '#E2E8F0', fontSize: 12 }}
                    />
                    <Bar dataKey="production" name="Valor negociado" fill="#0B1F3A" radius={[4, 4, 0, 0]} maxBarSize={42} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Gráfico 2: Recebimentos efetivos por mês */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-[#0B1F3A]">
                  2. Recebimentos efetivos por mês
                </h3>
                <p className="text-xs text-slate-500">
                  Separado entre acordos do mês e acordos de meses anteriores
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={formatCompactBRL} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={64} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [formatBRL(Number(val)), String(name)]}
                      contentStyle={{ borderRadius: 6, borderColor: '#E2E8F0', fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="receivedFromNew" stackId="rec" name="Acordos do mês" fill="#15803D" radius={[0, 0, 0, 0]} maxBarSize={42} />
                    <Bar dataKey="receivedFromOld" stackId="rec" name="Acordos anteriores" fill="#4ADE80" radius={[4, 4, 0, 0]} maxBarSize={42} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Gráfico 3: Comparativo Negociado x Recebido */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-[#0B1F3A]">
                  3. Comparativo: valor negociado vs. recebido
                </h3>
                <p className="text-xs text-slate-500">
                  Produção fechada comparada ao caixa efetivamente pago no mês
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={formatCompactBRL} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={64} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [formatBRL(Number(val)), String(name)]}
                      contentStyle={{ borderRadius: 6, borderColor: '#E2E8F0', fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="production" name="Negociado" fill="#0B1F3A" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="received" name="Recebido" fill="#15803D" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Gráfico 4: Evolução do Colchão */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-[#0B1F3A]">
                  4. Evolução do colchão (12 meses)
                </h3>
                <p className="text-xs text-slate-500">
                  Previsão mensal de parcelas a receber (não inclui recebidas nem canceladas)
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary.colchaoEvolution} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colchaoGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1D3B63" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#1D3B63" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={formatCompactBRL} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={64} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [formatBRL(Number(val)), String(name)]}
                      contentStyle={{ borderRadius: 6, borderColor: '#E2E8F0', fontSize: 12 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="forecast"
                      name="Previsto no mês"
                      stroke="#1D3B63"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#colchaoGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Gráfico 5: Distribuição por Status */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-[#0B1F3A]">
                  5. Acordos por status
                </h3>
                <p className="text-xs text-slate-500">
                  Situação consolidada de toda a carteira cadastrada
                </p>
              </div>
              <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={nonZeroStatusData}
                        dataKey="count"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={2}
                      >
                        {nonZeroStatusData.map((entry) => (
                          <Cell key={entry.key} fill={STATUS_COLORS[entry.key]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: unknown, name: unknown) => [
                          `${val} acordo(s)`,
                          String(name),
                        ]}
                        contentStyle={{ borderRadius: 6, borderColor: '#E2E8F0', fontSize: 12 }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2.5">
                  {summary.statusDistribution.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: STATUS_COLORS[item.key] }}
                        />
                        <span className="truncate text-slate-700">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-semibold text-[#0B1F3A]">
                          {item.count}
                        </span>
                        <span className="font-money text-[11px] text-slate-500">
                          {formatBRL(item.value)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Gráfico 6: Comparativo VOZ vs CHAT */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-[#0B1F3A]">
                  6. Comparativo por origem: VOZ vs. CHAT
                </h3>
                <p className="text-xs text-slate-500">
                  Volume negociado e efetivamente recebido por canal de atendimento
                </p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.originComparison} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="origin" tick={{ fontSize: 12, fill: '#0B1F3A', fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={formatCompactBRL} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={64} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [formatBRL(Number(val)), String(name)]}
                      contentStyle={{ borderRadius: 6, borderColor: '#E2E8F0', fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="value" name="Valor negociado" maxBarSize={54} radius={[4, 4, 0, 0]}>
                      {summary.originComparison.map((entry) => (
                        <Cell key={entry.origin} fill={ORIGIN_COLORS[entry.origin]} />
                      ))}
                    </Bar>
                    <Bar dataKey="received" name="Efetivamente recebido" fill="#86EFAC" maxBarSize={54} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                {summary.originComparison.map((o) => (
                  <span key={o.origin}>
                    <strong className="text-[#0B1F3A]">{o.origin}:</strong>{' '}
                    <span className="font-mono">{o.count}</span> acordos ·{' '}
                    <span className="font-money">{formatBRL(o.value)}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
