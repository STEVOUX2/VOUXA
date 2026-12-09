import Link from 'next/link';

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: '100dvh',
        background: '#080808',
        color: '#ECE8DD',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 20px',
        textAlign: 'center',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <p
        style={{
          fontSize: '11px',
          fontWeight: 700,
          letterSpacing: '0.2em',
          textTransform: 'uppercase',
          color: '#C8A96A',
          marginBottom: '12px',
        }}
      >
        404 · Reel Not Found
      </p>
      <h1
        style={{
          fontFamily: 'var(--font-display), Georgia, serif',
          fontSize: 'clamp(1.85rem, 4vw, 2.75rem)',
          fontWeight: 600,
          margin: '0 0 10px',
          letterSpacing: '-0.02em',
        }}
      >
        Screening Unavailable
      </h1>
      <p style={{ color: '#9E9890', fontSize: '14px', maxWidth: '380px', lineHeight: 1.6, margin: '0 0 24px' }}>
        The page or title you requested could not be found in the archive.
      </p>
      <Link
        href="/"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '11px 24px',
          borderRadius: '999px',
          background: '#ECE8DD',
          color: '#080808',
          fontWeight: 700,
          fontSize: '13.5px',
          textDecoration: 'none',
        }}
      >
        Return to VOUXA
      </Link>
    </main>
  );
}
