'use server';

import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth/session';
import { revalidatePath } from 'next/cache';

export async function updateHomepageConfig(config: any) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return { error: 'Unauthorized: Admin access required.' };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from('vouxa_settings')
    .select('id, homepage_config')
    .eq('id', 1)
    .maybeSingle();

  const existingConfig = (existing?.homepage_config as Record<string, any>) || {};
  const mergedConfig = {
    ...existingConfig,
    ...(config && typeof config === 'object' ? config : {}),
  };

  if (existing) {
    const { error } = await supabase
      .from('vouxa_settings')
      .update({ homepage_config: mergedConfig })
      .eq('id', 1);
    if (error) return { error: error.message };
  } else {
    const { error: insertError } = await supabase
      .from('vouxa_settings')
      .insert({ id: 1, homepage_config: mergedConfig });
    if (insertError) return { error: insertError.message };
  }

  revalidatePath('/');
  revalidatePath('/admin/tmdb');
  return { success: true };
}
