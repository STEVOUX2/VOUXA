'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';

export function Footer() {
  const currentYear = new Date().getFullYear();
  const pathname = usePathname();

  // Hide the footer inside watch party rooms
  if (pathname.startsWith('/watch-party/') && pathname !== '/watch-party') {
    return null;
  }

  return (
    <footer className="site-footer" style={{ 
      position: 'relative',
      zIndex: 20,
      background: '#080808', 
      borderTop: '1px solid rgba(255,255,255,0.04)', 
      padding: '80px 24px 32px', 
      display: 'flex', 
      flexDirection: 'column', 
      alignItems: 'center',
      fontFamily: 'Inter, system-ui, sans-serif'
    }}>
      
      {/* Logo */}
      <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '9px', textDecoration: 'none', marginBottom: '28px' }}>
        <Image src="/logo.svg" alt="VOUXA Logo" width={150} height={42} style={{ height: '42px', width: 'auto', objectFit: 'contain' }} />
      </Link>

      {/* Main Links */}
      <div style={{ display: 'flex', gap: '28px', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '56px' }}>
        <style>{`
          @media (max-width: 850px) {
            .site-footer {
              padding: 36px 18px 28px !important;
            }
          }
          .footer-link {
            color: #B9B9B9;
            font-size: 13px;
            font-weight: 500;
            text-decoration: none;
            transition: color 0.25s;
          }
          .footer-link:hover {
            color: #F2F2F0;
          }
          .social-icon {
            color: #7E7E7E;
            transition: color 0.25s, transform 0.25s;
            display: flex;
            align-items: center;
          }
          .social-icon:hover {
            color: #ECE8DD;
            transform: translateY(-2px);
          }
        `}</style>
        <Link href="/" className="footer-link">Home</Link>
        <Link href="/movies" className="footer-link">Movies</Link>
        <Link href="/tv" className="footer-link">TV Shows</Link>
        <Link href="/anime" className="footer-link">Anime</Link>
        <Link href="/terms" className="footer-link">Terms</Link>
        <a href="mailto:contact@vouxa.app" className="footer-link">Contact</a>
      </div>

      {/* Dashed Separator */}
      <div style={{ width: '100%', maxWidth: '1100px', borderTop: '1px dashed rgba(255,255,255,0.1)', marginBottom: '32px' }} />

      {/* Bottom Row */}
      <div style={{ width: '100%', maxWidth: '1100px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '24px', textAlign: 'center' }}>
        
        {/* Quick Navigation */}
        <div style={{ display: 'flex', gap: '20px', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/watch-party" className="footer-link">Watch Party</Link>
          <Link href="/playlists" className="footer-link">Playlists</Link>
          <Link href="/reviews" className="footer-link">My Reviews</Link>
        </div>
        
        {/* Copyright & Disclaimer */}
        <div style={{ color: '#7E7E7E', fontSize: '13px' }}>
          <p style={{ margin: '0 0 6px 0' }}>© {currentYear} VOUXA. All rights reserved.</p>
          <p style={{ margin: 0, fontSize: '11px', opacity: 0.6, maxWidth: '600px', lineHeight: '1.5' }}>
            This site does not store any files on our server. We only link to media which is hosted on 3rd party services.
          </p>
        </div>
        
      </div>
    </footer>
  );
}
