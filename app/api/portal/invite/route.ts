import {createClient} from '@/lib/supabase/server';
import {createClient as adminClient} from '@supabase/supabase-js';
import {NextResponse} from 'next/server';
export async function POST(req:Request){
 const fail=(error:string,status=400)=>NextResponse.json({error},{status});
 if(req.headers.get('origin')!==new URL(req.url).origin)return fail('Invalid origin',403);
 const s=await createClient();const {data:{user}}=await s.auth.getUser();if(!user)return fail('Sign in',401);
 const {data:role}=await s.from('user_roles').select('role').eq('user_id',user.id).eq('role','va').maybeSingle();if(!role)return fail('Forbidden',403);
 const {clientId}=await req.json();const {data:c}=await s.from('va_clients').select('id,email').eq('id',clientId).eq('user_id',user.id).maybeSingle();if(!c?.email)return fail('Client email required');
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;const origin=process.env.PORTAL_SITE_URL;if(!key||!origin)return fail('Server configuration missing',503);
 const a=adminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:existing}=await a.from('portal_accounts').select('client_id').eq('client_id',c.id).maybeSingle();if(existing)return fail('Already linked');
 const {data,error}=await a.auth.admin.inviteUserByEmail(c.email,{redirectTo:origin+'/auth/update-password'});if(error||!data.user)return fail(error?.message||'Invitation failed');
 const id=data.user.id;const {error:link}=await a.from('portal_accounts').insert({client_id:c.id,account_id:id});if(link)return fail('Invite sent but linking failed; administrator repair required',500);
 const {error:grant}=await a.from('user_roles').insert({user_id:id,role:'client'});if(grant)return fail('Account linked but role grant failed; administrator repair required',500);
 return NextResponse.json({ok:true});
}
