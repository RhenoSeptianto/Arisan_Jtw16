import { supabase } from '@/lib/supabase';
import type { Member } from '@/types/database';

export interface MemberInput {
  full_name: string;
  nickname?: string;
  phone?: string;
  notes?: string;
}

export async function fetchMembers(): Promise<Member[]> {
  const { data, error } = await supabase
    .from('members')
    .select('*')
    .order('is_active', { ascending: false })
    .order('full_name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as Member[];
}

export async function createMember(input: MemberInput): Promise<Member> {
  const { data, error } = await supabase
    .from('members')
    .insert({
      full_name: input.full_name.trim(),
      nickname: input.nickname?.trim() || null,
      phone: input.phone?.trim() || null,
      notes: input.notes?.trim() || null,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Member;
}

export async function updateMember(id: string, input: Partial<MemberInput> & { is_active?: boolean }): Promise<Member> {
  const payload: Record<string, unknown> = {};
  if (input.full_name !== undefined) payload.full_name = input.full_name.trim();
  if (input.nickname !== undefined) payload.nickname = input.nickname.trim() || null;
  if (input.phone !== undefined) payload.phone = input.phone.trim() || null;
  if (input.notes !== undefined) payload.notes = input.notes.trim() || null;
  if (input.is_active !== undefined) payload.is_active = input.is_active;

  const { data, error } = await supabase
    .from('members')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Member;
}
