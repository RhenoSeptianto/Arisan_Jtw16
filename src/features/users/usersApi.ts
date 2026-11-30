import { supabase } from '@/lib/supabase';
import type { AppRole, Profile } from '@/types/database';

export async function fetchAllProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('role', { ascending: true })
    .order('username', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as Profile[];
}

export async function adminCreateUserRpc(input: {
  username: string;
  fullName: string;
  role: AppRole;
  password: string;
  phone?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('admin_create_user', {
    p_username: input.username.trim(),
    p_full_name: input.fullName.trim(),
    p_role: input.role,
    p_password: input.password,
    p_phone: input.phone?.trim() || null,
  });

  if (error) throw new Error(error.message);
  return data as string;
}

export async function adminUpdateUserRpc(input: {
  userId: string;
  fullName: string;
  role: AppRole;
  isActive: boolean;
  phone?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('admin_update_user', {
    p_user_id: input.userId,
    p_full_name: input.fullName.trim(),
    p_role: input.role,
    p_is_active: input.isActive,
    p_phone: input.phone?.trim() || null,
  });

  if (error) throw new Error(error.message);
}

export async function adminResetUserPasswordRpc(input: {
  userId: string;
  newPassword: string;
}): Promise<void> {
  const { error } = await supabase.rpc('admin_reset_user_password', {
    p_user_id: input.userId,
    p_new_password: input.newPassword,
  });

  if (error) throw new Error(error.message);
}
