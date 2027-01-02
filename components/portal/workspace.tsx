'use client';
import {useEffect,useState,useMemo,useRef} from 'react';
import {createClient} from '@/lib/supabase/client';
import type {RealtimeChannel} from '@supabase/supabase-js';
type Msg={client_id:string;id:string;sender_id:string;body:string;created_at:string;reply_id:string|null;attachment:string|null;deleted:boolean;edited_at:string|null};
type Client={id:string;client_name:string;email:string|null;phone?:string|null;company?:string|null;status?:'active'|'inactive';hourly_rate?:number|null;currency_code?:string|null;notes?:string|null};
type Project={id:string;project_name:string;status:string;due_date:string|null};
type Invoice={project_id?:string|null;id:string;invoice_number:string;amount:number;status:string;due_date:string|null};
type RequestRow={id:string;title:string;description:string;status:string};
type ParticipantNames={va_name:string;client_name:string};
export default function Workspace({uid,owner}:{uid:string;owner:boolean}){
 const s=useMemo(()=>createClient(),[]);const [clients,C]=useState<Client[]>([]),[linked,L]=useState<string[]>([]),[cid,S]=useState(''),[messages,M]=useState<Msg[]>([]),[reads,R]=useState<{reader_id:string;read_at:string}[]>([]),[projects,P]=useState<Project[]>([]),[invoices,I]=useState<Invoice[]>([]),[available,A]=useState<Invoice[]>([]),[requests,Q]=useState<RequestRow[]>([]),[draft,D]=useState(''),[reply,B]=useState<string|null>(null),[editing,E]=useState<string|null>(null),[file,F]=useState<File|null>(null),[search,H]=useState(''),[err,X]=useState(''),[busy,U]=useState(false),[online,O]=useState(false),[typing,T]=useState(false),[limit,N]=useState(50),[tab,V]=useState('Messages'),[title,J]=useState(''),[description,K]=useState(''),[invoiceId,W]=useState(''),[counts,Y]=useState<Record<string,number>>({}),[participantNames,setParticipantNames]=useState<ParticipantNames|null>(null);
 const searchVersion=useRef(0);const running=useRef(false);const lastTyping=useRef(0);const channel=useRef<RealtimeChannel|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);const input=useRef<HTMLInputElement>(null);
