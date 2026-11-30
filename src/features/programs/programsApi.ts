import { supabase } from '@/lib/supabase';
import type {
  PayoutMethod,
  Program,
  ProgramMember,
  ProgramSettings,
  ProgramStatus,
  ProgramType,
} from '@/types/database';

export interface ProgramWithSettings extends Program {
  program_settings: ProgramSettings | null;
}

export async function fetchPrograms(): Promise<ProgramWithSettings[]> {
  const { data, error } = await supabase
    .from('programs')
    .select('*, program_settings(*)')
    .order('start_date', { ascending: false });

  if (error) throw new Error(error.message);

  return ((data ?? []) as Array<Program & { program_settings: ProgramSettings | ProgramSettings[] | null }>).map(
    (row) => ({
      ...row,
      program_settings: Array.isArray(row.program_settings)
        ? (row.program_settings[0] ?? null)
        : row.program_settings,
    }),
  );
}

export async function fetchProgramMembers(programId: string): Promise<ProgramMember[]> {
  const { data, error } = await supabase
    .from('program_members')
    .select('*')
    .eq('program_id', programId)
    .order('slot_number', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as ProgramMember[];
}

export interface CreateProgramPayload {
  name: string;
  description?: string;
  type: ProgramType;
  start_date: string;
  trip_target_month?: string | null;
  settings: {
    arisan_amount: number;
    savings_amount: number;
    consumption_amount: number;
    total_periods: number;
    winners_per_period: number;
    payout_method: PayoutMethod;
    fixed_payout_amount: number | null;
    winner_savings_deduction: number;
    allow_repeat_winner: boolean;
    require_all_paid_for_draw: boolean;
    due_day: number;
    savings_goal_label: string;
  };
}

export async function createProgramWithSettings(payload: CreateProgramPayload): Promise<Program> {
  const { data: program, error: progErr } = await supabase
    .from('programs')
    .insert({
      name: payload.name.trim(),
      description: payload.description?.trim() || null,
      type: payload.type,
      status: 'DRAFT' as ProgramStatus,
      start_date: payload.start_date,
      trip_target_month: payload.trip_target_month || null,
    })
    .select('*')
    .single();

  if (progErr || !program) throw new Error(progErr?.message || 'Gagal membuat program.');

  const { error: settingsErr } = await supabase.from('program_settings').insert({
    program_id: (program as Program).id,
    ...payload.settings,
  });

  if (settingsErr) throw new Error(settingsErr.message);
  return program as Program;
}

export async function updateProgramAndSettings(
  programId: string,
  programPatch: Partial<Pick<Program, 'name' | 'description' | 'status' | 'start_date' | 'trip_target_month'>>,
  settingsPatch: Partial<Omit<ProgramSettings, 'program_id' | 'created_at' | 'updated_at'>>,
): Promise<void> {
  if (Object.keys(programPatch).length > 0) {
    const { error } = await supabase.from('programs').update(programPatch).eq('id', programId);
    if (error) throw new Error(error.message);
  }
  if (Object.keys(settingsPatch).length > 0) {
    const { error } = await supabase
      .from('program_settings')
      .update(settingsPatch)
      .eq('program_id', programId);
    if (error) throw new Error(error.message);
  }
}

export async function addProgramMemberSlot(input: {
  program_id: string;
  member_id: string;
  slot_number: number;
  slot_label: string;
}): Promise<ProgramMember> {
  const { data, error } = await supabase
    .from('program_members')
    .insert(input)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as ProgramMember;
}

export async function removeProgramMemberSlot(id: string): Promise<void> {
  const { error } = await supabase.from('program_members').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function generateProgramSchedulesRpc(
  programId: string,
): Promise<{ created_schedules: number; created_savings_accounts: number }> {
  const { data, error } = await supabase.rpc('generate_program_schedules', {
    p_program_id: programId,
  });
  if (error) throw new Error(error.message);
  return data as { created_schedules: number; created_savings_accounts: number };
}
