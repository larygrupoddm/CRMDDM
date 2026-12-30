import type {
  Agreement,
  AgreementFormInput,
  AgreementStatus,
  CalculatedAgreementMetrics,
  ForecastInstallmentRow,
  Installment,
  InstallmentStatus,
  PaymentReportRow,
} from '../types/crm.ts';
import {
  addDaysISO,
  addMonthsWithDay,
  diffDaysISO,
  formatBRL,
  formatDateBR,
  formatMonthLabel,
  generateId,
  getMonthKey,
  getNowISO,
  getTodayISO,
  onlyDigits,
  roundBRL,
  shiftMonthKey,
} from './formatters.ts';

/** Prazo máximo em dias após o vencimento sem pagamento antes do cancelamento automático. */
export const AUTO_CANCEL_DAYS_AFTER_DUE = 10;

export const STATUS_LABELS: Record<AgreementStatus, string> = {
  PAGO: 'Pago',
  PARCIALMENTE_PAGO: 'Parcialmente pago',
  NAO_PAGO: 'Não pago',
  EM_ATRASO: 'Em atraso',
  CANCELADO: 'Cancelado',
  DEVOLVIDO: 'Devolvido',
};

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  PENDENTE: 'Pendente',
  PAGA: 'Paga',
  VENCIDA: 'Vencida',
  CANCELADA: 'Cancelada',
};

/** Divide um valor em N parcelas com ajuste exato de centavos na última parcela. */
export function splitAmountExact(total: number, parts: number): number[] {
  const safeTotalCents = Math.round(roundBRL(total) * 100);
  const safeParts = Math.max(1, Math.floor(parts));
  const baseCents = Math.floor(safeTotalCents / safeParts);
  const remainder = safeTotalCents - baseCents * safeParts;
  return Array.from({ length: safeParts }, (_, idx) => {
    const cents = idx === safeParts - 1 ? baseCents + remainder : baseCents;
    return cents / 100;
  });
}

/** Gera a grade de parcelas antes de persistir (também usada na prévia do formulário). */
export function buildInstallmentsSchedule(
  input: AgreementFormInput,
  agreementId: string,
): Installment[] {
  const total = roundBRL(input.totalAmount);
  const mode = input.mode;
  const dueDay = Math.min(31, Math.max(1, Math.floor(input.recurringDueDay || 10)));
  const entryDate = input.downPaymentDueDate || input.negotiationDate || getTodayISO();

  if (mode === 'A_VISTA' || (mode === 'PARCELADO' && input.installmentCount <= 1)) {
    return [
      {
        id: generateId('inst'),
        agreementId,
        number: 1,
        label: 'Cota única',
        isDownPayment: false,
        expectedAmount: total,
        dueDate: entryDate,
        status: 'PENDENTE',
        paymentDate: null,
        receivedAmount: null,
        paymentNotes: null,
        paidAt: null,
      },
    ];
  }

  if (mode === 'PARCELADO') {
    const count = Math.max(2, Math.floor(input.installmentCount));
    const amounts = splitAmountExact(total, count);
    const firstDue = input.downPaymentDueDate || input.negotiationDate || getTodayISO();
    const firstDueDay = Number.parseInt(firstDue.slice(8, 10), 10) || dueDay;

    return amounts.map((amt, idx) => ({
      id: generateId('inst'),
      agreementId,
      number: idx + 1,
      label: `Parcela ${idx + 1}/${count}`,
      isDownPayment: false,
      expectedAmount: amt,
      dueDate: idx === 0 ? firstDue : addMonthsWithDay(firstDue, idx, dueDay || firstDueDay),
      status: 'PENDENTE',
      paymentDate: null,
      receivedAmount: null,
      paymentNotes: null,
      paidAt: null,
    }));
  }

  // ENTRADA_PARCELAS
  const downPayment = roundBRL(Math.min(Math.max(0, input.downPaymentAmount), total));
  const remaining = roundBRL(total - downPayment);
  const remCount = Math.max(1, Math.floor(input.installmentCount));
  const installments: Installment[] = [];

  if (downPayment > 0) {
    installments.push({
      id: generateId('inst'),
      agreementId,
      number: 1,
      label: 'Entrada',
      isDownPayment: true,
      expectedAmount: downPayment,
      dueDate: entryDate,
      status: 'PENDENTE',
      paymentDate: null,
      receivedAmount: null,
      paymentNotes: null,
      paidAt: null,
    });
  }

  if (remaining > 0) {
    const remAmounts = splitAmountExact(remaining, remCount);
    const baseNumber = installments.length;
    remAmounts.forEach((amt, idx) => {
      const dueDate = addMonthsWithDay(entryDate, idx + 1, dueDay);
      installments.push({
        id: generateId('inst'),
        agreementId,
        number: baseNumber + idx + 1,
        label: `Parcela ${idx + 1}/${remCount}`,
        isDownPayment: false,
        expectedAmount: amt,
        dueDate,
        status: 'PENDENTE',
        paymentDate: null,
        receivedAmount: null,
        paymentNotes: null,
        paidAt: null,
      });
    });
  }

  return installments;
}

