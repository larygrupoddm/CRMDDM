import { FormEvent, useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { Agreement } from '../types/crm';
import { formatBRL, getTodayISO } from '../utils/formatters';
import { calculateAgreementMetrics } from '../utils/financial';
import { ModalFrame } from './ModalFrame';

interface ReturnAgreementModalProps {
  open: boolean;
  onClose: () => void;
  agreement: Agreement | null;
  onConfirm: (agreementId: string, returnedAt: string, reason: string) => void | Promise<void>;
}

const COMMON_RETURN_REASONS = [
  'Devolvido para a instituição credora',
  'Contrato cancelado por atraso e devolvido',
  'Solicitação de devolução pelo credor',
  'Inviabilidade de cobrança / sem contato',
];

export function ReturnAgreementModal({
  open,
  onClose,
  agreement,
  onConfirm,
}: ReturnAgreementModalProps) {
  const [returnedAt, setReturnedAt] = useState(getTodayISO());
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReturnedAt(getTodayISO());
    setReason('');
    setConfirmed(false);
    setError(null);
    setSubmitting(false);
  }, [open]);

  if (!agreement) return null;

  const metrics = calculateAgreementMetrics(agreement);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (!returnedAt) {
      setError('Informe a data da devolução.');
      return;
    }
    if (reason.trim().length < 5) {
      setError('Informe o motivo ou observação da devolução.');
      return;
    }
    if (!confirmed) {
      setError('Confirme a devolução do contrato para continuar.');
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm(agreement.id, returnedAt, reason);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Registrar contrato como devolvido"
      subtitle={`${agreement.code} · ${agreement.clientName}`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs leading-relaxed text-indigo-950 space-y-1">
          <p className="font-semibold">
            O contrato será marcado como DEVOLVIDO e permanecerá no histórico para consulta.
          </p>
          <p>
            • <strong>{metrics.paidCount}</strong> parcela(s) já paga(s) (
            <span className="font-money font-semibold">
              {formatBRL(metrics.receivedTotal)}
            </span>
            ) continuam preservadas nos relatórios mensais.
          </p>
          {metrics.pendingCount > 0 && (
            <p>
              • <strong>{metrics.pendingCount}</strong> parcela(s) em aberto (
              <span className="font-money font-semibold">
                {formatBRL(metrics.pendingBalance)}
              </span>
              ) serão retiradas da previsão do colchão e bloqueadas para novos pagamentos.
            </p>
          )}
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Data da devolução *
          </label>
          <input
            type="date"
            required
            value={returnedAt}
            onChange={(e) => setReturnedAt(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-indigo-700 focus:ring-2 focus:ring-indigo-700/15"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Motivo / observação da devolução *
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {COMMON_RETURN_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
              >
                {preset}
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Descreva o motivo ou protocolo da devolução..."
            className="w-full resize-none rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-700 focus:ring-2 focus:ring-indigo-700/15"
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-400 accent-indigo-700"
          />
          <span>
            Confirmo o registro do contrato <strong>{agreement.code}</strong> como devolvido.
          </span>
        </label>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Voltar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Undo2 className="h-4 w-4" />
            {submitting ? 'Salvando...' : 'Confirmar devolução'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
