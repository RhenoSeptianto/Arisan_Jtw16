import { Construction } from 'lucide-react';
import { EmptyState } from '@/components/ui';

interface ModulePlaceholderPageProps {
  title: string;
  phaseLabel: string;
}

export function ModulePlaceholderPage({ title, phaseLabel }: ModulePlaceholderPageProps) {
  return (
    <EmptyState
      icon={<Construction className="h-6 w-6" />}
      title={title}
      description={`Modul ini dijadwalkan untuk diimplementasikan dan terhubung ke database pada ${phaseLabel}.`}
    />
  );
}