/** Verifica se um acordo possui alguma parcela vencida há 10 dias ou mais sem pagamento. */
export function findAutoCancelTriggerInstallment(
  agreement: Agreement,
  todayISO: string = getTodayISO(),
): Installment | null {
  if (agreement.cancelled || agreement.returned) return null;
  const overdueExpired = agreement.installments
    .filter((inst) => {
      if (inst.status === 'PAGA' || inst.status === 'CANCELADA') return false;
      return diffDaysISO(todayISO, inst.dueDate) >= AUTO_CANCEL_DAYS_AFTER_DUE;
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number);
  return overdueExpired[0] || null;
}

/** Avalia o status dinâmico de uma parcela considerando a data atual, cancelamento e devolução. */
export function resolveInstallmentStatus(
  inst: Installment,
  agreementInactive: boolean,
  todayISO: string = getTodayISO(),
): InstallmentStatus {
  if (inst.status === 'PAGA') return 'PAGA';
  if (inst.status === 'CANCELADA' || agreementInactive) return 'CANCELADA';
  return inst.dueDate < todayISO ? 'VENCIDA' : 'PENDENTE';
}

/** Calcula todos os totais e o status automático de um acordo. */
export function calculateAgreementMetrics(
  agreement: Agreement,
  todayISO: string = getTodayISO(),
): CalculatedAgreementMetrics {
  const autoTrigger = findAutoCancelTriggerInstallment(agreement, todayISO);
  const isInactive = Boolean(agreement.cancelled || agreement.returned || autoTrigger);

  let expectedTotal = 0;
  let receivedTotal = 0;
  let pendingBalance = 0;
  let overdueBalance = 0;
  let cancelledLoss = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let cancelledCount = 0;

  let nextInstallment: Installment | null = null;

  const sorted = [...agreement.installments].sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number,
  );

  for (const inst of sorted) {
    const effectiveStatus = resolveInstallmentStatus(inst, isInactive, todayISO);
    expectedTotal += inst.expectedAmount;

    if (effectiveStatus === 'PAGA') {
      paidCount += 1;
      receivedTotal += inst.receivedAmount ?? inst.expectedAmount;
    } else if (effectiveStatus === 'CANCELADA') {
      cancelledCount += 1;
      cancelledLoss += inst.expectedAmount;
    } else if (effectiveStatus === 'VENCIDA') {
      overdueCount += 1;
      pendingCount += 1;
      pendingBalance += inst.expectedAmount;
      overdueBalance += inst.expectedAmount;
      if (!nextInstallment) nextInstallment = inst;
    } else {
      pendingCount += 1;
      pendingBalance += inst.expectedAmount;
      if (!nextInstallment) nextInstallment = inst;
    }
  }

  let computedStatus: AgreementStatus;
  if (agreement.returned) {
    computedStatus = 'DEVOLVIDO';
  } else if (agreement.cancelled || autoTrigger) {
    computedStatus = 'CANCELADO';
  } else if (paidCount === sorted.length && sorted.length > 0) {
    computedStatus = 'PAGO';
  } else if (overdueCount > 0) {
    computedStatus = 'EM_ATRASO';
  } else if (paidCount > 0) {
    computedStatus = 'PARCIALMENTE_PAGO';
  } else {
    computedStatus = 'NAO_PAGO';
  }

  return {
    expectedTotal: roundBRL(expectedTotal),
    receivedTotal: roundBRL(receivedTotal),
    pendingBalance: roundBRL(pendingBalance),
    overdueBalance: roundBRL(overdueBalance),
    cancelledLoss: roundBRL(cancelledLoss),
    paidCount,
    pendingCount,
    overdueCount,
    cancelledCount,
    nextDueDate: nextInstallment ? nextInstallment.dueDate : null,
    nextInstallment,
    computedStatus,
  };
}

/**
 * Sincroniza status das parcelas e aplica a regra de cancelamento automático
 * quando houver parcela vencida há 10 dias ou mais sem pagamento informado.
 */
export function normalizeAgreementStatuses(
  agreement: Agreement,
  todayISO: string = getTodayISO(),
): Agreement {
  const autoTrigger = findAutoCancelTriggerInstallment(agreement, todayISO);
  let nextCancelled = Boolean(agreement.cancelled);
  let nextCancelledAt = agreement.cancelledAt;
  let nextCancellationReason = agreement.cancellationReason;
  let nextAutoCancelled = Boolean(agreement.autoCancelled);
  let nextAuditLog = agreement.auditLog || [];

  if (autoTrigger) {
    const autoCancelDate = addDaysISO(autoTrigger.dueDate, AUTO_CANCEL_DAYS_AFTER_DUE);
    const reason = `Cancelamento automático: ${autoTrigger.label} vencida em ${formatDateBR(autoTrigger.dueDate)} sem pagamento após ${AUTO_CANCEL_DAYS_AFTER_DUE} dias.`;
    const preservedPaid = agreement.installments.filter((i) => i.status === 'PAGA').length;
    const removedCount = agreement.installments.length - preservedPaid;

    nextCancelled = true;
    nextCancelledAt = autoCancelDate;
    nextCancellationReason = reason;
    nextAutoCancelled = true;
    nextAuditLog = [
      {
        id: generateId('log'),
        timestamp: getNowISO(),
        action: 'CANCELAMENTO',
        description: `${reason} (${removedCount} parcela(s) retirada(s) da previsão; ${preservedPaid} paga(s) preservada(s)).`,
      },
      ...nextAuditLog,
    ];
  }

  const isInactive = Boolean(nextCancelled || agreement.returned);
  const installments = agreement.installments.map((inst) => ({
    ...inst,
    status: resolveInstallmentStatus(inst, isInactive, todayISO),
  }));

  const updated: Agreement = {
    ...agreement,
    cancelled: nextCancelled,
    cancelledAt: nextCancelledAt,
    cancellationReason: nextCancellationReason,
    autoCancelled: nextAutoCancelled,
    returned: Boolean(agreement.returned),
    returnedAt: agreement.returnedAt || null,
    returnReason: agreement.returnReason || null,
    auditLog: nextAuditLog,
    installments,
  };
  const metrics = calculateAgreementMetrics(updated, todayISO);
  return {
    ...updated,
    status: metrics.computedStatus,
  };
}

