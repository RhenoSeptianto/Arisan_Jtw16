import { supabase } from '@/lib/supabase';
import type { ConsumptionExpense } from '@/types/database';

export interface ConsumptionExpenseWithRecorder extends ConsumptionExpense {
  recorder?: { full_name: string } | null;
}

export async function fetchConsumptionExpenses(
  programId: string,
): Promise<ConsumptionExpenseWithRecorder[]> {
  const { data, error } = await supabase
    .from('consumption_expenses')
    .select('*, recorder:profiles!consumption_expenses_recorded_by_fkey(full_name)')
    .eq('program_id', programId)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as ConsumptionExpenseWithRecorder[];
}

export async function fetchProgramBucketBalances(programId: string): Promise<
  Array<{
    fund_bucket: 'ARISAN' | 'SAVINGS' | 'CONSUMPTION' | 'OPERATIONAL';
    total_credit: number;
    total_debit: number;
    current_balance: number;
  }>
> {
  const { data, error } = await supabase
    .from('v_program_bucket_balances')
    .select('*')
    .eq('program_id', programId);

  if (error) throw new Error(error.message);
  return (data ?? []) as Array<{
    fund_bucket: 'ARISAN' | 'SAVINGS' | 'CONSUMPTION' | 'OPERATIONAL';
    total_credit: number;
    total_debit: number;
    current_balance: number;
  }>;
}

export async function recordConsumptionExpenseRpc(input: {
  programId: string;
  periodNumber: number | null;
  expenseDate: string;
  amount: number;
  recipientOrNote: string;
  proofPath?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc('record_consumption_expense', {
    p_program_id: input.programId,
    p_period_number: input.periodNumber,
    p_expense_date: input.expenseDate,
    p_amount: Math.trunc(input.amount),
    p_recipient_or_note: input.recipientOrNote.trim(),
    p_proof_path: input.proofPath ?? null,
  });

  if (error) throw new Error(error.message);
  return data as string;
}
