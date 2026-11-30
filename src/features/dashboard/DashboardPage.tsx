import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Dices,
  Plane,
  Sliders,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '@/app/ThemeContext';
import { Badge, Button, Card, CardContent, CardHeader, MoneyDisplay } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchProgramBucketBalances } from '@/features/consumption/consumptionApi';
import { fetchDrawPeriodSummaries, fetchDrawRounds } from '@/features/draw/drawApi';
import { fetchAllSchedules } from '@/features/payments/paymentsApi';
import { fetchProgramMembers, fetchPrograms } from '@/features/programs/programsApi';
import { fetchSavingsReconciliation } from '@/features/savings/savingsApi';
import { fetchAppSettings } from '@/features/settings/settingsApi';
import { simulateArisanProgram } from '@/lib/arisanMath';
import { formatIDR } from '@/lib/formatters';
import { AnnouncementBanner } from './AnnouncementBanner';

export function DashboardPage() {
  const { profile, isAdmin, isStaff } = useAuth();
  const { isDark } = useTheme();

  const { data: appSettings } = useQuery({
    queryKey: ['app_settings'],
    queryFn: fetchAppSettings,
  });

  const { data: programs = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [selectedPersonalMemberId, setSelectedPersonalMemberId] = useState('');
  const [copiedBankIdx, setCopiedBankIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0) {
      const active = programs.find((p) => p.status === 'ACTIVE') ?? programs[0];
      setSelectedProgramId(active.id);
    }
  }, [programs, selectedProgramId]);

  const activeProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) ?? null,
    [programs, selectedProgramId],
  );

  const { data: programMembers = [] } = useQuery({
    queryKey: ['program_members', selectedProgramId],
    queryFn: () => fetchProgramMembers(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: buckets = [] } = useQuery({
    queryKey: ['bucket_balances', selectedProgramId],
    queryFn: () => fetchProgramBucketBalances(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: periods = [] } = useQuery({
    queryKey: ['draw_periods', selectedProgramId],
    queryFn: () => fetchDrawPeriodSummaries(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: drawRounds = [] } = useQuery({
    queryKey: ['draw_rounds', selectedProgramId],
    queryFn: () => fetchDrawRounds(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: savings = [] } = useQuery({
    queryKey: ['savings_reconciliation', selectedProgramId],
    queryFn: () => fetchSavingsReconciliation(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: allSchedules = [] } = useQuery({
    queryKey: ['all_schedules', selectedProgramId],
    queryFn: () => fetchAllSchedules(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const arisanBal = Number(buckets.find((b) => b.fund_bucket === 'ARISAN')?.current_balance ?? 0);
  const savingsBal = Number(buckets.find((b) => b.fund_bucket === 'SAVINGS')?.current_balance ?? 0);
  const consumptionBal = Number(
    buckets.find((b) => b.fund_bucket === 'CONSUMPTION')?.current_balance ?? 0,
  );
  const arisanTotalCollected = Number(
    buckets.find((b) => b.fund_bucket === 'ARISAN')?.total_credit ?? 0,
  );

  const targetSim = useMemo(() => {
    const s = activeProgram?.program_settings;
    if (!s || programMembers.length === 0) return null;
    return simulateArisanProgram({
      memberCount: programMembers.length,
      arisanAmount: s.arisan_amount,
      savingsAmount: s.savings_amount,
      consumptionAmount: s.consumption_amount,
      winnersPerPeriod: s.winners_per_period,
      totalPeriods: s.total_periods,
      payoutMethod: s.payout_method,
      fixedPayoutAmount: s.fixed_payout_amount,
      winnerSavingsDeduction: s.winner_savings_deduction,
      allowRepeatWinner: s.allow_repeat_winner,
      tripTargetPeriod: 10,
    });
  }, [activeProgram, programMembers.length]);

  const tripProgressRaw =
    targetSim && targetSim.projectedSavingsAtTripTarget > 0
      ? Math.min(100, (savingsBal / targetSim.projectedSavingsAtTripTarget) * 100)
      : 0;

  const tripProgressLabel =
    tripProgressRaw > 0 && tripProgressRaw < 10
      ? tripProgressRaw.toFixed(1)
      : Math.round(tripProgressRaw).toString();

  const currentPeriodSummary = useMemo(() => {
    if (periods.length === 0) return null;
    return periods.find((p) => p.unpaid_count > 0) ?? periods[periods.length - 1];
  }, [periods]);

  const chartData = useMemo(
    () =>
      periods.map((p) => ({
        name: `Bln ${p.period_number}`,
        label: p.period_label,
        arisan: p.verified_arisan_pot,
      })),
    [periods],
  );

  const recentWinners = useMemo(
    () =>
      drawRounds
        .filter((r) => r.status !== 'CANCELLED')
        .flatMap((r) =>
          r.draw_winners.map((w) => ({
            id: w.id,
            periodLabel: r.period_label,
            name: w.program_members?.slot_label ?? '—',
            net: w.net_payout_amount,
            status: w.payouts?.status ?? 'PENDING',
          })),
        )
        .slice(0, 6),
    [drawRounds],
  );

  const personalInfo = useMemo(() => {
    if (!selectedPersonalMemberId) return null;
    const pm = programMembers.find((m) => m.id === selectedPersonalMemberId);
    const sav = savings.find((s) => s.program_member_id === selectedPersonalMemberId);
    const mySchedules = allSchedules.filter((s) => s.program_member_id === selectedPersonalMemberId);
    const paidCount = mySchedules.filter((s) => s.status === 'VERIFIED').length;
    return { pm, sav, paidCount, totalPeriods: mySchedules.length };
  }, [selectedPersonalMemberId, programMembers, savings, allSchedules]);

  const needsInitialSetup = isAdmin && periods.length === 0;

  return (
    <div className="space-y-6">
      {/* Header & Pemilih Putaran */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">
            Halo, {profile?.full_name ?? 'Keluarga JTW 16'}
          </h2>
          <p className="text-sm text-slate-500">
            Ringkasan arisan, tabungan jalan-jalan, dan kas konsumsi keluarga.
          </p>
        </div>

        {programs.length > 1 ? (
          <select
            value={selectedProgramId}
            onChange={(e) => setSelectedProgramId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none"
          >
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : activeProgram ? (
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 sm:self-auto">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {activeProgram.name}
          </div>
        ) : null}
      </div>

      {/* Panduan Cepat 3 Langkah untuk Admin saat Putaran Belum Dimulai */}
      {needsInitialSetup ? (
        <Card className="border-emerald-200 bg-emerald-50/50">
          <CardHeader className="border-emerald-200/70">
            <div>
              <h3 className="text-sm font-extrabold text-navy-950">
                Panduan Cepat Memulai Putaran 2027 (3 Langkah Mudah)
              </h3>
              <p className="text-xs text-slate-600">
                Ikuti urutan ini satu kali saja, setelah itu arisan siap jalan setiap bulan.
              </p>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <Link
              to="/members"
              className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-white p-4 transition hover:border-navy-400"
            >
              <div>
                <div className="flex items-center justify-between">
                  <Badge variant="navy">Langkah 1</Badge>
                  {programMembers.length > 0 ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : null}
                </div>
                <p className="mt-2 text-sm font-bold text-navy-950">Masukkan Nama Anggota</p>
                <p className="mt-1 text-xs text-slate-500">
                  Isi daftar 24 anggota keluarga (atau lebih) di menu Daftar Anggota.
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-navy-800">
                Buka Daftar Anggota <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>

            <Link
              to="/programs"
              className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-white p-4 transition hover:border-navy-400"
            >
              <div>
                <Badge variant="navy">Langkah 2</Badge>
                <p className="mt-2 text-sm font-bold text-navy-950">Atur Iuran &amp; Buat Jadwal</p>
                <p className="mt-1 text-xs text-slate-500">
                  Cek nominal iuran, daftarkan anggota, lalu klik &quot;Buat Jadwal Tagihan&quot;.
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-navy-800">
                Buka Atur Arisan <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>

            <Link
              to="/payments"
              className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-white p-4 transition hover:border-navy-400"
            >
              <div>
                <Badge variant="navy">Langkah 3</Badge>
                <p className="mt-2 text-sm font-bold text-navy-950">Catat Bayar &amp; Undi</p>
                <p className="mt-1 text-xs text-slate-500">
                  Bendahara verifikasi TF / Cash. Setelah lunas 100%, Admin bisa langsung undi!
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-navy-800">
                Buka Pembayaran <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {/* Tombol Aksi Cepat untuk Pengurus (Grid 2x2 presisi di HP, 1 baris di Desktop) */}
      {isStaff && !needsInitialSetup ? (
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
          <Link to="/payments" className="sm:w-auto">
            <Button
              variant="primary"
              size="md"
              className="w-full justify-center"
              leftIcon={<CreditCard className="h-4 w-4 shrink-0" />}
            >
              Catat Bayar
            </Button>
          </Link>
          <Link to="/draw" className="sm:w-auto">
            <Button
              variant="emerald"
              size="md"
              className="w-full justify-center"
              leftIcon={<Dices className="h-4 w-4 shrink-0" />}
            >
              Undian Arisan
            </Button>
          </Link>
          {isAdmin ? (
            <>
              <Link to="/members" className="sm:w-auto">
                <Button
                  variant="secondary"
                  size="md"
                  className="w-full justify-center"
                  leftIcon={<UserPlus className="h-4 w-4 shrink-0" />}
                >
                  Daftar Anggota
                </Button>
              </Link>
              <Link to="/programs" className="sm:w-auto">
                <Button
                  variant="secondary"
                  size="md"
                  className="w-full justify-center"
                  leftIcon={<Sliders className="h-4 w-4 shrink-0" />}
                >
                  Atur Arisan
                </Button>
              </Link>
            </>
          ) : null}
        </div>
      ) : null}

      {/* Pengingat & Pengumuman Variatif (Otomatis Berganti + Kontekstual) */}
      <AnnouncementBanner
        customAnnouncement={appSettings?.announcement}
        periodLabel={currentPeriodSummary?.period_label}
        paidCount={currentPeriodSummary?.paid_count ?? 0}
        totalMembers={currentPeriodSummary?.total_members ?? programMembers.length}
        unpaidCount={currentPeriodSummary?.unpaid_count ?? 0}
        savingsBalance={savingsBal}
        savingsTarget={targetSim?.projectedSavingsAtTripTarget ?? 0}
        winnerDeduction={activeProgram?.program_settings?.winner_savings_deduction ?? 0}
        netPayout={targetSim?.netPayoutPerWinner ?? 0}
      />

      {/* KPI Cards (Grid 2x2 presisi di HP, 4 kolom di Desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Card className="transition hover:-translate-y-0.5 hover:shadow-card-hover">
          <CardContent className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-semibold text-slate-500 sm:text-xs">
                Peserta Arisan
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-navy-700 sm:h-9 sm:w-9 sm:rounded-xl">
                <Users className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-lg font-extrabold text-navy-950 tabular-nums sm:mt-3 sm:text-2xl">
              {programMembers.length} Orang
            </p>
            <p className="mt-1 truncate text-[11px] text-slate-500 sm:text-xs">
              {programMembers.filter((m) => m.has_won).length} menang ·{' '}
              {programMembers.filter((m) => !m.has_won).length} belum
            </p>
          </CardContent>
        </Card>

        <Card className="transition hover:-translate-y-0.5 hover:shadow-card-hover">
          <CardContent className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-semibold text-slate-500 sm:text-xs">
                Kas Arisan
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 sm:h-9 sm:w-9 sm:rounded-xl">
                <Wallet className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <MoneyDisplay amount={arisanBal} className="mt-2.5 block text-lg sm:mt-3 sm:text-2xl" />
            <p className="mt-1 truncate text-[11px] text-slate-500 sm:text-xs">
              Masuk: {formatIDR(arisanTotalCollected)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-emerald-200/80 bg-emerald-50/40 transition hover:-translate-y-0.5 hover:shadow-card-hover">
          <CardContent className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-semibold text-emerald-800 sm:text-xs">
                {currentPeriodSummary ? currentPeriodSummary.period_label : 'Status Bulan Ini'}
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 sm:h-9 sm:w-9 sm:rounded-xl">
                <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-lg font-extrabold text-emerald-700 tabular-nums sm:mt-3 sm:text-2xl">
              {currentPeriodSummary
                ? `${currentPeriodSummary.paid_count} / ${currentPeriodSummary.total_members}`
                : '0 / 0'}
            </p>
            <p className="mt-1 truncate text-[11px] text-emerald-700 sm:text-xs">
              {currentPeriodSummary && currentPeriodSummary.unpaid_count === 0 ? (
                <Link to="/draw" className="font-bold hover:underline">
                  Lunas 100%! Undi →
                </Link>
              ) : (
                <Link to="/payments" className="font-semibold hover:underline">
                  {currentPeriodSummary?.unpaid_count ?? 0} belum lunas →
                </Link>
              )}
            </p>
          </CardContent>
        </Card>

        <Card className="transition hover:-translate-y-0.5 hover:shadow-card-hover">
          <CardContent className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-semibold text-slate-500 sm:text-xs">
                Kas Konsumsi
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 sm:h-9 sm:w-9 sm:rounded-xl">
                <Utensils className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <MoneyDisplay
              amount={consumptionBal}
              className="mt-2.5 block text-lg sm:mt-3 sm:text-2xl"
            />
            <p className="mt-1 truncate text-[11px] text-slate-500 sm:text-xs">
              <Link to="/consumption" className="font-semibold text-navy-700 hover:underline">
                Rincian →
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Progress Target Jalan-Jalan + Cek Status Pribadi */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-navy-200 bg-gradient-to-br from-navy-950 to-navy-800 text-white lg:col-span-7">
          <CardContent className="p-6">
            <div className="flex items-center gap-2 text-emerald-400">
              <Plane className="h-4 w-4" />
              <span className="text-xs font-bold uppercase tracking-wider">
                {activeProgram?.program_settings?.savings_goal_label || 'Dana Jalan-Jalan Oktober'}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-3xl font-extrabold tabular-nums">{formatIDR(savingsBal)}</p>
              {targetSim ? (
                <span className="text-xs text-slate-300">
                  Target Okt: <strong>{formatIDR(targetSim.projectedSavingsAtTripTarget)}</strong>
                </span>
              ) : null}
            </div>
            <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{ width: `${Math.max(tripProgressRaw > 0 ? 2 : 0, tripProgressRaw)}%` }}
              />
            </div>
            <div className="mt-3 flex justify-between text-xs text-slate-300">
              <span>{tripProgressLabel}% tercapai</span>
              <Link to="/savings" className="font-semibold text-emerald-300 hover:underline">
                Lihat Rincian Tabungan →
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-navy-700" />
              <h3 className="text-sm font-bold text-navy-950">Cek Status Saya</h3>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <select
              value={selectedPersonalMemberId}
              onChange={(e) => setSelectedPersonalMemberId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none focus:border-navy-600"
            >
              <option value="">-- Pilih nama untuk cek status &amp; tabungan --</option>
              {programMembers.map((pm) => (
                <option key={pm.id} value={pm.id}>
                  #{pm.slot_number} {pm.slot_label}
                </option>
              ))}
            </select>

            {personalInfo ? (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Status Undian</span>
                  <Badge variant={personalInfo.pm?.has_won ? 'emerald' : 'navy'}>
                    {personalInfo.pm?.has_won
                      ? `Sudah Menang (Pertemuan ${personalInfo.pm.won_period})`
                      : 'Belum Menang'}
                  </Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Iuran Lunas</span>
                  <span className="font-bold text-navy-950">
                    {personalInfo.paidCount} / {personalInfo.totalPeriods} Pertemuan
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Saldo Tabungan Pribadi</span>
                  <MoneyDisplay
                    amount={Number(personalInfo.sav?.account_balance ?? 0)}
                    tone="positive"
                    className="text-sm"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Pilih nama di atas untuk melihat jumlah iuran lunas dan saldo tabungan pribadi.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Grafik & Pemenang Terbaru */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <h3 className="text-sm font-bold text-navy-950">Dana Arisan Masuk per Pertemuan</h3>
          </CardHeader>
          <CardContent className="h-64">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                Grafik muncul otomatis setelah jadwal pertemuan dibuat.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1f3154' : '#e2e8f0'} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,33,66,0.05)' }}
                    contentStyle={{
                      backgroundColor: isDark ? '#0f1d36' : '#ffffff',
                      borderColor: isDark ? '#243961' : '#e2e8f0',
                      borderRadius: '12px',
                      color: isDark ? '#f8fafc' : '#0f2142',
                    }}
                    labelStyle={{
                      color: isDark ? '#93c5fd' : '#0f2142',
                      fontWeight: 700,
                    }}
                    itemStyle={{
                      color: isDark ? '#34d399' : '#059669',
                      fontWeight: 700,
                    }}
                    formatter={(val) => formatIDR(Number(val))}
                    labelFormatter={(_label, payload) =>
                      payload?.[0]?.payload?.label ? String(payload[0].payload.label) : ''
                    }
                  />
                  <Bar
                    dataKey="arisan"
                    fill={isDark ? '#10b981' : '#0f2142'}
                    radius={[6, 6, 0, 0]}
                    name="Dana Arisan"
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-navy-950">Pemenang Terbaru</h3>
            </div>
            <Link to="/draw" className="text-xs font-semibold text-navy-700 hover:underline">
              Lihat Semua →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentWinners.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-7 text-center">
                <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <Award className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-navy-950">Belum Ada Pemenang</p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                  Pengocokan dilakukan setelah seluruh anggota lunas 100% di periode berjalan.
                </p>
                <Link to="/draw" className="mt-3">
                  <Button size="sm" variant="secondary" leftIcon={<Dices className="h-3.5 w-3.5" />}>
                    Lihat Halaman Undian
                  </Button>
                </Link>
              </div>
            ) : (
              recentWinners.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-xs font-bold text-navy-950">{w.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {w.periodLabel} · Terima {formatIDR(w.net)}
                    </p>
                  </div>
                  <Badge variant={w.status === 'DISBURSED' ? 'emerald' : 'amber'}>
                    {w.status === 'DISBURSED' ? 'Sudah Cair' : 'Belum Cair'}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Info Rekening Transfer */}
      {appSettings && Array.isArray(appSettings.bank_accounts) && appSettings.bank_accounts.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-700">
                <Building2 className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-navy-950">Rekening Transfer</h3>
                <p className="text-[11px] text-slate-500">Kirim bukti transfer ke Grup WA</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {appSettings.bank_accounts.map((bank, idx) => {
              const isCopied = copiedBankIdx === idx;
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                >
                  <div className="min-w-0">
                    <span className="inline-block rounded-md bg-navy-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-navy-700">
                      {bank.bank_name}
                    </span>
                    <p className="mt-1.5 font-mono text-base font-extrabold tracking-tight text-navy-950">
                      {bank.account_number}
                    </p>
                    <p className="truncate text-xs text-slate-500">a.n. {bank.account_holder}</p>
                  </div>
                  <Button
                    size="sm"
                    variant={isCopied ? 'emerald' : 'secondary'}
                    leftIcon={isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    onClick={() => {
                      void navigator.clipboard.writeText(bank.account_number);
                      setCopiedBankIdx(idx);
                      window.setTimeout(() => setCopiedBankIdx(null), 2000);
                    }}
                  >
                    {isCopied ? 'Tersalin' : 'Salin'}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
