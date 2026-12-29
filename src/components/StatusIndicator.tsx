import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  MinusCircle,
  Undo2,
} from 'lucide-react';
import { AgreementStatus, AttendanceOrigin, InstallmentStatus } from '../types/crm';
import { INSTALLMENT_STATUS_LABELS, STATUS_LABELS } from '../utils/financial';

export function AgreementStatusLabel({ status }: { status: AgreementStatus }) {
  const styles: Record<AgreementStatus, { color: string; bg: string; icon: typeof CheckCircle2 }> = {
    PAGO: {
      color: 'text-emerald-700',
      bg: 'bg-emerald-50',
      icon: CheckCircle2,
    },
    PARCIALMENTE_PAGO: {
      color: 'text-amber-700',
      bg: 'bg-amber-50',
      icon: Clock,
    },
    NAO_PAGO: {
      color: 'text-slate-700',
      bg: 'bg-slate-100',
      icon: MinusCircle,
    },
    EM_ATRASO: {
      color: 'text-red-700',
      bg: 'bg-red-50',
      icon: AlertTriangle,
    },
    CANCELADO: {
      color: 'text-slate-500',
      bg: 'bg-slate-100',
      icon: Ban,
    },
    DEVOLVIDO: {
      color: 'text-indigo-700',
      bg: 'bg-indigo-50',
      icon: Undo2,
    },
  };

  const cfg = styles[status];
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${cfg.bg} ${cfg.color}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function InstallmentStatusLabel({ status }: { status: InstallmentStatus }) {
  const styles: Record<InstallmentStatus, { color: string; bg: string; icon: typeof CheckCircle2 }> = {
    PAGA: {
      color: 'text-emerald-700',
      bg: 'bg-emerald-50',
      icon: CheckCircle2,
    },
    PENDENTE: {
      color: 'text-slate-700',
      bg: 'bg-slate-100',
      icon: Clock,
    },
    VENCIDA: {
      color: 'text-red-700',
      bg: 'bg-red-50',
      icon: AlertTriangle,
    },
    CANCELADA: {
      color: 'text-slate-500',
      bg: 'bg-slate-100',
      icon: Ban,
    },
  };

  const cfg = styles[status];
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${cfg.bg} ${cfg.color}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {INSTALLMENT_STATUS_LABELS[status]}
    </span>
  );
}

export function OriginText({ origin }: { origin: AttendanceOrigin }) {
  return (
    <span
      className={`text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 ${
        origin === 'VOZ' ? 'text-[#0B1F3A]' : 'text-[#15803D]'
      }`}
    >
      {origin}
    </span>
  );
}
