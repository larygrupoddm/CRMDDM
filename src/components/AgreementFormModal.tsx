import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import {
  Agreement,
  AgreementEditInput,
  AgreementFormInput,
  AgreementMode,
  AttendanceOrigin,
} from '../types/crm';
import {
  formatBRL,
  formatCpf,
  formatDateBR,
  formatPhone,
  getTodayISO,
  isValidCpfFormat,
  onlyDigits,
  parseCurrencyInput,
  roundBRL,
} from '../utils/formatters';
import {
  buildInstallmentsSchedule,
  detectDuplicateAgreements,
} from '../utils/financial';
import { ModalFrame } from './ModalFrame';

interface AgreementFormModalProps {
  open: boolean;
  onClose: () => void;
  existingAgreements: Agreement[];
  editingAgreement?: Agreement | null;
  onCreate: (input: AgreementFormInput) => void;
  onEdit: (agreementId: string, input: AgreementEditInput) => void;
}

export function AgreementFormModal({
  open,
  onClose,
  existingAgreements,
  editingAgreement,
  onCreate,
  onEdit,
}: AgreementFormModalProps) {
  const isEditing = Boolean(editingAgreement);
  const today = getTodayISO();

  const [negotiationDate, setNegotiationDate] = useState(today);
  const [clientName, setClientName] = useState('');
  const [clientCpf, setClientCpf] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [totalAmountRaw, setTotalAmountRaw] = useState('');
  const [origin, setOrigin] = useState<AttendanceOrigin>('VOZ');
  const [mode, setMode] = useState<AgreementMode>('PARCELADO');
  const [installmentCount, setInstallmentCount] = useState(3);
  const [downPaymentRaw, setDownPaymentRaw] = useState('');
  const [downPaymentDueDate, setDownPaymentDueDate] = useState(today);
  const [recurringDueDay, setRecurringDueDay] = useState(10);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAllowDuplicate(false);
    if (editingAgreement) {
      setNegotiationDate(editingAgreement.negotiationDate);
      setClientName(editingAgreement.clientName);
      setClientCpf(formatCpf(editingAgreement.clientCpf));
      setClientPhone(formatPhone(editingAgreement.clientPhone));
      setClientEmail(editingAgreement.clientEmail);
      setTotalAmountRaw(
        editingAgreement.totalAmount.toFixed(2).replace('.', ','),
      );
      setOrigin(editingAgreement.origin);
      setMode(editingAgreement.mode);
      setInstallmentCount(editingAgreement.remainingInstallmentCount || editingAgreement.installmentCount);
      setDownPaymentRaw(
        editingAgreement.downPaymentAmount > 0
          ? editingAgreement.downPaymentAmount.toFixed(2).replace('.', ',')
          : '',
      );
      setDownPaymentDueDate(editingAgreement.downPaymentDueDate);
      setRecurringDueDay(editingAgreement.recurringDueDay);
      setNotes(editingAgreement.notes);
    } else {
      const currentDay = Number.parseInt(today.slice(8, 10), 10) || 10;
      setNegotiationDate(today);
      setClientName('');
      setClientCpf('');
      setClientPhone('');
      setClientEmail('');
      setTotalAmountRaw('');
      setOrigin('VOZ');
      setMode('PARCELADO');
      setInstallmentCount(3);
      setDownPaymentRaw('');
      setDownPaymentDueDate(today);
      setRecurringDueDay(currentDay);
      setNotes('');
    }
  }, [open, editingAgreement, today]);

  const totalAmount = parseCurrencyInput(totalAmountRaw);
  const downPaymentAmount =
    mode === 'ENTRADA_PARCELAS' ? parseCurrencyInput(downPaymentRaw) : 0;

  const previewInstallments = useMemo(() => {
    if (isEditing || totalAmount <= 0) return [];
    const safeCount =
      mode === 'A_VISTA'
        ? 1
        : Math.max(mode === 'PARCELADO' ? 2 : 1, Math.min(60, Math.floor(installmentCount || 1)));
    return buildInstallmentsSchedule(
      {
        negotiationDate,
        clientName,
        clientCpf,
        clientPhone,
        clientEmail,
        totalAmount,
        origin,
        mode,
        installmentCount: safeCount,
        downPaymentAmount,
        downPaymentDueDate,
        recurringDueDay,
        notes,
      },
      'preview',
    );
  }, [
    isEditing,
    totalAmount,
    mode,
    installmentCount,
    negotiationDate,
    clientName,
    clientCpf,
    clientPhone,
    clientEmail,
    origin,
    downPaymentAmount,
    downPaymentDueDate,
    recurringDueDay,
    notes,
  ]);

  const previewSum = useMemo(
    () => roundBRL(previewInstallments.reduce((s, i) => s + i.expectedAmount, 0)),
    [previewInstallments],
  );

  const duplicateInfo = useMemo(() => {
    if (isEditing) return { exactDuplicate: null, sameCpfCount: 0 };
    return detectDuplicateAgreements(
      existingAgreements,
      clientCpf,
      negotiationDate,
      totalAmount,
    );
  }, [isEditing, existingAgreements, clientCpf, negotiationDate, totalAmount]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (clientName.trim().length < 3) {
      setError('Informe o nome completo do cliente.');
      return;
    }
    if (!isValidCpfFormat(clientCpf)) {
      setError('Informe um CPF válido com 11 dígitos.');
      return;
    }
    if (onlyDigits(clientPhone).length < 10) {
      setError('Informe um telefone válido com DDD.');
      return;
    }
    if (clientEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim())) {
      setError('O e-mail informado não parece válido.');
      return;
    }

    if (isEditing && editingAgreement) {
      onEdit(editingAgreement.id, {
        clientName,
        clientCpf,
        clientPhone,
        clientEmail,
        origin,
        notes,
      });
      onClose();
      return;
    }

    if (!negotiationDate) {
      setError('Informe a data da negociação.');
      return;
    }
    if (totalAmount <= 0) {
      setError('O valor total do acordo deve ser maior que zero.');
      return;
    }
    if (mode === 'ENTRADA_PARCELAS') {
      if (downPaymentAmount <= 0) {
        setError('Informe o valor da entrada ou selecione a opção Parcelado.');
        return;
      }
      if (downPaymentAmount >= totalAmount) {
        setError('O valor da entrada deve ser menor que o valor total do acordo.');
        return;
      }
    }
    if (!downPaymentDueDate) {
      setError('Informe a data de vencimento inicial.');
      return;
    }
    if (recurringDueDay < 1 || recurringDueDay > 31) {
      setError('O dia de vencimento deve estar entre 1 e 31.');
      return;
    }
    if (duplicateInfo.exactDuplicate && !allowDuplicate) {
      setError(
        `Já existe um acordo ativo (${duplicateInfo.exactDuplicate.code}) com este CPF, mesma data e mesmo valor. Marque a confirmação abaixo se desejar cadastrar mesmo assim.`,
      );
      return;
    }

    const finalCount =
      mode === 'A_VISTA'
        ? 1
        : Math.max(mode === 'PARCELADO' ? 2 : 1, Math.min(60, Math.floor(installmentCount || 1)));

    onCreate({
      negotiationDate,
      clientName,
      clientCpf,
      clientPhone,
      clientEmail,
      totalAmount,
      origin,
      mode,
      installmentCount: finalCount,
      downPaymentAmount,
      downPaymentDueDate,
      recurringDueDay,
      notes,
    });
    onClose();
  };

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title={isEditing ? `Editar acordo ${editingAgreement?.code}` : 'Novo acordo financeiro'}
      subtitle={
        isEditing
          ? 'Atualize os dados cadastrais do cliente e observações. Valores e parcelas permanecem preservados.'
          : 'Preencha os dados da negociação para gerar automaticamente o cronograma de parcelas.'
      }
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {!isEditing && duplicateInfo.sameCpfCount > 0 && !duplicateInfo.exactDuplicate && (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Este CPF já possui <strong>{duplicateInfo.sameCpfCount}</strong> acordo(s) cadastrado(s) no histórico.
            </span>
          </div>
        )}

        {/* Dados do Cliente */}
        <section className="space-y-4">
          <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold text-[#0B1F3A]">
            Dados do cliente e atendimento
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nome completo do cliente *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex.: Mariana Oliveira Santos"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                CPF *
              </label>
              <input
                type="text"
                required
                value={clientCpf}
                onChange={(e) => setClientCpf(formatCpf(e.target.value))}
                placeholder="000.000.000-00"
                maxLength={14}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none transition-colors focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Telefone / WhatsApp *
              </label>
              <input
                type="text"
                required
                value={clientPhone}
                onChange={(e) => setClientPhone(formatPhone(e.target.value))}
                placeholder="(11) 99999-9999"
                maxLength={15}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none transition-colors focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                E-mail
              </label>
              <input
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="cliente@email.com"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Origem do atendimento *
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100 p-1">
                {(['VOZ', 'CHAT'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setOrigin(item)}
                    className={`rounded py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      origin === item
                        ? 'bg-[#0B1F3A] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Condições Financeiras */}
        {!isEditing && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <h3 className="text-sm font-semibold text-[#0B1F3A]">
                Condições do acordo e parcelamento
              </h3>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
                {(
                  [
                    { id: 'A_VISTA', label: 'À vista' },
                    { id: 'PARCELADO', label: 'Parcelado' },
                    { id: 'ENTRADA_PARCELAS', label: 'Entrada + Parcelas' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMode(opt.id);
                      if (opt.id === 'PARCELADO' && installmentCount < 2) {
                        setInstallmentCount(3);
                      }
                      if (opt.id === 'ENTRADA_PARCELAS' && installmentCount < 1) {
                        setInstallmentCount(3);
                      }
                    }}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      mode === opt.id
                        ? 'bg-white text-[#0B1F3A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Data da negociação *
                </label>
                <input
                  type="date"
                  required
                  value={negotiationDate}
                  onChange={(e) => setNegotiationDate(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Valor total do acordo (R$) *
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={totalAmountRaw}
                  onChange={(e) => setTotalAmountRaw(e.target.value)}
                  placeholder="900,00"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {mode === 'A_VISTA'
                    ? 'Data de vencimento *'
                    : mode === 'ENTRADA_PARCELAS'
                    ? 'Vencimento da entrada *'
                    : 'Vencimento da 1ª parcela *'}
                </label>
                <input
                  type="date"
                  required
                  value={downPaymentDueDate}
                  onChange={(e) => setDownPaymentDueDate(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
                />
              </div>

              {mode === 'ENTRADA_PARCELAS' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Valor da entrada (R$) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={downPaymentRaw}
                    onChange={(e) => setDownPaymentRaw(e.target.value)}
                    placeholder="200,00"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
                  />
                </div>
              )}

              {mode !== 'A_VISTA' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {mode === 'ENTRADA_PARCELAS'
                      ? 'Quantidade de parcelas restantes *'
                      : 'Quantidade de parcelas *'}
                  </label>
                  <input
                    type="number"
                    min={mode === 'PARCELADO' ? 2 : 1}
                    max={60}
                    required
                    value={installmentCount}
                    onChange={(e) =>
                      setInstallmentCount(Number.parseInt(e.target.value || '1', 10))
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
                  />
                </div>
              )}

              {mode !== 'A_VISTA' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Dia de vencimento das demais *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={recurringDueDay}
                    onChange={(e) =>
                      setRecurringDueDay(Number.parseInt(e.target.value || '10', 10))
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
                  />
                </div>
              )}
            </div>

            {/* Prévia automática de cálculo e parcelas */}
            {previewInstallments.length > 0 && (
              <div className="rounded-md border border-slate-200 bg-slate-50/70">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                    <span>
                      Total negociado:{' '}
                      <strong className="font-money text-[#0B1F3A]">{formatBRL(totalAmount)}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Parcelas:{' '}
                      <strong className="font-mono text-[#0B1F3A]">
                        {previewInstallments.length}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Saldo previsto:{' '}
                      <strong className="font-money text-[#15803D]">{formatBRL(previewSum)}</strong>
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Soma conferida
                  </span>
                </div>
                <div className="max-h-44 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100 text-slate-600">
                      <tr>
                        <th className="px-4 py-2 font-medium">Nº</th>
                        <th className="px-4 py-2 font-medium">Descrição</th>
                        <th className="px-4 py-2 font-medium">Vencimento</th>
                        <th className="px-4 py-2 text-right font-medium">Valor previsto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {previewInstallments.map((inst) => (
                        <tr key={inst.id}>
                          <td className="px-4 py-1.5 font-mono text-slate-500">
                            {inst.number}
                          </td>
                          <td className="px-4 py-1.5 font-medium text-slate-800">
                            {inst.label}
                          </td>
                          <td className="px-4 py-1.5 font-mono text-slate-700">
                            {formatDateBR(inst.dueDate)}
                          </td>
                          <td className="px-4 py-1.5 text-right font-money font-medium text-[#0B1F3A]">
                            {formatBRL(inst.expectedAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Observações */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Observações da negociação
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Curso, período letivo, condições especiais ou combinações com o cliente..."
            className="w-full resize-none rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
          />
        </div>

        {/* Confirmação de duplicidade */}
        {!isEditing && duplicateInfo.exactDuplicate && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <input
              type="checkbox"
              checked={allowDuplicate}
              onChange={(e) => setAllowDuplicate(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-amber-400 accent-[#0B1F3A]"
            />
            <span>
              Confirmo que este é um novo acordo distinto de{' '}
              <strong>{duplicateInfo.exactDuplicate.code}</strong> (mesmo CPF, data e valor).
            </span>
          </label>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="rounded-md bg-[#15803D] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#166534] whitespace-nowrap"
          >
            {isEditing ? 'Salvar alterações' : 'Cadastrar acordo'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
