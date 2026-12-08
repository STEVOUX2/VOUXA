import { VouxaLoader } from '@/components/ui/VouxaLoader';

export function HeroSkeleton() {
  return <VouxaLoader fullScreen={true} />;
}

export function RowSkeleton({ variant: _variant = 'portrait' }: { variant?: 'portrait' | 'landscape' }) {
  return null;
}
