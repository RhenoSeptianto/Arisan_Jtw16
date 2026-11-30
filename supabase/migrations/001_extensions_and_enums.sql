-- ============================================================================
-- 001_extensions_and_enums.sql
-- Arisan JTW 16 Family — Extensions & Domain ENUMs (Idempotent)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE public.app_role AS ENUM ('ADMIN', 'BENDAHARA', 'MEMBER');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'program_type') THEN
    CREATE TYPE public.program_type AS ENUM ('ARISAN', 'TABUNGAN', 'ARISAN_TABUNGAN');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'program_status') THEN
    CREATE TYPE public.program_status AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'ARCHIVED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payout_method') THEN
    CREATE TYPE public.payout_method AS ENUM ('FULL_POT', 'SPLIT_POT', 'FIXED_PAYOUT');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_method') THEN
    CREATE TYPE public.payment_method AS ENUM ('TRANSFER', 'CASH');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_status') THEN
    CREATE TYPE public.payment_status AS ENUM ('UNPAID', 'PENDING', 'VERIFIED', 'REJECTED', 'CANCELLED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'draw_status') THEN
    CREATE TYPE public.draw_status AS ENUM ('DRAFT', 'EXECUTED', 'APPROVED', 'CANCELLED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payout_type') THEN
    CREATE TYPE public.payout_type AS ENUM ('ARISAN_WIN', 'SAVINGS_WITHDRAWAL', 'TRIP_DISBURSEMENT');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payout_status') THEN
    CREATE TYPE public.payout_status AS ENUM ('PENDING', 'DISBURSED', 'CANCELLED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fund_bucket') THEN
    CREATE TYPE public.fund_bucket AS ENUM ('ARISAN', 'SAVINGS', 'CONSUMPTION', 'OPERATIONAL');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ledger_direction') THEN
    CREATE TYPE public.ledger_direction AS ENUM ('CREDIT', 'DEBIT');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ledger_category') THEN
    CREATE TYPE public.ledger_category AS ENUM (
      'ARISAN_CONTRIBUTION',
      'ARISAN_PAYOUT',
      'ARISAN_TO_SAVINGS_DEDUCTION',
      'SAVINGS_DEPOSIT',
      'SAVINGS_WITHDRAWAL',
      'CONSUMPTION_FEE',
      'CONSUMPTION_EXPENSE',
      'ADJUSTMENT',
      'REFUND',
      'REVERSAL'
    );
  END IF;
END $$;
