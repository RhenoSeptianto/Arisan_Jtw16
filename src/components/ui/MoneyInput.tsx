import { useEffect, useState } from 'react';
import { cn } from '@/lib/formatters';

interface MoneyInputProps {
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  dark?: boolean;
}

function formatThousands(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '';
  return Math.trunc(num).toLocaleString('id-ID');
}

/**
 * Input nominal Rupiah ramah pengguna:
 * - Bisa dihapus sampai kosong bersih (tidak nyangkut angka 0 atau jadi 010000)
 * - Otomatis memformat pemisah ribuan (contoh: 10000 -> 10.000)
 * - Tidak pernah kena error validasi step HTML5
 */
export function MoneyInput({
  value,
  onChange,
  placeholder = '0',
  required = false,
  className,
}: MoneyInputProps) {
  const [text, setText] = useState<string>(() => (value > 0 ? formatThousands(value) : ''));

  useEffect(() => {
    const parsedCurrent = Number(text.replace(/\D/g, '')) || 0;
    if (parsedCurrent !== value) {
      setText(value > 0 ? formatThousands(value) : '');
    }
  }, [value]);

  function handleChange(raw: string) {
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      setText('');
      onChange(0);
      return;
    }
    const num = Number(digits);
    setText(formatThousands(num));
    onChange(num);
  }

  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className={cn(
          'w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm font-bold text-navy-950 tabular-nums outline-none transition focus:border-navy-600 focus:ring-2 focus:ring-navy-100',
          className,
        )}
      />
    </div>
  );
}

interface IntegerInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  placeholder?: string;
  required?: boolean;
  className?: string;
}

/**
 * Input angka bulat (jumlah orang, pertemuan, pemenang, tanggal) yang bisa dihapus
 * sampai kosong bersih tanpa nyangkut angka 0.
 */
export function IntegerInput({
  value,
  onChange,
  min,
  max,
  placeholder = '0',
  required = false,
  className,
}: IntegerInputProps) {
  const [text, setText] = useState<string>(() => (value > 0 ? String(value) : ''));

  useEffect(() => {
    const parsedCurrent = Number(text.replace(/\D/g, '')) || 0;
    if (parsedCurrent !== value) {
      setText(value > 0 ? String(value) : '');
    }
  }, [value]);

  function handleChange(raw: string) {
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      setText('');
      onChange(0);
      return;
    }
    let num = Number(digits);
    if (max !== undefined && num > max) num = max;
    setText(String(num));
    onChange(num);
  }

  function handleBlur() {
    if (min !== undefined && (text === '' || Number(text) < min)) {
      setText(String(min));
      onChange(min);
    }
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      placeholder={placeholder}
      required={required}
      className={cn(
        'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-navy-950 tabular-nums outline-none transition focus:border-navy-600 focus:ring-2 focus:ring-navy-100',
        className,
      )}
    />
  );
}