const bottomRef=useRef<HTMLDivElement>(null);
 const [clientEditor, setClientEditor] = useState<Client|null>(null);
 const [clientForm, setClientForm] = useState({client_name:'',email:'',phone:'',company:'',status:'active' as 'active'|'inactive',hourly_rate:'0',currency_code:'PHP',notes:''});
 const [savingClient,setSavingClient]=useState(false);
 async function accounts(){const a=await s.from('portal_accounts').select('client_id');if(a.error){X(a.error.message);return;}const ids=(a.data||[]).map(x=>x.client_id);L(ids);if(owner){const c=await s.from('va_clients').select('id,client_name,email,phone,company,status,hourly_rate,currency_code,notes').eq('user_id',uid).order('client_name');if(c.error)X(c.error.message);C(c.data||[]);const i=await s.from('va_invoices').select('id,invoice_number,amount,status,due_date,project_id').eq('user_id',uid).order('issue_date',{ascending:false});if(i.error)X(i.error.message);A(i.data||[]);}else C(ids.map(id=>({id,client_name:'Your VA',email:null})));S(old=>old||ids[0]||'');}
 useEffect(()=>{void accounts();},[s,uid,owner]);
 useEffect(()=>{let live=true;async function count(){const entries=await Promise.all(linked.map(async id=>{const r=await s.from('portal_reads').select('read_at').eq('client_id',id).eq('reader_id',uid).maybeSingle();const m=await s.from('portal_messages').select('id',{count:'exact',head:true}).eq('client_id',id).neq('sender_id',uid).eq('deleted',false).gt('created_at',r.data?.read_at||'1970-01-01');return [id,m.count||0] as const;}));if(live)Y(Object.fromEntries(entries));}void count();const t=setInterval(count,30000);return()=>{live=false;clearInterval(t);};},[linked,s,uid,messages]);
 useEffect(()=>{
  if(!cid){setParticipantNames(null);return;}
  let live=true;
  setParticipantNames(null);
  (async()=>{
   const {data,error}=await s.rpc('portal_participant_names',{c:cid});
   if(!live)return;
   if(error){
    // The chat still works if the optional participant-name RPC has not been installed.
    console.warn('Could not load portal participant names:',error.message);
    return;
   }
   const row=Array.isArray(data)?data[0]:data;
   if(row)setParticipantNames({
    va_name:row.va_name||'Your VA',
    client_name:row.client_name||'Client'
   });
  })();
  return()=>{live=false;};
 },[cid,s]);
 useEffect(()=>{M([]);R([]);P([]);I([]);Q([]);B(null);E(null);D('');F(null);O(false);T(false);H('');J('');K('');W('');Z(null);N(50);if(input.current)input.current.value='';},[cid]);
 useEffect(()=>{if(!cid||!linked.includes(cid))return;let live=true;let version=0;async function load(){const current=++version;const [m,r,p,i,q]=await Promise.all([s.from('portal_messages').select('*').eq('client_id',cid).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(limit),s.from('portal_reads').select('reader_id,read_at').eq('client_id',cid),s.rpc('portal_projects',{c:cid}),s.rpc('portal_invoices',{c:cid}),s.from('portal_requests').select('*').eq('client_id',cid).order('created_at',{ascending:false})]);if(!live||current!==version)return;const error=[m,r,p,i,q].find(x=>x.error)?.error;if(error)X(error.message);M((m.data||[]).reverse());R(r.data||[]);P(p.data||[]);I(i.data||[]);Q(q.data||[]);}void load();const c=s.channel('portal:'+cid,{config:{private:true,presence:{key:uid}}});channel.current=c;c.on('postgres_changes',{event:'*',schema:'public',table:'portal_messages',filter:'client_id=eq.'+cid},load).on('postgres_changes',{event:'*',schema:'public',table:'portal_reads',filter:'client_id=eq.'+cid},load).on('postgres_changes',{event:'*',schema:'public',table:'portal_requests',filter:'client_id=eq.'+cid},load).on('presence',{event:'sync'},()=>{if(live)O(Object.keys(c.presenceState()).some(k=>k!==uid));}).on('broadcast',{event:'typing'},({payload})=>{if(payload.uid===uid||!live)return;T(true);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>T(false),2500);}).subscribe(status=>{if(status==='SUBSCRIBED'){void c.track({online:true});void load();}if(status==='CHANNEL_ERROR')X('Live connection unavailable; refresh to retry.');});return()=>{live=false;channel.current=null;if(timer.current)clearTimeout(timer.current);void s.removeChannel(c);};},[cid,linked,limit,s,uid]);
 useEffect(()=>{if(!cid||tab!=='Messages'||!messages.length||messages.some(m=>m.client_id!==cid))return;const last=messages[messages.length-1];if(reads.some(r=>r.reader_id===uid&&r.read_at>=last.created_at))return;void (async()=>{const row={client_id:cid,reader_id:uid,read_at:last.created_at};const {error}=await s.from('portal_reads').insert(row);if(error?.code==='23505'){const update=await s.from('portal_reads').update({read_at:row.read_at}).eq('client_id',cid).eq('reader_id',uid);if(update.error)X(update.error.message);}else if(error)X(error.message);})();},[cid,messages,reads,s,tab,uid]);
  // Automatically keep the conversation positioned at its newest message.
  // The effect runs when the latest message changes, not when older messages are prepended.
  const latestMessageId=messages[messages.length-1]?.id;
  useEffect(()=>{
   if(!cid||tab!=='Messages'||!latestMessageId)return;
   const frame=requestAnimationFrame(()=>{
    const container=bottomRef.current?.parentElement;
    if(container)container.scrollTop=container.scrollHeight;
   });
   return()=>cancelAnimationFrame(frame);
  },[cid,tab,latestMessageId]);
 function readableError(e:unknown):string{
  if(e instanceof Error)return e.message;
  if(e&&typeof e==='object'){
    const value=e as {message?:unknown;details?:unknown;hint?:unknown;code?:unknown};
    const parts=[value.message,value.details,value.hint].filter((v):v is string=>typeof v==='string'&&v.trim().length>0);
    if(parts.length)return [value.code?`Code: ${String(value.code)}`:'',...parts].filter(Boolean).join(' — ');
    try{return JSON.stringify(e);}catch{return 'An unknown application error occurred.';}
  }
  return typeof e==='string'?e:'An unknown application error occurred.';
}
async function run(fn:()=>Promise<void>){if(running.current)return;running.current=true;U(true);X('');try{await fn();}catch(e){const message=readableError(e);console.error('Client portal action failed:',e);X(message);}finally{running.current=false;U(false);}}
 async function send(){
  await run(async()=>{
   if(!linked.includes(cid)||(!draft.trim()&&!file))return;

   // Confirm that the active Supabase session belongs to this Workspace.
   const {data:{user},error:authError}=await s.auth.getUser();
   if(authError)throw authError;
   if(!user||user.id!==uid){
    throw new Error('Account session mismatch. Please sign out and sign in again.');
   }

   let attachment:string|null=null;
   if(file){
    if(file.size>10485760)throw Error('Maximum file size is 10 MB');
    attachment=`${cid}/${uid}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
    const upload=await s.storage.from('portal-files').upload(attachment,file);
    if(upload.error)throw upload.error;
   }

   const result=editing
    ?await s.from('portal_messages')
      .update({body:draft,edited_at:new Date().toISOString()})
      .eq('id',editing).eq('client_id',cid).eq('sender_id',uid)
    :await s.from('portal_messages')
      .insert({client_id:cid,sender_id:uid,body:draft,reply_id:reply,attachment});

   if(result.error)throw result.error;
   D('');B(null);E(null);F(null);
   if(input.current)input.current.value='';
  });
 }
 function editClient(client:Client){
  if(!owner)return;
  setClientEditor(client);
  setClientForm({
   client_name:client.client_name||'',
   email:client.email||'',
   phone:client.phone||'',
   company:client.company||'',
   status:client.status||'active',
   hourly_rate:String(client.hourly_rate??0),
   currency_code:client.currency_code||'PHP',
   notes:client.notes||''
  });
 }
 async function saveClient(){
  if(!owner||!clientEditor)return;
  const name=clientForm.client_name.trim();
  const email=clientForm.email.trim();
  const rate=Number(clientForm.hourly_rate);
  const currency=clientForm.currency_code.trim().toUpperCase();
  if(!name){X('Client name is required.');return;}
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){X('Enter a valid email address.');return;}
  if(!Number.isFinite(rate)||rate<0){X('Hourly rate must be zero or greater.');return;}
  if(!/^[A-Z]{3}$/.test(currency)){X('Currency must be a three-letter code, such as PHP, THB, or USD.');return;}
  setSavingClient(true);X('');
  try{
   const {data,error}=await s.from('va_clients').update({
    client_name:name,email:email||null,phone:clientForm.phone.trim()||null,
    company:clientForm.company.trim()||null,status:clientForm.status,
    hourly_rate:rate,currency_code:currency,notes:clientForm.notes.trim()||null,
    updated_at:new Date().toISOString()
   }).eq('id',clientEditor.id).eq('user_id',uid)
    .select('id,client_name,email,phone,company,status,hourly_rate,currency_code,notes').single();
   if(error)throw error;
   C(old=>old.map(item=>item.id===data.id?data:item));
   setClientEditor(null);
   X('');
  }catch(e){X(e instanceof Error?e.message:'Unable to save client details.');}
  finally{setSavingClient(false);}
 }
 async function invite(){await run(async()=>{const r=await fetch('/api/portal/invite',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:cid})});const j=await r.json();if(!r.ok)throw Error(j.error);await accounts();});}
 async function openFile(path:string){await run(async()=>{const r=await s.storage.from('portal-files').createSignedUrl(path,60,{download:true});if(r.error)throw r.error;window.location.assign(r.data.signedUrl);});}
 const [results,Z]=useState<Msg[]|null>(null);async function find(){await run(async()=>{const version=++searchVersion.current;if(!search.trim()){Z(null);return;}const r=await s.from('portal_messages').select('*').eq('client_id',cid).eq('deleted',false).ilike('body','%'+search.replace(/[%_]/g,'')+'%').order('created_at',{ascending:false}).limit(100);if(r.error)throw r.error;if(version===searchVersion.current)Z(r.data||[]);});}useEffect(()=>{searchVersion.current++;Z(null);},[cid,search]);
 const vaName=participantNames?.va_name||'Your VA';
 const clientName=participantNames?.client_name||'Client';
 const otherParticipantName=owner?clientName:vaName;
 const button='rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50',field='rounded-xl border border-slate-300 p-3 w-full bg-background';
 return <main className="max-w-7xl mx-auto p-4 md:p-8 space-y-5"><header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-800 text-white p-5"><h1 className="text-2xl font-bold">{owner?'Client collaboration':'Client portal'}</h1><div className="flex gap-3">{owner&&<a href='/va/dashboard'>Dashboard</a>}<button onClick={async()=>{await run(async()=>{const {error}=await s.auth.signOut();if(error)throw error;location.assign('/auth/login');});}}>Sign out</button></div></header>{err&&<p role="alert" className="border p-3 text-red-600">{err}</p>}<div className="grid md:grid-cols-[260px_1fr] gap-5"><aside className="space-y-2 rounded-2xl border p-4 self-start"><h2 className="text-xs font-semibold uppercase tracking-widest opacity-70">{owner?'Clients':'Your workspace'}</h2>{clients.map(c=><div key={c.id} className="flex gap-2">
 <button key={c.id+'-select'} disabled={busy} onClick={()=>{if(c.id===cid)return;searchVersion.current++;M([]);R([]);P([]);I([]);Q([]);Z(null);W('');J('');K('');D('');B(null);E(null);F(null);S(c.id);}} className={`${button} min-w-0 flex-1 text-left ${cid===c.id?'font-bold border-current':''}`}>{owner?c.client_name:vaName} {counts[c.id]?`(${counts[c.id]} unread)`:''}</button>
 {owner&&<button type="button" disabled={busy} aria-label={`Edit ${c.client_name}`} title="Edit client details" onClick={()=>editClient(c)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100">Edit</button>}
 </div>)}</aside><section className="min-w-0 space-y-4 rounded-2xl border p-4 md:p-6">{!cid?<p>Select a client or wait for your invitation to be linked.</p>:!linked.includes(cid)?owner?<button className={button} disabled={busy} onClick={invite}>Invite to Client Portal</button>:<p>Portal access is unavailable.</p>:<><nav className="flex flex-wrap gap-2 border-b pb-4">{['Messages','Projects','Requests','Invoices','Files'].map(t=><button key={t} className={`${button} ${tab===t?'bg-violet-700 text-white font-bold':''}`} onClick={()=>V(t)}>{t}</button>)}</nav>{tab==='Messages'&&<><p className="text-sm">{online?`${otherParticipantName} is online`:`${otherParticipantName} is offline or disconnected`} {typing?` · ${otherParticipantName} is typing…`:''}</p><div className="flex gap-2"><input className={field} placeholder="Search messages" value={search} onChange={e=>H(e.target.value)}/><button className={button} onClick={find}>Search</button></div><div className="rounded-2xl border p-4 space-y-4 min-h-[240px] max-h-[55vh] overflow-auto"><button className={button} onClick={()=>N(n=>n+50)}>Load older messages</button>{(results||messages).map(m=><article key={m.id} className={`rounded-2xl border p-4 max-w-[90%] ${m.sender_id===uid?'ml-auto bg-violet-100 text-slate-900':''}`}><small>{m.sender_id===uid?(owner?vaName:clientName):otherParticipantName} · {new Date(m.created_at).toLocaleString()} {m.edited_at?' · Edited':''} {m.sender_id===uid&&reads.some(r=>r.reader_id!==uid&&r.read_at>=m.created_at)?' · Read':''}</small>{m.reply_id&&<p className="text-xs opacity-70">Reply: {messages.find(x=>x.id===m.reply_id&&!x.deleted)?.body.slice(0,100)||'Earlier message'}</p>}<p className="whitespace-pre-wrap break-words">{m.deleted?'Message deleted':m.body}</p>{!m.deleted&&m.attachment&&<button className="underline" onClick={()=>openFile(m.attachment!)}>Download attachment</button>}{!m.deleted&&<div className="flex gap-3 text-xs mt-2"><button onClick={()=>{B(m.id);E(null);}}>Reply</button>{m.sender_id===uid&&<><button onClick={()=>{E(m.id);D(m.body);B(null);F(null);}}>Edit</button><button onClick={()=>{if(confirm('Delete message?'))void run(async()=>{const r=await s.from('portal_messages').update({deleted:true,body:''}).eq('id',m.id).eq('client_id',cid);if(r.error)throw r.error;});}}>Delete</button></>}</div>}</article>)}<div ref={bottomRef} aria-hidden="true" /></div>{(reply||editing)&&<button onClick={()=>{B(null);E(null);D('');}}>Cancel {editing?'edit':'reply'}</button>}<textarea className={field} value={draft} maxLength={10000} placeholder="Write a message" onChange={e=>{D(e.target.value);if(Date.now()-lastTyping.current>1000){lastTyping.current=Date.now();void channel.current?.send({type:'broadcast',event:'typing',payload:{uid}});}}}/>{!editing&&<input ref={input} type="file" onChange={e=>F(e.target.files?.[0]||null)}/>}<button className={`${button} bg-violet-700 text-white`} disabled={busy||(!draft.trim()&&!file)} onClick={send}>{editing?'Save edit':'Send'}</button></>}{tab==='Projects'&&projects.map(p=><article className="border rounded-2xl p-4" key={p.id}><b>{p.project_name}</b><p>Status: {p.status} · Due: {p.due_date||'Not set'}</p></article>)}{tab==='Requests'&&<><input className={field} maxLength={200} placeholder="Request title" value={title} onChange={e=>J(e.target.value)}/><textarea className={field} maxLength={10000} placeholder="Details" value={description} onChange={e=>K(e.target.value)}/><button className={button} disabled={busy||!title.trim()} onClick={()=>run(async()=>{const r=await s.from('portal_requests').insert({client_id:cid,title,description});if(r.error)throw r.error;J('');K('');})}>Submit request</button>{requests.map(q=><article className="border rounded-2xl p-4" key={q.id}><b>{q.title}</b><p>{q.description}</p>{owner?<select value={q.status} onChange={e=>{const status=e.target.value;void run(async()=>{const r=await s.from('portal_requests').update({status}).eq('id',q.id).eq('client_id',cid);if(r.error)throw r.error;});}}>{['pending','in_progress','completed'].map(v=><option key={v}>{v}</option>)}</select>:<p>{q.status}</p>}</article>)}</>}{tab==='Invoices'&&<>{owner&&<div className="space-y-2"><select className={field} value={invoiceId} onChange={e=>W(e.target.value)}><option value="">Select invoice to share</option>{available.filter(i=>projects.some(p=>p.id===i.project_id)).map(i=><option key={i.id} value={i.id}>{i.invoice_number} — {i.amount}</option>)}</select><button className={button} disabled={!invoiceId||busy} onClick={()=>{if(confirm('Share this invoice with the selected client?'))void run(async()=>{const r=await s.from('portal_invoice_shares').insert({invoice_id:invoiceId,client_id:cid});if(r.error)throw r.error;const v=await s.rpc('portal_invoices',{c:cid});I(v.data||[]);});}}>Share invoice</button></div>}{invoices.map(i=><article key={i.id} className="border rounded-2xl p-4"><b>{i.invoice_number}</b><p>{i.amount} · {i.status} · Due: {i.due_date||'Not set'}</p>{owner&&<button onClick={()=>run(async()=>{const r=await s.from('portal_invoice_shares').delete().eq('invoice_id',i.id);if(r.error)throw r.error;I(old=>old.filter(x=>x.id!==i.id));})}>Stop sharing</button>}</article>)}</>}{tab==='Files'&&<>{messages.filter(m=>m.attachment&&!m.deleted).map(m=><button key={m.id} className={`${button} block`} onClick={()=>openFile(m.attachment!)}>{m.attachment?.split('/').pop()}</button>)}<button className={button} onClick={()=>N(n=>n+50)}>Load older files</button></>}</>}</section></div>
 {owner&&clientEditor&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!savingClient)setClientEditor(null);}}>
  <section role="dialog" aria-modal="true" aria-labelledby="edit-client-title" className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
   <div className="mb-5 flex items-center justify-between gap-3"><h2 id="edit-client-title" className="text-xl font-bold">Edit client details</h2><button type="button" className={button} disabled={savingClient} onClick={()=>setClientEditor(null)}>Close</button></div>
   <div className="grid gap-4 sm:grid-cols-2">
    <label className="space-y-1 text-sm font-medium">Client name<input className={field} value={clientForm.client_name} onChange={e=>setClientForm(v=>({...v,client_name:e.target.value}))} maxLength={200} required/></label>
    <label className="space-y-1 text-sm font-medium">Email address<input className={field} type="email" value={clientForm.email} onChange={e=>setClientForm(v=>({...v,email:e.target.value}))}/></label>
    <label className="space-y-1 text-sm font-medium">Phone<input className={field} value={clientForm.phone} onChange={e=>setClientForm(v=>({...v,phone:e.target.value}))}/></label>
    <label className="space-y-1 text-sm font-medium">Company<input className={field} value={clientForm.company} onChange={e=>setClientForm(v=>({...v,company:e.target.value}))}/></label>
    <label className="space-y-1 text-sm font-medium">Status<select className={field} value={clientForm.status} onChange={e=>setClientForm(v=>({...v,status:e.target.value as 'active'|'inactive'}))}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
    <label className="space-y-1 text-sm font-medium">Hourly rate<input className={field} type="number" min="0" step="0.01" value={clientForm.hourly_rate} onChange={e=>setClientForm(v=>({...v,hourly_rate:e.target.value}))}/></label>
    <label className="space-y-1 text-sm font-medium">Currency code<input className={field} value={clientForm.currency_code} maxLength={3} onChange={e=>setClientForm(v=>({...v,currency_code:e.target.value.toUpperCase()}))}/></label>
    <label className="space-y-1 text-sm font-medium sm:col-span-2">Notes<textarea className={field} rows={4} value={clientForm.notes} onChange={e=>setClientForm(v=>({...v,notes:e.target.value}))}/></label>
   </div>
   <p className="mt-3 text-xs text-amber-700">Changing this email updates the client record only. It does not change an existing invitation email or the client's Supabase login email. If an invitation is pending, verify its status before changing the email.</p>
   <div className="mt-5 flex justify-end gap-2"><button type="button" className={button} disabled={savingClient} onClick={()=>setClientEditor(null)}>Cancel</button><button type="button" className="rounded-xl bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={savingClient} onClick={saveClient}>{savingClient?'Saving…':'Save changes'}</button></div>
  </section>
 </div>}
 </main>;
}
