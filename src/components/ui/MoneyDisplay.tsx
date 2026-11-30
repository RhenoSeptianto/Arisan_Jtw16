import { cn, formatIDR } from '@/lib/formatters';

interface MoneyDisplayProps {
  amount: number;
  className?: string;
  showSign?: boolean;
  tone?: 'default' | 'positive' | 'negative';
}

export function MoneyDisplay({
  amount,
  className,
  showSign = false,
  tone = 'default',
}: MoneyDisplayProps) {
  const formatted = formatIDR(Math.abs(amount));
  const prefix = showSign ? (amount > 0 ? '+' : amount < 0 ? '-' : '') : amount < 0 ? '-' : '';

  const toneClass =
    tone === 'positive'
      ? 'text-emerald-600'
      : tone === 'negative'
        ? 'text-rose-600'
        : 'text-navy-950';

  return (
    <span className={cn('tabular-nums font-bold tracking-tight', toneClass, className)}>
      {prefix}
      {formatted}
    </span>
  );
}
