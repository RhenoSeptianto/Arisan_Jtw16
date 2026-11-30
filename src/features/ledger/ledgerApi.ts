import { supabase } from '@/lib/supabase';
import type { AuditLog, FinancialLedgerEntry, FundBucket } from '@/types/database';

export interface LedgerEntryWithMeta extends FinancialLedgerEntry {
  program_members?: { slot_label: string } | null;
  verifier?: { full_name: string } | null;
}

export async function fetchFinancialLedger(
  programId: string,
  bucket?: FundBucket | 'ALL',
): Promise<LedgerEntryWithMeta[]> {
  let query = supabase
    .from('financial_ledger')
    .select(
      `
      *,
      program_members(slot_label),
      verifier:profiles!financial_ledger_verified_by_fkey(full_name)
    `,
    )
    .eq('program_id', programId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (bucket && bucket !== 'ALL') {
    query = query.eq('fund_bucket', bucket);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as LedgerEntryWithMeta[];
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) throw new Error(error.message);
  return (data ?? []) as AuditLog[];
}

export async function reverseLedgerEntryRpc(ledgerId: string, reason: string): Promise<string> {
  const { data, error } = await supabase.rpc('reverse_ledger_entry', {
    p_ledger_id: ledgerId,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
  return data as string;
}
