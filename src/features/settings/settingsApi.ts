import { supabase } from '@/lib/supabase';
import type { AppSettings, BankAccountInfo, Profile } from '@/types/database';

export async function fetchAppSettings(): Promise<AppSettings | null> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data as AppSettings | null;
}

export async function updateAppSettings(input: {
  family_name: string;
  announcement: string | null;
  bank_accounts: BankAccountInfo[];
}): Promise<AppSettings> {
  const { data, error } = await supabase
    .from('app_settings')
    .upsert({
      id: 1,
      family_name: input.family_name.trim(),
      announcement: input.announcement?.trim() || null,
      bank_accounts: input.bank_accounts,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as AppSettings;
}

export async function fetchStaffProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .in('role', ['ADMIN', 'BENDAHARA'])
    .order('role', { ascending: true })
    .order('full_name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as Profile[];
}

export async function downloadFullDatabaseBackup(): Promise<string> {
  const tables = [
    'app_settings',
    'members',
    'programs',
    'program_settings',
    'program_members',
    'contribution_schedules',
    'payments',
    'savings_accounts',
    'financial_ledger',
    'draw_rounds',
    'draw_candidates',
    'draw_winners',
    'payouts',
    'consumption_expenses',
    'audit_logs',
  ] as const;

  const snapshot: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    app: 'Arisan JTW 16 Family',
    tables: {},
  };

  const results = await Promise.all(
    tables.map(async (table) => {
      const { data, error } = await supabase.from(table).select('*');
      if (error) throw new Error(`Gagal backup tabel ${table}: ${error.message}`);
      return [table, data ?? []] as const;
    }),
  );

  const tableMap: Record<string, unknown[]> = {};
  for (const [table, rows] of results) {
    tableMap[table] = rows;
  }
  snapshot.tables = tableMap;

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `backup-arisan-jtw16-${dateStamp}.json`;
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return filename;
}

export async function adminResetDatabaseRpc(
  mode: 'TRANSACTIONS_ONLY' | 'FULL_RESET',
  confirmPhrase: string,
): Promise<{ mode: string; message: string }> {
  const { data, error } = await supabase.rpc('admin_reset_database', {
    p_mode: mode,
    p_confirm_phrase: confirmPhrase,
  });

  if (error) throw new Error(error.message);
  return data as { mode: string; message: string };
}
