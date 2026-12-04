import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

interface ToastItem {
  id: number;
  type: 'ok' | 'err';
  text: string;
}

interface ToastContextValue {
  showSuccess: (text: string) => void;
  showError: (text: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (type: 'ok' | 'err', text: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
      window.setTimeout(() => dismiss(id), 3800);
    },
    [dismiss],
  );

  const showSuccess = useCallback((text: string) => push('ok', text), [push]);
  const showError = useCallback((text: string) => push('err', text), [push]);

  return (
    <ToastContext.Provider value={{ showSuccess, showError }}>
      {children}

      {/* Floating Toast Container (di atas MobileBottomNav pada HP, pojok kanan bawah pada Desktop) */}
      <div className="no-print pointer-events-none fixed bottom-20 left-4 right-4 z-50 flex flex-col items-end gap-2 sm:bottom-6 sm:left-auto sm:right-6 sm:w-96">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex w-full items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-xl backdrop-blur-md transition-all ${
              t.type === 'ok'
                ? 'border-emerald-300/70 bg-emerald-600 text-white'
                : 'border-rose-300/70 bg-rose-600 text-white'
            }`}
          >
            {t.type === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="flex-1 leading-relaxed">{t.text}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="rounded-lg p-0.5 opacity-80 hover:bg-white/15 hover:opacity-100"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus digunakan di dalam ToastProvider.');
  return ctx;
}
