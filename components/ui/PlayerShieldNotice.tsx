'use client';

type Props = {
  message: string | null;
  onEnableShield: () => void;
  onDismiss: () => void;
  floating?: boolean;
};

export function PlayerShieldNotice({ message, onEnableShield, onDismiss, floating = false }: Props) {
  if (!message) return null;

  return (
    <div
      role="status"
      style={
        floating
          ? {
              position: 'absolute',
              top: '12px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 65,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              background: 'rgba(24,20,12,0.92)',
              border: '1px solid rgba(245,158,11,0.4)',
              borderRadius: '10px',
              padding: '8px 14px',
              color: '#fde68a',
              fontSize: '12px',
              maxWidth: '90%',
            }
          : {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '8px 16px',
              background: 'rgba(245, 158, 11, 0.14)',
              borderBottom: '1px solid rgba(245, 158, 11, 0.3)',
              color: '#fde68a',
              fontSize: '12px',
            }
      }
    >
      <span>{message}</span>
      <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
        <button
          onClick={onEnableShield}
          style={{
            background: 'rgba(34,197,94,0.2)',
            border: '1px solid rgba(34,197,94,0.4)',
            color: '#86efac',
            borderRadius: '6px',
            padding: '4px 10px',
            fontSize: '11px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Turn Shield ON
        </button>
        <button
          onClick={onDismiss}
          style={{
            background: 'transparent',
            border: 'none',
            color: '#fde68a',
            cursor: 'pointer',
            fontSize: '12px',
            padding: '4px 6px',
          }}
          aria-label="Dismiss notice"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
