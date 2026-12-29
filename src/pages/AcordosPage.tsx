import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  CalendarCheck,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react';
import {
  Agreement,
  AgreementStatus,
  AttendanceOrigin,
  Installment,
} from '../types/crm';
import {
  formatBRL,
  formatCpf,
  formatDateBR,
  formatPhone,
  maskCpf,
  onlyDigits,
} from '../utils/formatters';
import {
  calculateAgreementMetrics,
  getNextPayableInstallment,
  STATUS_LABELS,
} from '../utils/financial';
import {
  exportAgreementsToCsv,
  exportAgreementsToExcel,
} from '../utils/exporters';
import { AgreementStatusLabel, OriginText } from '../components/StatusIndicator';

interface AcordosPageProps {
  agreements: Agreement[];
  onAddAgreement: () => void;
  onOpenAgreement: (agreementId: string) => void;
  onEditAgreement: (agreement: Agreement) => void;
  onPayInstallment: (agreement: Agreement, installment: Installment) => void;
  onCancelAgreement: (agreement: Agreement) => void;
  onReturnAgreement: (agreement: Agreement) => void;
}

type SortField = 'date' | 'value';
type SortDir = 'asc' | 'desc';

export function AcordosPage({
  agreements,
  onAddAgreement,
  onOpenAgreement,
  onEditAgreement,
  onPayInstallment,
  onCancelAgreement,
  onReturnAgreement,
}: AcordosPageProps) {
  const [search, setSearch] = useState('');
  const [originFilter, setOriginFilter] = useState<'ALL' | AttendanceOrigin>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AgreementStatus>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [showFullCpf, setShowFullCpf] = useState(false);

  const enriched = useMemo(() => {
    return agreements.map((ag) => ({
      agreement: ag,
      metrics: calculateAgreementMetrics(ag),
    }));
  }, [agreements]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = onlyDigits(search);

    return enriched
      .filter(({ agreement, metrics }) => {
        if (originFilter !== 'ALL' && agreement.origin !== originFilter) return false;
        if (statusFilter !== 'ALL' && metrics.computedStatus !== statusFilter) return false;
        if (dateFrom && agreement.negotiationDate < dateFrom) return false;
        if (dateTo && agreement.negotiationDate > dateTo) return false;

        if (q) {
          const nameMatch = agreement.clientName.toLowerCase().includes(q);
          const codeMatch = agreement.code.toLowerCase().includes(q);
          const emailMatch = agreement.clientEmail.toLowerCase().includes(q);
          const cpfMatch = qDigits.length >= 2 && onlyDigits(agreement.clientCpf).includes(qDigits);
          const phoneMatch =
            qDigits.length >= 2 && onlyDigits(agreement.clientPhone).includes(qDigits);
          if (!nameMatch && !codeMatch && !emailMatch && !cpfMatch && !phoneMatch) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const factor = sortDir === 'asc' ? 1 : -1;
        if (sortField === 'value') {
          return (a.agreement.totalAmount - b.agreement.totalAmount) * factor;
        }
        return a.agreement.negotiationDate.localeCompare(b.agreement.negotiationDate) * factor;
      });
  }, [enriched, search, originFilter, statusFilter, dateFrom, dateTo, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#0B1F3A]" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#0B1F3A]" />
    );
  };

  const hasFilters = Boolean(search || originFilter !== 'ALL' || statusFilter !== 'ALL' || dateFrom || dateTo);

  const totalFilteredValue = filtered.reduce((sum, item) => sum + item.agreement.totalAmount, 0);
  const filteredAgreementsOnly = filtered.map((f) => f.agreement);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {filtered.length} acordo(s) exibido(s) · Total:{' '}
            <span className="font-money font-semibold text-[#0B1F3A]">
              {formatBRL(totalFilteredValue)}
            </span>
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B1F3A] sm:text-3xl">
            Todos os Acordos
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFullCpf((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {showFullCpf ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showFullCpf ? 'Mascarar CPF' : 'Mostrar CPF'}
          </button>
          <button
            type="button"
            onClick={() => exportAgreementsToExcel(filteredAgreementsOnly, showFullCpf)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportAgreementsToCsv(filteredAgreementsOnly, showFullCpf)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5 text-slate-600" />
            CSV
          </button>
          <button
            type="button"
            onClick={onAddAgreement}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Adicionar acordo
          </button>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, CPF, telefone ou código..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10"
            />
          </div>

          <select
            aria-label="Filtrar por origem"
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'ALL' | AttendanceOrigin)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-[#0B1F3A]"
          >
            <option value="ALL">Origem: Todas</option>
            <option value="VOZ">VOZ</option>
            <option value="CHAT">CHAT</option>
          </select>

          <select
            aria-label="Filtrar por status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AgreementStatus)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-[#0B1F3A]"
          >
            <option value="ALL">Status: Todos</option>
            {(Object.keys(STATUS_LABELS) as AgreementStatus[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Data inicial"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-700 outline-none focus:border-[#0B1F3A]"
          />

          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Data final"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-700 outline-none focus:border-[#0B1F3A]"
            />
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setOriginFilter('ALL');
                  setStatusFilter('ALL');
                  setDateFrom('');
                  setDateTo('');
                }}
                title="Limpar filtros"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabela */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1 hover:text-[#0B1F3A]"
                  >
                    Data {renderSortIcon('date')}
                  </button>
                </th>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">CPF</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('value')}
                    className="inline-flex items-center gap-1 hover:text-[#0B1F3A]"
                  >
                    Valor {renderSortIcon('value')}
                  </button>
                </th>
                <th className="px-4 py-3">Vencimento</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Origem</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-12 text-center text-sm text-slate-500">
                    Nenhum acordo encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                filtered.map(({ agreement, metrics }) => (
                  <tr
                    key={agreement.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                      <div>{formatDateBR(agreement.negotiationDate)}</div>
                      <div className="text-[10px] text-slate-400">{agreement.code}</div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onOpenAgreement(agreement.id)}
                        className="text-left font-semibold text-[#0B1F3A] hover:text-[#15803D] hover:underline"
                      >
                        {agreement.clientName}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {metrics.paidCount}/{agreement.installmentCount} pagas
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {showFullCpf
                        ? formatCpf(agreement.clientCpf)
                        : maskCpf(agreement.clientCpf)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {formatPhone(agreement.clientPhone)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="font-money font-semibold text-[#0B1F3A]">
                        {formatBRL(agreement.totalAmount)}
                      </div>
                      <div className="font-money text-[10px] text-emerald-700">
                        rec: {formatBRL(metrics.receivedTotal)}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                      {metrics.nextDueDate
                        ? formatDateBR(metrics.nextDueDate)
                        : agreement.returned
                        ? 'Devolvido'
                        : agreement.cancelled
                        ? 'Cancelado'
                        : 'Quitado'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[180px] truncate">
                      {agreement.clientEmail || '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <OriginText origin={agreement.origin} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <AgreementStatusLabel status={metrics.computedStatus} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenAgreement(agreement.id)}
                          title="Visualizar detalhes e parcelas"
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditAgreement(agreement)}
                          title="Editar cadastro"
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A]"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        {(() => {
                          const payableInst = getNextPayableInstallment(agreement);
                          if (!payableInst) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => onPayInstallment(agreement, payableInst)}
                              title={`Registrar pagamento (${payableInst.label}${agreement.cancelled ? ' · acordo cancelado' : ''})`}
                              className="rounded p-1.5 text-[#15803D] hover:bg-emerald-50"
                            >
                              <CalendarCheck className="h-4 w-4" />
                            </button>
                          );
                        })()}
                        {!agreement.returned && (
                          <button
                            type="button"
                            onClick={() => onReturnAgreement(agreement)}
                            title="Registrar contrato como devolvido"
                            className="rounded p-1.5 text-indigo-700 hover:bg-indigo-50"
                          >
                            <Undo2 className="h-4 w-4" />
                          </button>
                        )}
                        {!agreement.cancelled && !agreement.returned && metrics.computedStatus !== 'PAGO' && (
                          <button
                            type="button"
                            onClick={() => onCancelAgreement(agreement)}
                            title="Cancelar acordo"
                            className="rounded p-1.5 text-red-600 hover:bg-red-50"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