/**
 * Retorna a próxima parcela que pode receber baixa de pagamento.
 * Inclui parcelas de acordos cancelados (exceto contratos devolvidos).
 */
export function getNextPayableInstallment(agreement: Agreement): Installment | null {
  if (agreement.returned) return null;
  const unpaid = [...agreement.installments]
    .filter((i) => i.status !== 'PAGA')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number);
  return unpaid[0] || null;
}

export interface PaymentApplicationResult {
  error?: string;
  updated?: Agreement;
  installment?: Installment;
  wasCancelled?: boolean;
  reactivated?: boolean;
  fullyPaid?: boolean;
  restoredInstallments?: Installment[];
}

/**
 * Registra o pagamento de uma parcela (inclusive em acordos cancelados).
 * - Se o acordo estava cancelado automaticamente (10 dias após o vencimento) e nenhuma outra
 *   parcela em aberto continua vencida há 10+ dias, reativa o acordo e restaura as parcelas futuras.
 * - Se o acordo estava cancelado manualmente e todas as parcelas ficarem pagas, marca como PAGO.
 * - Se o acordo estava cancelado manualmente e ainda restarem parcelas em aberto, mantém o acordo
 *   CANCELADO com as demais parcelas fora da previsão, permitindo novas baixas se necessário.
 */
export function applyInstallmentPayment(
  agreement: Agreement,
  installmentId: string,
  paymentDate: string,
  receivedAmount: number,
  paymentNotes: string,
  todayISO: string = getTodayISO(),
  nowISO: string = getNowISO(),
): PaymentApplicationResult {
  if (agreement.returned) {
    return { error: 'Não é possível registrar pagamento em um contrato devolvido.' };
  }

  const target = agreement.installments.find((i) => i.id === installmentId);
  if (!target) {
    return { error: 'Parcela não encontrada.' };
  }
  if (target.status === 'PAGA') {
    return { error: 'Esta parcela já foi paga anteriormente.' };
  }

  const cleanDate = (paymentDate || todayISO).slice(0, 10);
  const cleanAmount = roundBRL(Number(receivedAmount));
  if (cleanAmount <= 0) {
    return { error: 'O valor efetivamente recebido deve ser maior que zero.' };
  }

  const wasCancelled = Boolean(agreement.cancelled);
  const wasAutoCancelled = Boolean(agreement.cancelled && agreement.autoCancelled);

  let nextInstallments: Installment[] = agreement.installments.map((inst) =>
    inst.id === installmentId
      ? {
          ...inst,
          status: 'PAGA' as const,
          paymentDate: cleanDate,
          receivedAmount: cleanAmount,
          paymentNotes: paymentNotes.trim() || null,
          paidAt: nowISO,
        }
      : inst,
  );

  const allPaid =
    nextInstallments.length > 0 && nextInstallments.every((i) => i.status === 'PAGA');

  let nextCancelled = wasCancelled;
  let nextCancelledAt = agreement.cancelledAt;
  let nextCancellationReason = agreement.cancellationReason;
  let nextAutoCancelled = Boolean(agreement.autoCancelled);
  let reactivated = false;
  const restoredInstallments: Installment[] = [];

  if (wasCancelled && allPaid) {
    nextCancelled = false;
    nextCancelledAt = null;
    nextCancellationReason = null;
    nextAutoCancelled = false;
    reactivated = true;
  } else if (wasAutoCancelled) {
    const stillExpired = nextInstallments.some(
      (i) => i.status !== 'PAGA' && diffDaysISO(todayISO, i.dueDate) >= AUTO_CANCEL_DAYS_AFTER_DUE,
    );
    if (!stillExpired) {
      nextCancelled = false;
      nextCancelledAt = null;
      nextCancellationReason = null;
      nextAutoCancelled = false;
      reactivated = true;
      nextInstallments = nextInstallments.map((i) => {
        if (i.status === 'PAGA') return i;
        const restoredStatus: InstallmentStatus =
          i.dueDate < todayISO ? 'VENCIDA' : 'PENDENTE';
        const restored: Installment = { ...i, status: restoredStatus };
        restoredInstallments.push(restored);
        return restored;
      });
    }
  }

  let suffix = '';
  if (wasCancelled && allPaid) {
    suffix = ' (acordo quitado e reativado como PAGO)';
  } else if (reactivated) {
    suffix = ' (acordo reativado automaticamente após pagamento)';
  } else if (wasCancelled) {
    suffix = ' (pagamento registrado em acordo cancelado)';
  }

  const logEntry = {
    id: generateId('log'),
    timestamp: nowISO,
    action: 'PAGAMENTO' as const,
    description: `${target.label} marcada como paga em ${formatDateBR(cleanDate)} no valor de ${formatBRL(cleanAmount)}${suffix}.`,
  };

  const candidate: Agreement = {
    ...agreement,
    cancelled: nextCancelled,
    cancelledAt: nextCancelledAt,
    cancellationReason: nextCancellationReason,
    autoCancelled: nextAutoCancelled,
    updatedAt: nowISO,
    installments: nextInstallments,
    auditLog: [logEntry, ...(agreement.auditLog || [])],
  };

  const updated = normalizeAgreementStatuses(candidate, todayISO);
  return {
    updated,
    installment: target,
    wasCancelled,
    reactivated,
    fullyPaid: allPaid,
    restoredInstallments,
  };
}

