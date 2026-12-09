'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, ThumbsDown, ThumbsUp } from 'lucide-react';
import { addReview, voteReview } from '@/app/actions/user';

interface Review {
  id: string;
  rating: number;
  review_text: string;
  has_spoiler: boolean;
  created_at: string;
  profiles: { display_name: string | null; avatar_url: string | null; username: string | null };
  review_votes: { vote: string; user_id: string }[];
}

interface Props {
  itemId: number;
  mediaType: string;
  initialReviews: Review[];
  currentUserId?: string;
}

export function ReviewSection({ itemId, mediaType, initialReviews, currentUserId }: Props) {
  const [reviews, setReviews] = useState<Review[]>(initialReviews);
  const [hoverRating, setHoverRating] = useState(0);
  const [selectedRating, setSelectedRating] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [hasSpoiler, setHasSpoiler] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const router = useRouter();

  // Always re-fetch reviews client-side to ensure freshness
  useEffect(() => {
    if (!itemId) return;
    fetch(`/api/reviews?itemId=${itemId}&mediaType=${mediaType}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data?.reviews) setReviews(data.reviews); })
      .catch(() => {});
  }, [itemId, mediaType]);

  useEffect(() => {
    setReviews(initialReviews);
  }, [initialReviews]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRating) { setSubmitError('Please select a star rating.'); return; }
    if (!currentUserId) { setSubmitError('Please sign in to leave a review.'); return; }
    setSubmitting(true);
    setSubmitError('');
    const res = await addReview(itemId, mediaType, selectedRating, reviewText, hasSpoiler);
    if (res.error) { setSubmitError(res.error); }
    else {
      setSubmitSuccess(true);
      
      // Optimistic update
      const newReview = {
        id: Math.random().toString(), // temporary ID
        rating: selectedRating,
        review_text: reviewText,
        has_spoiler: hasSpoiler,
        created_at: new Date().toISOString(),
        profiles: { display_name: 'You', avatar_url: null, username: 'you' },
        review_votes: []
      };
      setReviews(prev => [newReview, ...prev]);

      setReviewText('');
      setSelectedRating(0);
      setHasSpoiler(false);
      router.refresh(); 
      setTimeout(() => setSubmitSuccess(false), 3000);
    }
    setSubmitting(false);
  };

  const handleVote = async (reviewId: string, vote: 'agree' | 'disagree') => {
    if (!currentUserId) return;
    await voteReview(reviewId, vote);
    // Optimistic update
    setReviews(prev => prev.map(r => {
      if (r.id !== reviewId) return r;
      const existingVote = r.review_votes.find(v => v.user_id === currentUserId);
      let newVotes = r.review_votes.filter(v => v.user_id !== currentUserId);
      if (!existingVote || existingVote.vote !== vote) {
        newVotes = [...newVotes, { vote, user_id: currentUserId }];
      }
      return { ...r, review_votes: newVotes };
    }));
  };

  const avgRating = reviews.length > 0 ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null;

  return (
    <div className="review-section" style={{ marginTop: '64px', paddingTop: '40px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
      <style>{`
        @media (max-width: 768px) {
          .review-section { margin-top: 32px !important; padding-top: 24px !important; }
          .review-form { padding: 16px !important; }
          .review-form-actions { flex-direction: column !important; align-items: stretch !important; }
          .review-form-actions label { margin-bottom: 8px; }
          .review-form-actions div { width: 100%; justify-content: space-between; }
          .review-form-actions button { width: 100%; }
          .review-item { flex-direction: column !important; gap: 12px !important; padding: 16px !important; }
          .review-item-header { flex-direction: column !important; align-items: flex-start !important; gap: 4px !important; }
          .review-date { margin-left: 0 !important; }
          .review-item-actions { flex-wrap: wrap !important; }
        }
      `}</style>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px', marginBottom: '26px', paddingBottom: '12px', borderBottom: '1px solid rgba(236,232,221,0.08)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#8E8882' }}>Audience Perspectives</span>
          <h2 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontSize: 'clamp(1.25rem, 2.2vw, 1.55rem)', fontWeight: 600, color: '#ECE8DD', margin: 0, letterSpacing: '-0.02em' }}>
            Screening Notes
          </h2>
        </div>
        {avgRating && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'rgba(200,169,106,0.08)', border: '1px solid rgba(200,169,106,0.24)', borderRadius: '999px', padding: '5px 14px' }}>
            <span style={{ color: '#C8A96A', fontSize: '14px' }}>★</span>
            <span style={{ color: '#ECE8DD', fontWeight: 600, fontSize: '14px' }}>{avgRating}</span>
            <span style={{ color: '#9E9890', fontSize: '12px' }}>({reviews.length})</span>
          </div>
        )}
      </div>

      {/* Review Form */}
      <div className="review-form" style={{ background: '#0C0C0F', border: '1px solid rgba(236,232,221,0.08)', borderRadius: '10px', padding: '22px', marginBottom: '32px' }}>
        <h3 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontSize: '16px', fontWeight: 600, color: '#ECE8DD', margin: '0 0 14px 0' }}>Write a Note</h3>
        <form onSubmit={handleSubmit}>
          {/* Star selector */}
          <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
            {[1,2,3,4,5].map(star => (
              <button
                key={star} type="button" data-compact="true"
                onClick={() => setSelectedRating(star)}
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '25px', color: star <= (hoverRating || selectedRating) ? '#C8A96A' : 'rgba(236,232,221,0.16)', transition: 'color 0.15s, transform 0.15s', transform: star <= (hoverRating || selectedRating) ? 'scale(1.15)' : 'scale(1)', padding: '0 2px' }}
              >★</button>
            ))}
            {selectedRating > 0 && <span style={{ marginLeft: '8px', color: '#9E9890', fontSize: '13px', alignSelf: 'center' }}>{['','Poor','Fair','Solid','Memorable','Essential'][selectedRating]}</span>}
          </div>

          <textarea
            value={reviewText}
            onChange={e => setReviewText(e.target.value)}
            placeholder="Share your perspective on this screening... (optional)"
            rows={3}
            style={{ width: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(236,232,221,0.1)', color: '#ECE8DD', padding: '12px 14px', borderRadius: '8px', fontSize: '14px', fontFamily: 'Inter, sans-serif', resize: 'vertical', outline: 'none', marginBottom: '14px' }}
          />

          <div className="review-form-actions" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', color: '#9E9890', fontSize: '13px' }}>
              <input type="checkbox" checked={hasSpoiler} onChange={e => setHasSpoiler(e.target.checked)} style={{ accentColor: '#8F1622', width: '15px', height: '15px' }} />
              <AlertTriangle size={14} color="#C8A96A" />
              Contains spoilers
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {submitError && <span style={{ color: '#DF8B93', fontSize: '13px' }}>{submitError}</span>}
              {submitSuccess && <span style={{ color: '#86efac', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Check size={14} /> Note posted</span>}
              <button type="submit" disabled={submitting} style={{ background: '#8F1622', border: '1px solid rgba(215,71,85,0.35)', color: '#ECE8DD', padding: '10px 24px', borderRadius: '999px', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer', opacity: submitting ? 0.7 : 1, transition: 'opacity 0.2s' }}>
                {submitting ? 'Submitting...' : 'Publish Note'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Reviews List */}
      {reviews.length === 0 ? (
        <p style={{ color: '#8E8882', fontSize: '14px', textAlign: 'center', padding: '28px 0' }}>No screening notes yet. Leave the first impression.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {reviews.map(review => {
            const name = review.profiles?.display_name || review.profiles?.username || 'Anonymous';
            const agreeCount = review.review_votes.filter(v => v.vote === 'agree').length;
            const disagreeCount = review.review_votes.filter(v => v.vote === 'disagree').length;
            const myVote = review.review_votes.find(v => v.user_id === currentUserId)?.vote;
            const isRevealed = revealedSpoilers.has(review.id);

            return (
              <div key={review.id} className="review-item" style={{ borderBottom: '1px solid rgba(236,232,221,0.07)', padding: '22px 4px', display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                {/* Avatar */}
                  <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'linear-gradient(135deg, #7B1016, #4A0B10)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '15px', fontWeight: 600, color: '#ECE8DD', flexShrink: 0, overflow: 'hidden' }}>
                    {review.profiles?.avatar_url ? <img src={review.profiles.avatar_url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : name[0]?.toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, width: '100%' }}>
                    <div className="review-item-header" style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 650, color: '#ECE8DD', fontSize: '14px' }}>{name}</span>
                      <span style={{ color: '#C8A96A', fontSize: '12.5px', letterSpacing: '1px' }}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>
                      {review.has_spoiler && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(177, 34, 46, 0.16)', color: '#DF8B93', fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(215,71,85,0.28)', letterSpacing: '0.08em' }}>
                          SPOILER
                        </span>
                      )}
                      <span className="review-date" style={{ color: '#8E8882', fontSize: '12px', marginLeft: 'auto' }}>{new Date(review.created_at).toLocaleDateString()}</span>
                    </div>

                    {review.review_text && (
                      review.has_spoiler && !isRevealed ? (
                        <div style={{ position: 'relative' }}>
                          <p style={{ color: '#B4AEA6', fontSize: '14px', lineHeight: 1.65, filter: 'blur(5px)', userSelect: 'none', margin: '0 0 10px 0' }}>{review.review_text}</p>
                          <button type="button" data-compact="true" onClick={() => setRevealedSpoilers(prev => new Set([...prev, review.id]))} style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(236,232,221,0.16)', color: '#ECE8DD', padding: '5px 14px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Reveal Note</button>
                        </div>
                      ) : (
                        <p style={{ color: '#C6C0B8', fontSize: '14px', lineHeight: 1.65, margin: '0 0 12px 0' }}>{review.review_text}</p>
                      )
                    )}

                    {/* Vote buttons */}
                    <div className="review-item-actions" style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                      <button type="button" data-compact="true" onClick={() => handleVote(review.id, 'agree')} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: myVote === 'agree' ? 'rgba(200,169,106,0.14)' : 'transparent', border: `1px solid ${myVote === 'agree' ? 'rgba(200,169,106,0.38)' : 'rgba(236,232,221,0.1)'}`, color: myVote === 'agree' ? '#C8A96A' : '#8E8882', padding: '5px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s', fontFamily: 'Inter, sans-serif' }}>
                        <ThumbsUp size={13} /> Agree {agreeCount > 0 && agreeCount}
                      </button>
                      <button type="button" data-compact="true" onClick={() => handleVote(review.id, 'disagree')} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: myVote === 'disagree' ? 'rgba(177,34,46,0.16)' : 'transparent', border: `1px solid ${myVote === 'disagree' ? 'rgba(215,71,85,0.4)' : 'rgba(236,232,221,0.1)'}`, color: myVote === 'disagree' ? '#DF8B93' : '#8E8882', padding: '5px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s', fontFamily: 'Inter, sans-serif' }}>
                        <ThumbsDown size={13} /> Disagree {disagreeCount > 0 && disagreeCount}
                      </button>
                    </div>
                  </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
