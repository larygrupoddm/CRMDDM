import { useEffect, useState } from 'react';
import {
  Ban,
  CalendarCheck,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  History,
  Mail,
  Phone,
  Undo2,
  X,
} from 'lucide-react';
import { Agreement, Installment } from '../types/crm';
import {
  formatBRL,
  formatCpf,
  formatDateBR,
  formatDateTimeBR,
  formatMonthLabel,
  formatPhone,
  getMonthKey,
  maskCpf,
  onlyDigits,
} from '../utils/formatters';
import {
  calculateAgreementMetrics,
  resolveInstallmentStatus,
} from '../utils/financial';
import {
  AgreementStatusLabel,
  InstallmentStatusLabel,
  OriginText,
} from './StatusIndicator';

interface AgreementDetailDrawerProps {
  agreement: Agreement | null;
  allAgreements: Agreement[];
  onClose: () => void;
  onSelectAgreement: (agreementId: string) => void;
  onPayInstallment: (agreement: Agreement, installment: Installment) => void;
  onEditAgreement: (agreement: Agreement) => void;
  onCancelAgreement: (agreement: Agreement) => void;
  onReturnAgreement: (agreement: Agreement) => void;
}

export function AgreementDetailDrawer({
  agreement,
  allAgreements,
  onClose,
  onSelectAgreement,
  onPayInstallment,
  onEditAgreement,
  onCancelAgreement,
  onReturnAgreement,
}: AgreementDetailDrawerProps) {
  const [showCpf, setShowCpf] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!agreement) return;
    setShowCpf(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [agreement, onClose]);

  if (!agreement) return null;

  const metrics = calculateAgreementMetrics(agreement);
  const progressPct =
    agreement.totalAmount > 0
      ? Math.min(100, Math.round((metrics.receivedTotal / agreement.totalAmount) * 100))
      : 0;

  const relatedAgreements = allAgreements.filter(
    (a) =>
      a.id !== agreement.id &&
      onlyDigits(a.clientCpf) === onlyDigits(agreement.clientCpf) &&
      onlyDigits(a.clientCpf).length === 11,
  );

  const handleCopy = (label: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(label);
    window.setTimeout(() => setCopiedField(null), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-[#061224]/50 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-7">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
              <span className="font-mono font-semibold text-[#0B1F3A]">
                {agreement.code}
              </span>
              <span aria-hidden="true">·</span>
              <span>Negociado em {formatDateBR(agreement.negotiationDate)}</span>
              <span aria-hidden="true">·</span>
              <OriginText origin={agreement.origin} />
              <span aria-hidden="true">·</span>
              <AgreementStatusLabel status={metrics.computedStatus} />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-[#0B1F3A]">
              {agreement.clientName}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onEditAgreement(agreement)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Editar cadastro
            </button>
            {!agreement.returned && (
              <button
                type="button"
                onClick={() => onReturnAgreement(agreement)}
                className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Registrar devolução
              </button>
            )}
            {!agreement.cancelled && !agreement.returned && metrics.computedStatus !== 'PAGO' && (
              <button
                type="button"
                onClick={() => onCancelAgreement(agreement)}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
              >
                <Ban className="h-3.5 w-3.5" />
                Cancelar acordo
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar detalhes"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 space-y-6">
          {/* Resumo financeiro */}
          <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 sm:grid-cols-5">
            <div>
              <p className="text-xs text-slate-500">Valor total</p>
              <p className="mt-1 font-money text-lg font-semibold text-[#0B1F3A]">
                {formatBRL(agreement.totalAmount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Total recebido</p>
              <p className="mt-1 font-money text-lg font-semibold text-[#15803D]">
                {formatBRL(metrics.receivedTotal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Saldo pendente</p>
              <p className="mt-1 font-money text-lg font-semibold text-slate-800">
                {formatBRL(metrics.pendingBalance)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Parcelas pagas</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#0B1F3A]">
                {metrics.paidCount}/{agreement.installmentCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Próximo vencimento</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-800">
                {metrics.nextDueDate ? formatDateBR(metrics.nextDueDate) : '—'}
              </p>
            </div>
          </div>

          {/* Barra de quitação */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Progresso financeiro do acordo ({formatMonthLabel(getMonthKey(agreement.negotiationDate), true)})
              </span>
              <span className="font-mono font-semibold text-[#0B1F3A]">{progressPct}% recebido</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full transition-all duration-300 ${
                  agreement.cancelled ? 'bg-slate-400' : 'bg-[#15803D]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Aviso de devolução */}
          {agreement.returned && (
            <div className="rounded-md border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950">
              <p className="font-semibold">
                Contrato devolvido em {formatDateBR(agreement.returnedAt)}
              </p>
              <p className="mt-1 text-xs text-indigo-900">
                <strong>Motivo:</strong> {agreement.returnReason || 'Não informado'}
              </p>
              <p className="mt-1 text-xs text-indigo-800/80">
                Parcelas em aberto foram retiradas da previsão do colchão; pagamentos anteriores permanecem preservados no histórico.
              </p>
            </div>
          )}

          {/* Aviso de cancelamento */}
          {agreement.cancelled && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">
                {agreement.autoCancelled
                  ? `Cancelado automaticamente em ${formatDateBR(agreement.cancelledAt)} (10 dias após o vencimento)`
                  : `Acordo cancelado em ${formatDateBR(agreement.cancelledAt)}`}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                <strong>Motivo:</strong> {agreement.cancellationReason || 'Não informado'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Valor retirado da previsão do colchão:{' '}
                <span className="font-money font-semibold text-red-700">
                  {formatBRL(metrics.cancelledLoss)}
                </span>
                . Pagamentos anteriores permanecem preservados e você ainda pode registrar
                pagamento nas parcelas abaixo caso o cliente pague.
              </p>
            </div>
          )}

          {/* Dados do Cliente */}
          <div className="grid grid-cols-1 gap-4 rounded-md border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-3 text-sm">
            <div>
              <p className="text-xs text-slate-500">CPF</p>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono font-medium text-slate-900">
                  {showCpf ? formatCpf(agreement.clientCpf) : maskCpf(agreement.clientCpf)}
                </span>
                <button
                  type="button"
                  onClick={() => setShowCpf((v) => !v)}
                  aria-label={showCpf ? 'Ocultar CPF' : 'Exibir CPF'}
                  className="text-slate-500 hover:text-[#0B1F3A]"
                >
                  {showCpf ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-500">Telefone</p>
              <button
                type="button"
                onClick={() => handleCopy('phone', formatPhone(agreement.clientPhone))}
                className="mt-1 inline-flex items-center gap-1.5 font-mono font-medium text-slate-900 hover:text-[#15803D]"
              >
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                {formatPhone(agreement.clientPhone)}
                {copiedField === 'phone' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-400" />
                )}
              </button>
            </div>

            <div>
              <p className="text-xs text-slate-500">E-mail</p>
              {agreement.clientEmail ? (
                <button
                  type="button"
                  onClick={() => handleCopy('email', agreement.clientEmail)}
                  className="mt-1 inline-flex max-w-full items-center gap-1.5 truncate font-medium text-slate-900 hover:text-[#15803D]"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{agreement.clientEmail}</span>
                  {copiedField === 'email' ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3 shrink-0 text-slate-400" />
                  )}
                </button>
              ) : (
                <p className="mt-1 text-slate-400">Não informado</p>
              )}
            </div>

            {agreement.notes && (
              <div className="sm:col-span-3 border-t border-slate-200 pt-3">
                <p className="text-xs text-slate-500">Observações</p>
                <p className="mt-0.5 text-sm text-slate-700">{agreement.notes}</p>
              </div>
            )}
          </div>

          {/* Controle Individual de Parcelas */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0B1F3A]">
                Controle individual de parcelas
              </h3>
              <span className="text-xs text-slate-500">
                Recebimentos contabilizados pela data efetiva do pagamento
              </span>
            </div>

            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5">Parcela</th>
                    <th className="px-3.5 py-2.5 text-right">Valor previsto</th>
                    <th className="px-3.5 py-2.5">Vencimento</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Data pagamento</th>
                    <th className="px-3.5 py-2.5 text-right">Valor recebido</th>
                    <th className="px-3.5 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {agreement.installments.map((inst) => {
                    const effectiveStatus = resolveInstallmentStatus(
                      inst,
                      Boolean(agreement.cancelled || agreement.returned),
                    );
                    const canPay =
                      !agreement.returned &&
                      (effectiveStatus === 'PENDENTE' ||
                        effectiveStatus === 'VENCIDA' ||
                        effectiveStatus === 'CANCELADA');

                    return (
                      <tr key={inst.id} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-3">
                          <div className="font-medium text-[#0B1F3A]">{inst.label}</div>
                          {inst.paymentNotes && (
                            <div className="text-[11px] text-slate-500">
                              {inst.paymentNotes}
                            </div>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-right font-money text-slate-700">
                          {formatBRL(inst.expectedAmount)}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-xs text-slate-700">
                          {formatDateBR(inst.dueDate)}
                        </td>
                        <td className="px-3.5 py-3">
                          <InstallmentStatusLabel status={effectiveStatus} />
                        </td>
                        <td className="px-3.5 py-3 font-mono text-xs text-slate-700">
                          {inst.paymentDate ? formatDateBR(inst.paymentDate) : '—'}
                        </td>
                        <td className="px-3.5 py-3 text-right font-money font-semibold text-[#15803D]">
                          {inst.receivedAmount !== null
                            ? formatBRL(inst.receivedAmount)
                            : '—'}
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          {canPay ? (
                            <button
                              type="button"
                              onClick={() => onPayInstallment(agreement, inst)}
                              className="inline-flex items-center gap-1.5 rounded bg-[#15803D] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#166534] whitespace-nowrap"
                            >
                              <CalendarCheck className="h-3.5 w-3.5" />
                              Marcar como pago
                            </button>
                          ) : effectiveStatus === 'PAGA' ? (
                            <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
                              Recebida
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 whitespace-nowrap">
                              Devolvida
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Outros acordos do mesmo cliente */}
          {relatedAgreements.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[#0B1F3A]">
                Outros acordos deste cliente ({relatedAgreements.length})
              </h3>
              <div className="divide-y divide-slate-200 rounded-md border border-slate-200">
                {relatedAgreements.map((rel) => {
                  const rm = calculateAgreementMetrics(rel);
                  return (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onSelectAgreement(rel.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition-colors hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#0B1F3A]">
                          {rel.code}
                        </span>
                        <span className="text-slate-500">
                          {formatDateBR(rel.negotiationDate)}
                        </span>
                        <AgreementStatusLabel status={rm.computedStatus} />
                      </div>
                      <span className="font-money font-semibold text-[#0B1F3A]">
                        {formatBRL(rel.totalAmount)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Histórico de alterações */}
          <section className="space-y-2.5">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B1F3A]">
              <History className="h-4 w-4 text-slate-500" />
              Histórico de alterações
            </h3>
            <div className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
              {agreement.auditLog.length === 0 ? (
                <p className="px-4 py-3 text-xs text-slate-500">
                  Nenhum evento registrado.
                </p>
              ) : (
                agreement.auditLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                  >
                    <p className="text-xs leading-relaxed text-slate-700">{entry.description}</p>
                    <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0 sm:pt-0.5">
                      {formatDateTimeBR(entry.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
