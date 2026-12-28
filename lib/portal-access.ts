import {createClient} from '@/lib/supabase/server';
import {redirect} from 'next/navigation';
export async function requireRole(role:string){const s=await createClient(); const {data:{user}}=await s.auth.getUser(); if(!user) redirect('/auth/login'); const {data}=await s.from('user_roles').select('role').eq('user_id',user.id).eq('role',role).maybeSingle(); if(!data) redirect('/dashboard'); return user;}
