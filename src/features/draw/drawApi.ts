import { supabase } from '@/lib/supabase';
import type { DrawRound, DrawWinner, PaymentMethod, Payout } from '@/types/database';

export interface DrawPeriodSummary {
  period_number: number;
  period_label: string;
  total_members: number;
  paid_count: number;
  unpaid_count: number;
  verified_arisan_pot: number;
}

export interface DrawWinnerWithDetails extends DrawWinner {
  program_members: { slot_label: string; slot_number: number } | null;
  payouts: Payout | null;
}

export interface DrawRoundWithDetails extends DrawRound {
  draw_winners: DrawWinnerWithDetails[];
  executor?: { full_name: string } | null;
}

export async function fetchDrawPeriodSummaries(programId: string): Promise<DrawPeriodSummary[]> {
  const { data, error } = await supabase
    .from('contribution_schedules')
    .select('period_number, period_label, status, arisan_due')
    .eq('program_id', programId)
    .order('period_number', { ascending: true });

  if (error) throw new Error(error.message);

  const map = new Map<number, DrawPeriodSummary>();
  for (const row of data ?? []) {
    const existing = map.get(row.period_number) ?? {
      period_number: row.period_number,
      period_label: row.period_label,
      total_members: 0,
      paid_count: 0,
      unpaid_count: 0,
      verified_arisan_pot: 0,
    };
    existing.total_members += 1;
    if (row.status === 'VERIFIED') {
      existing.paid_count += 1;
      existing.verified_arisan_pot += Number(row.arisan_due);
    } else {
      existing.unpaid_count += 1;
    }
    map.set(row.period_number, existing);
  }

  return Array.from(map.values()).sort((a, b) => a.period_number - b.period_number);
}

export async function fetchDrawRounds(programId: string): Promise<DrawRoundWithDetails[]> {
  const { data, error } = await supabase
    .from('draw_rounds')
    .select(
      `
      *,
      executor:profiles!draw_rounds_executed_by_fkey(full_name),
      draw_winners(
        *,
        program_members(slot_label, slot_number),
        payouts(*)
      )
    `,
    )
    .eq('program_id', programId)
    .order('period_number', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const winners = ((row.draw_winners as Array<Record<string, unknown>>) ?? [])
      .map((w) => ({
        ...(w as unknown as DrawWinner),
        program_members: w.program_members as { slot_label: string; slot_number: number } | null,
        payouts: Array.isArray(w.payouts)
          ? ((w.payouts[0] as Payout | undefined) ?? null)
          : (w.payouts as Payout | null),
      }))
      .sort((a, b) => a.win_order - b.win_order);

    return {
      ...(row as unknown as DrawRound),
      executor: row.executor as { full_name: string } | null,
      draw_winners: winners,
    };
  });
}

export async function executeArisanDrawRpc(programId: string, periodNumber: number) {
  const { data, error } = await supabase.rpc('execute_arisan_draw', {
    p_program_id: programId,
    p_period_number: periodNumber,
  });
  if (error) throw new Error(error.message);
  return data as {
    draw_round_id: string;
    period_label: string;
    random_seed_hash: string;
    winners: Array<{
      win_order: number;
      program_member_id: string;
      label: string;
      gross_amount: number;
      savings_deduction: number;
      net_amount: number;
    }>;
  };
}

export async function recordManualArisanDrawRpc(input: {
  programId: string;
  periodNumber: number;
  winnerMemberIds: string[];
  notes?: string;
}) {
  const { data, error } = await supabase.rpc('record_manual_arisan_draw', {
    p_program_id: input.programId,
    p_period_number: input.periodNumber,
    p_winner_member_ids: input.winnerMemberIds,
    p_notes: input.notes?.trim() || null,
  });
  if (error) throw new Error(error.message);
  return data as {
    draw_round_id: string;
    period_label: string;
    winners: Array<{
      win_order: number;
      program_member_id: string;
      label: string;
      gross_amount: number;
      savings_deduction: number;
      net_amount: number;
    }>;
  };
}

export async function cancelDrawRoundRpc(drawRoundId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_draw_round', {
    p_draw_round_id: drawRoundId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}

export async function disburseWinnerPayoutRpc(input: {
  payoutId: string;
  paymentMethod: PaymentMethod;
  notes?: string;
}): Promise<{ payout_id: string; net_amount: number; savings_deduction_credited: number }> {
  const { data, error } = await supabase.rpc('disburse_winner_payout', {
    p_payout_id: input.payoutId,
    p_payment_method: input.paymentMethod,
    p_proof_path: null,
    p_notes: input.notes?.trim() || null,
  });
  if (error) throw new Error(error.message);
  return data as { payout_id: string; net_amount: number; savings_deduction_credited: number };
}
