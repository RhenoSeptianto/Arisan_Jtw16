import type { PayoutMethod } from '@/types/database';

export interface ArisanSimulationInput {
  memberCount: number;
  arisanAmount: number;
  savingsAmount: number;
  consumptionAmount: number;
  winnersPerPeriod: number;
  totalPeriods: number;
  payoutMethod: PayoutMethod;
  fixedPayoutAmount?: number | null;
  winnerSavingsDeduction: number;
  allowRepeatWinner: boolean;
  /** Misal 10 untuk proyeksi target Jalan-Jalan bulan Oktober (pertemuan ke-10) */
  tripTargetPeriod?: number;
}

export interface ArisanSimulationResult {
  totalDuePerMemberPerPeriod: number;
  totalArisanPotPerPeriod: number;
  totalSavingsPerPeriod: number;
  totalConsumptionPerPeriod: number;
  grossPayoutPerWinner: number;
  netPayoutPerWinner: number;
  totalPayoutPerPeriod: number;
  totalWinnerSlots: number;
  projectedSavingsAtTripTarget: number;
  projectedSavingsFullCycle: number;
  projectedSavingsPerMemberFullCycle: number;
  errors: string[];
  warnings: string[];
  isValid: boolean;
}

/**
 * Helper murni (integer-only Rupiah) untuk Live Preview di halaman Pengaturan Program Admin.
 * Validasi final dan pencatatan tetap dieksekusi di sisi PostgreSQL.
 */
export function simulateArisanProgram(input: ArisanSimulationInput): ArisanSimulationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const memberCount = Math.max(0, Math.trunc(input.memberCount));
  const arisanAmount = Math.max(0, Math.trunc(input.arisanAmount));
  const savingsAmount = Math.max(0, Math.trunc(input.savingsAmount));
  const consumptionAmount = Math.max(0, Math.trunc(input.consumptionAmount));
  const winnersPerPeriod = Math.max(0, Math.trunc(input.winnersPerPeriod));
  const totalPeriods = Math.max(0, Math.trunc(input.totalPeriods));
  const winnerSavingsDeduction = Math.max(0, Math.trunc(input.winnerSavingsDeduction));

  if (memberCount <= 0) errors.push('Jumlah anggota minimal 1 orang.');
  if (totalPeriods <= 0) errors.push('Jumlah pertemuan minimal 1 periode.');
  if (winnersPerPeriod <= 0 && arisanAmount > 0) {
    errors.push('Jumlah pemenang per pertemuan minimal 1 orang jika ada iuran arisan.');
  }

  const totalDuePerMemberPerPeriod = arisanAmount + savingsAmount + consumptionAmount;
  const totalArisanPotPerPeriod = memberCount * arisanAmount;
  const totalSavingsPerPeriod = memberCount * savingsAmount;
  const totalConsumptionPerPeriod = memberCount * consumptionAmount;

  let grossPayoutPerWinner = 0;

  if (winnersPerPeriod > 0 && arisanAmount > 0) {
    if (input.payoutMethod === 'FULL_POT') {
      if (winnersPerPeriod !== 1) {
        errors.push('Metode Full Pot hanya berlaku untuk 1 pemenang per pertemuan.');
      }
      grossPayoutPerWinner = totalArisanPotPerPeriod;
    } else if (input.payoutMethod === 'SPLIT_POT') {
      if (totalArisanPotPerPeriod % winnersPerPeriod !== 0) {
        errors.push(
          `Dana arisan (Rp${totalArisanPotPerPeriod.toLocaleString('id-ID')}) tidak habis dibagi bulat untuk ${winnersPerPeriod} pemenang.`,
        );
      }
      grossPayoutPerWinner = Math.floor(totalArisanPotPerPeriod / winnersPerPeriod);
    } else if (input.payoutMethod === 'FIXED_PAYOUT') {
      const fixed = Math.max(0, Math.trunc(input.fixedPayoutAmount ?? 0));
      if (fixed <= 0) {
        errors.push('Nominal hadiah tetap (Fixed Payout) harus lebih dari Rp0.');
      }
      if (fixed * winnersPerPeriod > totalArisanPotPerPeriod) {
        errors.push(
          'Total hadiah Fixed Payout melebihi dana arisan yang terkumpul per pertemuan.',
        );
      }
      grossPayoutPerWinner = fixed;
    }
  }

  if (grossPayoutPerWinner > 0 && winnerSavingsDeduction >= grossPayoutPerWinner) {
    errors.push('Potongan tabungan pemenang harus lebih kecil dari hadiah bruto per pemenang.');
  }

  const netPayoutPerWinner = Math.max(0, grossPayoutPerWinner - winnerSavingsDeduction);
  const totalPayoutPerPeriod = grossPayoutPerWinner * winnersPerPeriod;
  const totalWinnerSlots = winnersPerPeriod * totalPeriods;

  if (memberCount > 0 && totalWinnerSlots > 0) {
    if (totalWinnerSlots < memberCount) {
      warnings.push(
        `Total slot pemenang (${totalWinnerSlots}) lebih sedikit dari jumlah anggota (${memberCount}). Tidak semua anggota kebagian menang dalam 1 putaran.`,
      );
    } else if (totalWinnerSlots > memberCount && !input.allowRepeatWinner) {
      errors.push(
        `Total slot pemenang (${totalWinnerSlots}) melebihi jumlah anggota (${memberCount}) sementara aturan pemenang berulang belum diaktifkan.`,
      );
    }
  }

  const tripPeriod = Math.min(totalPeriods, Math.max(0, Math.trunc(input.tripTargetPeriod ?? 10)));
  const winnersByTripPeriod = Math.min(memberCount, winnersPerPeriod * tripPeriod);
  const projectedSavingsAtTripTarget =
    totalSavingsPerPeriod * tripPeriod + winnersByTripPeriod * winnerSavingsDeduction;

  const winnersFullCycle = input.allowRepeatWinner
    ? totalWinnerSlots
    : Math.min(memberCount, totalWinnerSlots);
  const projectedSavingsFullCycle =
    totalSavingsPerPeriod * totalPeriods + winnersFullCycle * winnerSavingsDeduction;

  const projectedSavingsPerMemberFullCycle =
    savingsAmount * totalPeriods + (winnersFullCycle >= memberCount ? winnerSavingsDeduction : 0);

  return {
    totalDuePerMemberPerPeriod,
    totalArisanPotPerPeriod,
    totalSavingsPerPeriod,
    totalConsumptionPerPeriod,
    grossPayoutPerWinner,
    netPayoutPerWinner,
    totalPayoutPerPeriod,
    totalWinnerSlots,
    projectedSavingsAtTripTarget,
    projectedSavingsFullCycle,
    projectedSavingsPerMemberFullCycle,
    errors,
    warnings,
    isValid: errors.length === 0,
  };
}
