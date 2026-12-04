export type AppRole = 'ADMIN' | 'BENDAHARA' | 'MEMBER';
export type ProgramType = 'ARISAN' | 'TABUNGAN' | 'ARISAN_TABUNGAN';
export type ProgramStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
export type PayoutMethod = 'FULL_POT' | 'SPLIT_POT' | 'FIXED_PAYOUT';
export type PaymentMethod = 'TRANSFER' | 'CASH';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'CANCELLED';
export type DrawStatus = 'DRAFT' | 'EXECUTED' | 'APPROVED' | 'CANCELLED';
export type PayoutType = 'ARISAN_WIN' | 'SAVINGS_WITHDRAWAL' | 'TRIP_DISBURSEMENT';
export type PayoutStatus = 'PENDING' | 'DISBURSED' | 'CANCELLED';
export type FundBucket = 'ARISAN' | 'SAVINGS' | 'CONSUMPTION' | 'OPERATIONAL';
export type LedgerDirection = 'CREDIT' | 'DEBIT';

export type LedgerCategory =
  | 'ARISAN_CONTRIBUTION'
  | 'ARISAN_PAYOUT'
  | 'ARISAN_TO_SAVINGS_DEDUCTION'
  | 'SAVINGS_DEPOSIT'
  | 'SAVINGS_WITHDRAWAL'
  | 'CONSUMPTION_FEE'
  | 'CONSUMPTION_EXPENSE'
  | 'ADJUSTMENT'
  | 'REFUND'
  | 'REVERSAL';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  role: AppRole;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BankAccountInfo {
  bank_name: string;
  account_number: string;
  account_holder: string;
  notes?: string;
}

export interface AppSettings {
  id: number;
  family_name: string;
  bank_accounts: BankAccountInfo[];
  announcement: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface Member {
  id: string;
  full_name: string;
  nickname: string | null;
  phone: string | null;
  notes: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Program {
  id: string;
  name: string;
  description: string | null;
  type: ProgramType;
  status: ProgramStatus;
  start_date: string;
  trip_target_month: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProgramSettings {
  program_id: string;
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
  created_at: string;
  updated_at: string;
}

export interface ProgramMember {
  id: string;
  program_id: string;
  member_id: string;
  slot_number: number;
  slot_label: string;
  has_won: boolean;
  won_period: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContributionSchedule {
  id: string;
  program_id: string;
  program_member_id: string;
  period_number: number;
  period_label: string;
  due_date: string;
  arisan_due: number;
  savings_due: number;
  consumption_due: number;
  total_due: number;
  amount_paid: number;
  status: PaymentStatus;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  program_id: string;
  schedule_id: string;
  program_member_id: string;
  payment_method: PaymentMethod;
  amount_paid: number;
  proof_path: string | null;
  notes: string | null;
  status: PaymentStatus;
  idempotency_key: string;
  recorded_by: string;
  verified_by: string | null;
  verified_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface SavingsAccount {
  id: string;
  program_id: string;
  program_member_id: string;
  opening_balance: number;
  total_regular_deposited: number;
  total_win_deduction_deposited: number;
  total_withdrawn: number;
  current_balance: number;
  updated_at: string;
}

export interface FinancialLedgerEntry {
  id: string;
  program_id: string;
  program_member_id: string | null;
  period_number: number | null;
  fund_bucket: FundBucket;
  category: LedgerCategory;
  direction: LedgerDirection;
  amount: number;
  reference_type: string;
  reference_id: string;
  reversal_of_id: string | null;
  description: string;
  created_by: string;
  verified_by: string;
  created_at: string;
}

export interface DrawRound {
  id: string;
  program_id: string;
  period_number: number;
  period_label: string;
  status: DrawStatus;
  total_pot_amount: number;
  winner_count: number;
  random_seed_hash: string | null;
  executed_by: string | null;
  executed_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface DrawWinner {
  id: string;
  draw_round_id: string;
  program_member_id: string;
  win_order: number;
  gross_amount: number;
  savings_deduction: number;
  net_payout_amount: number;
  created_at: string;
}

export interface Payout {
  id: string;
  program_id: string;
  program_member_id: string | null;
  payout_type: PayoutType;
  draw_winner_id: string | null;
  gross_amount: number;
  savings_deduction: number;
  net_amount: number;
  payment_method: PaymentMethod;
  proof_path: string | null;
  notes: string | null;
  status: PayoutStatus;
  disbursed_by: string | null;
  disbursed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConsumptionExpense {
  id: string;
  program_id: string;
  period_number: number | null;
  expense_date: string;
  amount: number;
  recipient_or_note: string;
  proof_path: string | null;
  recorded_by: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}
