import { describe, expect, it } from 'vitest';
import { formatIDR } from './formatters';
import { buildWhatsAppPaymentReport, buildWhatsAppWinnerReport } from './waFormatter';

describe('formatIDR', () => {
  it('memformat bilangan bulat Rupiah tanpa desimal', () => {
    expect(formatIDR(160_000)).toBe('Rp160.000');
    expect(formatIDR(1_200_000)).toBe('Rp1.200.000');
    expect(formatIDR(26_400_000)).toBe('Rp26.400.000');
    expect(formatIDR(0)).toBe('Rp0');
  });
});

describe('buildWhatsAppPaymentReport', () => {
  it('menghasilkan ringkasan WA yang rapi untuk grup keluarga', () => {
    const text = buildWhatsAppPaymentReport({
      programName: 'Putaran 2027',
      periodLabel: 'Januari 2027',
      paidMembers: ['Pak Budi', 'Ibu Siti'],
      unpaidMembers: ['Pak Agus'],
      totalCollected: 320_000,
      savingsBalance: 100_000,
      consumptionBalance: 20_000,
    });

    expect(text).toContain('*LAPORAN ARISAN JTW 16 FAMILY*');
    expect(text).toContain('2/3 Lunas');
    expect(text).toContain('Pak Budi ✅');
    expect(text).toContain('Pak Agus ⏳');
    expect(text).toContain('Rp320.000');
  });

  it('menghasilkan pengumuman pemenang WA dengan rincian potongan tabungan', () => {
    const text = buildWhatsAppWinnerReport({
      programName: 'Putaran 2027',
      periodLabel: 'Januari 2027',
      modeLabel: 'Roda Undian',
      winners: [
        { order: 1, name: 'Pak Budi', gross: 1_200_000, deduction: 500_000, net: 700_000 },
      ],
    });

    expect(text).toContain('PENGUMUMAN PEMENANG ARISAN JTW 16 FAMILY');
    expect(text).toContain('*Pak Budi*');
    expect(text).toContain('Rp700.000');
    expect(text).toContain('Rp500.000');
  });
});
