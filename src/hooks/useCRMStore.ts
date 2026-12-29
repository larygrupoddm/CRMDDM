import { useCallback, useEffect, useState } from 'react';
import { Agreement, AgreementEditInput, AgreementFormInput } from '../types/crm';
import {
  createAgreementFromForm,
  normalizeAgreementStatuses,
} from '../utils/financial';
import {
  formatBRL,
  formatDateBR,
  generateId,
  getMonthKey,
  getNowISO,
  getTodayISO,
  onlyDigits,
  roundBRL,
} from '../utils/formatters';

const STORAGE_KEY = 'meu_crm_acordos_v1';

function loadLocalAgreements(): Agreement[] {
  const today = getTodayISO();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Remove automaticamente qualquer dado fictício de versões anteriores, preservando acordos reais
    const realOnly = parsed.filter(
      (ag) => ag && typeof ag.id === 'string' && !ag.id.startsWith('agr_seed_'),
    );
    if (realOnly.length !== parsed.length) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(realOnly));
    }
    return realOnly.map((ag) => normalizeAgreementStatuses(ag as Agreement, today));
  } catch {
    return [];
  }
}

export interface BackendStatus {
  provider: 'supabase' | 'local';
  configured: boolean;
  tablesReady: boolean;
  error?: string;
  checking: boolean;
}

export interface CRMToast {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

async function readJsonSafe<T>(res: Response): Promise<T | null> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return null;
  }
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function getApiErrorMessage(res: Response, fallback: string): string {
  if (res.status === 404) {
    return 'Rota da API (/api) não encontrada neste deploy. Publique a versão atualizada na Vercel para ativar a integração com o Supabase.';
  }
  if (res.status === 405) {
    return 'Método não permitido na API (/api). Verifique se a versão mais recente foi publicada na Vercel.';
  }
  return `${fallback} (HTTP ${res.status})`;
}

