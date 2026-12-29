import { ChangeEvent, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { Agreement } from '../types/crm';
import { BackendStatus } from '../hooks/useCRMStore';
import { SUPABASE_SCHEMA_SQL } from '../data/supabaseSchemaSql';
import {
  exportAgreementsToExcel,
  exportJsonBackup,
  parseAndValidateBackup,
} from '../utils/exporters';

interface BackupPageProps {
  agreements: Agreement[];
  backendStatus: BackendStatus;
  isSupabaseActive: boolean;
  syncing: boolean;
  onRefreshBackend: (showFeedback?: boolean) => Promise<void>;
  onSyncToSupabase: () => Promise<void>;
  onRestoreBackup: (agreements: Agreement[]) => void | Promise<void>;
  onClearAll: () => void | Promise<void>;
}

export function BackupPage({
  agreements,
  backendStatus,
  isSupabaseActive,
  syncing,
  onRefreshBackend,
  onSyncToSupabase,
  onRestoreBackup,
  onClearAll,
}: BackupPageProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSql, setShowSql] = useState(false);

  const totalInstallments = agreements.reduce(
    (s, a) => s + a.installments.length,
    0,
  );

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseAndValidateBackup(text);
      await onRestoreBackup(restored);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Não foi possível ler o arquivo de backup.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(SUPABASE_SCHEMA_SQL).catch(() => {});
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-slate-500">
          Integração com Supabase PostgreSQL, proteção de dados pessoais e backup
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B1F3A] sm:text-3xl">
          Segurança e Backup
        </h1>
      </div>

      {/* Integração com Supabase */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#0B1F3A]">
                Banco de dados Supabase (PostgreSQL)
              </h2>
              <p className="text-xs leading-relaxed text-slate-600">
                {isSupabaseActive ? (
                  <>
                    Todos os acordos, parcelas, pagamentos e histórico de auditoria estão sendo
                    gravados diretamente nas tabelas do seu projeto <strong>Supabase</strong>.
                  </>
                ) : backendStatus.configured && !backendStatus.tablesReady ? (
                  <span className="text-amber-800">
                    {backendStatus.error ||
                      'As credenciais foram detectadas, mas falta executar o script SQL abaixo no Supabase.'}
                  </span>
                ) : (
                  <>
                    A integração backend com o Supabase está pronta. Enquanto as credenciais não
                    forem adicionadas ao painel de Secrets, o sistema salva os dados localmente
                    neste navegador para que você não perca nenhum trabalho.
                  </>
                )}
              </p>
              <p className="pt-1 text-xs text-slate-500">
                Base ativa:{' '}
                <strong className="text-[#0B1F3A]">
                  {isSupabaseActive ? 'Supabase PostgreSQL' : 'Armazenamento local'}
                </strong>{' '}
                ·{' '}
                <strong className="font-mono text-[#0B1F3A]">{agreements.length}</strong> acordo(s) ·{' '}
                <strong className="font-mono text-[#0B1F3A]">{totalInstallments}</strong> parcela(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onRefreshBackend(true)}
              disabled={backendStatus.checking || syncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${backendStatus.checking ? 'animate-spin' : ''}`}
              />
              Verificar conexão
            </button>
            <button
              type="button"
              onClick={() => void onSyncToSupabase()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#132C50] disabled:opacity-60 whitespace-nowrap"
            >
              <Upload className={`h-3.5 w-3.5 ${syncing ? 'animate-pulse' : ''}`} />
              {syncing ? 'Enviando...' : 'Enviar para o Supabase'}
            </button>
          </div>
        </div>

        {/* Passo a passo para conectar o projeto Supabase */}
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs text-slate-700">
          <p className="font-semibold text-[#0B1F3A]">
            Como ativar no seu projeto Supabase:
          </p>
          <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed">
            <li>
              No painel do Supabase, abra o <strong>SQL Editor</strong> e execute o script de
              criação das tabelas (<code className="font-mono">agreements</code>,{' '}
              <code className="font-mono">installments</code> e{' '}
              <code className="font-mono">agreement_audit_logs</code> com RLS ativado).
            </li>
            <li>
              No painel de <strong>Secrets / Environment Variables</strong> do servidor (na Vercel:
              <em>Settings → Environment Variables</em>), configure:{' '}
              <code className="font-mono font-semibold text-[#0B1F3A]">SUPABASE_URL</code> e{' '}
              <code className="font-mono font-semibold text-[#0B1F3A]">SUPABASE_SERVICE_ROLE_KEY</code>{' '}
              (use a chave <strong>service_role / secret</strong>, nunca a chave pública/anon).
            </li>
            <li>
              Após salvar as variáveis (e publicar/redeployar na Vercel), clique em{' '}
              <strong>Verificar conexão</strong> ou em <strong>Enviar para o Supabase</strong>.
            </li>
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534]"
            >
              {copiedSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSql ? 'SQL copiado!' : 'Copiar script SQL (schema.sql)'}
            </button>
            <button
              type="button"
              onClick={() => setShowSql((v) => !v)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {showSql ? 'Ocultar SQL' : 'Visualizar SQL'}
            </button>
          </div>

          {showSql && (
            <pre className="max-h-72 overflow-auto rounded-md border border-slate-200 bg-[#0B1F3A] p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
              {SUPABASE_SCHEMA_SQL}
            </pre>
          )}
        </div>
      </section>

      {/* Ações de Backup */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#0B1F3A]">
            <ShieldCheck className="h-5 w-5 text-[#15803D]" />
            <h2 className="text-sm font-semibold">Exportar cópia de segurança</h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Baixe todos os dados completos em formato JSON (ideal para restaurar depois) ou em
            planilha Excel com abas separadas de Acordos e Parcelas.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => exportJsonBackup(agreements)}
              className="inline-flex items-center gap-2 rounded-md bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132C50]"
            >
              <Download className="h-4 w-4" />
              Exportar backup JSON
            </button>
            <button
              type="button"
              onClick={() => exportAgreementsToExcel(agreements, true)}
              disabled={agreements.length === 0}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              Planilha completa (.xlsx)
            </button>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#0B1F3A]">
            <Upload className="h-5 w-5 text-[#0B1F3A]" />
            <h2 className="text-sm font-semibold">Restaurar backup JSON</h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Carregue um arquivo <code className="font-mono text-[11px]">.json</code> gerado
            anteriormente pelo sistema. A estrutura é validada automaticamente antes da
            restauração.
          </p>
          {importError && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {importError}
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
          >
            <Upload className="h-4 w-4" />
            Selecionar arquivo JSON
          </button>
        </section>
      </div>

      {/* Privacidade */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
        <h2 className="text-sm font-semibold text-[#0B1F3A]">
          Proteção de dados pessoais e integridade
        </h2>
        <ul className="space-y-1.5 text-xs text-slate-600">
          <li>• Row Level Security (RLS) ativado nas 3 tabelas do Supabase, bloqueando acesso anônimo direto pelo navegador.</li>
          <li>• CPFs são exibidos mascarados por padrão (***.000.000-**) nas listagens e relatórios.</li>
          <li>• Acordos cancelados nunca são excluídos definitivamente, preservando o histórico financeiro.</li>
          <li>• Validação no servidor impede pagamento duplicado ou lançamento em contrato devolvido (acordos cancelados aceitam baixa de pagamento).</li>
        </ul>
      </section>

      {/* Gerenciamento de base */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#0B1F3A]">Gerenciar dados da base</h2>
        <div className="flex flex-wrap items-center gap-3">
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={agreements.length === 0}
              className="inline-flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Limpar todos os dados
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
              <span>Tem certeza? Faça um backup antes.</span>
              <button
                type="button"
                onClick={() => {
                  void onClearAll();
                  setConfirmClear(false);
                }}
                className="rounded bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-700"
              >
                Confirmar limpeza
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
