'use server';

import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth/session';
import { revalidatePath } from 'next/cache';

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return null;
  }
  return user;
}

export async function addServer(data: any) {
  if (!(await requireAdmin())) {
    return { error: 'Unauthorized: Admin access required.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('vouxa_servers').insert(data);
  if (error) return { error: error.message };
  revalidatePath('/admin/servers');
  return { success: true };
}

export async function updateServer(id: string, data: any) {
  if (!(await requireAdmin())) {
    return { error: 'Unauthorized: Admin access required.' };
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from('vouxa_servers')
    .update(data)
    .eq('id', id);

  if (error) return { error: error.message };

  revalidatePath('/admin/servers');
  return { success: true };
}

export async function deleteServer(id: string) {
  if (!(await requireAdmin())) {
    return { error: 'Unauthorized: Admin access required.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('vouxa_servers').delete().eq('id', id);
  if (error) return { error: error.message };
  revalidatePath('/admin/servers');
  return { success: true };
}
