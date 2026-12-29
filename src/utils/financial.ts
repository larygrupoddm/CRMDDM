import {
  Agreement,
  AgreementFormInput,
  AgreementStatus,
  CalculatedAgreementMetrics,
  ForecastInstallmentRow,
  Installment,
  InstallmentStatus,
  PaymentReportRow,
} from '../types/crm';
import {
  addMonthsWithDay,
  diffDaysISO,
  formatMonthLabel,
  generateId,
  getMonthKey,
  getNowISO,
  getTodayISO,
  onlyDigits,
  roundBRL,
  shiftMonthKey,
} from './formatters';

export const STATUS_LABELS: Record<AgreementStatus, string> = {
  PAGO: 'Pago',
  PARCIALMENTE_PAGO: 'Parcialmente pago',
  NAO_PAGO: 'Não pago',
  EM_ATRASO: 'Em atraso',
  CANCELADO: 'Cancelado',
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

/** Avalia o status dinâmico de uma parcela considerando a data atual. */
export function resolveInstallmentStatus(
  inst: Installment,
  agreementCancelled: boolean,
  todayISO: string = getTodayISO(),
): InstallmentStatus {
  if (inst.status === 'PAGA') return 'PAGA';
  if (inst.status === 'CANCELADA' || agreementCancelled) return 'CANCELADA';
  return inst.dueDate < todayISO ? 'VENCIDA' : 'PENDENTE';
}

/** Calcula todos os totais e o status automático de um acordo. */
export function calculateAgreementMetrics(
  agreement: Agreement,
  todayISO: string = getTodayISO(),
): CalculatedAgreementMetrics {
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

  const sorted = [...agreement.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number);

  for (const inst of sorted) {
    const effectiveStatus = resolveInstallmentStatus(inst, agreement.cancelled, todayISO);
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
  if (agreement.cancelled) {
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

/** Sincroniza os campos status das parcelas e do acordo após qualquer mutação. */
export function normalizeAgreementStatuses(
  agreement: Agreement,
  todayISO: string = getTodayISO(),
): Agreement {
  const installments = agreement.installments.map((inst) => ({
    ...inst,
    status: resolveInstallmentStatus(inst, agreement.cancelled, todayISO),
  }));
  const updated: Agreement = {
    ...agreement,
    installments,
  };
  const metrics = calculateAgreementMetrics(updated, todayISO);
  return {
    ...updated,
    status: metrics.computedStatus,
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
    createdAt: now,
    updatedAt: now,
    auditLog: [
      {
        id: generateId('log'),
        timestamp: now,
        action: 'CRIACAO',
        description: `Acordo ${code} cadastrado (${installments.length} ${installments.length === 1 ? 'parcela' : 'parcelas'}, origem ${input.origin}).`,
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
    (a, b) => b.paymentDate.localeCompare(a.paymentDate) || a.agreementCode.localeCompare(b.agreementCode),
  );
}

/** Lista todas as parcelas não pagas e não canceladas (previstas / vencidas). */
export function getOpenInstallments(
  agreements: Agreement[],
  todayISO: string = getTodayISO(),
): ForecastInstallmentRow[] {
  const rows: ForecastInstallmentRow[] = [];
  for (const ag of agreements) {
    if (ag.cancelled) continue;
    const originMonthKey = getMonthKey(ag.negotiationDate);
    for (const inst of ag.installments) {
      const status = resolveInstallmentStatus(inst, ag.cancelled, todayISO);
      if (status === 'PENDENTE' || status === 'VENCIDA') {
        rows.push({
          installmentId: inst.id,
          agreementId: ag.id,
          agreementCode: ag.code,
          clientName: ag.clientName,
          clientCpf: ag.clientCpf,
          clientPhone: ag.clientPhone,
          clientEmail: ag.clientEmail,
          origin: ag.origin,
          negotiationDate: ag.negotiationDate,
          originMonthKey,
          installmentNumber: inst.number,
          installmentLabel: inst.label,
          installmentCount: ag.installmentCount,
          expectedAmount: inst.expectedAmount,
          dueDate: inst.dueDate,
          status,
          daysDiff: diffDaysISO(inst.dueDate, todayISO),
        });
      }
    }
  }
  return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.agreementCode.localeCompare(b.agreementCode));
}

export interface DashboardSummary {
  monthKey: string;
  // Produção (acordos negociados no mês selecionado)
  productionCount: number;
  productionValue: number;
  averageTicket: number;
  cashAgreementCount: number;
  installmentAgreementCount: number;
  // Recebimentos (pela data EFETIVA do pagamento no mês selecionado)
  receivedTotalMonth: number;
  paidInstallmentsCountMonth: number;
  receivedFromPreviousMonths: number;
  receivedFromCurrentMonthAgreements: number;
  // Inadimplência e Cancelamentos
  overdueAgreementsCount: number;
  cancelledAgreementsCount: number; // no mês selecionado
  cancelledAgreementsTotalCount: number; // geral
  pendingReceivableTotal: number; // geral (pendente + vencido não cancelado)
  overdueReceivableTotal: number; // geral vencido
  lostValueCancelledMonth: number; // acordos cancelados no mês
  lostValueCancelledTotal: number; // geral
  // Colchão (separado dos recebimentos!)
  colchaoTotalForecast: number; // todas parcelas abertas (futuras + mês atual)
  colchaoCurrentMonthForecast: number; // previstas com vencimento no mês selecionado (não pagas)
  colchaoNextMonthForecast: number;
  colchaoNext3MonthsForecast: number;
  colchaoPendingInstallmentsCount: number;
  // Status distribution (dos acordos negociados no mês selecionado OU geral)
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

  // Carteira geral (inadimplência / cancelamentos / colchão)
  let overdueAgreementsCount = 0;
  let cancelledAgreementsTotalCount = 0;
  let cancelledAgreementsCount = 0;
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
  };

  const originMap: Record<'VOZ' | 'CHAT', { count: number; value: number; received: number }> = {
    VOZ: { count: 0, value: 0, received: 0 },
    CHAT: { count: 0, value: 0, received: 0 },
  };

  for (const ag of agreements) {
    const m = calculateAgreementMetrics(ag, todayISO);
    statusMap[m.computedStatus].count += 1;
    statusMap[m.computedStatus].value = roundBRL(
      statusMap[m.computedStatus].value + ag.totalAmount,
    );

    if (m.computedStatus === 'EM_ATRASO') overdueAgreementsCount += 1;
    if (m.computedStatus === 'CANCELADO') {
      cancelledAgreementsTotalCount += 1;
      lostValueCancelledTotal += m.cancelledLoss;
      if (ag.cancelledAt && getMonthKey(ag.cancelledAt) === selectedMonthKey) {
        cancelledAgreementsCount += 1;
        lostValueCancelledMonth += m.cancelledLoss;
      }
    }
    pendingReceivableTotal += m.pendingBalance;
    overdueReceivableTotal += m.overdueBalance;

    originMap[ag.origin].count += 1;
    originMap[ag.origin].value = roundBRL(originMap[ag.origin].value + ag.totalAmount);
    originMap[ag.origin].received = roundBRL(originMap[ag.origin].received + m.receivedTotal);
  }

  // Colchão (parcelas abertas - nunca somadas ao recebido)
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
    // Colchão futuro + mês atual (parcelas pendentes ou vencidas ainda não recebidas)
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

  // Série histórica de 6 meses (4 anteriores + selecionado + próximo)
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

  // Evolução do Colchão: próximos 12 meses a partir do mês atual (ou selecionado se posterior)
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
      ['PAGO', 'PARCIALMENTE_PAGO', 'NAO_PAGO', 'EM_ATRASO', 'CANCELADO'] as AgreementStatus[]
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

  // Total efetivamente recebido de acordos antigos (qualquer pagamento cujo mês efetivo > mês de origem)
  let totalReceivedFromOldAgreements = 0;
  for (const ag of agreements) {
    const origMk = getMonthKey(ag.negotiationDate);
    for (const inst of ag.installments) {
      if (inst.status === 'PAGA' && inst.paymentDate && getMonthKey(inst.paymentDate) > origMk) {
        totalReceivedFromOldAgreements += inst.receivedAmount ?? inst.expectedAmount;
      }
    }
  }

  // Acordos cancelados & valor retirado da previsão
  let cancelledCount = 0;
  let cancelledLostValue = 0;
  for (const ag of agreements) {
    if (ag.cancelled) {
      cancelledCount += 1;
      for (const inst of ag.installments) {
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

  for (const ag of closedAgreements) {
    const m = calculateAgreementMetrics(ag, todayISO);
    if (m.computedStatus === 'PAGO') paidFullCount += 1;
    else if (m.computedStatus === 'PARCIALMENTE_PAGO') partiallyPaidCount += 1;
    else if (m.computedStatus === 'EM_ATRASO') overdueCount += 1;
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