export function useCRMStore() {
  const [agreements, setAgreements] = useState<Agreement[]>(() => loadLocalAgreements());
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [toasts, setToasts] = useState<CRMToast[]>([]);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>({
    provider: 'local',
    configured: false,
    tablesReady: false,
    checking: true,
  });

  const isSupabaseActive =
    backendStatus.provider === 'supabase' &&
    backendStatus.configured &&
    backendStatus.tablesReady;

  const pushToast = useCallback((type: CRMToast['type'], message: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sincroniza status e registros do servidor Supabase
  const refreshBackendStatus = useCallback(async (showFeedback = false) => {
    setBackendStatus((prev) => ({ ...prev, checking: true }));
    try {
      const res = await fetch('/api/status');
      const status = await readJsonSafe<Omit<BackendStatus, 'checking'> & { error?: string }>(res);
      if (!res.ok || !status) {
        const msg =
          status?.error ||
          getApiErrorMessage(res, 'Servidor da API indisponível no momento.');
        setBackendStatus({
          provider: 'local',
          configured: false,
          tablesReady: false,
          error: msg,
          checking: false,
        });
        if (showFeedback) {
          pushToast('error', msg);
        }
        return;
      }
      setBackendStatus({ ...status, checking: false });

      if (status.provider === 'supabase' && status.configured && status.tablesReady) {
        const listRes = await fetch('/api/agreements');
        const data = await readJsonSafe<{ agreements?: Agreement[]; error?: string }>(listRes);
        if (listRes.ok && data) {
          const today = getTodayISO();
          setAgreements(
            (data.agreements || []).map((a) => normalizeAgreementStatuses(a, today)),
          );
          if (showFeedback) {
            pushToast('success', 'Conectado ao Supabase e dados sincronizados.');
          }
        } else if (showFeedback) {
          pushToast(
            'error',
            data?.error || getApiErrorMessage(listRes, 'Erro ao carregar acordos do Supabase.'),
          );
        }
      } else if (showFeedback) {
        pushToast(
          'info',
          status.error ||
            'Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente do servidor.',
        );
      }
    } catch {
      setBackendStatus({
        provider: 'local',
        configured: false,
        tablesReady: false,
        checking: false,
      });
      if (showFeedback) {
        pushToast('error', 'Não foi possível verificar o status do Supabase agora.');
      }
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void refreshBackendStatus(false);
  }, [refreshBackendStatus]);

  // Mantém espelho no localStorage apenas quando em modo local
  useEffect(() => {
    if (isSupabaseActive) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(agreements));
    } catch (error) {
      console.error('Erro ao salvar dados localmente:', error);
    }
  }, [agreements, isSupabaseActive]);

  const addAgreement = useCallback(
    async (input: AgreementFormInput): Promise<Agreement | null> => {
      if (isSupabaseActive) {
        try {
          const res = await fetch('/api/agreements', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
          });
          const data = await readJsonSafe<{ agreement?: Agreement; error?: string }>(res);
          if (!res.ok || !data?.agreement) {
            pushToast(
              'error',
              data?.error || getApiErrorMessage(res, 'Erro ao salvar acordo no Supabase.'),
            );
            return null;
          }
          const normalized = normalizeAgreementStatuses(data.agreement, getTodayISO());
          setAgreements((prev) => [normalized, ...prev]);
          pushToast(
            'success',
            `Acordo ${normalized.code} salvo no Supabase (${normalized.clientName} — ${formatBRL(normalized.totalAmount)}).`,
          );
          return normalized;
        } catch {
          pushToast('error', 'Falha de comunicação ao salvar acordo no Supabase.');
          return null;
        }
      }

      const today = getTodayISO();
      const created = createAgreementFromForm(input, agreements, today);
      setAgreements((prev) => {
        const safeCode = prev.some((a) => a.code === created.code)
          ? createAgreementFromForm(input, prev, today).code
          : created.code;
        return [{ ...created, code: safeCode }, ...prev];
      });
      pushToast(
        'success',
        `Acordo ${created.code} cadastrado (${input.clientName.trim()} — ${formatBRL(input.totalAmount)}).`,
      );
      return created;
    },
    [agreements, isSupabaseActive, pushToast],
  );

  const editAgreement = useCallback(
    async (agreementId: string, input: AgreementEditInput) => {
      if (isSupabaseActive) {
        try {
          const res = await fetch(`/api/agreements/${encodeURIComponent(agreementId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
          });
          const data = await readJsonSafe<{ agreement?: Agreement; error?: string }>(res);
          if (!res.ok || !data?.agreement) {
            pushToast(
              'error',
              data?.error || getApiErrorMessage(res, 'Erro ao atualizar acordo no Supabase.'),
            );
            return;
          }
          const normalized = normalizeAgreementStatuses(data.agreement, getTodayISO());
          setAgreements((prev) => prev.map((a) => (a.id === agreementId ? normalized : a)));
          pushToast('success', 'Cadastro atualizado no Supabase.');
          return;
        } catch {
          pushToast('error', 'Falha de comunicação ao atualizar acordo.');
          return;
        }
      }

      const today = getTodayISO();
      const now = getNowISO();
      setAgreements((prev) =>
        prev.map((ag) => {
          if (ag.id !== agreementId) return ag;
          const updated: Agreement = {
            ...ag,
            clientName: input.clientName.trim(),
            clientCpf: onlyDigits(input.clientCpf),
            clientPhone: onlyDigits(input.clientPhone),
            clientEmail: input.clientEmail.trim().toLowerCase(),
            origin: input.origin,
            notes: input.notes.trim(),
            updatedAt: now,
            auditLog: [
              {
                id: generateId('log'),
                timestamp: now,
                action: 'EDICAO',
                description: `Cadastro atualizado (origem ${input.origin}).`,
              },
              ...ag.auditLog,
            ],
          };
          return normalizeAgreementStatuses(updated, today);
        }),
      );
      pushToast('success', 'Cadastro do acordo atualizado.');
    },
    [isSupabaseActive, pushToast],
  );

  const markInstallmentPaid = useCallback(
    async (
      agreementId: string,
      installmentId: string,
      paymentDate: string,
      receivedAmount: number,
      paymentNotes: string,
    ): Promise<boolean> => {
      if (isSupabaseActive) {
        try {
          const res = await fetch(
            `/api/agreements/${encodeURIComponent(agreementId)}/installments/${encodeURIComponent(installmentId)}/pay`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ paymentDate, receivedAmount, paymentNotes }),
            },
          );
          const data = await readJsonSafe<{ agreement?: Agreement; error?: string }>(res);
          if (!res.ok || !data?.agreement) {
            pushToast(
              'error',
              data?.error || getApiErrorMessage(res, 'Erro ao registrar pagamento no Supabase.'),
            );
            return false;
          }
          const normalized = normalizeAgreementStatuses(data.agreement, getTodayISO());
          setAgreements((prev) => prev.map((a) => (a.id === agreementId ? normalized : a)));
          pushToast(
            'success',
            `Pagamento de ${formatBRL(receivedAmount)} registrado em ${formatDateBR(paymentDate)} no Supabase.`,
          );
          return true;
        } catch {
          pushToast('error', 'Falha de comunicação ao registrar pagamento.');
          return false;
        }
      }

      const today = getTodayISO();
      const now = getNowISO();
      let succeeded = false;
      let errMsg = '';
      let toastMsg = '';

      setAgreements((prev) =>
        prev.map((ag) => {
          if (ag.id !== agreementId) return ag;
          if (ag.cancelled || ag.returned) {
            errMsg = ag.returned
              ? 'Não é possível registrar pagamento em um contrato devolvido.'
              : 'Não é possível registrar pagamento em um acordo cancelado.';
            return ag;
          }
          const target = ag.installments.find((i) => i.id === installmentId);
          if (!target) {
            errMsg = 'Parcela não encontrada.';
            return ag;
          }
          if (target.status === 'PAGA') {
            errMsg = 'Esta parcela já foi paga anteriormente.';
            return ag;
          }
          if (target.status === 'CANCELADA') {
            errMsg = 'Não é possível pagar uma parcela cancelada.';
            return ag;
          }

          const cleanAmount = roundBRL(receivedAmount);
          const originMk = getMonthKey(ag.negotiationDate);
          const payMk = getMonthKey(paymentDate);
          const crossMonthNote =
            payMk !== originMk ? ' (contabilizado no mês efetivo do pagamento)' : '';

          succeeded = true;
          toastMsg = `${target.label} paga em ${formatDateBR(paymentDate)} — ${formatBRL(cleanAmount)}${crossMonthNote}.`;

          const updated: Agreement = {
            ...ag,
            updatedAt: now,
            installments: ag.installments.map((inst) =>
              inst.id === installmentId
                ? {
                    ...inst,
                    status: 'PAGA',
                    paymentDate,
                    receivedAmount: cleanAmount,
                    paymentNotes: paymentNotes.trim() || null,
                    paidAt: now,
                  }
                : inst,
            ),
            auditLog: [
              {
                id: generateId('log'),
                timestamp: now,
                action: 'PAGAMENTO',
                description: `${target.label} marcada como paga em ${formatDateBR(paymentDate)} no valor de ${formatBRL(cleanAmount)}.`,
              },
              ...ag.auditLog,
            ],
          };
          return normalizeAgreementStatuses(updated, today);
        }),
      );

      if (succeeded) {
        pushToast('success', toastMsg);
      } else if (errMsg) {
        pushToast('error', errMsg);
      }
      return succeeded;
    },
    [isSupabaseActive, pushToast],
  );

  const cancelAgreement = useCallback(
    async (agreementId: string, cancelledAt: string, reason: string) => {
      if (isSupabaseActive) {
        try {
          const res = await fetch(
            `/api/agreements/${encodeURIComponent(agreementId)}/cancel`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ cancelledAt, reason }),
            },
          );
          const data = await readJsonSafe<{ agreement?: Agreement; error?: string }>(res);
          if (!res.ok || !data?.agreement) {
            pushToast(
              'error',
              data?.error || getApiErrorMessage(res, 'Erro ao cancelar acordo no Supabase.'),
            );
            return;
          }
          const normalized = normalizeAgreementStatuses(data.agreement, getTodayISO());
          setAgreements((prev) => prev.map((a) => (a.id === agreementId ? normalized : a)));
          pushToast(
            'info',
            'Acordo cancelado no Supabase. Histórico preservado e parcelas futuras retiradas da previsão.',
          );
          return;
        } catch {
          pushToast('error', 'Falha de comunicação ao cancelar acordo.');
          return;
        }
      }

      const today = getTodayISO();
      const now = getNowISO();
      setAgreements((prev) =>
        prev.map((ag) => {
          if (ag.id !== agreementId || ag.cancelled) return ag;

          let preservedPaid = 0;
          let cancelledInstallments = 0;

          const nextInstallments = ag.installments.map((inst) => {
            if (inst.status === 'PAGA') {
              preservedPaid += 1;
              return inst;
            }
            cancelledInstallments += 1;
            return {
              ...inst,
              status: 'CANCELADA' as const,
            };
          });

          const updated: Agreement = {
            ...ag,
            cancelled: true,
            cancelledAt,
            cancellationReason: reason.trim(),
            status: 'CANCELADO',
            updatedAt: now,
            installments: nextInstallments,
            auditLog: [
              {
                id: generateId('log'),
                timestamp: now,
                action: 'CANCELAMENTO',
                description: `Acordo cancelado em ${formatDateBR(cancelledAt)}. Motivo: ${reason.trim()}. (${cancelledInstallments} parcela(s) removida(s) da previsão; ${preservedPaid} paga(s) preservada(s)).`,
              },
              ...ag.auditLog,
            ],
          };

          return normalizeAgreementStatuses(updated, today);
        }),
      );
      pushToast(
        'info',
        'Acordo cancelado. Histórico preservado e parcelas futuras retiradas da previsão.',
      );
    },
    [isSupabaseActive, pushToast],
  );

  const returnAgreement = useCallback(
    async (agreementId: string, returnedAt: string, reason: string) => {
      if (isSupabaseActive) {
        try {
          const res = await fetch(
            `/api/agreements/${encodeURIComponent(agreementId)}/return`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ returnedAt, reason }),
            },
          );
          const data = await readJsonSafe<{ agreement?: Agreement; error?: string }>(res);
          if (!res.ok || !data?.agreement) {
            pushToast(
              'error',
              data?.error || getApiErrorMessage(res, 'Erro ao registrar devolução no Supabase.'),
            );
            return;
          }
          const normalized = normalizeAgreementStatuses(data.agreement, getTodayISO());
          setAgreements((prev) => prev.map((a) => (a.id === agreementId ? normalized : a)));
          pushToast(
            'info',
            'Contrato registrado como devolvido no Supabase. Histórico de pagamentos preservado.',
          );
          return;
        } catch {
          pushToast('error', 'Falha de comunicação ao registrar devolução.');
          return;
        }
      }

      const today = getTodayISO();
      const now = getNowISO();
      setAgreements((prev) =>
        prev.map((ag) => {
          if (ag.id !== agreementId || ag.returned) return ag;

          let preservedPaid = 0;
          let removedCount = 0;

          const nextInstallments = ag.installments.map((inst) => {
            if (inst.status === 'PAGA') {
              preservedPaid += 1;
              return inst;
            }
            removedCount += 1;
            return {
              ...inst,
              status: 'CANCELADA' as const,
            };
          });

          const updated: Agreement = {
            ...ag,
            returned: true,
            returnedAt,
            returnReason: reason.trim(),
            status: 'DEVOLVIDO',
            updatedAt: now,
            installments: nextInstallments,
            auditLog: [
              {
                id: generateId('log'),
                timestamp: now,
                action: 'DEVOLUCAO',
                description: `Contrato registrado como devolvido em ${formatDateBR(returnedAt)}. Motivo: ${reason.trim()}. (${removedCount} parcela(s) em aberto retirada(s) da previsão; ${preservedPaid} paga(s) preservada(s)).`,
              },
              ...ag.auditLog,
            ],
          };

          return normalizeAgreementStatuses(updated, today);
        }),
      );
      pushToast(
        'info',
        'Contrato registrado como devolvido. Histórico de pagamentos preservado.',
      );
    },
    [isSupabaseActive, pushToast],
  );

  const restoreFromBackup = useCallback(
    async (importedAgreements: Agreement[]) => {
      if (isSupabaseActive) {
        try {
          const res = await fetch('/api/backup/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ agreements: importedAgreements }),
          });
          const data = await readJsonSafe<{ agreements?: Agreement[]; error?: string }>(res);
          if (!res.ok || !data) {
            pushToast(
              'error',
              data?.error || getApiErrorMessage(res, 'Erro ao restaurar backup no Supabase.'),
            );
            return;
          }
          setAgreements(data.agreements || []);
          pushToast(
            'success',
            `${(data.agreements || []).length} acordo(s) restaurado(s) no Supabase.`,
          );
          return;
        } catch {
          pushToast('error', 'Falha de comunicação ao restaurar backup.');
          return;
        }
      }

      const today = getTodayISO();
      const now = getNowISO();
      const normalized = importedAgreements.map((ag) =>
        normalizeAgreementStatuses(
          {
            ...ag,
            auditLog: [
              {
                id: generateId('log'),
                timestamp: now,
                action: 'BACKUP_RESTAURADO',
                description: 'Registro restaurado a partir de backup JSON.',
              },
              ...(Array.isArray(ag.auditLog) ? ag.auditLog : []),
            ],
          },
          today,
        ),
      );
      setAgreements(normalized);
      pushToast('success', `${normalized.length} acordo(s) restaurado(s) do backup com sucesso.`);
    },
    [isSupabaseActive, pushToast],
  );

  const syncToSupabase = useCallback(async () => {
    setSyncing(true);
    try {
      const localStored = loadLocalAgreements();
      // Une acordos em memória com eventuais registros ainda salvos localmente
      const byId = new Map<string, Agreement>();
      for (const a of localStored) byId.set(a.id, a);
      for (const a of agreements) byId.set(a.id, a);
      const payload = Array.from(byId.values());

      const res = await fetch('/api/backup/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agreements: payload }),
      });
      const data = await readJsonSafe<{
        agreements?: Agreement[];
        syncedCount?: number;
        error?: string;
      }>(res);

      if (!res.ok || !data) {
        const msg =
          data?.error ||
          getApiErrorMessage(res, 'Erro ao enviar dados para o Supabase.');
        setBackendStatus((prev) => ({
          ...prev,
          tablesReady: false,
          checking: false,
          error: msg,
        }));
        pushToast('error', msg);
        return;
      }

      const today = getTodayISO();
      const merged = (data.agreements || []).map((a) => normalizeAgreementStatuses(a, today));
      setAgreements(merged);
      setBackendStatus({
        provider: 'supabase',
        configured: true,
        tablesReady: true,
        checking: false,
      });
      pushToast(
        'success',
        `${data.syncedCount ?? payload.length} acordo(s) enviado(s) e sincronizado(s) com o Supabase!`,
      );
    } catch {
      pushToast('error', 'Falha de comunicação com o servidor ao enviar dados para o Supabase.');
    } finally {
      setSyncing(false);
    }
  }, [agreements, pushToast]);

  const migrateLocalToSupabase = useCallback(async () => {
    await syncToSupabase();
  }, [syncToSupabase]);

  const clearAllData = useCallback(async () => {
    if (isSupabaseActive) {
      try {
        const res = await fetch('/api/backup/clear', { method: 'POST' });
        if (!res.ok) {
          const data = await readJsonSafe<{ error?: string }>(res);
          pushToast(
            'error',
            data?.error || getApiErrorMessage(res, 'Erro ao limpar registros no Supabase.'),
          );
          return;
        }
        setAgreements([]);
        pushToast('info', 'Todos os registros foram limpos no Supabase.');
        return;
      } catch {
        pushToast('error', 'Falha de comunicação ao limpar registros.');
        return;
      }
    }

    setAgreements([]);
    pushToast('info', 'Todos os registros foram limpos. O sistema está pronto para novos acordos.');
  }, [isSupabaseActive, pushToast]);

  return {
    agreements,
    loading,
    syncing,
    backendStatus,
    isSupabaseActive,
    refreshBackendStatus,
    syncToSupabase,
    migrateLocalToSupabase,
    toasts,
    dismissToast,
    addAgreement,
    editAgreement,
    markInstallmentPaid,
    cancelAgreement,
    returnAgreement,
    restoreFromBackup,
    clearAllData,
  };
}
