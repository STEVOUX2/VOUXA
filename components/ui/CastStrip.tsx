'use client';

import React from 'react';
import Image from 'next/image';

export function CastStrip({ cast }: { cast: any[] }) {
  if (!Array.isArray(cast) || cast.length === 0) return null;

  return (
    <div className="cast-strip-wrap">
      <style>{`
        .cast-strip-head {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          margin-bottom: 18px;
          padding-bottom: 10px;
          border-bottom: 1px solid rgba(236, 232, 221, 0.08);
        }
        .cast-eyebrow {
          display: block;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.18em;
          text-transform: uppercase;
          color: #8E8882;
          margin-bottom: 4px;
        }
        .cast-title {
          font-family: var(--font-display), Georgia, serif;
          font-size: clamp(1.2rem, 2.2vw, 1.5rem);
          font-weight: 600;
          color: #ECE8DD;
          margin: 0;
          letter-spacing: -0.02em;
        }
        .cast-count {
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #9E9890;
        }
        .cast-reel {
          display: flex;
          gap: 14px;
          overflow-x: auto;
          padding: 4px 0 10px;
          scrollbar-width: none;
          -webkit-overflow-scrolling: touch;
          scroll-snap-type: x proximity;
        }
        .cast-reel::-webkit-scrollbar {
          display: none;
        }
        .cast-item {
          flex: 0 0 112px;
          width: 112px;
          min-width: 112px;
          max-width: 112px;
          scroll-snap-align: start;
        }
        .cast-photo {
          position: relative;
          width: 100%;
          aspect-ratio: 3 / 4;
          border-radius: 8px;
          overflow: hidden;
          background: #141418;
          margin-bottom: 8px;
          filter: grayscale(18%);
          transition: transform 0.25s ease, filter 0.25s ease, box-shadow 0.25s ease;
        }
        .cast-item:hover .cast-photo {
          filter: grayscale(0%);
          transform: translateY(-3px);
          box-shadow: 0 14px 32px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(236, 232, 221, 0.22);
        }
        .cast-name {
          font-size: 12.5px;
          font-weight: 600;
          color: #ECE8DD;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.3;
        }
        .cast-role {
          font-size: 11px;
          color: #9E9890;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          margin-top: 2px;
          line-height: 1.3;
        }
        @media (max-width: 767px) {
          .cast-eyebrow, .cast-count {
            display: none !important;
          }
          .cast-strip-head {
            margin-bottom: 12px;
            padding-bottom: 8px;
          }
          .cast-title {
            font-size: 1.15rem;
          }
          .cast-item {
            flex: 0 0 88px;
            width: 88px;
            min-width: 88px;
            max-width: 88px;
          }
          .cast-name {
            font-size: 11.5px;
          }
          .cast-role {
            font-size: 10px;
          }
        }
      `}</style>

      <div className="cast-strip-head">
        <div>
          <span className="cast-eyebrow">Ensemble</span>
          <h2 className="cast-title">Cast &amp; Performers</h2>
        </div>
        <span className="cast-count">{cast.length} Featured</span>
      </div>

      <div className="cast-reel">
        {cast.map((member: any) => (
          <div key={member.id || member.name} className="cast-item">
            <div className="cast-photo">
              {member.profile_path ? (
                <Image
                  src={`https://image.tmdb.org/t/p/w185${member.profile_path}`}
                  alt={member.name || 'Actor'}
                  fill
                  sizes="112px"
                  style={{ objectFit: 'cover', objectPosition: 'top' }}
                />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#5A5651',
                    fontFamily: 'var(--font-display), Georgia, serif',
                    fontSize: '26px',
                  }}
                >
                  {(member.name || '?')[0]}
                </div>
              )}
            </div>
            <div className="cast-name" title={member.name}>{member.name}</div>
            {member.character && (
              <div className="cast-role" title={member.character}>{member.character}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
