import React from 'react';

interface VouxaLoaderProps {
  fullScreen?: boolean;
  label?: string;
  size?: number;
  className?: string;
}

/**
 * Unified Vouxa crimson circle loader — GPU-accelerated CSS ring with zero JS overhead.
 */
export function VouxaLoader({
  fullScreen = true,
  label = 'LOADING',
  size = 38,
  className,
}: VouxaLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
      className={className}
      style={{
        background: fullScreen ? '#080808' : 'transparent',
        minHeight: fullScreen ? '100vh' : '220px',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        animation: 'vouxa-fade-in 0.18s ease-out',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '14px',
        }}
      >
        <div
          style={{
            width: `${size}px`,
            height: `${size}px`,
            borderRadius: '50%',
            border: '2.5px solid rgba(123, 16, 22, 0.2)',
            borderTopColor: '#99161F',
            borderRightColor: 'rgba(177, 34, 46, 0.55)',
            boxShadow: '0 0 18px rgba(123, 16, 22, 0.18)',
            animation: 'vouxa-spin 0.75s linear infinite',
            willChange: 'transform',
          }}
        />
        {label && (
          <span
            style={{
              color: '#5E5E5E',
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '11px',
              fontWeight: 600,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
            }}
          >
            {label}
          </span>
        )}
      </div>
    </div>
  );
}
