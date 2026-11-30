import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Megaphone,
  Plane,
  Sparkles,
} from 'lucide-react';
import { formatIDR } from '@/lib/formatters';

interface AnnouncementBannerProps {
  customAnnouncement?: string | null;
  periodLabel?: string | null;
  paidCount: number;
  totalMembers: number;
  unpaidCount: number;
  savingsBalance: number;
  savingsTarget: number;
  winnerDeduction: number;
  netPayout: number;
}

interface BannerSlide {
  id: string;
  tone: 'navy' | 'amber' | 'emerald';
  tag: string;
  text: string;
}

export function AnnouncementBanner({
  customAnnouncement,
  periodLabel,
  paidCount,
  totalMembers,
  unpaidCount,
  savingsBalance,
  savingsTarget,
  winnerDeduction,
  netPayout,
}: AnnouncementBannerProps) {
  const slides = useMemo<BannerSlide[]>(() => {
    const list: BannerSlide[] = [];

    // 1. Pengumuman khusus dari Admin (mendukung multi-baris di Pengaturan)
    if (customAnnouncement?.trim()) {
      const customLines = customAnnouncement
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      customLines.forEach((line, idx) => {
        list.push({
          id: `custom-${idx}`,
          tone: 'navy',
          tag: 'Pengumuman',
          text: line,
        });
      });
    }

    // 2. Pengingat dinamis kelunasan pertemuan berjalan
    if (totalMembers > 0 && periodLabel) {
      if (unpaidCount === 0) {
        list.push({
          id: 'all-paid',
          tone: 'emerald',
          tag: 'Siap Undi',
          text: `Alhamdulillah! Seluruh ${totalMembers} anggota sudah lunas 100% untuk ${periodLabel}. Pengocokan akhir bulan siap dilaksanakan!`,
        });
      } else {
        list.push({
          id: 'payment-reminder',
          tone: 'amber',
          tag: 'Pengingat Iuran',
          text: `${periodLabel}: ${paidCount}/${totalMembers} sudah lunas (${unpaidCount} belum). Yuk segera transfer dan kirim bukti ke grup WA sebelum hari-H!`,
        });
      }
    }

    // 3. Pengingat semangat Dana Jalan-Jalan Oktober
    if (savingsTarget > 0) {
      const pct = Math.min(100, (savingsBalance / savingsTarget) * 100);
      const pctText = pct > 0 && pct < 10 ? pct.toFixed(1) : String(Math.round(pct));
      list.push({
        id: 'trip-progress',
        tone: 'emerald',
        tag: 'Target Oktober',
        text: `Dana Jalan-Jalan Oktober sudah terkumpul ${formatIDR(savingsBalance)} (${pctText}% dari ${formatIDR(savingsTarget)}). Semangat nabung bareng JTW 16 Family!`,
      });
    }

    // 4. Info otomatis potongan tabungan pemenang
    if (winnerDeduction > 0 && netPayout > 0) {
      list.push({
        id: 'winner-info',
        tone: 'navy',
        tag: 'Info Pemenang',
        text: `Setiap pemenang menerima bersih ${formatIDR(netPayout)}, dan potongan ${formatIDR(winnerDeduction)} otomatis langsung masuk ke saldo tabungan jalan-jalan pribadi.`,
      });
    }

    return list;
  }, [
    customAnnouncement,
    periodLabel,
    paidCount,
    totalMembers,
    unpaidCount,
    savingsBalance,
    savingsTarget,
    winnerDeduction,
    netPayout,
  ]);

  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (index >= slides.length) setIndex(0);
  }, [index, slides.length]);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  if (slides.length === 0) return null;

  const current = slides[index % slides.length];

  const toneStyles =
    current.tone === 'emerald'
      ? {
          border: 'border-l-emerald-600',
          badge: 'bg-emerald-50 text-emerald-700',
          icon: <Plane className="h-4 w-4 shrink-0 text-emerald-600" />,
        }
      : current.tone === 'amber'
        ? {
            border: 'border-l-amber-500',
            badge: 'bg-amber-50 text-amber-700',
            icon: <Clock className="h-4 w-4 shrink-0 text-amber-600" />,
          }
        : {
            border: 'border-l-navy-800',
            badge: 'bg-navy-50 text-navy-800',
            icon:
              current.id === 'winner-info' ? (
                <Sparkles className="h-4 w-4 shrink-0 text-navy-700" />
              ) : (
                <Megaphone className="h-4 w-4 shrink-0 text-navy-700" />
              ),
          };

  return (
    <div
      className={`rounded-2xl border border-slate-200/80 border-l-4 ${toneStyles.border} bg-white px-4 py-3.5 shadow-card transition-all`}
    >
      {/* Baris Atas (Mobile: Badge kiri + Kontrol kanan sejajar presisi; Desktop: menyatu rapi) */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <div className="flex items-center gap-2">
              {toneStyles.icon}
              <span
                className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${toneStyles.badge}`}
              >
                {current.tag}
              </span>
            </div>

            {slides.length > 1 ? (
              <div className="flex shrink-0 items-center gap-0.5 sm:hidden">
                <button
                  type="button"
                  onClick={() => setIndex((prev) => (prev - 1 + slides.length) % slides.length)}
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
                  aria-label="Pengingat sebelumnya"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[26px] text-center text-[11px] font-bold text-slate-400 tabular-nums">
                  {index + 1}/{slides.length}
                </span>
                <button
                  type="button"
                  onClick={() => setIndex((prev) => (prev + 1) % slides.length)}
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
                  aria-label="Pengingat berikutnya"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}
          </div>

          <p className="text-[13px] font-medium leading-relaxed tracking-[-0.01em] text-navy-900 sm:text-sm">
            {current.text}
          </p>
        </div>

        {slides.length > 1 ? (
          <div className="hidden shrink-0 items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev - 1 + slides.length) % slides.length)}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label="Pengingat sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[28px] text-center text-[11px] font-bold text-slate-400 tabular-nums">
              {index + 1}/{slides.length}
            </span>
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev + 1) % slides.length)}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label="Pengingat berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
