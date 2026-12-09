import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { Lock, Sparkles, Trophy } from 'lucide-react';
import { auth } from '@/auth';
import { getUserAchievements } from '@/app/actions/user';

export const metadata = { title: 'Achievements' };

export default async function AchievementsPage() {
  const session = await auth();
  if (!session?.user) redirect('/');
  const supabase = await createClient();

  const [achResult, pointsRes] = await Promise.all([
    getUserAchievements(),
    supabase.from('user_points').select('total_points').eq('user_id', session.user.id).maybeSingle(),
  ]);

  const achievements = achResult.all || [];
  const earned = achResult.earned || [];
  const earnedIds = new Set(earned.map((e: any) => e.achievement_id));
  const earnedMap = Object.fromEntries(earned.map((e: any) => [e.achievement_id, e.unlocked_at]));
  const totalPoints = pointsRes.data?.total_points || 0;
  const earnedCount = earnedIds.size;
  const totalCount = achievements.length;
  const progressPercent = totalCount > 0 ? (earnedCount / totalCount) * 100 : 0;

  return (
    <div className="ach-page">
      <style>{`
        .ach-page {
          background: #080808;
          color: #ECE8DD;
          min-height: 100dvh;
          font-family: Inter, system-ui, sans-serif;
          padding: 112px 48px 80px;
          box-sizing: border-box;
        }
        .ach-wrap {
          max-width: 1160px;
          margin: 0 auto;
        }
        .ach-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          margin-bottom: 32px;
          padding-bottom: 20px;
          border-bottom: 1px solid rgba(236, 232, 221, 0.08);
          flex-wrap: wrap;
          gap: 20px;
        }
        .ach-eyebrow {
          display: block;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          color: #C8A96A;
          margin-bottom: 8px;
        }
        .ach-title {
          font-family: var(--font-display), Georgia, serif;
          margin: 0 0 8px 0;
          font-size: clamp(1.9rem, 4.2vw, 3rem);
          font-weight: 600;
          letter-spacing: -0.025em;
          line-height: 1.05;
          color: #ECE8DD;
        }
        .ach-subtitle {
          margin: 0;
          color: #9E9890;
          font-size: 14.5px;
        }
        .ach-points-card {
          background: linear-gradient(135deg, rgba(200, 169, 106, 0.12), rgba(143, 22, 34, 0.08));
          border: 1px solid rgba(200, 169, 106, 0.28);
          border-radius: 10px;
          padding: 14px 26px;
          text-align: center;
        }
        .ach-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
          gap: 16px;
        }
        @media (max-width: 850px) {
          .ach-page {
            padding: max(24px, env(safe-area-inset-top)) 16px calc(114px + env(safe-area-inset-bottom));
          }
          .ach-points-card {
            width: 100%;
          }
          .ach-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
      <div className="ach-wrap">
        <div className="ach-header">
          <div>
            <span className="ach-eyebrow">Screening Honors</span>
            <h1 className="ach-title">Achievements</h1>
            <p className="ach-subtitle">
              {earnedCount} of {totalCount} archival distinctions unlocked
            </p>
          </div>

          <div className="ach-points-card">
            <div style={{ fontSize: '0.72rem', color: '#C8A96A', textTransform: 'uppercase', letterSpacing: '0.16em', marginBottom: '4px', fontWeight: 600 }}>
              VOUXA Score
            </div>
            <div style={{ fontFamily: 'var(--font-display), Georgia, serif', fontSize: '2.1rem', fontWeight: 700, color: '#ECE8DD', lineHeight: 1 }}>
              {totalPoints.toLocaleString()}
            </div>
          </div>
        </div>

        <div style={{ marginBottom: '40px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '0.82rem', color: '#9E9890', fontWeight: 500, letterSpacing: '0.04em' }}>
            <span>Collection Progress</span>
            <span style={{ color: '#ECE8DD', fontWeight: 600 }}>{Math.round(progressPercent)}%</span>
          </div>
          <div style={{ height: '4px', backgroundColor: 'rgba(236, 232, 221, 0.1)', borderRadius: '999px', overflow: 'hidden' }}>
            <div style={{
              width: `${progressPercent}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #8F1622, #C8A96A)',
              borderRadius: '999px',
              transition: 'width 0.8s ease-in-out',
            }} />
          </div>
        </div>

        <div className="ach-grid">
          {achievements.map((ach: any) => {
            const isEarned = earnedIds.has(ach.id);
            const unlockedAt = isEarned ? new Date(earnedMap[ach.id]).toLocaleDateString() : null;
            const pts = Number(ach.points ?? ach.points_reward ?? 0);

            return (
              <div key={ach.id} style={{
                backgroundColor: isEarned ? '#0F0E10' : 'rgba(255,255,255,0.015)',
                border: isEarned ? '1px solid rgba(200, 169, 106, 0.28)' : '1px solid rgba(236, 232, 221, 0.06)',
                borderRadius: '10px',
                padding: '22px',
                display: 'flex',
                flexDirection: 'column',
                opacity: isEarned ? 1 : 0.56,
                position: 'relative',
                overflow: 'hidden',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
                  <div style={{
                    width: '46px',
                    height: '46px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isEarned ? 'rgba(200, 169, 106, 0.12)' : 'rgba(255,255,255,0.04)',
                    border: isEarned ? '1px solid rgba(200, 169, 106, 0.24)' : '1px solid rgba(255,255,255,0.06)',
                    borderRadius: '8px',
                    color: isEarned ? '#C8A96A' : '#8E8882',
                  }}>
                    {isEarned ? <Trophy size={21} /> : <Lock size={19} />}
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: isEarned ? 'rgba(200, 169, 106, 0.12)' : 'rgba(255,255,255,0.04)', padding: '4px 10px', borderRadius: '999px' }}>
                    <Sparkles size={11} color={isEarned ? '#C8A96A' : '#8E8882'} />
                    <span style={{ fontSize: '0.8rem', fontWeight: 650, color: isEarned ? '#C8A96A' : '#8E8882' }}>+{pts}</span>
                  </div>
                </div>

                <h3 style={{ fontFamily: 'var(--font-display), Georgia, serif', margin: '0 0 8px 0', fontSize: '1.15rem', fontWeight: 600, color: isEarned ? '#ECE8DD' : '#9E9890' }}>
                  {ach.name}
                </h3>
                <p style={{ margin: '0 0 18px 0', fontSize: '0.86rem', color: '#8E8882', lineHeight: 1.55, flexGrow: 1 }}>
                  {ach.description}
                </p>

                <div style={{ fontSize: '0.76rem', color: '#7E7972', borderTop: '1px solid rgba(236, 232, 221, 0.07)', paddingTop: '12px' }}>
                  {isEarned ? `Unlocked ${unlockedAt}` : 'Locked'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
