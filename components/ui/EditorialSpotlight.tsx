'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Play } from 'lucide-react';
import { isPreReleaseSpecial } from '@/lib/utils/releaseFilter';

interface EditorialSpotlightProps {
  movie: any;
  eyebrow?: string;
}

export function EditorialSpotlight({ movie, eyebrow = 'Editorial Spotlight' }: EditorialSpotlightProps) {
  if (!movie?.id) return null;

  const isTv = movie.media_type === 'tv' || (!movie.title && !!movie.name);
  const title = movie.title || movie.name || 'Featured Screening';
  const rawDate = movie.release_date || movie.first_air_date;
  const year = rawDate ? new Date(rawDate).getFullYear() : '';
  const hasRating = Number(movie.vote_average) > 0 && !isPreReleaseSpecial(movie);
  const detailHref = isTv ? `/tv/${movie.id}` : `/movie/${movie.id}`;
  const playHref = `${detailHref}?play=true`;
  const artPath = movie.backdrop_path || movie.poster_path;
  const imageUrl = artPath ? `https://image.tmdb.org/t/p/w1280${artPath}` : null;

  return (
    <section className="es-wrap" aria-label={title}>
      <style>{`
        .es-wrap {
          padding: 0 48px;
          margin: 56px 0 8px;
        }
        .es-frame {
          position: relative;
          display: grid;
          grid-template-columns: minmax(300px, 44%) 1fr;
          min-height: 360px;
          border-radius: 10px;
          overflow: hidden;
          background: #0D0D10;
          border: 1px solid rgba(236, 232, 221, 0.08);
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
        }
        .es-copy {
          position: relative;
          z-index: 3;
          padding: 36px 38px;
          display: flex;
          flex-direction: column;
          justify-content: center;
          background: linear-gradient(90deg, #0D0D10 72%, rgba(13, 13, 16, 0.85) 100%);
        }
        .es-eyebrow {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          color: #C8A96A;
          margin-bottom: 14px;
        }
        .es-title {
          font-family: var(--font-display), Georgia, serif;
          font-size: clamp(1.55rem, 2.8vw, 2.35rem);
          font-weight: 600;
          line-height: 1.08;
          letter-spacing: -0.02em;
          color: #ECE8DD;
          margin: 0 0 12px 0;
        }
        .es-meta {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12.5px;
          color: #9E9890;
          margin-bottom: 14px;
        }
        .es-overview {
          font-size: 13.5px;
          line-height: 1.65;
          color: #B4AEA6;
          margin: 0 0 24px 0;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .es-actions {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .es-play {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 11px 22px;
          border-radius: 999px;
          background: #ECE8DD;
          color: #080808;
          font-size: 13px;
          font-weight: 700;
          text-decoration: none;
          transition: opacity 0.2s, transform 0.2s;
        }
        .es-play:hover {
          opacity: 0.9;
          transform: translateY(-1px);
        }
        .es-details {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 11px 16px;
          border-radius: 999px;
          border: 1px solid rgba(236, 232, 221, 0.16);
          color: #ECE8DD;
          font-size: 13px;
          font-weight: 500;
          text-decoration: none;
          transition: background 0.2s, border-color 0.2s;
        }
        .es-details:hover {
          background: rgba(255, 255, 255, 0.06);
          border-color: rgba(236, 232, 221, 0.3);
        }
        .es-still {
          position: relative;
          min-height: 260px;
          background: #141418;
        }
        .es-still-img {
          position: absolute;
          inset: 0;
          background-size: cover;
          background-position: center 25%;
        }
        .es-still-veil {
          position: absolute;
          inset: 0;
          background:
            linear-gradient(90deg, #0D0D10 0%, rgba(13, 13, 16, 0.35) 35%, transparent 72%),
            linear-gradient(0deg, rgba(13, 13, 16, 0.4) 0%, transparent 50%);
        }
        @media (max-width: 850px) {
          .es-wrap {
            padding: 0 14px;
            margin: 24px 0 6px;
          }
          .es-frame {
            position: relative;
            display: block;
            min-height: 205px;
            border-radius: 10px;
            overflow: hidden;
            background: #0D0D10;
            border: 1px solid rgba(236, 232, 221, 0.1);
            box-shadow: 0 16px 40px rgba(0, 0, 0, 0.52);
          }
          .es-still {
            position: absolute;
            top: 0;
            right: 0;
            bottom: 0;
            left: 24%;
            min-height: 0;
            z-index: 1;
          }
          .es-still-img {
            background-position: center 22%;
          }
          .es-still-veil {
            background:
              linear-gradient(90deg, #0D0D10 0%, rgba(13, 13, 16, 0.9) 26%, rgba(13, 13, 16, 0.36) 62%, rgba(13, 13, 16, 0.08) 100%),
              linear-gradient(0deg, rgba(13, 13, 16, 0.55) 0%, transparent 45%);
          }
          .es-copy {
            position: relative;
            z-index: 3;
            max-width: 78%;
            padding: 18px 16px;
            background: linear-gradient(90deg, #0D0D10 42%, rgba(13, 13, 16, 0.82) 76%, transparent 100%);
          }
          .es-eyebrow {
            margin-bottom: 6px;
            font-size: 9.5px;
            letter-spacing: 0.18em;
          }
          .es-eyebrow-dot {
            display: none !important;
          }
          .es-title {
            font-size: 1.25rem;
            line-height: 1.1;
            margin-bottom: 6px;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
          }
          .es-meta {
            margin-bottom: 8px;
            font-size: 11.5px;
            color: #B4AEA6;
          }
          .es-overview {
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            font-size: 11.5px;
            line-height: 1.48;
            margin-bottom: 14px;
            color: #A6A098;
          }
          .es-actions {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: nowrap;
          }
          .es-play, .es-details {
            width: auto;
            padding: 8px 14px;
            border-radius: 999px;
            font-size: 12px;
            white-space: nowrap;
          }
          .es-details {
            background: rgba(18, 18, 22, 0.72);
            backdrop-filter: blur(8px);
          }
        }
      `}</style>
      <div className="es-frame">
        <div className="es-copy">
          <span className="es-eyebrow">
            <span className="es-eyebrow-dot" style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#8F1622' }} />
            {eyebrow}
          </span>
          <h3 className="es-title">{title}</h3>
          <div className="es-meta">
            {hasRating && <span style={{ color: '#C8A96A', fontWeight: 600 }}>★ {Number(movie.vote_average).toFixed(1)}</span>}
            {hasRating && year && <span>·</span>}
            {year && <span>{year}</span>}
            <span>·</span>
            <span>{isTv ? 'Series' : 'Feature Film'}</span>
          </div>
          {movie.overview && <p className="es-overview">{movie.overview}</p>}
          <div className="es-actions">
            <Link href={playHref} className="es-play">
              <Play size={14} fill="#080808" />
              Watch Now
            </Link>
            <Link href={detailHref} className="es-details">
              Explore <ArrowRight size={14} />
            </Link>
          </div>
        </div>
        <div className="es-still">
          {imageUrl && (
            <div className="es-still-img" style={{ backgroundImage: `url(${imageUrl})` }} />
          )}
          <div className="es-still-veil" />
        </div>
      </div>
    </section>
  );
}
