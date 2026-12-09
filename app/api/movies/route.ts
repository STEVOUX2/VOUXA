import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
  const limit = Math.max(1, Math.min(100, parseInt(searchParams.get('limit') || '20') || 20));
  const sort = searchParams.get('sort') || 'created_at';
  const search = (searchParams.get('search') || '').trim();
  const genre = searchParams.get('genre');
  const year = searchParams.get('year');

  const supabase = await createClient();
  let query = supabase.from('movies').select('*', { count: 'exact' });

  if (search) {
    query = query.ilike('title', `%${search}%`);
  }

  if (genre) {
    query = query.contains('genres', [genre]);
  }
  
  if (year) {
    query = query.gte('release_date', `${year}-01-01`).lte('release_date', `${year}-12-31`);
  }

  switch (sort) {
    case 'date':
      query = query.order('release_date', { ascending: false });
      break;
    case 'rating':
      query = query.order('vote_average', { ascending: false });
      break;
    case 'title':
      query = query.order('title', { ascending: true });
      break;
    case 'popularity':
      query = query.order('popularity', { ascending: false });
      break;
    case 'created_at':
    default:
      query = query.order('created_at', { ascending: false });
      break;
  }

  const from = (page - 1) * limit;
  const to = from + limit - 1;
  query = query.range(from, to);

  const { data: movies, count, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    movies: movies || [],
    count: count ?? 0,
    total: count ?? 0,
    page,
    totalPages: count ? Math.ceil(count / limit) : 0
  });
}
