import { formatIDR } from '@/lib/formatters';

export interface WaPaymentSummaryInput {
  programName: string;
  periodLabel: string;
  paidMembers: string[];
  unpaidMembers: string[];
  totalCollected: number;
  savingsBalance: number;
  consumptionBalance: number;
}

/**
 * Menghasilkan teks ringkasan rapi berformat WhatsApp untuk dibagikan Bendahara ke grup WA JTW 16 Family.
 */
export function buildWhatsAppPaymentReport(input: WaPaymentSummaryInput): string {
  const totalCount = input.paidMembers.length + input.unpaidMembers.length;
  const paidList =
    input.paidMembers.length > 0
      ? input.paidMembers.map((name, i) => `${i + 1}. ${name} ✅`).join('\n')
      : '_Belum ada yang lunas_';

  const unpaidList =
    input.unpaidMembers.length > 0
      ? input.unpaidMembers.map((name, i) => `${i + 1}. ${name} ⏳`).join('\n')
      : '_Alhamdulillah semua sudah lunas 100%! Siap diundi!_ 🎉';

  return [
    `*LAPORAN ARISAN JTW 16 FAMILY*`,
    `Program: ${input.programName}`,
    `Pertemuan: *${input.periodLabel}*`,
    `Status Kelunasan: *${input.paidMembers.length}/${totalCount} Lunas*`,
    ``,
    `*Sudah Lunas:*`,
    paidList,
    ``,
    `*Belum Lunas:*`,
    unpaidList,
    ``,
    `*Ringkasan Kas Terkini:*`,
    `• Dana Masuk Periode Ini: ${formatIDR(input.totalCollected)}`,
    `• Total Tabungan Jalan-Jalan: ${formatIDR(input.savingsBalance)}`,
    `• Saldo Kas Konsumsi: ${formatIDR(input.consumptionBalance)}`,
    ``,
    `_Mohon pelunasan paling lambat hari-H sebelum pengocokan. Terima kasih!_`,
  ].join('\n');
}

export interface WaWinnerAnnouncementInput {
  programName: string;
  periodLabel: string;
  modeLabel: string;
  winners: Array<{
    order: number;
    name: string;
    gross: number;
    deduction: number;
    net: number;
  }>;
}

/**
 * Menghasilkan teks pengumuman pemenang arisan yang rapi untuk dibagikan ke grup WA JTW 16 Family.
 */
export function buildWhatsAppWinnerReport(input: WaWinnerAnnouncementInput): string {
  const winnerLines = input.winners.map(
    (w) =>
      `${w.order}. *${w.name}*\n   • Hak Bruto: ${formatIDR(w.gross)}\n   • Potong Tabungan Jalan-Jalan: -${formatIDR(w.deduction)}\n   • *Terima Bersih: ${formatIDR(w.net)}*`,
  );

  return [
    `🎉 *PENGUMUMAN PEMENANG ARISAN JTW 16 FAMILY* 🎉`,
    `Program: ${input.programName}`,
    `Pertemuan: *${input.periodLabel}*`,
    `Metode: ${input.modeLabel}`,
    ``,
    `*Selamat kepada pemenang:*`,
    ...winnerLines,
    ``,
    `_Potongan tabungan otomatis masuk ke saldo Tabungan Jalan-Jalan masing-masing pemenang. Selamat ya!_ 🙌`,
  ].join('\n');
}
