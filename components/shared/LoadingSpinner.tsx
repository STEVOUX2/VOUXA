import { VouxaLoader } from '@/components/ui/VouxaLoader';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export default function LoadingSpinner({ size = 'md', showText = true }: LoadingSpinnerProps) {
  const px = size === 'sm' ? 28 : size === 'lg' ? 44 : 38;
  return <VouxaLoader fullScreen={false} size={px} label={showText ? 'LOADING' : ''} />;
}
