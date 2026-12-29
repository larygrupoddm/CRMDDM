export type AttendanceOrigin = 'VOZ' | 'CHAT';

export type AgreementMode = 'A_VISTA' | 'PARCELADO' | 'ENTRADA_PARCELAS';

export type AgreementStatus =
  | 'PAGO'
  | 'PARCIALMENTE_PAGO'
  | 'NAO_PAGO'
  | 'EM_ATRASO'
  | 'CANCELADO'
  | 'DEVOLVIDO';

export type InstallmentStatus = 'PENDENTE' | 'PAGA' | 'VENCIDA' | 'CANCELADA';

export type AuditAction =
  | 'CRIACAO'
  | 'EDICAO'
  | 'PAGAMENTO'
  | 'CANCELAMENTO'
  | 'DEVOLUCAO'
  | 'BACKUP_RESTAURADO';

export type ActivePage =
  | 'dashboard'
  | 'colchao'
  | 'acordos'
  | 'pendencias'
  | 'relatorios'
  | 'backup';

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: AuditAction;
  description: string;
}

export interface Installment {
  id: string;
  agreementId: string;
  number: number;
  label: string;
  isDownPayment: boolean;
  expectedAmount: number;
  dueDate: string; // YYYY-MM-DD
  status: InstallmentStatus;
  paymentDate: string | null; // YYYY-MM-DD (data efetiva do recebimento)
  receivedAmount: number | null;
  paymentNotes: string | null;
  paidAt: string | null; // ISO timestamp
}

export interface Agreement {
  id: string;
  code: string; // AC-YYYY-NNNN
  negotiationDate: string; // YYYY-MM-DD (nunca alterada ao pagar parcelas)
  clientName: string;
  clientCpf: string; // apenas dígitos
  clientPhone: string;
  clientEmail: string;
  totalAmount: number;
  origin: AttendanceOrigin;
  mode: AgreementMode;
  installmentCount: number; // total de parcelas (inclui entrada se houver)
  remainingInstallmentCount: number; // parcelas além da entrada
  downPaymentAmount: number;
  downPaymentDueDate: string; // YYYY-MM-DD
  recurringDueDay: number; // 1..31
  notes: string;
  status: AgreementStatus;
  cancelled: boolean;
  cancelledAt: string | null; // YYYY-MM-DD
  cancellationReason: string | null;
  autoCancelled?: boolean;
  returned?: boolean;
  returnedAt?: string | null; // YYYY-MM-DD
  returnReason?: string | null;
  createdAt: string;
  updatedAt: string;
  auditLog: AuditEntry[];
  installments: Installment[];
}

export interface AgreementFormInput {
  negotiationDate: string;
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  clientEmail: string;
  totalAmount: number;
  origin: AttendanceOrigin;
  mode: AgreementMode;
  installmentCount: number; // para PARCELADO: total; para ENTRADA_PARCELAS: parcelas restantes após entrada
  downPaymentAmount: number;
  downPaymentDueDate: string;
  firstRecurringDueDate?: string;
  recurringDueDay: number;
  notes: string;
}

export interface AgreementEditInput {
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  clientEmail: string;
  origin: AttendanceOrigin;
  notes: string;
}

export interface CRMBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  appName: string;
  agreements: Agreement[];
}

export interface CalculatedAgreementMetrics {
  expectedTotal: number;
  receivedTotal: number;
  pendingBalance: number;
  overdueBalance: number;
  cancelledLoss: number;
  paidCount: number;
  pendingCount: number;
  overdueCount: number;
  cancelledCount: number;
  nextDueDate: string | null;
  nextInstallment: Installment | null;
  computedStatus: AgreementStatus;
}

export interface PaymentReportRow {
  installmentId: string;
  agreementId: string;
  agreementCode: string;
  clientName: string;
  clientCpf: string;
  origin: AttendanceOrigin;
  negotiationDate: string;
  originMonthKey: string;
  isFromPreviousMonth: boolean;
  installmentNumber: number;
  installmentLabel: string;
  installmentCount: number;
  expectedAmount: number;
  receivedAmount: number;
  paymentDate: string;
  dueDate: string;
  paymentNotes: string | null;
}

export interface ForecastInstallmentRow {
  installmentId: string;
  agreementId: string;
  agreementCode: string;
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  clientEmail: string;
  origin: AttendanceOrigin;
  negotiationDate: string;
  originMonthKey: string;
  installmentNumber: number;
  installmentLabel: string;
  installmentCount: number;
  expectedAmount: number;
  dueDate: string;
  status: InstallmentStatus;
  daysDiff: number; // < 0 vencida, 0 hoje, > 0 futura
}
