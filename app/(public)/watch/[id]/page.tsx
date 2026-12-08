import { auth } from '@/auth';
import { createClient } from '@/lib/supabase/server';
import { WatchClient } from './WatchClient';
import { redirect } from 'next/navigation';

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const supabase = await createClient();
  
  let movie = null;
  let subtitles: any[] = [];

  if (isUuid) {
    const { data } = await supabase.from('movies').select('*').eq('id', id).maybeSingle();
    movie = data;
  } else {
    const { data } = await supabase.from('movies').select('*').eq('tmdb_id', parseInt(id)).maybeSingle();
    movie = data;
  }

  let initialRuntime = 0;
  
  if (movie) {
    const { data } = await supabase.from('subtitles').select('*').eq('movie_id', movie.id);
    subtitles = data || [];
    
    const session = await auth();
    const user = session?.user;
    
    if (!user) {
      redirect('/auth/signin');
    }

    if (user) {
      const { data: history } = await supabase
        .from('user_history')
        .select('last_position, runtime')
        .eq('user_id', user.id)
        .eq('tmdb_id', movie.tmdb_id?.toString() || id)
        .maybeSingle();
      
      if (history) {
        initialRuntime = history.last_position > 0 ? history.last_position : (history.runtime || 0) * 60;
      }
    }
  }

  return <WatchClient initialMovie={movie} initialSubtitles={subtitles} idParam={id} initialRuntime={initialRuntime} />;
}
