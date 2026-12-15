(() => {
'use strict';
const SUPABASE_URL='https://gpvwycmgcwhchjynkmyl.supabase.co';
const SUPABASE_KEY='sb_publishable_Wtbukr6npAi7XQb0tDiIlQ_m9GG9dFX';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('fr-FR').format(Number(v)||0)+' FCFA';
let profile=null, products=[], currentPage='overview';
function toast(s){const el=$('#toast');el.textContent=s;el.classList.remove('hidden');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.add('hidden'),3200)}
function errorText(e){return e?.message||'Une erreur est survenue. Réessayez.'}
async function checkAccess(session){
 if(!session){showLogin();return}
 const {data,error}=await sb.from('profiles').select('id,full_name,role').eq('id',session.user.id).maybeSingle();
 if(error||!data||!['superadmin','admin','publisher'].includes(data.role)){
  await sb.auth.signOut({scope:'local'});showLogin('Ce compte ne possède pas les droits d’administration.');return;
 }
 profile=data;$('#adminEmail').textContent=session.user.email||data.full_name||'Administrateur';
 $('#loginView').classList.add('hidden');$('#adminView').classList.remove('hidden');await navigate(currentPage);
}
function showLogin(msg=''){ $('#adminView').classList.add('hidden');$('#loginView').classList.remove('hidden');$('#loginError').textContent=msg; }
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const b=$('#loginBtn');b.disabled=true;b.textContent='Connexion…';$('#loginError').textContent='';try{const {data,error}=await sb.auth.signInWithPassword({email:$('#email').value.trim(),password:$('#password').value});if(error)throw error;await checkAccess(data.session)}catch(err){$('#loginError').textContent=errorText(err)}finally{b.disabled=false;b.textContent='Se connecter'}});
$('#logoutBtn').addEventListener('click',async()=>{const {error}=await sb.auth.signOut({scope:'local'});if(error)toast(errorText(error));else{profile=null;showLogin();toast('Déconnexion effectuée.')}});
document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));
async function navigate(page){currentPage=page;document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));const root=$('#page');root.innerHTML='<div class="card spinner">Chargement…</div>';try{if(page==='overview')await overview(root);if(page==='products')await productsPage(root);if(page==='orders')await ordersPage(root);if(page==='customers')await customersPage(root);if(page==='promotions')await promotionsPage(root);if(page==='manual')await manualPaymentsPage(root)}catch(e){root.innerHTML='<div class="notice error">'+esc(errorText(e))+'</div>'}}
async function count(table){const {count,error}=await sb.from(table).select('*',{count:'exact',head:true});if(error)throw error;return count||0}
async function overview(root){const [p,o,u,b]=await Promise.all([count('products'),count('orders'),count('profiles'),count('purchases')]);const {data:recent,error}=await sb.from('orders').select('id,total_xof,status,created_at').order('created_at',{ascending:false}).limit(6);if(error)throw error;root.innerHTML='<div class="heading"><h1>Vue générale</h1><span class="muted">Bienvenue, '+esc(profile.full_name||'administrateur')+'</span></div><div class="stats">'+[['Publications',p],['Commandes',o],['Comptes',u],['Achats confirmés',b]].map(x=>'<div class="stat"><strong>'+x[1]+'</strong><span>'+x[0]+'</span></div>').join('')+'</div><section class="section"><h2>Commandes récentes</h2>'+ordersTable(recent||[])+'</section><div class="notice">Les données et les actions sont protégées par les règles d’accès Supabase. Ne partagez jamais votre mot de passe ni une clé secrète.</div>'}
function ordersTable(rows){if(!rows.length)return '<div class="card empty">Aucune commande enregistrée.</div>';return '<div class="tablewrap"><table><thead><tr><th>Référence</th><th>Montant</th><th>État</th><th>Date</th></tr></thead><tbody>'+rows.map(o=>'<tr><td>'+esc(o.id.slice(0,8).toUpperCase())+'</td><td>'+money(o.total_xof)+'</td><td><span class="pill '+(o.status==='paid'?'good':'warn')+'">'+esc(o.status)+'</span></td><td>'+new Date(o.created_at).toLocaleString('fr-FR')+'</td></tr>').join('')+'</tbody></table></div>'}
async function loadProducts(){const {data,error}=await sb.from('products').select('*').order('created_at',{ascending:false});if(error)throw error;products=data||[];return products}
async function productsPage(root){await loadProducts();root.innerHTML='<div class="heading"><h1>Musique & publications</h1><button id="newProduct" class="btn">+ Ajouter une publication</button></div><div id="productFormSlot"></div><div class="tablewrap"><table><thead><tr><th>Titre</th><th>Artiste</th><th>Type</th><th>Prix</th><th>Visibilité</th><th>Action</th></tr></thead><tbody>'+products.map(p=>'<tr><td>'+esc(p.title)+'</td><td>'+esc(p.artist_name)+'</td><td>'+esc(p.product_type)+'</td><td>'+money(p.price_xof)+'</td><td><span class="pill '+(p.is_published?'good':'warn')+'">'+(p.is_published?'Publié':'Brouillon')+'</span></td><td><button class="btn secondary" data-toggle="'+p.id+'" data-state="'+p.is_published+'">'+(p.is_published?'Dépublier':'Publier')+'</button></td></tr>').join('')+'</tbody></table></div>';
 $('#newProduct').onclick=()=>productForm($('#productFormSlot'));
 root.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const {error}=await sb.from('products').update({is_published:b.dataset.state!=='true'}).eq('id',b.dataset.toggle);if(error)throw error;toast('Publication mise à jour.');await productsPage(root)}catch(e){toast(errorText(e));b.disabled=false}});
}
function productForm(slot){
 let attempt=null;
 const ATTEMPT_KEY='dpc_publish_attempt_v2';
 const saveAttempt=()=>{try{sessionStorage.setItem(ATTEMPT_KEY,JSON.stringify(attempt))}catch(_){}};
 const signatureOf=(fd,cover,audio)=>JSON.stringify({
  type:fd.get('product_type'),title:String(fd.get('title')||'').trim(),artist:String(fd.get('artist_name')||'').trim(),
  description:String(fd.get('description')||''),price:String(fd.get('price_xof')||''),
  cover:[cover.name,cover.size,cover.lastModified],audio:audio.map(f=>[f.name,f.size,f.lastModified])
 });
 const objectExists=async(bucket,path)=>{
  const parts=path.split('/'),name=parts.pop(),folder=parts.join('/');
  const {data,error}=await sb.storage.from(bucket).list(folder,{search:name,limit:100});
  if(error)throw error;
  return (data||[]).some(x=>x.name===name);
 };
 const uploadResumable=async(bucket,path,file,label,status)=>{
  if(await objectExists(bucket,path))return;
  if(!window.tus||!window.tus.Upload)throw new Error('Le module de transfert sécurisé ne s’est pas chargé. Vérifiez la connexion puis réessayez.');
  const {data:{session},error:sessionError}=await sb.auth.getSession();
  if(sessionError||!session?.access_token)throw new Error('Session expirée. Reconnectez-vous avant de reprendre le transfert.');
  await new Promise((resolve,reject)=>{
   const upload=new window.tus.Upload(file,{
    endpoint:'https://gpvwycmgcwhchjynkmyl.storage.supabase.co/storage/v1/upload/resumable',
    retryDelays:[0,3000,5000,10000,20000],
    headers:{authorization:'Bearer '+session.access_token,apikey:SUPABASE_KEY,'x-upsert':'false'},
    uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
    metadata:{bucketName:bucket,objectName:path,contentType:file.type||'application/octet-stream',cacheControl:'3600'},
    onError:err=>reject(err),
    onProgress:(sent,total)=>{status.textContent=label+' — '+Math.floor(sent/total*100)+' % transféré. Ne fermez pas cette page.'},
    onSuccess:()=>resolve()
   });
   upload.findPreviousUploads().then(previous=>{
    if(previous.length)upload.resumeFromPreviousUpload(previous[0]);
    upload.start();
   }).catch(reject);
  });
 };
 slot.innerHTML='<div class="card section"><h2>Nouvelle publication</h2><form id="productForm"><div class="formgrid"><div class="field"><label>Type</label><select name="product_type"><option value="single">Single</option><option value="album">Album / EP</option><option value="instrumental">Instrumental</option></select></div><div class="field"><label>Prix (FCFA)</label><input name="price_xof" type="number" min="1" required></div><div class="field"><label>Titre</label><input name="title" required maxlength="180"></div><div class="field"><label>Artiste / Producteur</label><input name="artist_name" required maxlength="160"></div><div class="field span2"><label>Description</label><textarea name="description"></textarea></div><div class="field"><label>Image de couverture (JPG, PNG, WebP)</label><input name="cover" type="file" accept="image/jpeg,image/png,image/webp" required><span class="filehint">10 Mo maximum.</span></div><div class="field"><label>Fichier(s) audio</label><input name="audio" type="file" accept="audio/*" multiple required><span class="filehint">Transfert reprenable : les morceaux déjà envoyés ne seront pas renvoyés.</span></div></div><div class="toolbar"><button class="btn" type="submit">Enregistrer comme brouillon</button><button class="btn secondary" type="button" id="cancelProduct">Fermer</button></div><p id="productStatus" class="muted" role="status"></p></form></div>';
 $('#cancelProduct').onclick=()=>slot.innerHTML='';
 $('#productForm').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget,b=form.querySelector('[type=submit]'),status=$('#productStatus');
  if(b.disabled)return;
  const fd=new FormData(form),cover=fd.get('cover'),audio=[...fd.getAll('audio')].filter(f=>f&&f.size);
  if(!cover||!cover.size||!audio.length){status.textContent='Ajoutez une pochette et au moins un fichier audio.';return}
  const signature=signatureOf(fd,cover,audio);
  if(!attempt){
   try{const saved=JSON.parse(sessionStorage.getItem(ATTEMPT_KEY)||'null');if(saved&&saved.signature===signature)attempt=saved}catch(_){}
  }
  if(attempt&&attempt.signature!==signature){status.textContent='Les informations ou les fichiers ont changé. Pour éviter de mélanger deux publications, terminez cette tentative avec les mêmes fichiers.';return}
  if(!attempt){
   const id=crypto.randomUUID();
   attempt={id,signature,coverPath:id+'/cover-'+safeName(cover.name),audioPaths:audio.map((f,i)=>id+'/'+String(i+1).padStart(2,'0')+'-'+safeName(f.name)),created:false};
   saveAttempt();
  }
  b.disabled=true;
  try{
   status.textContent='Vérification de la pochette…';
   await uploadResumable('dpc-covers',attempt.coverPath,cover,'Pochette',status);
   status.textContent='Pochette prête. Vérification de la publication…';
   let {data:existingProduct,error:lookupError}=await sb.from('products').select('id').eq('id',attempt.id).maybeSingle();
   if(lookupError)throw lookupError;
   if(!existingProduct){
    const {error}=await sb.from('products').insert({id:attempt.id,product_type:fd.get('product_type'),title:String(fd.get('title')).trim(),artist_name:String(fd.get('artist_name')).trim(),description:String(fd.get('description')||''),price_xof:Number(fd.get('price_xof')),cover_path:attempt.coverPath,is_published:false});
    if(error){
     const check=await sb.from('products').select('id').eq('id',attempt.id).maybeSingle();
     if(check.error||!check.data)throw error;
    }
   }
   attempt.created=true;saveAttempt();
   for(let i=0;i<audio.length;i++){
    const file=audio[i],path=attempt.audioPaths[i],trackNumber=i+1;
    const {data:existingTrack,error:trackLookupError}=await sb.from('tracks').select('id,audio_path').eq('product_id',attempt.id).eq('track_number',trackNumber).maybeSingle();
    if(trackLookupError)throw trackLookupError;
    if(existingTrack?.audio_path){status.textContent='Morceau '+trackNumber+'/'+audio.length+' déjà enregistré, on continue…';continue}
    status.textContent='Transfert du morceau '+trackNumber+'/'+audio.length+' : '+file.name;
    await uploadResumable('dpc-audio',path,file,'Morceau '+trackNumber,status);
    const {error:insertTrackError}=await sb.from('tracks').insert({product_id:attempt.id,title:file.name.replace(/\.[^.]+$/,''),track_number:trackNumber,audio_path:path});
    if(insertTrackError){
     const check=await sb.from('tracks').select('id').eq('product_id',attempt.id).eq('track_number',trackNumber).maybeSingle();
     if(check.error||!check.data)throw insertTrackError;
    }
    saveAttempt();
   }
   try{sessionStorage.removeItem(ATTEMPT_KEY)}catch(_){}
   attempt=null;
   toast('Publication enregistrée en brouillon. Tous les fichiers sont transférés.');
   await productsPage($('#page'));
  }catch(err){
   const message=errorText(err);
   status.textContent='Transfert interrompu : '+message+'. Vos fichiers sélectionnés et la progression sont conservés. Appuyez de nouveau sur « Enregistrer » pour reprendre.';
   toast('Transfert interrompu — vous pouvez reprendre sans recommencer.');
   console.error('DPC publication upload failed',err);
  }finally{b.disabled=false}
 };
}
function safeName(s){return String(s||'fichier').normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g,'-').slice(-100)||'fichier'}
async function ordersPage(root){const {data,error}=await sb.from('orders').select('*').order('created_at',{ascending:false}).limit(200);if(error)throw error;root.innerHTML='<div class="heading"><h1>Commandes & paiements</h1><span class="muted">200 dernières commandes maximum</span></div>'+ordersTable(data||[])}

