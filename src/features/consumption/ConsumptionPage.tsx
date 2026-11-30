import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ExternalLink, Plus, Utensils } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, IntegerInput, MoneyDisplay, MoneyInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchPrograms } from '@/features/programs/programsApi';
import { formatDateID, formatIDR } from '@/lib/formatters';
import { getReceiptSignedUrl, uploadReceiptToPrivateBucket } from '@/lib/imageCompressor';
import {
  fetchConsumptionExpenses,
  fetchProgramBucketBalances,
  recordConsumptionExpenseRpc,
} from './consumptionApi';

export function ConsumptionPage() {
  const { isStaff } = useAuth();
  const queryClient = useQueryClient();

  const { data: programs = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [periodNumber, setPeriodNumber] = useState(1);
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState(240_000);
  const [recipientOrNote, setRecipientOrNote] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0) {
      const active = programs.find((p) => p.status === 'ACTIVE') ?? programs[0];
      setSelectedProgramId(active.id);
    }
  }, [programs, selectedProgramId]);

  const { data: buckets = [] } = useQuery({
    queryKey: ['bucket_balances', selectedProgramId],
    queryFn: () => fetchProgramBucketBalances(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: expenses = [], isLoading } = useQuery({
    queryKey: ['consumption_expenses', selectedProgramId],
    queryFn: () => fetchConsumptionExpenses(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const consumptionBucket = useMemo(
    () =>
      buckets.find((b) => b.fund_bucket === 'CONSUMPTION') ?? {
        total_credit: 0,
        total_debit: 0,
        current_balance: 0,
      },
    [buckets],
  );

  const recordMutation = useMutation({
    mutationFn: async () => {
      if (!recipientOrNote.trim()) throw new Error('Keterangan / nama tuan rumah wajib diisi.');
      if (amount <= 0) throw new Error('Nominal pengeluaran harus lebih dari Rp0.');
      let proofPath: string | null = null;
      if (proofFile) {
        proofPath = await uploadReceiptToPrivateBucket(`consumption/${selectedProgramId}`, proofFile);
      }
      return recordConsumptionExpenseRpc({
        programId: selectedProgramId,
        periodNumber,
        expenseDate,
        amount,
        recipientOrNote,
        proofPath,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['consumption_expenses', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['bucket_balances', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['financial_ledger', selectedProgramId] });
      setRecipientOrNote('');
      setProofFile(null);
      setFeedback({ type: 'ok', text: 'Pengeluaran Kas Konsumsi berhasil dicatat.' });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.',
      });
    },
  });

  async function openReceipt(path: string) {
    try {
      const url = await getReceiptSignedUrl(path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuka nota.',
      });
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    recordMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">Kas Konsumsi</h2>
          <p className="text-sm text-slate-500">
            Pembukuan khusus dana konsumsi Rp10.000/orang per pertemuan (terpisah dari arisan &amp;
            tabungan).
          </p>
        </div>
        {programs.length > 0 ? (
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
        ) : null}
      </div>

      {feedback ? (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
        <Card>
          <CardContent className="p-3.5 sm:p-5">
            <p className="text-[11px] font-semibold text-slate-500 sm:text-xs">Total Pemasukan</p>
            <MoneyDisplay
              amount={Number(consumptionBucket.total_credit)}
              className="mt-1 block text-lg sm:text-2xl"
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-5">
            <p className="text-[11px] font-semibold text-slate-500 sm:text-xs">Total Pengeluaran</p>
            <MoneyDisplay
              amount={Number(consumptionBucket.total_debit)}
              tone="negative"
              className="mt-1 block text-lg sm:text-2xl"
            />
          </CardContent>
        </Card>
        <Card className="col-span-2 border-emerald-200 bg-emerald-50/40 sm:col-span-1">
          <CardContent className="p-3.5 sm:p-5">
            <p className="text-[11px] font-semibold text-emerald-800 sm:text-xs">
              Sisa Saldo Kas Konsumsi
            </p>
            <MoneyDisplay
              amount={Number(consumptionBucket.current_balance)}
              tone="positive"
              className="mt-1 block text-xl sm:text-2xl"
            />
          </CardContent>
        </Card>
      </div>

      {isStaff ? (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-bold text-navy-950">Catat Pengeluaran Konsumsi</h3>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Pertemuan Ke-</label>
                <IntegerInput value={periodNumber} onChange={setPeriodNumber} min={1} max={60} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Tanggal</label>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nominal (Rp)</label>
                <MoneyInput value={amount} onChange={setAmount} placeholder="Contoh: 10.000" required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Foto Nota (Opsional)
                </label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Keterangan / Tuan Rumah *
                </label>
                <input
                  type="text"
                  value={recipientOrNote}
                  onChange={(e) => setRecipientOrNote(e.target.value)}
                  placeholder="Contoh: Dana konsumsi pertemuan Jan 2027 — Tuan Rumah Pak Budi"
                  required
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  leftIcon={<Plus className="h-4 w-4" />}
                  isLoading={recordMutation.isPending}
                >
                  Catat Pengeluaran
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <h3 className="text-sm font-bold text-navy-950">Histori Pengeluaran Kas Konsumsi</h3>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="py-6 text-center text-sm text-slate-500">Memuat data...</p>
          ) : expenses.length === 0 ? (
            <EmptyState
              icon={<Utensils className="h-6 w-6" />}
              title="Belum ada pengeluaran konsumsi"
              description="Pengeluaran untuk tuan rumah atau belanja konsumsi pertemuan akan tercatat di sini."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {expenses.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-navy-950">{item.recipient_or_note}</p>
                      {item.period_number ? (
                        <Badge variant="navy">Pertemuan {item.period_number}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatDateID(item.expense_date)} · Dicatat oleh{' '}
                      {item.recorder?.full_name ?? 'Bendahara'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-rose-600 tabular-nums">
                      -{formatIDR(item.amount)}
                    </span>
                    {item.proof_path ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                        onClick={() => void openReceipt(item.proof_path!)}
                      >
                        Nota
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
