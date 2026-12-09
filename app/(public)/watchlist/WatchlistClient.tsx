'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { MovieCard } from '@/components/ui/MovieCard';
import { VouxaLoader } from '@/components/ui/VouxaLoader';

interface WatchlistItem {
  tmdb_id: string;
  media_type: string;
}

interface WatchlistClientProps {
  initialItems: WatchlistItem[];
}

export default function WatchlistClient({ initialItems }: WatchlistClientProps) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('Recently Added');

  useEffect(() => {
    const fetchItems = async () => {
      try {
        const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
        if (!apiKey) {
          console.error("Missing TMDB API Key");
          setLoading(false);
          return;
        }

        const promises = initialItems.map(async (item, index) => {
          const type = item.media_type === 'tv' ? 'tv' : 'movie';
          const res = await fetch(`https://api.tmdb.org/3/${type}/${item.tmdb_id}?api_key=${apiKey}`, { signal: AbortSignal.timeout(5000) });
          if (!res.ok) return null;
          
          const data = await res.json();
          return {
            ...data,
            media_type: item.media_type,
            original_index: index,
            title: data.title || data.name,
            genre_ids: data.genres?.map((g: { id: number }) => g.id) || []
          };
        });

        const results = await Promise.all(promises);
        setItems(results.filter(Boolean));
      } catch (err) {
        console.error("Failed to fetch watchlist details:", err);
      } finally {
        setLoading(false);
      }
    };

    if (initialItems && initialItems.length > 0) {
      fetchItems();
    } else {
      setLoading(false);
    }
  }, [initialItems]);

  const filteredItems = useMemo(() => {
    let filtered = items;
    
    // Type Filter
    if (filter === 'Movies') {
      filtered = filtered.filter(item => item.media_type === 'movie');
    } else if (filter === 'TV Shows') {
      filtered = filtered.filter(item => item.media_type === 'tv' && !item.genre_ids?.includes(16));
    } else if (filter === 'Anime') {
      filtered = filtered.filter(item => item.genre_ids?.includes(16)); // TMDB animation genre id is 16
    }

    // Search Filter
    if (search.trim()) {
      const s = search.toLowerCase();
      filtered = filtered.filter(item => item.title?.toLowerCase().includes(s));
    }

    // Sorting
    filtered = [...filtered];
    if (sort === 'A-Z') {
      filtered.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sort === 'Z-A') {
      filtered.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
    } else {
      // Recently Added (reverse of provided initialItems array order)
      filtered.sort((a, b) => b.original_index - a.original_index);
    }

    return filtered;
  }, [items, filter, search, sort]);

  const totalCount = items.length;
  const moviesCount = items.filter(i => i.media_type === 'movie').length;
  const tvCount = items.filter(i => i.media_type === 'tv').length;

  return (
    <div className="watchlist-page" style={{ 
      backgroundColor: '#080808', 
      color: '#F2F2F0', 
      fontFamily: 'Inter, sans-serif', 
      minHeight: '100vh', 
      padding: '120px 64px 80px', 
      boxSizing: 'border-box' 
    }}>
      <style>{`
        @media (max-width: 850px) {
          .watchlist-page { padding: max(20px, env(safe-area-inset-top)) 14px calc(110px + env(safe-area-inset-bottom)) !important; min-height: 100dvh !important; }
          .watchlist-header { flex-direction: column !important; align-items: flex-start !important; gap: 10px !important; }
          .watchlist-stats { flex-direction: row !important; flex-wrap: wrap !important; gap: 14px !important; margin-bottom: 20px !important; }
          .watchlist-controls { flex-direction: column !important; align-items: stretch !important; gap: 12px !important; margin-bottom: 20px !important; }
          .watchlist-filters { overflow-x: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; white-space: nowrap; padding-bottom: 4px; }
          .watchlist-filters::-webkit-scrollbar { display: none; }
          .watchlist-filters button { flex-shrink: 0 !important; padding: 8px 16px !important; min-height: 40px; }
          .watchlist-search-sort { flex-direction: column !important; gap: 10px !important; }
          .watchlist-search-sort input, .watchlist-search-sort select { width: 100% !important; min-height: 44px; }
          .watchlist-grid { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 14px 9px !important; }
        }
      `}</style>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        
        {/* Header Section */}
        <div className="watchlist-header" style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '22px', paddingBottom: '18px', borderBottom: '1px solid var(--hairline, rgba(236, 232, 221, 0.08))' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--brass, #C8A96A)' }}>
            <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--brass, #C8A96A)', display: 'inline-block' }} />
            Private Queue
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <h1 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontSize: 'clamp(1.65rem, 3.5vw, 2.3rem)', fontWeight: 700, margin: 0, color: '#ECE8DD', letterSpacing: '-0.02em' }}>My Watchlist</h1>
            <span style={{ 
              backgroundColor: 'rgba(200, 169, 106, 0.1)', 
              color: 'var(--brass, #C8A96A)', 
              padding: '4px 12px', 
              borderRadius: '999px', 
              fontSize: '12px', 
              fontWeight: '600',
              letterSpacing: '0.04em',
              border: '1px solid rgba(200, 169, 106, 0.25)'
            }}>
              {totalCount} Items
            </span>
          </div>
        </div>

        {/* Stats Row */}
        <div className="watchlist-stats" style={{ display: 'flex', gap: '24px', marginBottom: '40px', color: '#7E7E7E', fontSize: '14px' }}>
          <span>Total: <strong style={{ color: '#F2F2F0', fontWeight: '600' }}>{totalCount}</strong></span>
          <span>Movies: <strong style={{ color: '#F2F2F0', fontWeight: '600' }}>{moviesCount}</strong></span>
          <span>TV Shows: <strong style={{ color: '#F2F2F0', fontWeight: '600' }}>{tvCount}</strong></span>
        </div>

        {/* Filters & Actions */}
        <div className="watchlist-controls" style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          marginBottom: '40px', 
          flexWrap: 'wrap', 
          gap: '24px' 
        }}>
          {/* Tabs */}
          <div className="watchlist-filters" style={{ display: 'flex', gap: '8px' }}>
            {['All', 'Movies', 'TV Shows', 'Anime'].map(tab => {
              const isActive = filter === tab;
              return (
                <button 
                  key={tab}
                  onClick={() => setFilter(tab)}
                  style={{
                    padding: '8px 24px',
                    borderRadius: '24px',
                    border: `1px solid ${isActive ? '#7B1016' : 'rgba(255,255,255,0.1)'}`,
                    backgroundColor: isActive ? 'rgba(123, 16, 22, 0.1)' : 'transparent',
                    color: isActive ? '#F2F2F0' : '#7E7E7E',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: '500',
                    transition: 'all 0.2s ease',
                    outline: 'none'
                  }}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <div className="watchlist-search-sort" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            {/* Search Input */}
            <input 
              type="text"
              placeholder="Search watchlist..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                backgroundColor: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                padding: '10px 16px',
                color: '#F2F2F0',
                fontSize: '14px',
                width: '240px',
                outline: 'none',
                transition: 'border-color 0.2s'
              }}
            />

            {/* Sort Dropdown */}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              style={{
                backgroundColor: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                padding: '10px 16px',
                color: '#F2F2F0',
                fontSize: '14px',
                outline: 'none',
                cursor: 'pointer'
              }}
            >
              <option style={{ backgroundColor: '#111' }} value="Recently Added">Recently Added</option>
              <option style={{ backgroundColor: '#111' }} value="A-Z">A-Z</option>
              <option style={{ backgroundColor: '#111' }} value="Z-A">Z-A</option>
            </select>
          </div>
        </div>

        {/* Content Grid */}
        {loading ? (
          <VouxaLoader fullScreen={false} />
        ) : filteredItems.length > 0 ? (
          <div className="watchlist-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '24px' }}>
            {filteredItems.map(item => (
              <MovieCard key={item.id} movie={item} variant="portrait" gridMode={true} />
            ))}
          </div>
        ) : (
          <div style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center', 
            justifyContent: 'center', 
            padding: '80px 20px', 
            border: '1px dashed rgba(255,255,255,0.1)', 
            borderRadius: '16px', 
            backgroundColor: 'rgba(255,255,255,0.02)' 
          }}>
            <svg 
              width="64" height="64" viewBox="0 0 24 24" 
              fill="none" stroke="#7E7E7E" strokeWidth="1.5" 
              strokeLinecap="round" strokeLinejoin="round" 
              style={{ marginBottom: '24px' }}
            >
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
            <h3 style={{ fontSize: '20px', fontWeight: '600', marginBottom: '8px', color: '#F2F2F0' }}>
              Your watchlist is empty
            </h3>
            <p style={{ color: '#7E7E7E', marginBottom: '24px', maxWidth: '300px', textAlign: 'center', lineHeight: '1.5' }}>
              {search 
                ? "No items match your current filters and search criteria." 
                : "Looks like you haven't added any movies, shows, or anime to your watchlist yet."}
            </p>
            {!search && (
              <Link 
                href="/" 
                style={{ 
                  backgroundColor: '#7B1016', 
                  color: '#F2F2F0', 
                  padding: '12px 24px', 
                  borderRadius: '8px', 
                  textDecoration: 'none', 
                  fontWeight: '500', 
                  transition: 'background 0.2s',
                  boxShadow: '0 4px 12px rgba(123,16,22,0.3)'
                }}
              >
                Browse Movies
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
