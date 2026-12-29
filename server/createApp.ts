import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Agreement,
  AgreementEditInput,
  AgreementFormInput,
  AuditEntry,
  Installment,
} from '../src/types/crm.ts';
import {
  applyInstallmentPayment,
  createAgreementFromForm,
  normalizeAgreementStatuses,
} from '../src/utils/financial.ts';
import {
  formatBRL,
  formatDateBR,
  generateId,
  getNowISO,
  getTodayISO,
  isValidCpfFormat,
  onlyDigits,
  roundBRL,
} from '../src/utils/formatters.ts';

function getSupabaseCredentials(): {
  url: string;
  key: string;
  rawUrlInvalid?: string;
  keyLooksLikeAnon?: boolean;
} | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim().replace(/^["']|["']$/g, '');
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  )
    .trim()
    .replace(/^["']|["']$/g, '');

  if (
    !rawUrl ||
    !key ||
    rawUrl === 'MY_SUPABASE_URL' ||
    key === 'MY_SUPABASE_SERVICE_ROLE_KEY'
  ) {
    return null;
  }

  // Normaliza URL caso tenha barra final ou /rest/v1
  const url = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const rawUrlInvalid =
    !/^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?$/i.test(url) ||
    url.includes('supabase.com/dashboard')
      ? 'O SUPABASE_URL deve ser a Project URL (ex.: https://seuprojeto.supabase.co), não o link do painel.'
      : undefined;

  let keyLooksLikeAnon = false;
  if (key.startsWith('sb_publishable_')) {
    keyLooksLikeAnon = true;
  } else if (key.split('.').length === 3) {
    try {
      const payloadJson = Buffer.from(key.split('.')[1], 'base64url').toString('utf8');
      const payload = JSON.parse(payloadJson) as { role?: string };
      if (payload.role === 'anon') {
        keyLooksLikeAnon = true;
      }
    } catch {
      // ignora payload não-decodificável
    }
  }

  return { url, key, rawUrlInvalid, keyLooksLikeAnon };
}

let cachedClient: SupabaseClient | null = null;
let cachedCredKey = '';

function getSupabase(): SupabaseClient | null {
  const creds = getSupabaseCredentials();
  if (!creds || creds.rawUrlInvalid) return null;
  const credKey = `${creds.url}:${creds.key.slice(0, 12)}`;
  if (cachedClient && cachedCredKey === credKey) {
    return cachedClient;
  }
  cachedClient = createClient(creds.url, creds.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  cachedCredKey = credKey;
  return cachedClient;
}

function diagnoseSupabaseError(
  error: { code?: string; message?: string; details?: string; hint?: string },
  keyLooksLikeAnon?: boolean,
): string {
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();

  if (code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    return keyLooksLikeAnon
      ? 'Permissão negada (42501): você colocou a chave pública/anon. Use a chave service_role (ou secret) em SUPABASE_SERVICE_ROLE_KEY.'
      : 'Permissão negada pelo Supabase (42501). Verifique se SUPABASE_SERVICE_ROLE_KEY é a chave service_role/secret do projeto e execute os comandos GRANT do schema.sql.';
  }
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('relation')
  ) {
    return 'As tabelas ainda não foram encontradas no Supabase. Execute o script SQL (schema.sql) no SQL Editor.';
  }
  if (code === '23505' || msg.includes('duplicate key')) {
    return 'Conflito de número de acordo (código duplicado) no Supabase. Verifique se já existe um acordo com o mesmo código no banco.';
  }
  if (msg.includes('invalid api key') || msg.includes('jwt') || code === 'PGRST301') {
    return 'Chave inválida (SUPABASE_SERVICE_ROLE_KEY). Copie novamente a chave service_role em Project Settings > API.';
  }
  if (msg.includes('fetch failed') || msg.includes('enotfound')) {
    return 'Não foi possível alcançar o endereço SUPABASE_URL. Confira se a Project URL está correta (https://xxxx.supabase.co).';
  }
  return `Erro do Supabase${code ? ` (${code})` : ''}: ${error.message || 'falha desconhecida.'}`;
}

interface AgreementRow {
  id: string;
  code: string;
  negotiation_date: string;
  client_name: string;
  client_cpf: string;
  client_phone: string;
  client_email: string;
  total_amount: number | string;
  origin: 'VOZ' | 'CHAT';
  mode: 'A_VISTA' | 'PARCELADO' | 'ENTRADA_PARCELAS';
  installment_count: number;
  remaining_installment_count: number;
  down_payment_amount: number | string;
  down_payment_due_date: string;
  recurring_due_day: number;
  notes: string;
  status: Agreement['status'];
  cancelled: boolean;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  auto_cancelled?: boolean;
  returned?: boolean;
  returned_at?: string | null;
  return_reason?: string | null;
  created_at: string;
  updated_at: string;
}

interface InstallmentRow {
  id: string;
  agreement_id: string;
  number: number;
  label: string;
  is_down_payment: boolean;
  expected_amount: number | string;
  due_date: string;
  status: Installment['status'];
  payment_date: string | null;
  received_amount: number | string | null;
  payment_notes: string | null;
  paid_at: string | null;
}

interface AuditLogRow {
  id: string;
  agreement_id: string;
  action: AuditEntry['action'];
  description: string;
  created_at: string;
}

function mapAgreementToRow(ag: Agreement): AgreementRow {
  return {
    id: ag.id,
    code: ag.code,
    negotiation_date: ag.negotiationDate,
    client_name: ag.clientName,
    client_cpf: ag.clientCpf,
    client_phone: ag.clientPhone,
    client_email: ag.clientEmail || '',
    total_amount: roundBRL(ag.totalAmount),
    origin: ag.origin,
    mode: ag.mode,
    installment_count: ag.installmentCount,
    remaining_installment_count: ag.remainingInstallmentCount,
    down_payment_amount: roundBRL(ag.downPaymentAmount || 0),
    down_payment_due_date: ag.downPaymentDueDate,
    recurring_due_day: ag.recurringDueDay,
    notes: ag.notes || '',
    status: ag.status,
    cancelled: Boolean(ag.cancelled),
    cancelled_at: ag.cancelledAt || null,
    cancellation_reason: ag.cancellationReason || null,
    auto_cancelled: Boolean(ag.autoCancelled),
    returned: Boolean(ag.returned),
    returned_at: ag.returnedAt || null,
    return_reason: ag.returnReason || null,
    created_at: ag.createdAt,
    updated_at: ag.updatedAt,
  };
}

function mapInstallmentToRow(inst: Installment): InstallmentRow {
  return {
    id: inst.id,
    agreement_id: inst.agreementId,
    number: inst.number,
    label: inst.label,
    is_down_payment: Boolean(inst.isDownPayment),
    expected_amount: roundBRL(inst.expectedAmount),
    due_date: inst.dueDate,
    status: inst.status,
    payment_date: inst.paymentDate || null,
    received_amount:
      inst.receivedAmount !== null && inst.receivedAmount !== undefined
        ? roundBRL(inst.receivedAmount)
        : null,
    payment_notes: inst.paymentNotes || null,
    paid_at: inst.paidAt || null,
  };
}

function mapAuditToRow(agreementId: string, entry: AuditEntry): AuditLogRow {
  return {
    id: entry.id,
    agreement_id: agreementId,
    action: entry.action,
    description: entry.description,
    created_at: entry.timestamp,
  };
}

async function fetchAllAgreements(supabase: SupabaseClient): Promise<Agreement[]> {
  const [agRes, instRes, logRes] = await Promise.all([
    supabase
      .from('agreements')
      .select('*')
      .order('negotiation_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('installments')
      .select('*')
      .order('number', { ascending: true }),
    supabase
      .from('agreement_audit_logs')
      .select('*')
      .order('created_at', { ascending: false }),
  ]);

  if (agRes.error) throw agRes.error;
  if (instRes.error) throw instRes.error;
  if (logRes.error) throw logRes.error;

  const instByAgreement = new Map<string, Installment[]>();
  for (const r of (instRes.data || []) as InstallmentRow[]) {
    const list = instByAgreement.get(r.agreement_id) || [];
    list.push({
      id: r.id,
      agreementId: r.agreement_id,
      number: r.number,
      label: r.label,
      isDownPayment: Boolean(r.is_down_payment),
      expectedAmount: Number(r.expected_amount),
      dueDate: String(r.due_date).slice(0, 10),
      status: r.status,
      paymentDate: r.payment_date ? String(r.payment_date).slice(0, 10) : null,
      receivedAmount:
        r.received_amount !== null && r.received_amount !== undefined
          ? Number(r.received_amount)
          : null,
      paymentNotes: r.payment_notes || null,
      paidAt: r.paid_at || null,
    });
    instByAgreement.set(r.agreement_id, list);
  }

  const logsByAgreement = new Map<string, AuditEntry[]>();
  for (const l of (logRes.data || []) as AuditLogRow[]) {
    const list = logsByAgreement.get(l.agreement_id) || [];
    list.push({
      id: l.id,
      timestamp: l.created_at,
      action: l.action,
      description: l.description,
    });
    logsByAgreement.set(l.agreement_id, list);
  }

  const today = getTodayISO();
  const mapped: Agreement[] = [];

  for (const row of (agRes.data || []) as AgreementRow[]) {
    const raw: Agreement = {
      id: row.id,
      code: row.code,
      negotiationDate: String(row.negotiation_date).slice(0, 10),
      clientName: row.client_name,
      clientCpf: row.client_cpf,
      clientPhone: row.client_phone,
      clientEmail: row.client_email || '',
      totalAmount: Number(row.total_amount),
      origin: row.origin,
      mode: row.mode,
      installmentCount: row.installment_count,
      remainingInstallmentCount: row.remaining_installment_count,
      downPaymentAmount: Number(row.down_payment_amount || 0),
      downPaymentDueDate: String(row.down_payment_due_date).slice(0, 10),
      recurringDueDay: row.recurring_due_day,
      notes: row.notes || '',
      status: row.status,
      cancelled: Boolean(row.cancelled),
      cancelledAt: row.cancelled_at ? String(row.cancelled_at).slice(0, 10) : null,
      cancellationReason: row.cancellation_reason || null,
      autoCancelled: Boolean(row.auto_cancelled),
      returned: Boolean(row.returned),
      returnedAt: row.returned_at ? String(row.returned_at).slice(0, 10) : null,
      returnReason: row.return_reason || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      installments: instByAgreement.get(row.id) || [],
      auditLog: logsByAgreement.get(row.id) || [],
    };
    const normalized = normalizeAgreementStatuses(raw, today);

    // Persiste no Supabase caso o acordo tenha sido cancelado automaticamente (10 dias após vencimento)
    if (!raw.cancelled && normalized.cancelled && normalized.autoCancelled) {
      const now = getNowISO();
      await supabase
        .from('installments')
        .update({ status: 'CANCELADA' })
        .eq('agreement_id', raw.id)
        .neq('status', 'PAGA');
      await supabase
        .from('agreements')
        .update({
          cancelled: true,
          cancelled_at: normalized.cancelledAt,
          cancellation_reason: normalized.cancellationReason,
          auto_cancelled: true,
          status: 'CANCELADO',
          updated_at: now,
        })
        .eq('id', raw.id);
      if (normalized.auditLog[0]) {
        await supabase
          .from('agreement_audit_logs')
          .insert(mapAuditToRow(raw.id, normalized.auditLog[0]));
      }
    }

    mapped.push(normalized);
  }
  return mapped;
}

async function fetchAgreementById(
  supabase: SupabaseClient,
  agreementId: string,
): Promise<Agreement | null> {
  const [agRes, instRes, logRes] = await Promise.all([
    supabase.from('agreements').select('*').eq('id', agreementId).maybeSingle(),
    supabase
      .from('installments')
      .select('*')
      .eq('agreement_id', agreementId)
      .order('number', { ascending: true }),
    supabase
      .from('agreement_audit_logs')
      .select('*')
      .eq('agreement_id', agreementId)
      .order('created_at', { ascending: false }),
  ]);

  if (agRes.error) throw agRes.error;
  if (!agRes.data) return null;
  if (instRes.error) throw instRes.error;
  if (logRes.error) throw logRes.error;

  const row = agRes.data as AgreementRow;
  const installments: Installment[] = ((instRes.data || []) as InstallmentRow[]).map((r) => ({
    id: r.id,
    agreementId: r.agreement_id,
    number: r.number,
    label: r.label,
    isDownPayment: Boolean(r.is_down_payment),
    expectedAmount: Number(r.expected_amount),
    dueDate: String(r.due_date).slice(0, 10),
    status: r.status,
    paymentDate: r.payment_date ? String(r.payment_date).slice(0, 10) : null,
    receivedAmount:
      r.received_amount !== null && r.received_amount !== undefined
        ? Number(r.received_amount)
        : null,
    paymentNotes: r.payment_notes || null,
    paidAt: r.paid_at || null,
  }));

  const auditLog: AuditEntry[] = ((logRes.data || []) as AuditLogRow[]).map((l) => ({
    id: l.id,
    timestamp: l.created_at,
    action: l.action,
    description: l.description,
  }));

  return normalizeAgreementStatuses(
    {
      id: row.id,
      code: row.code,
      negotiationDate: String(row.negotiation_date).slice(0, 10),
      clientName: row.client_name,
      clientCpf: row.client_cpf,
      clientPhone: row.client_phone,
      clientEmail: row.client_email || '',
      totalAmount: Number(row.total_amount),
      origin: row.origin,
      mode: row.mode,
      installmentCount: row.installment_count,
      remainingInstallmentCount: row.remaining_installment_count,
      downPaymentAmount: Number(row.down_payment_amount || 0),
      downPaymentDueDate: String(row.down_payment_due_date).slice(0, 10),
      recurringDueDay: row.recurring_due_day,
      notes: row.notes || '',
      status: row.status,
      cancelled: Boolean(row.cancelled),
      cancelledAt: row.cancelled_at ? String(row.cancelled_at).slice(0, 10) : null,
      cancellationReason: row.cancellation_reason || null,
      autoCancelled: Boolean(row.auto_cancelled),
      returned: Boolean(row.returned),
      returnedAt: row.returned_at ? String(row.returned_at).slice(0, 10) : null,
      returnReason: row.return_reason || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      installments,
      auditLog,
    },
    getTodayISO(),
  );
}

async function replaceAllAgreementsInSupabase(
  supabase: SupabaseClient,
  agreements: Agreement[],
) {
  const { error: delErr } = await supabase
    .from('agreements')
    .delete()
    .neq('id', '__never_matches__');
  if (delErr) throw delErr;

  if (agreements.length === 0) return;

  const today = getTodayISO();
  const normalized = agreements.map((a) => normalizeAgreementStatuses(a, today));

  const agRows = normalized.map(mapAgreementToRow);
  const { error: insAgErr } = await supabase.from('agreements').insert(agRows);
  if (insAgErr) throw insAgErr;

  const instRows = normalized.flatMap((a) =>
    a.installments.map((inst) => mapInstallmentToRow({ ...inst, agreementId: a.id })),
  );
  if (instRows.length > 0) {
    const { error: insInstErr } = await supabase.from('installments').insert(instRows);
    if (insInstErr) throw insInstErr;
  }

  const logRows = normalized.flatMap((a) =>
    (a.auditLog || []).map((entry) => mapAuditToRow(a.id, entry)),
  );
  if (logRows.length > 0) {
    const { error: insLogErr } = await supabase
      .from('agreement_audit_logs')
      .insert(logRows);
    if (insLogErr) throw insLogErr;
  }
}

export function createApiApp(): Express {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/status', async (_req, res) => {
    const creds = getSupabaseCredentials();
    if (!creds) {
      res.json({
        provider: 'local',
        configured: false,
        tablesReady: false,
      });
      return;
    }
    if (creds.rawUrlInvalid) {
      res.json({
        provider: 'supabase',
        configured: true,
        tablesReady: false,
        error: creds.rawUrlInvalid,
      });
      return;
    }
    const supabase = getSupabase()!;
    try {
      const { error } = await supabase.from('agreements').select('id').limit(1);
      if (error) {
        res.json({
          provider: 'supabase',
          configured: true,
          tablesReady: false,
          error: diagnoseSupabaseError(error, creds.keyLooksLikeAnon),
          errorCode: error.code || undefined,
        });
        return;
      }
      res.json({
        provider: 'supabase',
        configured: true,
        tablesReady: true,
      });
    } catch (err) {
      res.json({
        provider: 'supabase',
        configured: true,
        tablesReady: false,
        error: diagnoseSupabaseError(
          { message: err instanceof Error ? err.message : String(err) },
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.get('/api/agreements', async (_req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      const agreements = await fetchAllAgreements(supabase);
      res.json({ agreements });
    } catch (err) {
      console.error('GET /api/agreements error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.post('/api/agreements', async (req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      const input = req.body as Partial<AgreementFormInput>;
      if (!input.clientName || input.clientName.trim().length < 3) {
        res.status(400).json({ error: 'Informe o nome completo do cliente.' });
        return;
      }
      if (!input.clientCpf || !isValidCpfFormat(input.clientCpf)) {
        res.status(400).json({ error: 'CPF inválido.' });
        return;
      }
      if (!input.totalAmount || Number(input.totalAmount) <= 0) {
        res.status(400).json({ error: 'O valor total deve ser maior que zero.' });
        return;
      }

      const existingCodesRes = await supabase.from('agreements').select('code');
      if (existingCodesRes.error) throw existingCodesRes.error;
      const stubExisting = ((existingCodesRes.data || []) as { code: string }[]).map((r) => ({
        code: r.code,
      })) as Agreement[];

      const cleanInput: AgreementFormInput = {
        negotiationDate: input.negotiationDate || getTodayISO(),
        clientName: input.clientName.trim(),
        clientCpf: onlyDigits(input.clientCpf),
        clientPhone: onlyDigits(input.clientPhone || ''),
        clientEmail: (input.clientEmail || '').trim().toLowerCase(),
        totalAmount: roundBRL(Number(input.totalAmount)),
        origin: input.origin === 'CHAT' ? 'CHAT' : 'VOZ',
        mode:
          input.mode === 'A_VISTA' || input.mode === 'ENTRADA_PARCELAS'
            ? input.mode
            : 'PARCELADO',
        installmentCount: Math.max(1, Math.min(60, Math.floor(Number(input.installmentCount || 1)))),
        downPaymentAmount: roundBRL(Number(input.downPaymentAmount || 0)),
        downPaymentDueDate: input.downPaymentDueDate || input.negotiationDate || getTodayISO(),
        recurringDueDay: Math.max(1, Math.min(31, Math.floor(Number(input.recurringDueDay || 10)))),
        notes: (input.notes || '').trim(),
      };

      const created = createAgreementFromForm(cleanInput, stubExisting, getTodayISO());

      const { error: agErr } = await supabase
        .from('agreements')
        .insert(mapAgreementToRow(created));
      if (agErr) throw agErr;

      const { error: instErr } = await supabase
        .from('installments')
        .insert(created.installments.map(mapInstallmentToRow));
      if (instErr) throw instErr;

      const { error: logErr } = await supabase
        .from('agreement_audit_logs')
        .insert(created.auditLog.map((entry) => mapAuditToRow(created.id, entry)));
      if (logErr) throw logErr;

      res.status(201).json({ agreement: created });
    } catch (err) {
      console.error('POST /api/agreements error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.patch('/api/agreements/:id', async (req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      const agreementId = req.params.id;
      const body = req.body as Partial<AgreementEditInput>;
      const existing = await fetchAgreementById(supabase, agreementId);
      if (!existing) {
        res.status(404).json({ error: 'Acordo não encontrado.' });
        return;
      }

      const now = getNowISO();
      const nextOrigin = body.origin === 'CHAT' ? 'CHAT' : 'VOZ';
      const { error: updErr } = await supabase
        .from('agreements')
        .update({
          client_name: (body.clientName || existing.clientName).trim(),
          client_cpf: onlyDigits(body.clientCpf || existing.clientCpf),
          client_phone: onlyDigits(body.clientPhone || existing.clientPhone),
          client_email: (body.clientEmail ?? existing.clientEmail).trim().toLowerCase(),
          origin: nextOrigin,
          notes: (body.notes ?? existing.notes).trim(),
          updated_at: now,
        })
        .eq('id', agreementId);
      if (updErr) throw updErr;

      const logEntry: AuditEntry = {
        id: generateId('log'),
        timestamp: now,
        action: 'EDICAO',
        description: `Cadastro atualizado (origem ${nextOrigin}).`,
      };
      await supabase
        .from('agreement_audit_logs')
        .insert(mapAuditToRow(agreementId, logEntry));

      const updated = await fetchAgreementById(supabase, agreementId);
      res.json({ agreement: updated });
    } catch (err) {
      console.error('PATCH /api/agreements/:id error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.post('/api/agreements/:id/installments/:installmentId/pay', async (req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      const { id: agreementId, installmentId } = req.params;
      const { paymentDate, receivedAmount, paymentNotes } = req.body as {
        paymentDate?: string;
        receivedAmount?: number;
        paymentNotes?: string;
      };

      const existing = await fetchAgreementById(supabase, agreementId);
      if (!existing) {
        res.status(404).json({ error: 'Acordo não encontrado.' });
        return;
      }

      const today = getTodayISO();
      const now = getNowISO();
      const cleanDate = (paymentDate || today).slice(0, 10);
      const cleanAmount = roundBRL(Number(receivedAmount));

      const result = applyInstallmentPayment(
        existing,
        installmentId,
        cleanDate,
        cleanAmount,
        paymentNotes || '',
        today,
        now,
      );

      if (result.error || !result.updated || !result.installment) {
        const statusCode =
          result.error === 'Parcela não encontrada.'
            ? 404
            : result.error?.includes('maior que zero')
            ? 400
            : 409;
        res.status(statusCode).json({ error: result.error || 'Erro ao registrar pagamento.' });
        return;
      }

      const paidInst = result.updated.installments.find((i) => i.id === installmentId);
      if (!paidInst) {
        res.status(500).json({ error: 'Erro ao atualizar parcela.' });
        return;
      }

      const { error: instErr } = await supabase
        .from('installments')
        .update({
          status: 'PAGA',
          payment_date: paidInst.paymentDate,
          received_amount: paidInst.receivedAmount,
          payment_notes: paidInst.paymentNotes || null,
          paid_at: paidInst.paidAt || now,
        })
        .eq('id', installmentId)
        .eq('agreement_id', agreementId)
        .neq('status', 'PAGA');
      if (instErr) throw instErr;

      // Caso o acordo tenha sido reativado de cancelamento automático, restaura as parcelas em aberto
      if (result.restoredInstallments && result.restoredInstallments.length > 0) {
        for (const r of result.restoredInstallments) {
          const { error: restoreErr } = await supabase
            .from('installments')
            .update({ status: r.status })
            .eq('id', r.id)
            .eq('agreement_id', agreementId)
            .neq('status', 'PAGA');
          if (restoreErr) throw restoreErr;
        }
      }

      const { error: agErr } = await supabase
        .from('agreements')
        .update({
          status: result.updated.status,
          cancelled: result.updated.cancelled,
          cancelled_at: result.updated.cancelledAt,
          cancellation_reason: result.updated.cancellationReason,
          auto_cancelled: result.updated.autoCancelled,
          updated_at: now,
        })
        .eq('id', agreementId);
      if (agErr) throw agErr;

      const logEntry = result.updated.auditLog[0];
      if (logEntry) {
        await supabase
          .from('agreement_audit_logs')
          .insert(mapAuditToRow(agreementId, logEntry));
      }

      const updated = await fetchAgreementById(supabase, agreementId);
      res.json({ agreement: updated });
    } catch (err) {
      console.error('POST pay installment error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.post('/api/agreements/:id/cancel', async (req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      const agreementId = req.params.id;
      const { cancelledAt, reason } = req.body as {
        cancelledAt?: string;
        reason?: string;
      };
      if (!reason || reason.trim().length < 5) {
        res.status(400).json({ error: 'Informe o motivo do cancelamento.' });
        return;
      }

      const existing = await fetchAgreementById(supabase, agreementId);
      if (!existing) {
        res.status(404).json({ error: 'Acordo não encontrado.' });
        return;
      }
      if (existing.cancelled) {
        res.status(409).json({ error: 'Este acordo já está cancelado.' });
        return;
      }

      const cleanDate = (cancelledAt || getTodayISO()).slice(0, 10);
      const now = getNowISO();
      const preservedPaid = existing.installments.filter((i) => i.status === 'PAGA').length;
      const cancelledCount = existing.installments.length - preservedPaid;

      const { error: instErr } = await supabase
        .from('installments')
        .update({ status: 'CANCELADA' })
        .eq('agreement_id', agreementId)
        .neq('status', 'PAGA');
      if (instErr) throw instErr;

      const { error: agErr } = await supabase
        .from('agreements')
        .update({
          cancelled: true,
          cancelled_at: cleanDate,
          cancellation_reason: reason.trim(),
          status: 'CANCELADO',
          updated_at: now,
        })
        .eq('id', agreementId);
      if (agErr) throw agErr;

      const logEntry: AuditEntry = {
        id: generateId('log'),
        timestamp: now,
        action: 'CANCELAMENTO',
        description: `Acordo cancelado em ${formatDateBR(cleanDate)}. Motivo: ${reason.trim()}. (${cancelledCount} parcela(s) removida(s) da previsão; ${preservedPaid} paga(s) preservada(s)).`,
      };
      await supabase
        .from('agreement_audit_logs')
        .insert(mapAuditToRow(agreementId, logEntry));

      const updated = await fetchAgreementById(supabase, agreementId);
      res.json({ agreement: updated });
    } catch (err) {
      console.error('POST cancel agreement error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.post('/api/agreements/:id/return', async (req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      const agreementId = req.params.id;
      const { returnedAt, reason } = req.body as {
        returnedAt?: string;
        reason?: string;
      };
      if (!reason || reason.trim().length < 5) {
        res.status(400).json({ error: 'Informe o motivo da devolução.' });
        return;
      }

      const existing = await fetchAgreementById(supabase, agreementId);
      if (!existing) {
        res.status(404).json({ error: 'Acordo não encontrado.' });
        return;
      }
      if (existing.returned) {
        res.status(409).json({ error: 'Este contrato já foi registrado como devolvido.' });
        return;
      }

      const cleanDate = (returnedAt || getTodayISO()).slice(0, 10);
      const now = getNowISO();
      const preservedPaid = existing.installments.filter((i) => i.status === 'PAGA').length;
      const removedCount = existing.installments.length - preservedPaid;

      const { error: instErr } = await supabase
        .from('installments')
        .update({ status: 'CANCELADA' })
        .eq('agreement_id', agreementId)
        .neq('status', 'PAGA');
      if (instErr) throw instErr;

      const { error: agErr } = await supabase
        .from('agreements')
        .update({
          returned: true,
          returned_at: cleanDate,
          return_reason: reason.trim(),
          status: 'DEVOLVIDO',
          updated_at: now,
        })
        .eq('id', agreementId);
      if (agErr) throw agErr;

      const logEntry: AuditEntry = {
        id: generateId('log'),
        timestamp: now,
        action: 'DEVOLUCAO',
        description: `Contrato registrado como devolvido em ${formatDateBR(cleanDate)}. Motivo: ${reason.trim()}. (${removedCount} parcela(s) em aberto retirada(s) da previsão; ${preservedPaid} paga(s) preservada(s)).`,
      };
      await supabase
        .from('agreement_audit_logs')
        .insert(mapAuditToRow(agreementId, logEntry));

      const updated = await fetchAgreementById(supabase, agreementId);
      res.json({ agreement: updated });
    } catch (err) {
      console.error('POST return agreement error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.post('/api/backup/sync', async (req, res) => {
    const creds = getSupabaseCredentials();
    if (!creds) {
      res.status(503).json({
        error:
          'SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não estão configuradas nas variáveis de ambiente do servidor.',
      });
      return;
    }
    if (creds.rawUrlInvalid) {
      res.status(400).json({ error: creds.rawUrlInvalid });
      return;
    }
    const supabase = getSupabase()!;
    try {
      const { agreements } = req.body as { agreements?: Agreement[] };
      if (!Array.isArray(agreements)) {
        res.status(400).json({ error: 'Lista de acordos inválida.' });
        return;
      }

      if (agreements.length > 0) {
        const today = getTodayISO();
        const normalized = agreements.map((a) => normalizeAgreementStatuses(a, today));

        const { error: agErr } = await supabase
          .from('agreements')
          .upsert(normalized.map(mapAgreementToRow), { onConflict: 'id' });
        if (agErr) {
          res.status(500).json({ error: diagnoseSupabaseError(agErr, creds.keyLooksLikeAnon) });
          return;
        }

        const instRows = normalized.flatMap((a) =>
          a.installments.map((inst) => mapInstallmentToRow({ ...inst, agreementId: a.id })),
        );
        if (instRows.length > 0) {
          const { error: instErr } = await supabase
            .from('installments')
            .upsert(instRows, { onConflict: 'id' });
          if (instErr) {
            res.status(500).json({ error: diagnoseSupabaseError(instErr, creds.keyLooksLikeAnon) });
            return;
          }
        }

        const logRows = normalized.flatMap((a) =>
          (a.auditLog || []).map((entry) => mapAuditToRow(a.id, entry)),
        );
        if (logRows.length > 0) {
          const { error: logErr } = await supabase
            .from('agreement_audit_logs')
            .upsert(logRows, { onConflict: 'id' });
          if (logErr) {
            res.status(500).json({ error: diagnoseSupabaseError(logErr, creds.keyLooksLikeAnon) });
            return;
          }
        }
      }

      const merged = await fetchAllAgreements(supabase);
      res.json({ agreements: merged, syncedCount: agreements.length });
    } catch (err) {
      console.error('POST /api/backup/sync error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.post('/api/backup/restore', async (req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      const { agreements } = req.body as { agreements?: Agreement[] };
      if (!Array.isArray(agreements)) {
        res.status(400).json({ error: 'Lista de acordos inválida.' });
        return;
      }
      await replaceAllAgreementsInSupabase(supabase, agreements);
      const fresh = await fetchAllAgreements(supabase);
      res.json({ agreements: fresh });
    } catch (err) {
      console.error('POST /api/backup/restore error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.post('/api/backup/clear', async (_req, res) => {
    const creds = getSupabaseCredentials();
    const supabase = getSupabase();
    if (!supabase || !creds) {
      res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      return;
    }
    try {
      await replaceAllAgreementsInSupabase(supabase, []);
      res.json({ agreements: [] });
    } catch (err) {
      console.error('POST /api/backup/clear error:', err);
      res.status(500).json({
        error: diagnoseSupabaseError(
          err instanceof Error
            ? { message: err.message }
            : (err as { code?: string; message?: string }),
          creds.keyLooksLikeAnon,
        ),
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Rota da API não encontrada.' });
  });

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: number }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : 'Erro interno no servidor da API.';
    res.status(status).json({ error: message });
  });

  return app;
}
