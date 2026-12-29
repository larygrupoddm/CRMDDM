import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  Check,
  Clock,
  Copy,
  Eye,
  Phone,
  UserCheck,
} from 'lucide-react';
import { Agreement, Installment } from '../types/crm';
import {
  AUTO_CANCEL_DAYS_AFTER_DUE,
  calculateAgreementMetrics,
  getOpenInstallments,
} from '../utils/financial';
import {
  formatBRL,
  formatDateBR,
  formatPhone,
  getTodayISO,
} from '../utils/formatters';
import {
  AgreementStatusLabel,
  InstallmentStatusLabel,
  OriginText,
} from '../components/StatusIndicator';

interface PendenciasPageProps {
  agreements: Agreement[];
  onOpenAgreement: (agreementId: string) => void;
  onPayInstallment: (agreement: Agreement, installment: Installment) => void;
}

type PendenciaTab =
  | 'hoje'
  | 'proximos7'
  | 'vencidas'
  | 'parciais'
  | 'acompanhamento';

export function PendenciasPage({
  agreements,
  onOpenAgreement,
  onPayInstallment,
}: PendenciasPageProps) {
  const [activeTab, setActiveTab] = useState<PendenciaTab>('vencidas');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const today = getTodayISO();

  const data = useMemo(() => {
    const open = getOpenInstallments(agreements, today);
    const dueToday = open.filter((r) => r.daysDiff === 0);
    const next7Days = open.filter((r) => r.daysDiff >= 1 && r.daysDiff <= 7);
    const overdue = open.filter((r) => r.daysDiff < 0);

    const partiallyPaid = agreements
      .map((ag) => ({ ag, m: calculateAgreementMetrics(ag, today) }))
      .filter(({ m }) => m.computedStatus === 'PARCIALMENTE_PAGO');

    const followUp = agreements
      .map((ag) => ({ ag, m: calculateAgreementMetrics(ag, today) }))
      .filter(({ m }) => m.computedStatus === 'NAO_PAGO');

    return { dueToday, next7Days, overdue, partiallyPaid, followUp };
  }, [agreements, today]);

  const handlePayRow = (agreementId: string, installmentId: string) => {
    const ag = agreements.find((a) => a.id === agreementId);
    const inst = ag?.installments.find((i) => i.id === installmentId);
    if (ag && inst) onPayInstallment(ag, inst);
  };

  const handleCopyPhone = (id: string, phone: string) => {
    navigator.clipboard?.writeText(formatPhone(phone)).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const tabs: {
    id: PendenciaTab;
    label: string;
    count: number;
    tone: string;
    icon: typeof AlertTriangle;
  }[] = [
    {
      id: 'vencidas',
      label: 'Vencidas',
      count: data.overdue.length,
      tone: 'text-red-700',
      icon: AlertTriangle,
    },
    {
      id: 'hoje',
      label: 'Vencem hoje',
      count: data.dueToday.length,
      tone: 'text-amber-700',
      icon: Clock,
    },
    {
      id: 'proximos7',
      label: 'Próximos 7 dias',
      count: data.next7Days.length,
      tone: 'text-[#0B1F3A]',
      icon: CalendarClock,
    },
    {
      id: 'parciais',
      label: 'Parcialmente pagos',
      count: data.partiallyPaid.length,
      tone: 'text-emerald-700',
      icon: UserCheck,
    },
    {
      id: 'acompanhamento',
      label: 'Acompanhamento',
      count: data.followUp.length,
      tone: 'text-slate-700',
      icon: Phone,
    },
  ];

  const activeInstallmentRows =
    activeTab === 'vencidas'
      ? data.overdue
      : activeTab === 'hoje'
      ? data.dueToday
      : activeTab === 'proximos7'
      ? data.next7Days
      : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-slate-500">
          Alertas e fila diária de acompanhamento · Referência: {formatDateBR(today)}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B1F3A] sm:text-3xl">
          Pendências
        </h1>
      </div>

      {/* Cards / Seletores de Situação */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-lg border p-4 text-left transition-colors ${
                isActive
                  ? 'border-[#0B1F3A] bg-white shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`h-4 w-4 ${tab.tone}`} />
                <span className={`font-mono text-xl font-bold ${tab.tone}`}>
                  {tab.count}
                </span>
              </div>
              <p className="mt-2 text-xs font-medium text-slate-700">
                {tab.label}
              </p>
            </button>
          );
        })}
      </div>

      {/* Tabela de Parcelas (Vencidas / Hoje / Próximos 7 dias) */}
      {(activeTab === 'vencidas' ||
        activeTab === 'hoje' ||
        activeTab === 'proximos7') && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#0B1F3A]">
              {activeTab === 'vencidas' && 'Parcelas vencidas e não pagas'}
              {activeTab === 'hoje' && 'Parcelas que vencem hoje'}
              {activeTab === 'proximos7' && 'Parcelas com vencimento nos próximos 7 dias'}
            </h2>
            <span className="font-money text-xs font-semibold text-[#0B1F3A]">
              Total:{' '}
              {formatBRL(
                activeInstallmentRows.reduce((s, r) => s + r.expectedAmount, 0),
              )}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Acordo</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Telefone</th>
                  <th className="px-4 py-3">Parcela</th>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Prazo</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeInstallmentRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-10 text-center text-sm text-slate-500">
                      Nenhuma parcela nesta categoria no momento.
                    </td>
                  </tr>
                ) : (
                  activeInstallmentRows.map((row) => (
                    <tr key={row.installmentId} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenAgreement(row.agreementId)}
                          className="font-mono font-semibold text-[#0B1F3A] hover:underline"
                        >
                          {row.agreementCode}
                        </button>
                        <div className="mt-0.5">
                          <OriginText origin={row.origin} />
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {row.clientName}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleCopyPhone(row.installmentId, row.clientPhone)}
                          className="inline-flex items-center gap-1.5 font-mono text-slate-700 hover:text-[#15803D]"
                        >
                          {formatPhone(row.clientPhone)}
                          {copiedId === row.installmentId ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3 text-slate-400" />
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{row.installmentLabel}</td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {formatDateBR(row.dueDate)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {row.daysDiff < 0 ? (
                          <div>
                            <span className="font-medium text-red-700">
                              {Math.abs(row.daysDiff)} dia(s) em atraso
                            </span>
                            <div className="text-[10px] text-red-600">
                              Cancela em {Math.max(0, AUTO_CANCEL_DAYS_AFTER_DUE - Math.abs(row.daysDiff))} dia(s)
                            </div>
                          </div>
                        ) : row.daysDiff === 0 ? (
                          <span className="font-semibold text-amber-700">Vence hoje</span>
                        ) : (
                          <span className="text-slate-600">Em {row.daysDiff} dia(s)</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <InstallmentStatusLabel status={row.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-money font-semibold text-[#0B1F3A]">
                        {formatBRL(row.expectedAmount)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handlePayRow(row.agreementId, row.installmentId)}
                          className="inline-flex items-center gap-1 rounded bg-[#15803D] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#166534]"
                        >
                          <CalendarCheck className="h-3.5 w-3.5" />
                          Marcar como pago
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tabela de Acordos (Parcialmente Pagos / Acompanhamento) */}
      {(activeTab === 'parciais' || activeTab === 'acompanhamento') && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#0B1F3A]">
              {activeTab === 'parciais'
                ? 'Acordos parcialmente pagos'
                : 'Acordos não pagos dentro do prazo (acompanhamento)'}
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Acordo</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Telefone</th>
                  <th className="px-4 py-3">Progresso</th>
                  <th className="px-4 py-3">Próx. vencimento</th>
                  <th className="px-4 py-3 text-right">Recebido</th>
                  <th className="px-4 py-3 text-right">Saldo pendente</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(activeTab === 'parciais' ? data.partiallyPaid : data.followUp).length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-10 text-center text-sm text-slate-500">
                      Nenhum acordo nesta lista.
                    </td>
                  </tr>
                ) : (
                  (activeTab === 'parciais' ? data.partiallyPaid : data.followUp).map(
                    ({ ag, m }) => (
                      <tr key={ag.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          <span className="font-mono font-semibold text-[#0B1F3A]">
                            {ag.code}
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {formatDateBR(ag.negotiationDate)}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {ag.clientName}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {formatPhone(ag.clientPhone)}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {m.paidCount}/{ag.installmentCount} pagas
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {m.nextDueDate ? formatDateBR(m.nextDueDate) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-money text-emerald-700">
                          {formatBRL(m.receivedTotal)}
                        </td>
                        <td className="px-4 py-3 text-right font-money font-semibold text-[#0B1F3A]">
                          {formatBRL(m.pendingBalance)}
                        </td>
                        <td className="px-4 py-3">
                          <AgreementStatusLabel status={m.computedStatus} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenAgreement(ag.id)}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver
                            </button>
                            {m.nextInstallment && (
                              <button
                                type="button"
                                onClick={() => onPayInstallment(ag, m.nextInstallment!)}
                                className="inline-flex items-center gap-1 rounded bg-[#15803D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#166534]"
                              >
                                <CalendarCheck className="h-3.5 w-3.5" />
                                Pagar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ),
                  )
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
