import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, UserCheck } from 'lucide-react';
import { Button, Card, CardContent } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { cn } from '@/lib/formatters';
import { isSupabaseConfigured } from '@/lib/supabase';

type LoginTab = 'MEMBER' | 'STAFF';

export function LoginPage() {
  const navigate = useNavigate();
  const { isAuthenticated, signInAsMember, signInAsStaff } = useAuth();
  const [activeTab, setActiveTab] = useState<LoginTab>('MEMBER');
  const [familyCode, setFamilyCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      if (activeTab === 'MEMBER') {
        await signInAsMember(familyCode);
      } else {
        await signInAsStaff(username, password);
      }
      navigate('/', { replace: true });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal masuk. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 px-4 py-10">
      {/* Subtle decorative glows */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-navy-400/15 blur-3xl" />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-7 text-center">
          <img
            src="./logo.jpg"
            alt="Logo JTW 16 Family"
            className="mx-auto mb-3.5 h-20 w-20 rounded-2xl object-cover shadow-2xl ring-2 ring-emerald-400/40"
          />
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Arisan JTW 16 Family
          </h1>
          <p className="mt-1.5 text-sm text-slate-300">
            Arisan, Tabungan Jalan-Jalan &amp; Kas Konsumsi Keluarga
          </p>
        </div>

        <Card className="border-white/10 shadow-2xl">
          <CardContent className="p-6 sm:p-7">
            {!isSupabaseConfigured ? (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                File <code>.env</code> belum dihubungkan ke proyek Supabase.
              </div>
            ) : null}

            <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('MEMBER');
                  setErrorMessage(null);
                  setShowSecret(false);
                }}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition',
                  activeTab === 'MEMBER'
                    ? 'bg-white text-navy-950 shadow-sm'
                    : 'text-slate-500 hover:text-navy-900',
                )}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Anggota Keluarga
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('STAFF');
                  setErrorMessage(null);
                  setShowSecret(false);
                }}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition',
                  activeTab === 'STAFF'
                    ? 'bg-white text-navy-950 shadow-sm'
                    : 'text-slate-500 hover:text-navy-900',
                )}
              >
                <UserCheck className="h-3.5 w-3.5" />
                Pengurus
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {activeTab === 'MEMBER' ? (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Kode Keluarga
                  </label>
                  <div className="relative">
                    <input
                      type={showSecret ? 'text' : 'password'}
                      value={familyCode}
                      onChange={(e) => setFamilyCode(e.target.value)}
                      placeholder="Masukkan Kode Keluarga JTW 16"
                      autoComplete="current-password"
                      required
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-10 text-sm text-navy-950 outline-none transition focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy-800"
                      aria-label="Tampilkan atau sembunyikan kode"
                    >
                      {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Masuk tanpa akun untuk melihat status lunas, saldo tabungan jalan-jalan, dan
                    hasil undian.
                  </p>
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Username Pengurus
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Contoh: admin, bendahara1, bendahara2"
                      autoComplete="username"
                      required
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-navy-950 outline-none transition focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showSecret ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Masukkan password pengurus"
                        autoComplete="current-password"
                        required
                        className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-10 text-sm text-navy-950 outline-none transition focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy-800"
                        aria-label="Tampilkan atau sembunyikan password"
                      >
                        {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {errorMessage ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {errorMessage}
                </div>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                isLoading={isSubmitting}
                className="w-full"
              >
                {activeTab === 'MEMBER' ? 'Masuk sebagai Anggota' : 'Masuk sebagai Pengurus'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="mt-5 text-center text-xs text-slate-400">
          Arisan JTW 16 Family · Transparan, Rapi &amp; Aman
        </p>
      </div>
    </div>
  );
}