async function manualPaymentsPage(root){
 const {data,error}=await sb.functions.invoke('dpc-manual-payment',{body:{action:'admin-list'}});
 if(error||!data)throw new Error(data?.error||error?.message||'Impossible de charger les paiements manuels.');
 const settings=Array.isArray(data.settings)?data.settings:[];
 const orderRows=Array.isArray(data.orders)?data.orders:[];
 const labels={orange_money:'Orange Money',moov_money:'Moov Money',wave:'Wave'};
 root.innerHTML=\`
 <div class="heading"><h1>Paiements Mobile Money · Mali</h1><span class="muted">Configuration et validation des preuves</span></div>
 <div class="notice">Les coordonnées ci-dessous sont celles que les clients verront. N’activez un opérateur qu’après avoir vérifié que le numéro appartient bien à DPC.</div>
 <section class="card section"><h2>Coordonnées de réception</h2>
 <form id="manualPaymentSettings" class="formgrid">
 \${['orange_money','moov_money','wave'].map(provider=>{const x=settings.find(s=>s.provider===provider)||{};return '<div class="card section span2"><h3>'+labels[provider]+'</h3><div class="formgrid"><div class="field"><label>Numéro / identifiant bénéficiaire</label><input name="'+provider+'_number" value="'+esc(x.account_number||'')+'" maxlength="80" placeholder="Numéro officiel DPC"></div><div class="field"><label>Nom du bénéficiaire</label><input name="'+provider+'_holder" value="'+esc(x.holder_name||'')+'" maxlength="100" placeholder="Nom affiché par l’opérateur"></div><label class="field"><span><input type="checkbox" name="'+provider+'_enabled" '+(x.enabled?'checked':'')+'> Activer ce moyen de paiement</span></label></div></div>';}).join('')}
 <div class="span2"><button class="btn" type="submit">Enregistrer les coordonnées</button></div>
 </form></section>
 <section class="section"><div class="heading"><h2>Demandes de paiement reçues</h2><button class="btn secondary" id="refreshManualPayments">Actualiser</button></div>
 \${orderRows.length?'<div class="tablewrap"><table><thead><tr><th>Acheteur</th><th>Moyen</th><th>Articles</th><th>Montant</th><th>Preuve</th><th>Statut / action</th></tr></thead><tbody>'+orderRows.map(o=>'<tr><td>'+esc(o.buyer?.full_name||'Client')+'<br><small>'+esc(o.buyer?.phone||'')+'</small><br><small>'+new Date(o.created_at).toLocaleString('fr-FR')+'</small></td><td>'+esc(labels[o.manual_payment_method]||o.manual_payment_method)+'<br><small>'+esc(o.manual_payment_reference||'Sans référence')+'</small></td><td>'+((o.items||[]).map(i=>esc(i.products?.title||'Musique')).join('<br>'))+'</td><td>'+money(o.total_xof)+'</td><td>'+(o.proof_url?'<a class="btn secondary" target="_blank" rel="noopener" href="'+esc(o.proof_url)+'">Voir la preuve</a>':'<span class="pill warn">Preuve absente</span>')+'</td><td><span class="pill '+(o.status==='paid'?'good':o.status==='pending'?'warn':'')+'">'+esc(o.status)+'</span>'+(o.status==='pending'?'<div class="toolbar" style="margin-top:8px"><button class="btn" data-manual-decision="approve" data-order="'+o.id+'">Valider</button><button class="btn danger" data-manual-decision="reject" data-order="'+o.id+'">Refuser</button></div>':'')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="card empty">Aucune demande de paiement manuel pour le moment.</div>'}
 </section>\`;
 const form=root.querySelector('#manualPaymentSettings');
 form.addEventListener('submit',async e=>{
  e.preventDefault();const b=form.querySelector('button[type=submit]');b.disabled=true;
  const fd=new FormData(form);
  const payload=['orange_money','moov_money','wave'].map(provider=>({provider,account_number:String(fd.get(provider+'_number')||'').trim(),holder_name:String(fd.get(provider+'_holder')||'').trim(),enabled:fd.get(provider+'_enabled')==='on'}));
  try{const {data,error}=await sb.functions.invoke('dpc-manual-payment',{body:{action:'admin-save-settings',settings:payload}});if(error||!data?.ok)throw new Error(data?.error||error?.message||'Enregistrement impossible.');toast('Coordonnées de paiement enregistrées.');await manualPaymentsPage(root)}catch(err){toast(errorText(err));b.disabled=false}
 });
 root.querySelector('#refreshManualPayments').onclick=()=>manualPaymentsPage(root);
 root.querySelectorAll('[data-manual-decision]').forEach(button=>button.onclick=async()=>{
  const approve=button.dataset.manualDecision==='approve';
  const note=approve?'Paiement vérifié par l’administration.':(prompt('Motif du refus (facultatif)')||'');
  if(!approve&&!confirm('Confirmer le refus de ce paiement ?'))return;
  if(approve&&!confirm('As-tu vérifié que les fonds sont réellement arrivés ? Confirmer le déblocage de l’achat ?'))return;
  button.disabled=true;
  try{const {data,error}=await sb.functions.invoke('dpc-manual-payment',{body:{action:'admin-review',order_id:button.dataset.order,decision:approve?'approve':'reject',note}});if(error||!data?.ok)throw new Error(data?.error||error?.message||'Décision impossible.');toast(approve?'Paiement validé, achat débloqué.':'Paiement refusé.');await manualPaymentsPage(root)}catch(err){toast(errorText(err));button.disabled=false}
 });
}

async function customersPage(root){const {data,error}=await sb.from('profiles').select('id,full_name,phone,role,created_at').order('created_at',{ascending:false}).limit(300);if(error)throw error;root.innerHTML='<div class="heading"><h1>Utilisateurs</h1><span class="muted">'+data.length+' comptes affichés</span></div><div class="tablewrap"><table><thead><tr><th>Nom</th><th>Téléphone</th><th>Rôle</th><th>Inscription</th></tr></thead><tbody>'+data.map(u=>'<tr><td>'+esc(u.full_name)+'</td><td>'+esc(u.phone)+'</td><td><span class="pill">'+esc(u.role)+'</span></td><td>'+new Date(u.created_at).toLocaleDateString('fr-FR')+'</td></tr>').join('')+'</tbody></table></div>'}
async function promotionsPage(root){const {data,error}=await sb.from('promotions').select('*').order('created_at',{ascending:false});if(error)throw error;root.innerHTML='<div class="heading"><h1>Promotions</h1></div><div class="card"><p class="muted">Les promotions déjà enregistrées dans la base :</p>'+(data.length?'<div class="tablewrap"><table><thead><tr><th>Offre</th><th>Produit</th><th>Début</th><th>Fin</th><th>Active</th></tr></thead><tbody>'+data.map(x=>'<tr><td>'+esc(x.title)+'</td><td>'+esc(x.product_id.slice(0,8))+'</td><td>'+new Date(x.starts_at).toLocaleDateString('fr-FR')+'</td><td>'+new Date(x.ends_at).toLocaleDateString('fr-FR')+'</td><td>'+(x.is_active?'Oui':'Non')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">Aucune promotion enregistrée.</div>')+'</div>'}
sb.auth.onAuthStateChange((_event,session)=>{if(session)checkAccess(session);else if(profile){profile=null;showLogin()}});
sb.auth.getSession().then(({data})=>checkAccess(data.session));
})();