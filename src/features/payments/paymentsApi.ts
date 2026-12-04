import { supabase } from '@/lib/supabase';
import type { ContributionSchedule, Payment, PaymentMethod } from '@/types/database';

export interface ScheduleWithMemberAndPayment extends ContributionSchedule {
  program_members: { slot_label: string; slot_number: number } | null;
  payments: Array<
    Payment & {
      verifier?: { full_name: string } | null;
    }
  >;
}

export interface TreasurerCollectionRow {
  program_id: string;
  treasurer_id: string;
  treasurer_name: string;
  payment_method: PaymentMethod;
  transaction_count: number;
  total_collected: number;
}

export async function fetchSchedulesByPeriod(
  programId: string,
  periodNumber: number,
): Promise<ScheduleWithMemberAndPayment[]> {
  const { data, error } = await supabase
    .from('contribution_schedules')
    .select(
      `
      *,
      program_members(slot_label, slot_number),
      payments(*, verifier:profiles!payments_verified_by_fkey(full_name))
    `,
    )
    .eq('program_id', programId)
    .eq('period_number', periodNumber)
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);

  return ((data ?? []) as ScheduleWithMemberAndPayment[]).sort(
    (a, b) => (a.program_members?.slot_number ?? 0) - (b.program_members?.slot_number ?? 0),
  );
}

export async function fetchAllSchedules(programId: string): Promise<ScheduleWithMemberAndPayment[]> {
  const { data, error } = await supabase
    .from('contribution_schedules')
    .select(
      `
      *,
      program_members(slot_label, slot_number),
      payments(*, verifier:profiles!payments_verified_by_fkey(full_name))
    `,
    )
    .eq('program_id', programId)
    .order('period_number', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as ScheduleWithMemberAndPayment[];
}

export async function fetchTreasurerSummary(programId: string): Promise<TreasurerCollectionRow[]> {
  const { data, error } = await supabase
    .from('v_treasurer_collection_summary')
    .select('*')
    .eq('program_id', programId)
    .order('treasurer_name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as TreasurerCollectionRow[];
}

export async function recordPaymentAndVerifyRpc(input: {
  scheduleId: string;
  paymentMethod: PaymentMethod;
  idempotencyKey: string;
  amount?: number;
  proofPath?: string | null;
  notes?: string;
}): Promise<{
  payment_id: string;
  amount_paid: number;
  total_paid_so_far?: number;
  remaining_due?: number;
  is_fully_paid?: boolean;
  idempotent_hit: boolean;
}> {
  const { data, error } = await supabase.rpc('record_payment_and_verify', {
    p_schedule_id: input.scheduleId,
    p_payment_method: input.paymentMethod,
    p_idempotency_key: input.idempotencyKey,
    p_proof_path: input.proofPath ?? null,
    p_notes: input.notes?.trim() || null,
    p_amount: input.amount ? Math.trunc(input.amount) : null,
  });

  if (error) throw new Error(error.message);
  return data as {
    payment_id: string;
    amount_paid: number;
    total_paid_so_far?: number;
    remaining_due?: number;
    is_fully_paid?: boolean;
    idempotent_hit: boolean;
  };
}
