import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { fetchItemReviews } from '@/lib/supabase/reviews';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const itemId = searchParams.get('itemId');
  const mediaType = searchParams.get('mediaType');

  const parsedId = itemId ? parseInt(itemId, 10) : NaN;
  if (!Number.isInteger(parsedId) || (mediaType !== 'movie' && mediaType !== 'tv' && mediaType !== 'anime')) {
    return NextResponse.json({ error: 'Missing params' }, { status: 400 });
  }

  const supabase = await createClient();
  const { reviews, error } = await fetchItemReviews(supabase, parsedId, mediaType);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ reviews });
}
