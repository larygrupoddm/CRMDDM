import { FormEvent, useEffect, useState } from 'react';
import { CalendarCheck, Info } from 'lucide-react';
import { Agreement, Installment } from '../types/crm';
import {
  formatBRL,
  formatDateBR,
  formatMonthLabel,
  getMonthKey,
  getTodayISO,
  parseCurrencyInput,
} from '../utils/formatters';
import { ModalFrame } from './ModalFrame';

interface PaymentModalProps {
  open: boolean;
  onClose: () => void;
  agreement: Agreement | null;
  installment: Installment | null;
  onConfirm: (
    agreementId: string,
    installmentId: string,
    paymentDate: string,
    receivedAmount: number,
    paymentNotes: string,
  ) => boolean | Promise<boolean>;
}

export function PaymentModal({
  open,
  onClose,
  agreement,
  installment,
  onConfirm,
}: PaymentModalProps) {
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [receivedRaw, setReceivedRaw] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !installment) return;
    setError(null);
    setPaymentDate(getTodayISO());
    setReceivedRaw(installment.expectedAmount.toFixed(2).replace('.', ','));
    setPaymentNotes('');
    setSubmitting(false);
  }, [open, installment]);

  if (!agreement || !installment) return null;

  const receivedAmount = parseCurrencyInput(receivedRaw);
  const originMonthKey = getMonthKey(agreement.negotiationDate);
  const paymentMonthKey = paymentDate ? getMonthKey(paymentDate) : originMonthKey;
  const isCrossMonth = paymentMonthKey !== originMonthKey;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (!paymentDate) {
      setError('Informe a data efetiva do pagamento.');
      return;
    }
    if (receivedAmount <= 0) {
      setError('O valor efetivamente recebido deve ser maior que zero.');
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onConfirm(
        agreement.id,
        installment.id,
        paymentDate,
        receivedAmount,
        paymentNotes,
      );
      if (ok) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Registrar pagamento de parcela"
      subtitle={`${agreement.code} · ${agreement.clientName}`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <div>
            <p className="text-xs text-slate-500">Parcela</p>
            <p className="font-semibold text-[#0B1F3A]">{installment.label}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Vencimento previsto</p>
            <p className="font-mono font-medium text-[#0B1F3A]">
              {formatDateBR(installment.dueDate)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Valor previsto</p>
            <p className="font-money font-semibold text-[#0B1F3A]">
              {formatBRL(installment.expectedAmount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Mês de origem do acordo</p>
            <p className="font-medium text-slate-700">
              {formatMonthLabel(originMonthKey, true)}
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Data efetiva do pagamento *
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#15803D] focus:ring-2 focus:ring-[#15803D]/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Valor efetivamente recebido (R$) *
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={receivedRaw}
              onChange={(e) => setReceivedRaw(e.target.value)}
              placeholder="0,00"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#15803D] focus:ring-2 focus:ring-[#15803D]/15"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Observação (ex.: PIX, boleto, desconto aplicado)
          </label>
          <input
            type="text"
            value={paymentNotes}
            onChange={(e) => setPaymentNotes(e.target.value)}
            placeholder="Opcional"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            {agreement.cancelled ? (
              agreement.autoCancelled ? (
                <>
                  Este acordo está cancelado automaticamente. O pagamento conta para a{' '}
                  <strong>meta de {formatMonthLabel(paymentMonthKey, false)}</strong> (data do
                  pagamento) e, se não houver outra parcela vencida há 10+ dias, o acordo será
                  reativado automaticamente.
                </>
              ) : (
                <>
                  Este acordo está cancelado manualmente. O pagamento conta para a{' '}
                  <strong>meta de {formatMonthLabel(paymentMonthKey, false)}</strong> (data do
                  pagamento); se todas as parcelas forem quitadas, o acordo passa para{' '}
                  <strong>PAGO</strong>.
                </>
              )
            ) : isCrossMonth ? (
              <>
                Este boleto conta para a{' '}
                <strong>meta de {formatMonthLabel(paymentMonthKey, false)}</strong> (mês efetivo do
                pagamento), mesmo sendo de acordo originado em{' '}
                <strong>{formatMonthLabel(originMonthKey, false)}</strong>. A produção original não
                será alterada.
              </>
            ) : (
              <>
                Este boleto sairá da previsão do colchão e contará para a{' '}
                <strong>meta de {formatMonthLabel(paymentMonthKey, false)}</strong> (mês efetivo do
                pagamento).
              </>
            )}
          </span>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-md bg-[#15803D] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60 whitespace-nowrap"
          >
            <CalendarCheck className="h-4 w-4" />
            {submitting ? 'Salvando...' : 'Confirmar recebimento'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