export function generateNextAgreementCode(
  agreements: Agreement[],
  negotiationDate: string,
): string {
  const year = negotiationDate.slice(0, 4) || String(new Date().getFullYear());
  const prefix = `AC-${year}-`;
  let maxSeq = 0;
  for (const ag of agreements) {
    if (ag.code.startsWith(prefix)) {
      const num = Number.parseInt(ag.code.slice(prefix.length), 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function createAgreementFromForm(
  input: AgreementFormInput,
  existingAgreements: Agreement[],
  todayISO: string = getTodayISO(),
): Agreement {
  const id = generateId('agr');
  const code = generateNextAgreementCode(existingAgreements, input.negotiationDate);
  const now = getNowISO();
  const installments = buildInstallmentsSchedule(input, id);
  const downPayment = input.mode === 'ENTRADA_PARCELAS' ? roundBRL(input.downPaymentAmount) : 0;

  const totalFormatted = formatBRL(roundBRL(input.totalAmount));
  const installmentsDetail = installments
    .map((inst) => `${inst.label}: ${formatBRL(inst.expectedAmount)} (venc. ${formatDateBR(inst.dueDate)})`)
    .join('; ');
  const creationDescription =
    installments.length === 1
      ? `Acordo realizado: 1 parcela — ${installmentsDetail}.`
      : `Acordo realizado: ${installments.length} parcelas (valor previsto total ${totalFormatted}) — ${installmentsDetail}.`;

  const agreement: Agreement = {
    id,
    code,
    negotiationDate: input.negotiationDate,
    clientName: input.clientName.trim(),
    clientCpf: onlyDigits(input.clientCpf),
    clientPhone: onlyDigits(input.clientPhone),
    clientEmail: input.clientEmail.trim().toLowerCase(),
    totalAmount: roundBRL(input.totalAmount),
    origin: input.origin,
    mode: input.mode,
    installmentCount: installments.length,
    remainingInstallmentCount:
      input.mode === 'ENTRADA_PARCELAS' && downPayment > 0
        ? Math.max(0, installments.length - 1)
        : installments.length,
    downPaymentAmount: downPayment,
    downPaymentDueDate: input.downPaymentDueDate || input.negotiationDate,
    recurringDueDay: Math.min(31, Math.max(1, Math.floor(input.recurringDueDay || 10))),
    notes: input.notes.trim(),
    status: 'NAO_PAGO',
    cancelled: false,
    cancelledAt: null,
    cancellationReason: null,
    autoCancelled: false,
    returned: false,
    returnedAt: null,
    returnReason: null,
    createdAt: now,
    updatedAt: now,
    auditLog: [
      {
        id: generateId('log'),
        timestamp: now,
        action: 'CRIACAO',
        description: creationDescription,
      },
    ],
    installments,
  };

  return normalizeAgreementStatuses(agreement, todayISO);
}

/** Detecta acordos idênticos (mesmo CPF + data + valor) e outros acordos do mesmo CPF. */
export function detectDuplicateAgreements(
  agreements: Agreement[],
  cpf: string,
  negotiationDate: string,
  totalAmount: number,
): { exactDuplicate: Agreement | null; sameCpfCount: number } {
  const digits = onlyDigits(cpf);
  if (digits.length < 11) {
    return { exactDuplicate: null, sameCpfCount: 0 };
  }
  const sameCpf = agreements.filter((a) => onlyDigits(a.clientCpf) === digits);
  const exactDuplicate =
    sameCpf.find(
      (a) =>
        !a.cancelled &&
        !a.returned &&
        a.negotiationDate === negotiationDate &&
        Math.abs(roundBRL(a.totalAmount) - roundBRL(totalAmount)) < 0.01,
    ) || null;
  return { exactDuplicate, sameCpfCount: sameCpf.length };
}

/** Lista todos os pagamentos efetivos de um mês YYYY-MM (pela data REAL do pagamento). */
export function getPaymentsForMonth(
  agreements: Agreement[],
  monthKey: string,
): PaymentReportRow[] {
  const rows: PaymentReportRow[] = [];
  for (const ag of agreements) {
    const originMonthKey = getMonthKey(ag.negotiationDate);
    for (const inst of ag.installments) {
      if (inst.status === 'PAGA' && inst.paymentDate && getMonthKey(inst.paymentDate) === monthKey) {
        rows.push({
          installmentId: inst.id,
          agreementId: ag.id,
          agreementCode: ag.code,
          clientName: ag.clientName,
          clientCpf: ag.clientCpf,
          origin: ag.origin,
          negotiationDate: ag.negotiationDate,
          originMonthKey,
          isFromPreviousMonth: originMonthKey < monthKey,
          installmentNumber: inst.number,
          installmentLabel: inst.label,
          installmentCount: ag.installmentCount,
          expectedAmount: inst.expectedAmount,
          receivedAmount: inst.receivedAmount ?? inst.expectedAmount,
          paymentDate: inst.paymentDate,
          dueDate: inst.dueDate,
          paymentNotes: inst.paymentNotes,
        });
      }
    }
  }
  return rows.sort(
    (a, b) =>
      b.paymentDate.localeCompare(a.paymentDate) ||
      a.agreementCode.localeCompare(b.agreementCode),
  );
}

export interface MonthlyGoalSummary {
  monthKey: string;
  /** Soma de todos os boletos/parcelas cuja data efetiva de pagamento cai neste mês. */
  realizedAmount: number;
  paidCount: number;
  fromPreviousMonthsAmount: number;
  fromPreviousMonthsCount: number;
  fromCurrentMonthAmount: number;
  fromCurrentMonthCount: number;
  targetAmount: number;
  progressPercent: number;
  remainingAmount: number;
  exceededAmount: number;
}

/**
 * Regra de meta mensal (regime de caixa):
 * Conta exclusivamente os boletos efetivamente pagos dentro do mês informado (paymentDate),
 * independentemente da data de negociação ou do vencimento original.
 * Exemplo: acordo feito em 29/11 e pago em 01/12 conta para a meta de dezembro (12).
 */
export function calculateMonthlyGoalSummary(
  agreements: Agreement[],
  monthKey: string,
  targetAmount: number = 0,
): MonthlyGoalSummary {
  const monthPayments = getPaymentsForMonth(agreements, monthKey);
  const realizedAmount = roundBRL(
    monthPayments.reduce((sum, p) => sum + p.receivedAmount, 0),
  );
  const previousPayments = monthPayments.filter((p) => p.isFromPreviousMonth);
  const currentPayments = monthPayments.filter((p) => !p.isFromPreviousMonth);

  const fromPreviousMonthsAmount = roundBRL(
    previousPayments.reduce((sum, p) => sum + p.receivedAmount, 0),
  );
  const fromCurrentMonthAmount = roundBRL(
    currentPayments.reduce((sum, p) => sum + p.receivedAmount, 0),
  );

  const safeTarget = Math.max(0, roundBRL(targetAmount || 0));
  const progressPercent =
    safeTarget > 0 ? Math.min(999, Math.round((realizedAmount / safeTarget) * 1000) / 10) : 0;
  const remainingAmount = safeTarget > 0 ? roundBRL(Math.max(0, safeTarget - realizedAmount)) : 0;
  const exceededAmount = safeTarget > 0 ? roundBRL(Math.max(0, realizedAmount - safeTarget)) : 0;

  return {
    monthKey,
    realizedAmount,
    paidCount: monthPayments.length,
    fromPreviousMonthsAmount,
    fromPreviousMonthsCount: previousPayments.length,
    fromCurrentMonthAmount,
    fromCurrentMonthCount: currentPayments.length,
    targetAmount: safeTarget,
    progressPercent,
    remainingAmount,
    exceededAmount,
  };
}

/** Lista todas as parcelas não pagas e não canceladas/devolvidas (previstas / vencidas). */
export function getOpenInstallments(
  agreements: Agreement[],
  todayISO: string = getTodayISO(),
): ForecastInstallmentRow[] {
  const rows: ForecastInstallmentRow[] = [];
  for (const ag of agreements) {
    const normalized = normalizeAgreementStatuses(ag, todayISO);
    if (normalized.cancelled || normalized.returned) continue;
    const originMonthKey = getMonthKey(normalized.negotiationDate);
    for (const inst of normalized.installments) {
      const status = resolveInstallmentStatus(inst, false, todayISO);
      if (status === 'PENDENTE' || status === 'VENCIDA') {
        rows.push({
          installmentId: inst.id,
          agreementId: normalized.id,
          agreementCode: normalized.code,
          clientName: normalized.clientName,
          clientCpf: normalized.clientCpf,
          clientPhone: normalized.clientPhone,
          clientEmail: normalized.clientEmail,
          origin: normalized.origin,
          negotiationDate: normalized.negotiationDate,
          originMonthKey,
          installmentNumber: inst.number,
          installmentLabel: inst.label,
          installmentCount: normalized.installmentCount,
          expectedAmount: inst.expectedAmount,
          dueDate: inst.dueDate,
          status,
          daysDiff: diffDaysISO(inst.dueDate, todayISO),
        });
      }
    }
  }
  return rows.sort(
    (a, b) =>
      a.dueDate.localeCompare(b.dueDate) || a.agreementCode.localeCompare(b.agreementCode),
  );
}

export interface DashboardSummary {
  monthKey: string;
  productionCount: number;
  productionValue: number;
  averageTicket: number;
  cashAgreementCount: number;
  installmentAgreementCount: number;
  receivedTotalMonth: number;
  paidInstallmentsCountMonth: number;
  receivedFromPreviousMonths: number;
  receivedFromCurrentMonthAgreements: number;
  overdueAgreementsCount: number;
  cancelledAgreementsCount: number;
  cancelledAgreementsTotalCount: number;
  returnedAgreementsTotalCount: number;
  pendingReceivableTotal: number;
  overdueReceivableTotal: number;
  lostValueCancelledMonth: number;
  lostValueCancelledTotal: number;
  colchaoTotalForecast: number;
  colchaoCurrentMonthForecast: number;
  colchaoNextMonthForecast: number;
  colchaoNext3MonthsForecast: number;
  colchaoPendingInstallmentsCount: number;
  statusDistribution: { key: AgreementStatus; name: string; count: number; value: number }[];
  originComparison: {
    origin: 'VOZ' | 'CHAT';
    count: number;
    value: number;
    received: number;
  }[];
  monthlySeries: {
    monthKey: string;
    label: string;
    production: number;
    received: number;
    receivedFromNew: number;
    receivedFromOld: number;
    forecast: number;
    agreementCount: number;
  }[];
  colchaoEvolution: {
    monthKey: string;
    label: string;
    forecast: number;
    installmentCount: number;
    cumulative: number;
  }[];
}

export function calculateDashboardSummary(
  agreements: Agreement[],
  selectedMonthKey: string,
  todayISO: string = getTodayISO(),
): DashboardSummary {
  const monthAgreements = agreements.filter(
    (a) => getMonthKey(a.negotiationDate) === selectedMonthKey,
  );
  const productionCount = monthAgreements.length;
  const productionValue = roundBRL(
    monthAgreements.reduce((sum, a) => sum + a.totalAmount, 0),
  );
  const averageTicket = productionCount > 0 ? roundBRL(productionValue / productionCount) : 0;
  const cashAgreementCount = monthAgreements.filter((a) => a.installmentCount === 1).length;
  const installmentAgreementCount = monthAgreements.filter((a) => a.installmentCount > 1).length;

  const monthPayments = getPaymentsForMonth(agreements, selectedMonthKey);
  const receivedTotalMonth = roundBRL(
    monthPayments.reduce((sum, p) => sum + p.receivedAmount, 0),
  );
  const paidInstallmentsCountMonth = monthPayments.length;
  const receivedFromPreviousMonths = roundBRL(
    monthPayments
      .filter((p) => p.isFromPreviousMonth)
      .reduce((sum, p) => sum + p.receivedAmount, 0),
  );
  const receivedFromCurrentMonthAgreements = roundBRL(
    monthPayments
      .filter((p) => !p.isFromPreviousMonth)
      .reduce((sum, p) => sum + p.receivedAmount, 0),
  );

  let overdueAgreementsCount = 0;
  let cancelledAgreementsTotalCount = 0;
  let cancelledAgreementsCount = 0;
  let returnedAgreementsTotalCount = 0;
  let pendingReceivableTotal = 0;
  let overdueReceivableTotal = 0;
  let lostValueCancelledTotal = 0;
  let lostValueCancelledMonth = 0;

  const statusMap: Record<AgreementStatus, { count: number; value: number }> = {
    PAGO: { count: 0, value: 0 },
    PARCIALMENTE_PAGO: { count: 0, value: 0 },
    NAO_PAGO: { count: 0, value: 0 },
    EM_ATRASO: { count: 0, value: 0 },
    CANCELADO: { count: 0, value: 0 },
    DEVOLVIDO: { count: 0, value: 0 },
  };

  const originMap: Record<'VOZ' | 'CHAT', { count: number; value: number; received: number }> = {
    VOZ: { count: 0, value: 0, received: 0 },
    CHAT: { count: 0, value: 0, received: 0 },
  };

  for (const ag of agreements) {
    const normalized = normalizeAgreementStatuses(ag, todayISO);
    const m = calculateAgreementMetrics(normalized, todayISO);
    statusMap[m.computedStatus].count += 1;
    statusMap[m.computedStatus].value = roundBRL(
      statusMap[m.computedStatus].value + normalized.totalAmount,
    );

    if (m.computedStatus === 'EM_ATRASO') overdueAgreementsCount += 1;
    if (m.computedStatus === 'DEVOLVIDO') {
      returnedAgreementsTotalCount += 1;
      lostValueCancelledTotal += m.cancelledLoss;
    } else if (m.computedStatus === 'CANCELADO') {
      cancelledAgreementsTotalCount += 1;
      lostValueCancelledTotal += m.cancelledLoss;
      if (normalized.cancelledAt && getMonthKey(normalized.cancelledAt) === selectedMonthKey) {
        cancelledAgreementsCount += 1;
        lostValueCancelledMonth += m.cancelledLoss;
      }
    }
    pendingReceivableTotal += m.pendingBalance;
    overdueReceivableTotal += m.overdueBalance;

    originMap[normalized.origin].count += 1;
    originMap[normalized.origin].value = roundBRL(
      originMap[normalized.origin].value + normalized.totalAmount,
    );
    originMap[normalized.origin].received = roundBRL(
      originMap[normalized.origin].received + m.receivedTotal,
    );
  }

  const openInstallments = getOpenInstallments(agreements, todayISO);
  const currentMonthKey = getMonthKey(todayISO);
  const nextMonthKey = shiftMonthKey(selectedMonthKey, 1);
  const next3Keys = new Set([
    shiftMonthKey(selectedMonthKey, 1),
    shiftMonthKey(selectedMonthKey, 2),
    shiftMonthKey(selectedMonthKey, 3),
  ]);

  let colchaoTotalForecast = 0;
  let colchaoCurrentMonthForecast = 0;
  let colchaoNextMonthForecast = 0;
  let colchaoNext3MonthsForecast = 0;

  for (const row of openInstallments) {
    const dueMk = getMonthKey(row.dueDate);
    colchaoTotalForecast += row.expectedAmount;
    if (dueMk === selectedMonthKey) {
      colchaoCurrentMonthForecast += row.expectedAmount;
    }
    if (dueMk === nextMonthKey) {
      colchaoNextMonthForecast += row.expectedAmount;
    }
    if (next3Keys.has(dueMk)) {
      colchaoNext3MonthsForecast += row.expectedAmount;
    }
  }

  const monthlySeries = Array.from({ length: 6 }, (_, i) => {
    const mk = shiftMonthKey(selectedMonthKey, i - 4);
    const prodAgs = agreements.filter((a) => getMonthKey(a.negotiationDate) === mk);
    const prodVal = roundBRL(prodAgs.reduce((s, a) => s + a.totalAmount, 0));
    const pays = getPaymentsForMonth(agreements, mk);
    const recVal = roundBRL(pays.reduce((s, p) => s + p.receivedAmount, 0));
    const recOld = roundBRL(
      pays.filter((p) => p.isFromPreviousMonth).reduce((s, p) => s + p.receivedAmount, 0),
    );
    const recNew = roundBRL(recVal - recOld);
    const forecastVal = roundBRL(
      openInstallments
        .filter((r) => getMonthKey(r.dueDate) === mk)
        .reduce((s, r) => s + r.expectedAmount, 0),
    );
    return {
      monthKey: mk,
      label: formatMonthLabel(mk, true),
      production: prodVal,
      received: recVal,
      receivedFromNew: recNew,
      receivedFromOld: recOld,
      forecast: forecastVal,
      agreementCount: prodAgs.length,
    };
  });

  const evolutionStart =
    selectedMonthKey >= currentMonthKey ? selectedMonthKey : currentMonthKey;
  let running = 0;
  const colchaoEvolution = Array.from({ length: 12 }, (_, i) => {
    const mk = shiftMonthKey(evolutionStart, i);
    const items = openInstallments.filter((r) => getMonthKey(r.dueDate) === mk);
    const forecast = roundBRL(items.reduce((s, r) => s + r.expectedAmount, 0));
    running = roundBRL(running + forecast);
    return {
      monthKey: mk,
      label: formatMonthLabel(mk, true),
      forecast,
      installmentCount: items.length,
      cumulative: running,
    };
  });

  return {
    monthKey: selectedMonthKey,
    productionCount,
    productionValue,
    averageTicket,
    cashAgreementCount,
    installmentAgreementCount,
    receivedTotalMonth,
    paidInstallmentsCountMonth,
    receivedFromPreviousMonths,
    receivedFromCurrentMonthAgreements,
    overdueAgreementsCount,
    cancelledAgreementsCount,
    cancelledAgreementsTotalCount,
    returnedAgreementsTotalCount,
    pendingReceivableTotal: roundBRL(pendingReceivableTotal),
    overdueReceivableTotal: roundBRL(overdueReceivableTotal),
    lostValueCancelledMonth: roundBRL(lostValueCancelledMonth),
    lostValueCancelledTotal: roundBRL(lostValueCancelledTotal),
    colchaoTotalForecast: roundBRL(colchaoTotalForecast),
    colchaoCurrentMonthForecast: roundBRL(colchaoCurrentMonthForecast),
    colchaoNextMonthForecast: roundBRL(colchaoNextMonthForecast),
    colchaoNext3MonthsForecast: roundBRL(colchaoNext3MonthsForecast),
    colchaoPendingInstallmentsCount: openInstallments.length,
    statusDistribution: (
      [
        'PAGO',
        'PARCIALMENTE_PAGO',
        'NAO_PAGO',
        'EM_ATRASO',
        'CANCELADO',
        'DEVOLVIDO',
      ] as AgreementStatus[]
    ).map((key) => ({
      key,
      name: STATUS_LABELS[key],
      count: statusMap[key].count,
      value: statusMap[key].value,
    })),
    originComparison: (['VOZ', 'CHAT'] as const).map((origin) => ({
      origin,
      count: originMap[origin].count,
      value: originMap[origin].value,
      received: originMap[origin].received,
    })),
    monthlySeries,
    colchaoEvolution,
  };
}

export interface ColchaoSummary {
  currentMonthKey: string;
  totalFutureInstallmentsCount: number;
  currentMonthForecast: number;
  currentMonthCount: number;
  futureMonthsForecast: number;
  futureMonthsCount: number;
  totalReceivedFromOldAgreements: number;
  pendingNotOverdueCount: number;
  pendingNotOverdueValue: number;
  overdueCount: number;
  overdueValue: number;
  cancelledCount: number;
  cancelledLostValue: number;
  horizon3Value: number;
  horizon6Value: number;
  horizon12Value: number;
  monthlyForecast: {
    monthKey: string;
    label: string;
    expectedValue: number;
    installmentCount: number;
    installments: ForecastInstallmentRow[];
    receivedInMonthFromOld: number;
    receivedInMonthFromNew: number;
  }[];
  overdueInstallments: ForecastInstallmentRow[];
}

export function calculateColchaoSummary(
  agreements: Agreement[],
  horizonMonths: 3 | 6 | 12,
  todayISO: string = getTodayISO(),
): ColchaoSummary {
  const currentMonthKey = getMonthKey(todayISO);
  const openInstallments = getOpenInstallments(agreements, todayISO);

  let currentMonthForecast = 0;
  let currentMonthCount = 0;
  let futureMonthsForecast = 0;
  let futureMonthsCount = 0;
  let pendingNotOverdueCount = 0;
  let pendingNotOverdueValue = 0;
  let overdueCount = 0;
  let overdueValue = 0;

  for (const row of openInstallments) {
    const mk = getMonthKey(row.dueDate);
    if (mk === currentMonthKey) {
      currentMonthForecast += row.expectedAmount;
      currentMonthCount += 1;
    } else if (mk > currentMonthKey) {
      futureMonthsForecast += row.expectedAmount;
      futureMonthsCount += 1;
    }
    if (row.status === 'VENCIDA') {
      overdueCount += 1;
      overdueValue += row.expectedAmount;
    } else {
      pendingNotOverdueCount += 1;
      pendingNotOverdueValue += row.expectedAmount;
    }
  }

  let totalReceivedFromOldAgreements = 0;
  for (const ag of agreements) {
    const origMk = getMonthKey(ag.negotiationDate);
    for (const inst of ag.installments) {
      if (inst.status === 'PAGA' && inst.paymentDate && getMonthKey(inst.paymentDate) > origMk) {
        totalReceivedFromOldAgreements += inst.receivedAmount ?? inst.expectedAmount;
      }
    }
  }

  let cancelledCount = 0;
  let cancelledLostValue = 0;
  for (const ag of agreements) {
    const normalized = normalizeAgreementStatuses(ag, todayISO);
    if (normalized.cancelled || normalized.returned) {
      cancelledCount += 1;
      for (const inst of normalized.installments) {
        if (inst.status === 'CANCELADA') {
          cancelledLostValue += inst.expectedAmount;
        }
      }
    }
  }

  const sumHorizon = (n: number) => {
    const allowed = new Set(Array.from({ length: n }, (_, i) => shiftMonthKey(currentMonthKey, i)));
    return roundBRL(
      openInstallments
        .filter((r) => allowed.has(getMonthKey(r.dueDate)))
        .reduce((s, r) => s + r.expectedAmount, 0),
    );
  };

  const monthlyForecast = Array.from({ length: horizonMonths }, (_, i) => {
    const mk = shiftMonthKey(currentMonthKey, i);
    const items = openInstallments.filter((r) => getMonthKey(r.dueDate) === mk);
    const pays = getPaymentsForMonth(agreements, mk);
    const receivedInMonthFromOld = roundBRL(
      pays.filter((p) => p.isFromPreviousMonth).reduce((s, p) => s + p.receivedAmount, 0),
    );
    const receivedInMonthFromNew = roundBRL(
      pays.filter((p) => !p.isFromPreviousMonth).reduce((s, p) => s + p.receivedAmount, 0),
    );
    return {
      monthKey: mk,
      label: formatMonthLabel(mk, false),
      expectedValue: roundBRL(items.reduce((s, r) => s + r.expectedAmount, 0)),
      installmentCount: items.length,
      installments: items,
      receivedInMonthFromOld,
      receivedInMonthFromNew,
    };
  });

  return {
    currentMonthKey,
    totalFutureInstallmentsCount: openInstallments.length,
    currentMonthForecast: roundBRL(currentMonthForecast),
    currentMonthCount,
    futureMonthsForecast: roundBRL(futureMonthsForecast),
    futureMonthsCount,
    totalReceivedFromOldAgreements: roundBRL(totalReceivedFromOldAgreements),
    pendingNotOverdueCount,
    pendingNotOverdueValue: roundBRL(pendingNotOverdueValue),
    overdueCount,
    overdueValue: roundBRL(overdueValue),
    cancelledCount,
    cancelledLostValue: roundBRL(cancelledLostValue),
    horizon3Value: sumHorizon(3),
    horizon6Value: sumHorizon(6),
    horizon12Value: sumHorizon(12),
    monthlyForecast,
    overdueInstallments: openInstallments.filter((r) => r.status === 'VENCIDA'),
  };
}

export interface MonthlyClosingReport {
  monthKey: string;
  closedCount: number;
  totalNegotiated: number;
  paidFullCount: number;
  partiallyPaidCount: number;
  unpaidCount: number;
  overdueCount: number;
  cancelledCount: number;
  returnedCount: number;
  receivedTotal: number;
  receivedFromOld: number;
  receivedFromNew: number;
  forecastNextMonths: number;
  overdueInstallmentsCount: number;
  overdueInstallmentsValue: number;
  payments: PaymentReportRow[];
  closedAgreements: Agreement[];
}

export function calculateMonthlyReport(
  agreements: Agreement[],
  monthKey: string,
  todayISO: string = getTodayISO(),
): MonthlyClosingReport {
  const closedAgreements = agreements.filter((a) => getMonthKey(a.negotiationDate) === monthKey);
  const totalNegotiated = roundBRL(closedAgreements.reduce((s, a) => s + a.totalAmount, 0));

  let paidFullCount = 0;
  let partiallyPaidCount = 0;
  let unpaidCount = 0;
  let overdueCount = 0;
  let cancelledCount = 0;
  let returnedCount = 0;

  for (const ag of closedAgreements) {
    const m = calculateAgreementMetrics(ag, todayISO);
    if (m.computedStatus === 'PAGO') paidFullCount += 1;
    else if (m.computedStatus === 'PARCIALMENTE_PAGO') partiallyPaidCount += 1;
    else if (m.computedStatus === 'EM_ATRASO') overdueCount += 1;
    else if (m.computedStatus === 'DEVOLVIDO') returnedCount += 1;
    else if (m.computedStatus === 'CANCELADO') cancelledCount += 1;
    else unpaidCount += 1;
  }

  const payments = getPaymentsForMonth(agreements, monthKey);
  const receivedTotal = roundBRL(payments.reduce((s, p) => s + p.receivedAmount, 0));
  const receivedFromOld = roundBRL(
    payments.filter((p) => p.isFromPreviousMonth).reduce((s, p) => s + p.receivedAmount, 0),
  );
  const receivedFromNew = roundBRL(receivedTotal - receivedFromOld);

  const openInstallments = getOpenInstallments(agreements, todayISO);
  const forecastNextMonths = roundBRL(
    openInstallments
      .filter((r) => getMonthKey(r.dueDate) > monthKey)
      .reduce((s, r) => s + r.expectedAmount, 0),
  );
  const overdueItems = openInstallments.filter((r) => r.status === 'VENCIDA');

  return {
    monthKey,
    closedCount: closedAgreements.length,
    totalNegotiated,
    paidFullCount,
    partiallyPaidCount,
    unpaidCount,
    overdueCount,
    cancelledCount,
    returnedCount,
    receivedTotal,
    receivedFromOld,
    receivedFromNew,
    forecastNextMonths,
    overdueInstallmentsCount: overdueItems.length,
    overdueInstallmentsValue: roundBRL(
      overdueItems.reduce((s, r) => s + r.expectedAmount, 0),
    ),
    payments,
    closedAgreements,
  };
}
