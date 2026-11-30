import { describe, expect, it } from 'vitest';
import { simulateArisanProgram } from './arisanMath';

describe('simulateArisanProgram', () => {
  it('menghitung skema JTW 16 Family Putaran 2027 dengan tepat (24 org, 2 pemenang, potong 500k)', () => {
    const result = simulateArisanProgram({
      memberCount: 24,
      arisanAmount: 100_000,
      savingsAmount: 50_000,
      consumptionAmount: 10_000,
      winnersPerPeriod: 2,
      totalPeriods: 12,
      payoutMethod: 'SPLIT_POT',
      winnerSavingsDeduction: 500_000,
      allowRepeatWinner: false,
      tripTargetPeriod: 10,
    });

    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.totalDuePerMemberPerPeriod).toBe(160_000);
    expect(result.totalArisanPotPerPeriod).toBe(2_400_000);
    expect(result.totalConsumptionPerPeriod).toBe(240_000);
    expect(result.grossPayoutPerWinner).toBe(1_200_000);
    expect(result.netPayoutPerWinner).toBe(700_000);
    expect(result.projectedSavingsAtTripTarget).toBe(22_000_000);
    expect(result.projectedSavingsFullCycle).toBe(26_400_000);
    expect(result.projectedSavingsPerMemberFullCycle).toBe(1_100_000);
  });

  it('mendukung skema fleksibel >24 anggota dengan 1 pemenang (FULL_POT)', () => {
    const result = simulateArisanProgram({
      memberCount: 30,
      arisanAmount: 100_000,
      savingsAmount: 50_000,
      consumptionAmount: 10_000,
      winnersPerPeriod: 1,
      totalPeriods: 30,
      payoutMethod: 'FULL_POT',
      winnerSavingsDeduction: 500_000,
      allowRepeatWinner: false,
      tripTargetPeriod: 10,
    });

    expect(result.isValid).toBe(true);
    expect(result.grossPayoutPerWinner).toBe(3_000_000);
    expect(result.netPayoutPerWinner).toBe(2_500_000);
    expect(result.totalWinnerSlots).toBe(30);
  });

  it('menolak FIXED_PAYOUT jika pengeluaran melebihi dana arisan', () => {
    const result = simulateArisanProgram({
      memberCount: 24,
      arisanAmount: 100_000,
      savingsAmount: 50_000,
      consumptionAmount: 10_000,
      winnersPerPeriod: 2,
      totalPeriods: 12,
      payoutMethod: 'FIXED_PAYOUT',
      fixedPayoutAmount: 1_500_000,
      winnerSavingsDeduction: 500_000,
      allowRepeatWinner: false,
    });

    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.includes('melebihi dana arisan'))).toBe(true);
  });

  it('menolak jika slot pemenang melebihi jumlah anggota tanpa allowRepeatWinner', () => {
    const result = simulateArisanProgram({
      memberCount: 24,
      arisanAmount: 100_000,
      savingsAmount: 50_000,
      consumptionAmount: 10_000,
      winnersPerPeriod: 2,
      totalPeriods: 15,
      payoutMethod: 'SPLIT_POT',
      winnerSavingsDeduction: 500_000,
      allowRepeatWinner: false,
    });

    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.includes('melebihi jumlah anggota'))).toBe(true);
  });
});
