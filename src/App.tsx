import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Database,
  FileText,
  Layers,
  LayoutDashboard,
  Menu,
  Plus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { ActivePage, Agreement, Installment } from './types/crm';
import { useCRMStore } from './hooks/useCRMStore';
import { getOpenInstallments } from './utils/financial';
import { formatDateBR, getMonthKey, getTodayISO } from './utils/formatters';
import { DashboardPage } from './pages/DashboardPage';
import { ColchaoPage } from './pages/ColchaoPage';
import { AcordosPage } from './pages/AcordosPage';
import { PendenciasPage } from './pages/PendenciasPage';
import { RelatoriosPage } from './pages/RelatoriosPage';
import { BackupPage } from './pages/BackupPage';
import { AgreementFormModal } from './components/AgreementFormModal';
import { PaymentModal } from './components/PaymentModal';
import { CancelAgreementModal } from './components/CancelAgreementModal';
import { ReturnAgreementModal } from './components/ReturnAgreementModal';
import { AgreementDetailDrawer } from './components/AgreementDetailDrawer';

export default function App() {
  const store = useCRMStore();
  const today = getTodayISO();
  const [activePage, setActivePage] = useState<ActivePage>('dashboard');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(() => getMonthKey(today));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modais e drawer
  const [formOpen, setFormOpen] = useState(false);
  const [editingAgreement, setEditingAgreement] = useState<Agreement | null>(null);
  const [detailAgreementId, setDetailAgreementId] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{
    agreement: Agreement;
    installment: Installment;
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Agreement | null>(null);
  const [returnTarget, setReturnTarget] = useState<Agreement | null>(null);

  // Mantém o drawer sempre sincronizado com o estado mais recente após pagar/editar/cancelar
  const detailAgreement = useMemo(
    () => store.agreements.find((a) => a.id === detailAgreementId) || null,
    [store.agreements, detailAgreementId],
  );

  // Quantidade real de pendências urgentes (vencidas + vencem hoje)
  const urgentPendenciasCount = useMemo(() => {
    const open = getOpenInstallments(store.agreements, today);
    return open.filter((r) => r.daysDiff <= 0).length;
  }, [store.agreements, today]);

  const navItems: {
    id: ActivePage;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'colchao', label: 'Colchão de Acordos', icon: Layers },
    { id: 'acordos', label: 'Todos os Acordos', icon: Users },
    {
      id: 'pendencias',
      label: 'Pendências',
      icon: AlertCircle,
      count: urgentPendenciasCount,
    },
    { id: 'relatorios', label: 'Relatórios', icon: BarChart3 },
    { id: 'backup', label: 'Segurança e Backup', icon: ShieldCheck },
  ];

  const handleNavigate = (page: ActivePage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenCreate = () => {
    setEditingAgreement(null);
    setFormOpen(true);
    setMobileMenuOpen(false);
  };

  const handleOpenEdit = (ag: Agreement) => {
    setEditingAgreement(ag);
    setFormOpen(true);
  };

  const handleOpenPayment = (agreement: Agreement, installment: Installment) => {
    setPaymentTarget({ agreement, installment });
  };

  const pageTitles: Record<ActivePage, string> = {
    dashboard: 'Dashboard',
    colchao: 'Colchão de Acordos',
    acordos: 'Todos os Acordos',
    pendencias: 'Pendências',
    relatorios: 'Relatórios',
    backup: 'Segurança e Backup',
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0F172A]">
      {/* Backdrop Mobile Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#061224]/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Menu Lateral Fixo (Azul-Marinho) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#0B1F3A] text-white transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Identidade da Marca */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#15803D] text-white">
              <FileText className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
              MEU CRM DE ACORDOS
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Botão de destaque */}
        <div className="px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={handleOpenCreate}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#15803D] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#166534] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Adicionar acordo
          </button>
        </div>

        {/* Navegação */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Menu principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#1D3B63] text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shrink-0">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Rodapé discreto da barra lateral */}
        <div className="border-t border-white/10 px-5 py-4 text-xs text-slate-400">
          <p className="font-medium text-slate-200">Cobrança Educacional</p>
          <p className="mt-0.5 font-mono text-[11px]">{formatDateBR(today)}</p>
        </div>
      </aside>

      {/* Área Principal */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Barra Superior Compacta (apenas mobile/tablet ou contexto) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="flex h-9 w-9 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="hidden sm:inline whitespace-nowrap">MEU CRM DE ACORDOS</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#0B1F3A] truncate">
                {pageTitles[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void store.syncToSupabase()}
              disabled={store.syncing}
              title={
                store.isSupabaseActive
                  ? 'Sincronizar todos os acordos com o Supabase'
                  : 'Enviar informações salvas para o banco de dados Supabase'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 ${
                store.isSupabaseActive
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-[#0B1F3A]/20 bg-[#F2F6FB] text-[#0B1F3A] hover:bg-[#E6EDF6]'
              }`}
            >
              <Database className={`h-3.5 w-3.5 ${store.syncing ? 'animate-pulse' : ''}`} />
              <span className="hidden sm:inline">
                {store.syncing ? 'Enviando...' : 'Enviar p/ banco'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#166534] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Adicionar acordo</span>
              <span className="sm:hidden">Acordo</span>
            </button>
          </div>
        </header>

        {/* Conteúdo da Página */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1320px]">
            {activePage === 'dashboard' && (
              <DashboardPage
                agreements={store.agreements}
                selectedMonthKey={selectedMonthKey}
                onChangeMonth={setSelectedMonthKey}
                onAddAgreement={handleOpenCreate}
                onNavigate={handleNavigate}
              />
            )}

            {activePage === 'colchao' && (
              <ColchaoPage
                agreements={store.agreements}
                onOpenAgreement={(id) => setDetailAgreementId(id)}
                onPayInstallment={handleOpenPayment}
              />
            )}

            {activePage === 'acordos' && (
              <AcordosPage
                agreements={store.agreements}
                onAddAgreement={handleOpenCreate}
                onOpenAgreement={(id) => setDetailAgreementId(id)}
                onEditAgreement={handleOpenEdit}
                onPayInstallment={handleOpenPayment}
                onCancelAgreement={(ag) => setCancelTarget(ag)}
                onReturnAgreement={(ag) => setReturnTarget(ag)}
              />
            )}

            {activePage === 'pendencias' && (
              <PendenciasPage
                agreements={store.agreements}
                onOpenAgreement={(id) => setDetailAgreementId(id)}
                onPayInstallment={handleOpenPayment}
              />
            )}

            {activePage === 'relatorios' && (
              <RelatoriosPage
                agreements={store.agreements}
                selectedMonthKey={selectedMonthKey}
                onChangeMonth={setSelectedMonthKey}
                onOpenAgreement={(id) => setDetailAgreementId(id)}
              />
            )}

            {activePage === 'backup' && (
              <BackupPage
                agreements={store.agreements}
                backendStatus={store.backendStatus}
                isSupabaseActive={store.isSupabaseActive}
                syncing={store.syncing}
                onRefreshBackend={store.refreshBackendStatus}
                onSyncToSupabase={store.syncToSupabase}
                onRestoreBackup={store.restoreFromBackup}
                onClearAll={store.clearAllData}
              />
            )}
          </div>
        </main>
      </div>

      {/* Modais e Painel de Detalhes */}
      <AgreementFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingAgreement(null);
        }}
        existingAgreements={store.agreements}
        editingAgreement={editingAgreement}
        onCreate={(input) => {
          void store.addAgreement(input).then((created) => {
            if (created) {
              setDetailAgreementId(created.id);
            }
          });
        }}
        onEdit={store.editAgreement}
      />

      <AgreementDetailDrawer
        agreement={detailAgreement}
        allAgreements={store.agreements}
        onClose={() => setDetailAgreementId(null)}
        onSelectAgreement={(id) => setDetailAgreementId(id)}
        onPayInstallment={handleOpenPayment}
        onEditAgreement={handleOpenEdit}
        onCancelAgreement={(ag) => setCancelTarget(ag)}
        onReturnAgreement={(ag) => setReturnTarget(ag)}
      />

      <PaymentModal
        open={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        agreement={paymentTarget?.agreement || null}
        installment={paymentTarget?.installment || null}
        onConfirm={store.markInstallmentPaid}
      />

      <CancelAgreementModal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        agreement={cancelTarget}
        onConfirm={store.cancelAgreement}
      />

      <ReturnAgreementModal
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        agreement={returnTarget}
        onConfirm={store.returnAgreement}
      />

      {/* Toasts de Feedback */}
      {store.toasts.length > 0 && (
        <div
          className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2 no-print"
          aria-live="polite"
        >
          {store.toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 rounded-md border px-4 py-3 text-xs font-medium shadow-lg ${
                t.type === 'success'
                  ? 'border-emerald-200 bg-white text-emerald-900'
                  : t.type === 'error'
                  ? 'border-red-200 bg-white text-red-900'
                  : 'border-slate-200 bg-white text-[#0B1F3A]'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
              ) : t.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B1F3A]" />
              )}
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => store.dismissToast(t.id)}
                aria-label="Fechar aviso"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
