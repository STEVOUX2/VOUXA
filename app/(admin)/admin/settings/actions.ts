'use server';

import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth/session';
import { revalidatePath } from 'next/cache';

export async function updateSettings(data: any) {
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
  const nextConfig = {
    ...existingConfig,
    ...(typeof data?.server_warning_text === 'string'
      ? { server_warning_text: data.server_warning_text.trim() }
      : {}),
  };

  const payload = {
    maintenance_mode: Boolean(data?.maintenance_mode),
    maintenance_text: String(data?.maintenance_text ?? ''),
    announcement_text: String(data?.announcement_text ?? ''),
    homepage_config: nextConfig,
    updated_at: new Date().toISOString(),
  };

  if (existing) {
    const { error } = await supabase
      .from('vouxa_settings')
      .update(payload)
      .eq('id', 1);
    if (error) return { error: error.message };
  } else {
    const { error: insertError } = await supabase
      .from('vouxa_settings')
      .insert({ id: 1, ...payload });
    if (insertError) return { error: insertError.message };
  }

  revalidatePath('/', 'layout');
  revalidatePath('/admin/settings');
  return { success: true };
}
