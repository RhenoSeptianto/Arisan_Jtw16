import { supabase } from '@/lib/supabase';
import type { FinancialLedgerEntry, PaymentMethod, PayoutType } from '@/types/database';

export interface SavingsReconciliationRow {
  program_id: string;
  program_member_id: string;
  slot_label: string;
  opening_balance: number;
  total_regular_deposited: number;
  total_win_deduction_deposited: number;
  total_withdrawn: number;
  account_balance: number;
  ledger_computed_balance: number;
  discrepancy: number;
}

export async function fetchSavingsReconciliation(
  programId: string,
): Promise<SavingsReconciliationRow[]> {
  const { data, error } = await supabase
    .from('v_savings_reconciliation')
    .select('*')
    .eq('program_id', programId)
    .order('slot_label', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as SavingsReconciliationRow[];
}

export async function fetchMemberSavingsHistory(
  programId: string,
  programMemberId: string,
): Promise<FinancialLedgerEntry[]> {
  const { data, error } = await supabase
    .from('financial_ledger')
    .select('*')
    .eq('program_id', programId)
    .eq('program_member_id', programMemberId)
    .eq('fund_bucket', 'SAVINGS')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as FinancialLedgerEntry[];
}

export async function disburseSavingsRpc(input: {
  programId: string;
  programMemberId: string;
  amount: number;
  payoutType: PayoutType;
  paymentMethod: PaymentMethod;
  proofPath?: string | null;
  notes?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('disburse_savings', {
    p_program_id: input.programId,
    p_program_member_id: input.programMemberId,
    p_amount: Math.trunc(input.amount),
    p_payout_type: input.payoutType,
    p_payment_method: input.paymentMethod,
    p_proof_path: input.proofPath ?? null,
    p_notes: input.notes?.trim() || null,
  });

  if (error) throw new Error(error.message);
  return data as string;
}
