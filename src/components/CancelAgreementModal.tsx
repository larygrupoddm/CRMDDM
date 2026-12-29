import { FormEvent, useEffect, useState } from 'react';
import { AlertTriangle, Ban } from 'lucide-react';
import { Agreement } from '../types/crm';
import { formatBRL, getTodayISO } from '../utils/formatters';
import { calculateAgreementMetrics } from '../utils/financial';
import { ModalFrame } from './ModalFrame';

interface CancelAgreementModalProps {
  open: boolean;
  onClose: () => void;
  agreement: Agreement | null;
  onConfirm: (agreementId: string, cancelledAt: string, reason: string) => void;
}

const COMMON_REASONS = [
  'Falta de pagamento da entrada / 1ª parcela',
  'Quebra de acordo após pagamento parcial',
  'Desistência / solicitação do cliente',
  'Renegociação com novo acordo',
];

export function CancelAgreementModal({
  open,
  onClose,
  agreement,
  onConfirm,
}: CancelAgreementModalProps) {
  const [cancelledAt, setCancelledAt] = useState(getTodayISO());
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCancelledAt(getTodayISO());
    setReason('');
    setConfirmed(false);
    setError(null);
  }, [open]);

  if (!agreement) return null;

  const metrics = calculateAgreementMetrics(agreement);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!cancelledAt) {
      setError('Informe a data do cancelamento.');
      return;
    }
    if (reason.trim().length < 5) {
      setError('Descreva o motivo do cancelamento.');
      return;
    }
    if (!confirmed) {
      setError('Marque a confirmação para cancelar o acordo.');
      return;
    }
    onConfirm(agreement.id, cancelledAt, reason);
    onClose();
  };

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Cancelar acordo"
      subtitle={`${agreement.code} · ${agreement.clientName}`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-red-200 bg-red-50/70 p-3.5 text-sm text-red-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div className="space-y-1 text-xs leading-relaxed">
              <p className="font-semibold">
                Este acordo nunca será excluído dos relatórios históricos.
              </p>
              <p>
                • <strong>{metrics.paidCount}</strong> parcela(s) já paga(s) (
                <span className="font-money font-semibold">
                  {formatBRL(metrics.receivedTotal)}
                </span>
                ) permanecerão preservadas no histórico de recebimentos.
              </p>
              <p>
                • <strong>{metrics.pendingCount}</strong> parcela(s) em aberto (
                <span className="font-money font-semibold">
                  {formatBRL(metrics.pendingBalance)}
                </span>
                ) serão retiradas da previsão do colchão e bloqueadas para novos pagamentos.
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Data do cancelamento *
          </label>
          <input
            type="date"
            required
            value={cancelledAt}
            onChange={(e) => setCancelledAt(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/15"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Motivo do cancelamento *
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {COMMON_REASONS.map((preset) => (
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
            placeholder="Descreva o motivo do cancelamento..."
            className="w-full resize-none rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/15"
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-400 accent-red-600"
          />
          <span>
            Confirmo o cancelamento do acordo <strong>{agreement.code}</strong> e a remoção das
            parcelas futuras da previsão de recebimentos.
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
            className="inline-flex items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
          >
            <Ban className="h-4 w-4" />
            Confirmar cancelamento
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
