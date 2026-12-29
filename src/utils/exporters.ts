import * as XLSX from 'xlsx';
import { Agreement, CRMBackupPayload, PaymentReportRow } from '../types/crm';
import {
  extractCsvSafe,
  formatCpf,
  formatDateBR,
  formatMonthLabel,
  formatPhone,
  getTodayISO,
  maskCpf,
  roundBRL,
} from './formatters';
import { calculateAgreementMetrics, STATUS_LABELS } from './financial';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildAgreementExportRows(agreements: Agreement[], unmaskCpf = false) {
  const today = getTodayISO();
  return agreements.map((ag) => {
    const m = calculateAgreementMetrics(ag, today);
    return {
      Codigo: ag.code,
      'Data Negociacao': formatDateBR(ag.negotiationDate),
      Cliente: ag.clientName,
      CPF: unmaskCpf ? formatCpf(ag.clientCpf) : maskCpf(ag.clientCpf),
      Telefone: formatPhone(ag.clientPhone),
      Email: ag.clientEmail,
      Origem: ag.origin,
      'Parcelas Total': ag.installmentCount,
      'Parcelas Pagas': m.paidCount,
      'Valor Negociado': roundBRL(ag.totalAmount),
      'Total Recebido': m.receivedTotal,
      'Saldo Pendente': m.pendingBalance,
      'Proximo Vencimento': m.nextDueDate ? formatDateBR(m.nextDueDate) : 'Quitado/Cancelado',
      Status: STATUS_LABELS[m.computedStatus],
      'Data Cancelamento': ag.cancelledAt ? formatDateBR(ag.cancelledAt) : '',
      'Cancelamento Automatico': ag.autoCancelled ? 'Sim (10 dias após vencimento)' : 'Não',
      'Motivo Cancelamento': ag.cancellationReason || '',
      'Data Devolucao': ag.returnedAt ? formatDateBR(ag.returnedAt) : '',
      'Motivo Devolucao': ag.returnReason || '',
      Observacoes: ag.notes || '',
    };
  });
}

export function exportAgreementsToExcel(agreements: Agreement[], unmaskCpf = false) {
  const rows = buildAgreementExportRows(agreements, unmaskCpf);
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Acordos');

  const instRows = agreements.flatMap((ag) =>
    ag.installments.map((inst) => ({
      Codigo: ag.code,
      Cliente: ag.clientName,
      CPF: unmaskCpf ? formatCpf(ag.clientCpf) : maskCpf(ag.clientCpf),
      'Data Negociacao': formatDateBR(ag.negotiationDate),
      Parcela: inst.label,
      'Vencimento': formatDateBR(inst.dueDate),
      'Valor Previsto': roundBRL(inst.expectedAmount),
      Status: inst.status,
      'Data Pagamento': inst.paymentDate ? formatDateBR(inst.paymentDate) : '',
      'Valor Recebido': inst.receivedAmount !== null ? roundBRL(inst.receivedAmount) : '',
    })),
  );
  const wsInst = XLSX.utils.json_to_sheet(instRows);
  XLSX.utils.book_append_sheet(wb, wsInst, 'Parcelas');

  XLSX.writeFile(wb, `meu-crm-acordos-${getTodayISO()}.xlsx`);
}

export function exportAgreementsToCsv(agreements: Agreement[], unmaskCpf = false) {
  const rows = buildAgreementExportRows(agreements, unmaskCpf);
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.map((h) => extractCsvSafe(h)).join(';'),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = (row as Record<string, string | number>)[h];
          if (typeof val === 'number') {
            return extractCsvSafe(val.toFixed(2).replace('.', ','));
          }
          return extractCsvSafe(val);
        })
        .join(';'),
    ),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, `meu-crm-acordos-${getTodayISO()}.csv`);
}

export function exportMonthlyPaymentsToExcel(
  monthKey: string,
  payments: PaymentReportRow[],
  unmaskCpf = false,
) {
  const rows = payments.map((p) => ({
    'Acordo': p.agreementCode,
    'Cliente': p.clientName,
    'CPF': unmaskCpf ? formatCpf(p.clientCpf) : maskCpf(p.clientCpf),
    'Origem Atendimento': p.origin,
    'Mes de Origem do Acordo': formatMonthLabel(p.originMonthKey, false),
    'Tipo Recebimento': p.isFromPreviousMonth ? 'Acordo anterior' : 'Acordo do mês',
    'Parcela': p.installmentLabel,
    'Vencimento Previsto': formatDateBR(p.dueDate),
    'Data Efetiva Pagamento': formatDateBR(p.paymentDate),
    'Valor Recebido': roundBRL(p.receivedAmount),
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pagamentos');
  XLSX.writeFile(wb, `relatorio-recebimentos-${monthKey}.xlsx`);
}

export function exportMonthlyPaymentsToCsv(
  monthKey: string,
  payments: PaymentReportRow[],
  unmaskCpf = false,
) {
  if (payments.length === 0) return;
  const headers = [
    'Acordo',
    'Cliente',
    'CPF',
    'Origem',
    'Mes de Origem',
    'Tipo',
    'Parcela',
    'Vencimento',
    'Data Pagamento',
    'Valor Recebido',
  ];
  const lines = [
    headers.join(';'),
    ...payments.map((p) =>
      [
        p.agreementCode,
        p.clientName,
        unmaskCpf ? formatCpf(p.clientCpf) : maskCpf(p.clientCpf),
        p.origin,
        formatMonthLabel(p.originMonthKey, false),
        p.isFromPreviousMonth ? 'Acordo anterior' : 'Acordo do mês',
        p.installmentLabel,
        formatDateBR(p.dueDate),
        formatDateBR(p.paymentDate),
        p.receivedAmount.toFixed(2).replace('.', ','),
      ]
        .map((v) => extractCsvSafe(v))
        .join(';'),
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, `relatorio-recebimentos-${monthKey}.csv`);
}

export function exportJsonBackup(agreements: Agreement[]) {
  const payload: CRMBackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    appName: 'MEU CRM DE ACORDOS',
    agreements,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  triggerDownload(blob, `backup-meu-crm-acordos-${getTodayISO()}.json`);
}

export function parseAndValidateBackup(jsonText: string): Agreement[] {
  const parsed = JSON.parse(jsonText) as Partial<CRMBackupPayload>;
  if (!parsed || !Array.isArray(parsed.agreements)) {
    throw new Error('Arquivo de backup inválido: lista de acordos não encontrada.');
  }
  const seenIds = new Set<string>();
  const validated: Agreement[] = [];

  for (const raw of parsed.agreements) {
    if (
      !raw ||
      typeof raw.id !== 'string' ||
      typeof raw.code !== 'string' ||
      typeof raw.clientName !== 'string' ||
      !Array.isArray(raw.installments) ||
      typeof raw.totalAmount !== 'number'
    ) {
      throw new Error('Estrutura de acordo inválida dentro do arquivo de backup.');
    }
    if (seenIds.has(raw.id)) continue;
    seenIds.add(raw.id);
    validated.push(raw);
  }
  return validated;
}
