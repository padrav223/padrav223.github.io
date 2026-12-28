(() => {
'use strict';
const SUPABASE_URL='https://gpvwycmgcwhchjynkmyl.supabase.co';
const SUPABASE_KEY='sb_publishable_Wtbukr6npAi7XQb0tDiIlQ_m9GG9dFX';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storageKey:'dpc-admin-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('fr-FR').format(Number(v)||0)+' FCFA';
let profile=null, products=[], currentPage='overview', accessUserId=null, accessCheckPromise=null, loginInProgress=false;
function toast(s){const el=$('#toast');el.textContent=s;el.classList.remove('hidden');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.add('hidden'),3200)}
function errorText(e){return e?.message||'Une erreur est survenue. Réessayez.'}
function checkAccess(session){
 if(!session){accessUserId=null;profile=null;showLogin();return Promise.resolve()}
 const userId=session.user.id;
 // Le sélecteur Android peut ramener la page après une restauration. Supabase émet
 // alors INITIAL_SESSION et getSession() répond aussi : ne jamais reconstruire le
 // formulaire deux fois, sinon les champs fichier sont effacés.
 if(accessUserId===userId&&!$('#adminView').classList.contains('hidden'))return Promise.resolve();
 if(accessCheckPromise)return accessCheckPromise;
 const task=(async()=>{
  const {data,error}=await sb.from('profiles').select('id,full_name,role').eq('id',userId).maybeSingle();
  if(error)throw error; // Une erreur réseau temporaire ne doit pas effacer la session.
  if(!data||!['superadmin','admin','publisher'].includes(data.role)){
   await sb.auth.signOut({scope:'local'});accessUserId=null;profile=null;showLogin('Ce compte ne possède pas les droits d’administration.');return;
  }
  profile=data;accessUserId=userId;$('#adminEmail').textContent=session.user.email||data.full_name||'Administrateur';const pushNav=document.querySelector('[data-page="notifications"]');if(pushNav)pushNav.classList.toggle('hidden',!['superadmin','admin'].includes(data.role));const adsNav=document.querySelector('[data-page="advertisements"]');if(adsNav)adsNav.classList.toggle('hidden',!['superadmin','admin'].includes(data.role));const announcementNav=document.querySelector('[data-page="announcements"]');if(announcementNav)announcementNav.classList.toggle('hidden',!['superadmin','admin'].includes(data.role));
  $('#loginView').classList.add('hidden');$('#adminView').classList.remove('hidden');
  const hasMusicDraft=(()=>{try{return !!localStorage.getItem('dpc_product_draft_v3')}catch(_){return false}})();
  if(hasMusicDraft){currentPage='products';await navigate('products');if(!$('#productForm'))productForm($('#productFormSlot'));}
  else await navigate(currentPage);
 })();
 accessCheckPromise=task;
 return task.finally(()=>{if(accessCheckPromise===task)accessCheckPromise=null});
}
function getSavedAdminEmail(){try{return localStorage.getItem('dpc-admin-login-email')||''}catch(_){return ''}}
function saveAdminEmail(value){try{const email=String(value||'').trim();if(email)localStorage.setItem('dpc-admin-login-email',email)}catch(_){}}
const emailField=$('#email');if(emailField&&!emailField.value)emailField.value=getSavedAdminEmail();if(emailField)emailField.addEventListener('input',()=>saveAdminEmail(emailField.value));
function showLogin(msg=''){ $('#adminView').classList.add('hidden');$('#loginView').classList.remove('hidden');$('#loginError').textContent=msg;if(emailField&&!emailField.value)emailField.value=getSavedAdminEmail(); }
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const b=$('#loginBtn'),email=emailField.value.trim(),passwordField=$('#password'),password=passwordField.value;saveAdminEmail(email);loginInProgress=true;b.disabled=true;b.textContent='Connexion…';$('#loginError').textContent='';try{const {data,error}=await sb.auth.signInWithPassword({email,password});
if(error)throw error;await checkAccess(data.session)}catch(err){/* Garder les champs saisis visibles après une erreur réseau/droits. */if(emailField)emailField.value=email;if(passwordField)passwordField.value=password;$('#loginError').textContent=errorText(err)}finally{loginInProgress=false;b.disabled=false;b.textContent='Se connecter'}});
$('#loginForm').dataset.adminHandlerReady='true';
$('#logoutBtn').addEventListener('click',async()=>{const {error}=await sb.auth.signOut({scope:'local'});if(error)toast(errorText(error));else{profile=null;showLogin();toast('Déconnexion effectuée.')}});

const adminIconPaths={
 overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 products:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
 orders:'<path d="M6 2l1 4h10l1-4"/><path d="M3 6h18l-2 15H5L3 6z"/><path d="M9 10v4m6-4v4"/>',
 'manual-payments':'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
 customers:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
 activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
 promotions:'<path d="M20 12V8a2 2 0 0 0-2-2h-3"/><path d="M4 8a2 2 0 0 1 2-2h3"/><path d="M4 8v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M12 2v10m-4-4 4 4 4-4"/>',
 announcements:'<path d="M4 11V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7l-5 4v-4H6a2 2 0 0 1-2-2z"/><path d="M8 7h8m-8 4h6"/>',
 advertisements:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
 notifications:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>'
};
document.querySelectorAll('[data-page]').forEach(button=>{
 const key=button.dataset.page, label=button.textContent.trim();
 if(button.querySelector('.nav-icon'))return;
 button.innerHTML='<span class="nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24">'+(adminIconPaths[key]||'<circle cx="12" cy="12" r="9"/>')+'</svg></span><span class="nav-label">'+label+'</span>';
});

document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));
async function navigate(page){currentPage=page;document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));const root=$('#page');root.innerHTML='<div class="card spinner">Chargement…</div>';try{if(page==='overview')await overview(root);if(page==='products')await productsPage(root);if(page==='orders')await ordersPage(root);if(page==='manual-payments')await manualPaymentsPage(root);if(page==='customers')await customersPage(root);if(page==='activity')await activityPage(root);if(page==='promotions')await promotionsPage(root);if(page==='announcements')await announcementsPage(root);if(page==='advertisements')await advertisementsPage(root);if(page==='notifications')await notificationsPage(root)}catch(e){root.innerHTML='<div class="notice error">'+esc(errorText(e))+'</div>'}}
async function sendDpcPush(payload){
 const {data,error}=await sb.functions.invoke('dpc-send-push',{body:payload});
 if(error)throw error;if(data?.error)throw new Error(data.error);return data||{};
}

async function announcementsPage(root){
 if(!['superadmin','admin'].includes(profile?.role))throw new Error("Accès réservé aux administrateurs.");
 const {data,error}=await sb.from('dpc_announcements').select('id,title,body,target_url,created_at').order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 const rows=data||[];
 root.innerHTML='<div class="heading"><div><h1>Messages aux utilisateurs</h1><p class="muted">Rédigez et publiez les informations officielles destinées aux utilisateurs de Délivré par Christ.</p></div><button class="btn secondary" id="announcementRefresh">Actualiser</button></div>'+
 '<div class="stats"><div class="stat"><strong>'+rows.length+'</strong><span>Messages récents</span></div><div class="stat"><strong>'+rows.filter(x=>new Date(x.created_at).toDateString()===new Date().toDateString()).length+'</strong><span>Publiés aujourd’hui</span></div><div class="stat"><strong>Push + cloche</strong><span>Canaux de notification</span></div></div>'+
 '<div class="notice">La publication crée un message dans la cloche de notification des comptes et déclenche les notifications push lorsque l’utilisateur les a autorisées. Cette annonce est diffusée à tous les utilisateurs.</div>'+
 '<div class="card announcement-compose"><div class="heading"><div><h2>＋ Rédiger un message</h2><p class="muted">Une annonce claire, concise et officielle.</p></div></div><form id="announcementForm" class="formgrid">'+
 '<label>Titre<input name="announcementTitle" maxlength="120" required minlength="2" placeholder="Ex. Nouvelle mise à jour de l’application"></label>'+
 '<label>Destination au clic<select name="announcementUrl"><option value="/#accueil">Accueil</option><option value="/#boutique">Boutique</option><option value="/#bibliotheque">Bibliothèque</option><option value="/#compte">Mon compte</option></select></label>'+
 '<label class="span2">Contenu du message<textarea name="announcementBody" maxlength="1000" required minlength="2" rows="5" placeholder="Rédigez votre message destiné aux utilisateurs…"></textarea><small class="muted" id="announcementCount">0 / 1000 caractères</small></label>'+
 '<div class="span2 announcement-preview"><strong>Aperçu de la notification</strong><div class="announcement-preview-card"><span class="pill good">Délivré par Christ</span><h3 id="announcementPreviewTitle">Votre titre apparaîtra ici</h3><p id="announcementPreviewBody">Le contenu du message apparaîtra ici.</p></div></div>'+
 '<div class="span2 toolbar"><button class="btn" id="announcementSave" type="submit">Publier et notifier</button><button class="btn secondary" id="announcementClear" type="button">Effacer</button></div><p id="announcementStatus" class="muted span2" role="status"></p></form></div>'+
 '<div class="card"><div class="heading"><div><h2>Historique des messages</h2><p class="muted">Messages publiés récemment (maximum 100 affichés).</p></div></div><input id="announcementSearch" placeholder="Rechercher un titre ou un contenu…">'+
 '<div id="announcementHistory">'+announcementHistoryMarkup(rows)+'</div></div>';
 const form=root.querySelector('#announcementForm'),title=form.elements.announcementTitle,body=form.elements.announcementBody;
 const updatePreview=()=>{root.querySelector('#announcementPreviewTitle').textContent=title.value.trim()||'Votre titre apparaîtra ici';root.querySelector('#announcementPreviewBody').textContent=body.value.trim()||'Le contenu du message apparaîtra ici.';root.querySelector('#announcementCount').textContent=body.value.length+' / 1000 caractères'};
 title.addEventListener('input',updatePreview);body.addEventListener('input',updatePreview);
 root.querySelector('#announcementClear').onclick=()=>{form.reset();updatePreview();root.querySelector('#announcementStatus').textContent=''};
 root.querySelector('#announcementRefresh').onclick=()=>announcementsPage(root);
 root.querySelector('#announcementSearch').oninput=ev=>{const q=ev.target.value.trim().toLowerCase();const filtered=rows.filter(x=>(x.title+' '+x.body).toLowerCase().includes(q));root.querySelector('#announcementHistory').innerHTML=announcementHistoryMarkup(filtered)};
 form.onsubmit=async ev=>{ev.preventDefault();const btn=root.querySelector('#announcementSave'),status=root.querySelector('#announcementStatus');if(btn.disabled)return;btn.disabled=true;status.textContent='Publication en cours…';
 try{const t=title.value.trim(),b=body.value.trim();if(t.length<2||b.length<2)throw new Error('Le titre et le message sont obligatoires.');
 const {error}=await sb.from('dpc_announcements').insert({title:t,body:b,target_url:form.elements.announcementUrl.value,created_by:profile.id});if(error)throw error;
 toast('Message publié et notifications déclenchées.');await announcementsPage(root);
 }catch(err){status.textContent=errorText(err);btn.disabled=false}
 };
}
function announcementHistoryMarkup(rows){
 return rows.length?'<div class="announcement-history">'+rows.map(x=>'<article class="announcement-history-item"><div class="announcement-history-top"><span class="pill good">Publié</span><small>'+new Date(x.created_at).toLocaleString('fr-FR')+'</small></div><h3>'+esc(x.title)+'</h3><p>'+esc(x.body)+'</p><div class="muted announcement-link">Destination : '+esc(x.target_url||'—')+'</div></article>').join('')+'</div>':'<div class="empty">Aucun message correspondant.</div>';
}
async function advertisementsPage(root){
 if(!['superadmin','admin'].includes(profile?.role))throw new Error("Accès réservé aux administrateurs.");
 const {data,error}=await sb.from('dpc_advertisements').select('*').order('sort_order',{ascending:true}).order('created_at',{ascending:false});
 if(error)throw error;
 const rows=data||[];
 const publicUrl=path=>sb.storage.from('dpc-ads').getPublicUrl(path).data.publicUrl;
 root.innerHTML='<div class="heading"><h1>Gestion des publicités</h1><button class="btn" id="newAd">+ Ajouter une publicité</button></div>'+
 '<div class="notice">Les bannières actives sont affichées automatiquement dans le carrousel de l’accueil. Formats image acceptés : JPG, PNG ou WebP — 8 Mo maximum.</div>'+
 '<div id="adFormSlot"></div>'+
 (rows.length?'<div class="tablewrap"><table><thead><tr><th>Aperçu</th><th>Publicité</th><th>Ordre</th><th>Période</th><th>État</th><th>Actions</th></tr></thead><tbody>'+
 rows.map(x=>'<tr><td><img src="'+esc(publicUrl(x.image_path))+'" alt="" style="width:112px;height:48px;object-fit:cover;border-radius:7px"></td><td><strong>'+esc(x.title)+'</strong><br><span class="muted">'+esc(x.subtitle||'')+'</span></td><td>'+esc(x.sort_order)+'</td><td><small>'+ (x.starts_at?new Date(x.starts_at).toLocaleString('fr-FR'):'Dès activation')+'<br>'+ (x.ends_at?new Date(x.ends_at).toLocaleString('fr-FR'):'Sans fin')+'</small></td><td><span class="pill '+(x.is_active?'good':'warn')+'">'+(x.is_active?'Activée':'Désactivée')+'</span></td><td><div class="toolbar"><button class="btn secondary" data-ad-edit="'+x.id+'">Modifier</button><button class="btn secondary" data-ad-toggle="'+x.id+'" data-active="'+x.is_active+'">'+(x.is_active?'Désactiver':'Activer')+'</button><button class="btn danger" data-ad-delete="'+x.id+'">Supprimer</button></div></td></tr>').join('')+
 '</tbody></table></div>':'<div class="card empty">Aucune publicité enregistrée. Ajoutez votre première bannière.</div>');
 $('#newAd').onclick=()=>advertisementForm($('#adFormSlot'));
 root.querySelectorAll('[data-ad-edit]').forEach(b=>b.onclick=()=>advertisementForm($('#adFormSlot'),rows.find(x=>x.id===b.dataset.adEdit)));
 root.querySelectorAll('[data-ad-delete]').forEach(b=>b.onclick=async()=>{
  const ad=rows.find(x=>x.id===b.dataset.adDelete);if(!ad)return;
  if(!confirm('Supprimer définitivement la publicité « '+ad.title+' » ? Cette action retirera aussi sa bannière du carrousel.'))return;
  b.disabled=true;
  try{
   const {error}=await sb.from('dpc_advertisements').delete().eq('id',ad.id);if(error)throw error;
   const cleanup=ad.image_path?await sb.storage.from('dpc-ads').remove([ad.image_path]):{error:null};
   if(cleanup.error){toast('Publicité supprimée, mais le fichier image reste à nettoyer : '+errorText(cleanup.error));}
   else toast('Publicité supprimée.');
   await advertisementsPage(root);
  }catch(e){toast('Suppression impossible : '+errorText(e));b.disabled=false}
 });
 root.querySelectorAll('[data-ad-toggle]').forEach(b=>b.onclick=async()=>{
  b.disabled=true;
  try{const {error}=await sb.from('dpc_advertisements').update({is_active:b.dataset.active!=='true'}).eq('id',b.dataset.adToggle);if(error)throw error;toast('État de la publicité mis à jour.');await advertisementsPage(root)}
  catch(e){toast(errorText(e));b.disabled=false}
 });
}
function advertisementForm(slot,ad=null){
 const dateValue=v=>v?new Date(v).toISOString().slice(0,16):'';
 slot.innerHTML='<div class="card section"><div class="heading"><h2>'+(ad?'Modifier la publicité':'Nouvelle publicité')+'</h2></div>'+
 '<form id="adForm"><div class="formgrid">'+
 '<div class="field span2"><label for="adTitle">Titre interne / de la publicité</label><input id="adTitle" maxlength="160" required></div>'+
 '<div class="field span2"><label for="adSubtitle">Sous-titre (facultatif)</label><input id="adSubtitle" maxlength="240"></div>'+
 '<div class="field span2"><label for="adImage">Image de bannière '+(ad?'(facultatif pour conserver l’image actuelle)':'')+'</label><input id="adImage" type="file" accept="image/jpeg,image/png,image/webp" '+(ad?'':'required')+'><span class="filehint">JPG, PNG ou WebP — 8 Mo maximum.</span></div>'+
 '<div class="field span2"><label for="adUrl">Lien au clic (facultatif, HTTPS uniquement)</label><input id="adUrl" type="url" placeholder="https://…"></div>'+
 '<div class="field"><label for="adOrder">Ordre d’affichage</label><input id="adOrder" type="number" min="1" step="1" value="1" required></div>'+
 '<div class="field"><label for="adActive">État</label><select id="adActive"><option value="true">Activée</option><option value="false">Désactivée</option></select></div>'+
 '<div class="field"><label for="adStart">Début d’affichage (facultatif)</label><input id="adStart" type="datetime-local"></div>'+
 '<div class="field"><label for="adEnd">Fin d’affichage (facultatif)</label><input id="adEnd" type="datetime-local"></div>'+
 '</div><div class="toolbar"><button class="btn" id="adSave" type="submit">Enregistrer</button><button class="btn secondary" type="button" id="adCancel">Annuler</button></div><p id="adStatus" class="muted" role="status"></p></form></div>';
 const f=$('#adForm');f.elements.adTitle.value=ad?.title||'';f.elements.adSubtitle.value=ad?.subtitle||'';f.elements.adUrl.value=ad?.target_url||'';f.elements.adOrder.value=ad?.sort_order??1;f.elements.adActive.value=String(ad?.is_active??true);f.elements.adStart.value=dateValue(ad?.starts_at);f.elements.adEnd.value=dateValue(ad?.ends_at);
 $('#adCancel').onclick=()=>slot.innerHTML='';
 f.onsubmit=async e=>{
  e.preventDefault();const b=$('#adSave'),status=$('#adStatus'),file=f.elements.adImage.files[0];if(b.disabled)return;b.disabled=true;
  try{
   const title=f.elements.adTitle.value.trim(),target=f.elements.adUrl.value.trim(),order=Math.floor(Number(f.elements.adOrder.value));
   if(!title)throw new Error('Le titre est obligatoire.');
   if(!Number.isSafeInteger(order)||order<1)throw new Error('L’ordre doit être un entier positif.');
   if(target){const u=new URL(target);if(u.protocol!=='https:')throw new Error('Le lien doit commencer par https://');}
   const starts=f.elements.adStart.value?new Date(f.elements.adStart.value).toISOString():null,ends=f.elements.adEnd.value?new Date(f.elements.adEnd.value).toISOString():null;
   if(starts&&ends&&new Date(ends)<=new Date(starts))throw new Error('La date de fin doit être après la date de début.');
   if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024))throw new Error('Image invalide : JPG, PNG ou WebP de 8 Mo maximum.');
   let imagePath=ad?.image_path||'';
   if(file){imagePath=(ad?.id||crypto.randomUUID())+'/banner-'+Date.now()+'-'+safeName(file.name);status.textContent='Envoi de la bannière…';const {error}=await sb.storage.from('dpc-ads').upload(imagePath,file,{contentType:file.type,upsert:false,cacheControl:'3600'});if(error)throw error;}
   const payload={title,subtitle:f.elements.adSubtitle.value.trim()||null,image_path:imagePath,target_url:target||null,sort_order:order,is_active:f.elements.adActive.value==='true',starts_at:starts,ends_at:ends};
   status.textContent='Enregistrement…';
   const result=ad?await sb.from('dpc_advertisements').update(payload).eq('id',ad.id):await sb.from('dpc_advertisements').insert(payload);
   if(result.error)throw result.error;
   toast(ad?'Publicité mise à jour.':'Publicité ajoutée au carrousel.');await advertisementsPage($('#page'));
  }catch(err){status.textContent='Enregistrement impossible : '+errorText(err);toast(errorText(err));}
  finally{b.disabled=false}
 };
}
async function notificationsPage(root){
 root.innerHTML='<div class="heading"><h1>Notifications push</h1><span class="muted">Envoi aux appareils abonnés</span></div>'+
 '<div class="card"><p class="muted">Envoyez une annonce aux utilisateurs. Les personnes qui ont autorisé les notifications recevront une alerte même si DPC est fermé ; tous les destinataires verront aussi le message dans leur historique de notifications.</p>'+
 '<form id="pushForm"><div class="formgrid">'+
 '<div class="field span2"><label for="pushTitle">Titre de la notification</label><input id="pushTitle" maxlength="100" required placeholder="Ex. Nouveau single disponible"></div>'+
 '<div class="field span2"><label for="pushBody">Message</label><textarea id="pushBody" maxlength="180" required placeholder="Écrivez votre annonce…"></textarea></div>'+
 '<div class="field"><label for="pushAudience">Destinataires</label><select id="pushAudience"><option value="all">Tous les utilisateurs</option><option value="customers">Clients</option><option value="publishers">Artistes / éditeurs</option><option value="admins">Administrateurs</option></select></div>'+
 '<div class="field"><label for="pushUrl">Destination au clic</label><select id="pushUrl"><option value="/#accueil">Accueil DPC</option><option value="/#boutique">Boutique</option><option value="/#bibliotheque">Bibliothèque</option></select></div>'+
 '</div><div class="toolbar"><button class="btn" id="pushSubmit" type="submit">Envoyer la notification</button></div><p id="pushStatus" class="muted" role="status"></p></form></div>'+
 '<div class="notice">Les notifications sont envoyées uniquement aux appareils qui ont autorisé les notifications. Les utilisateurs suspendus sont exclus.</div>';
 $('#pushForm').onsubmit=async e=>{
  e.preventDefault();const b=$('#pushSubmit'),status=$('#pushStatus');if(b.disabled)return;
  b.disabled=true;b.textContent='Envoi…';status.textContent='Préparation des destinataires…';
  try{
   const result=await sendDpcPush({title:$('#pushTitle').value.trim(),body:$('#pushBody').value.trim(),audience:$('#pushAudience').value,url:$('#pushUrl').value,source:'manual',type:'announcement',tag:'dpc-admin-'+Date.now()});
   status.textContent='Notification enregistrée pour '+(result.recipients||0)+' compte(s). Push envoyé à '+(result.sent||0)+' appareil(s).';
   toast('Notification envoyée.');e.target.reset();
  }catch(err){status.textContent='Échec de l’envoi : '+errorText(err);toast('Impossible d’envoyer la notification.');}
  finally{b.disabled=false;b.textContent='Envoyer la notification';}
 };
}
async function count(table){const {count,error}=await sb.from(table).select('*',{count:'exact',head:true});if(error)throw error;return count||0}
async function overview(root){const activeSince=new Date(Date.now()-30*24*60*60*1000).toISOString();const [p,o,u,b,active]=await Promise.all([count('products'),count('orders'),count('profiles'),count('purchases'),sb.from('profiles').select('id',{count:'exact',head:true}).gte('last_seen_at',activeSince)]);if(active.error)throw active.error;const activeUsers=Number(active.count)||0;root.innerHTML='<div class="heading"><h1>Vue générale</h1><span class="muted">Bienvenue, '+esc(profile.full_name||'administrateur')+'</span></div><div class="stats">'+[['Publications',p],['Commandes',o],['Comptes',u],['Achats confirmés',b],['Utilisateurs actifs',activeUsers]].map(x=>'<div class="stat"><strong>'+x[1]+'</strong><span>'+x[0]+'</span></div>').join('')+'</div>'}
function ordersTable(rows){if(!rows.length)return '<div class="card empty">Aucune commande enregistrée.</div>';return '<div class="tablewrap"><table><thead><tr><th>Référence</th><th>Montant</th><th>État</th><th>Date</th></tr></thead><tbody>'+rows.map(o=>'<tr><td>'+esc(o.id.slice(0,8).toUpperCase())+'</td><td>'+money(o.total_xof)+'</td><td><span class="pill '+(o.status==='paid'?'good':'warn')+'">'+esc(o.status)+'</span></td><td>'+new Date(o.created_at).toLocaleString('fr-FR')+'</td></tr>').join('')+'</tbody></table></div>'}

async function manualPaymentsPage(root){
 if(!['superadmin','admin'].includes(profile?.role))throw new Error("Accès réservé aux administrateurs.");
 const {data,error}=await sb.functions.invoke('dpc-manual-payment',{body:{action:'admin-list'}});if(error||data?.error)throw new Error(data?.error||errorText(error));
 const orders=data?.orders||[],settings=data?.settings||[],labels={orange_money:'Orange Money',moov_money:'Moov Money',wave:'Wave'};const pending=orders.filter(o=>o.status==='pending'),paid=orders.filter(o=>o.status==='paid'),refused=orders.filter(o=>['cancelled','rejected'].includes(o.status));const sum=list=>list.reduce((n,o)=>n+Number(o.total_xof||0),0);
 root.innerHTML='<div class="mm-page"><div class="mm-hero"><div><span class="mm-eyebrow">ESPACE FINANCIER · CONTRÔLE MANUEL</span><h1>Paiements Mobile Money</h1><p>Contrôlez les reçus soumis par les clients et traitez les paiements.</p></div><button class="btn secondary" id="refreshManualPayments">↻ Actualiser</button></div><div class="mm-stats"><article><strong>'+pending.length+'</strong><span>À vérifier</span></article><article><strong>'+paid.length+'</strong><span>Validés</span></article><article><strong>'+refused.length+'</strong><span>Refusés / annulés</span></article><article><strong>'+money(sum(paid))+'</strong><span>Total validé (FCFA)</span></article></div><section class="mm-panel"><div class="mm-section-head"><div><h2>Comptes de réception</h2><p>Coordonnées configurées pour les encaissements.</p></div></div><div class="mm-method-grid">'+settings.map(s=>'<article class="mm-method"><div><strong>'+esc(s.display_name||labels[s.provider]||s.provider)+'</strong><span class="pill '+(s.enabled?'good':'warn')+'">'+(s.enabled?'Actif':'Inactif')+'</span></div><h3>'+esc(s.account_number||'Numéro non renseigné')+'</h3><p>Titulaire : '+esc(s.holder_name||'Non renseigné')+'</p></article>').join('')+'</div></section><section class="mm-panel"><div class="mm-section-head"><div><h2>Historique des paiements</h2><p>Rechercher, consulter le justificatif et décider.</p></div><span id="mmCount" class="muted"></span></div><div class="mm-filters"><input id="mmSearch" type="search" placeholder="Client, numéro, référence…"><select id="mmFilter"><option value="all">Tous les statuts</option><option value="pending">À vérifier</option><option value="paid">Validés</option><option value="refused">Refusés</option></select></div><div id="mmList"></div></section><div class="notice">Une approbation active automatiquement les titres achetés et génère la facture. Vérifiez le reçu et la référence avant validation.</div></div>';
 const label=s=>s==='pending'?'À vérifier':s==='paid'?'Paiement validé':['cancelled','rejected'].includes(s)?'Refusé':String(s||'Inconnu');
 const render=()=>{const q=$('#mmSearch').value.trim().toLowerCase(),filter=$('#mmFilter').value;const rows=orders.filter(o=>{const buyer=o.buyer||{},id=String(o.id||'').slice(0,8).toUpperCase(),ref=String(o.manual_payment_reference||''),name=String(buyer.full_name||''),phone=String(buyer.phone||''),group=['cancelled','rejected'].includes(o.status)?'refused':o.status;return(!q||id.toLowerCase().includes(q)||ref.toLowerCase().includes(q)||name.toLowerCase().includes(q)||phone.toLowerCase().includes(q))&&(filter==='all'||group===filter)});$('#mmCount').textContent=rows.length+' paiement(s)';$('#mmList').innerHTML=rows.length?rows.map(o=>{const buyer=o.buyer||{},items=(o.items||[]).map(i=>i.products?.title||i.products?.artist_name||'Contenu musical').join(', '),date=o.created_at?new Date(o.created_at).toLocaleString('fr-FR'):'Date inconnue',status=label(o.status),method=labels[o.manual_payment_method]||o.manual_payment_method||'Mobile Money';const proof=o.proof_url?'<a class="btn secondary" href="'+esc(o.proof_url)+'" target="_blank" rel="noopener">↗ Voir le justificatif</a>':'<span class="muted">Justificatif non fourni</span>';const action=o.status==='pending'?'<div class="mm-review"><label>Note facultative</label><textarea data-manual-note="'+esc(o.id)+'" rows="2" maxlength="500" placeholder="Note de contrôle"></textarea><div class="mm-actions"><button class="btn mm-approve" data-manual-review="'+esc(o.id)+'" data-decision="approve">✓ Approuver</button><button class="btn secondary" data-manual-review="'+esc(o.id)+'" data-decision="reject">Refuser</button></div></div>':'<div class="mm-done"><strong>'+esc(status)+'</strong><p>'+esc(o.manual_payment_review_note||'Traité')+'</p></div>';return '<article class="mm-card"><div class="mm-card-head"><div><small>COMMANDE #'+esc(String(o.id||'').slice(0,8).toUpperCase())+'</small><h3>'+esc(buyer.full_name||'Client')+'</h3><p>'+esc(buyer.phone||'Numéro indisponible')+' · '+esc(date)+'</p></div><span class="pill '+(o.status==='paid'?'good':o.status==='pending'?'warn':'')+'">'+esc(status)+'</span></div><div class="mm-info"><div><span>MONTANT</span><strong>'+money(o.total_xof)+'</strong></div><div><span>MOYEN</span><strong>'+esc(method)+'</strong></div><div><span>RÉFÉRENCE</span><strong>'+esc(o.manual_payment_reference||'Non renseignée')+'</strong></div></div><p class="mm-items"><b>Contenu :</b> '+esc(items||'Contenu musical')+(o.purchase_type==='vip'?' · VIP':'')+'</p><div class="mm-proof">'+proof+'</div>'+action+'</article>'}).join(''):'<div class="mm-empty">Aucun paiement pour ce filtre.</div>';$('#mmList').querySelectorAll('[data-manual-review]').forEach(button=>button.onclick=async()=>{const orderId=button.dataset.manualReview,decision=button.dataset.decision;if(decision==='reject'&&!window.confirm('Confirmer le refus de ce paiement ?'))return;const note=$('#mmList').querySelector('[data-manual-note="'+orderId+'"]')?.value||'';$('#mmList').querySelectorAll('[data-manual-review="'+orderId+'"]').forEach(x=>x.disabled=true);try{const {data:result,error:reviewError}=await sb.functions.invoke('dpc-manual-payment',{body:{action:'admin-review',order_id:orderId,decision,note}});if(reviewError||result?.error||!result?.ok)throw new Error(result?.error||errorText(reviewError));toast(decision==='approve'?'Paiement validé. Achats et facture activés.':'Paiement refusé.');await manualPaymentsPage(root)}catch(err){toast(errorText(err));$('#mmList').querySelectorAll('[data-manual-review="'+orderId+'"]').forEach(x=>x.disabled=false)}})};
 $('#mmSearch').oninput=render;$('#mmFilter').onchange=render;$('#refreshManualPayments').onclick=()=>manualPaymentsPage(root);render();
}
async function loadProducts(){const {data,error}=await sb.from('products').select('*').order('created_at',{ascending:false});if(error)throw error;products=data||[];return products}
async function productsPage(root){
 await loadProducts();
 const labels={single:'Single',album:'Album / EP',instrumental:'Instrumental'};
 const published=products.filter(p=>p.is_published).length,free=products.filter(p=>p.is_free).length;
 root.innerHTML='<div class="music-page"><div class="music-hero"><div><div class="music-eyebrow">CATALOGUE MUSICAL</div><h1>Musique & publications</h1><p>Gérez les singles, albums et instrumentaux de DELIVREPARCHRIST.</p></div><button id="newProduct" class="btn music-add">＋ Nouvelle publication</button></div><div id="productFormSlot"></div><div class="music-stats"><div class="music-stat"><span class="music-stat-icon">♫</span><div><strong>'+products.length+'</strong><span>Publications</span></div></div><div class="music-stat"><span class="music-stat-icon published-icon">✓</span><div><strong>'+published+'</strong><span>En ligne</span></div></div><div class="music-stat"><span class="music-stat-icon draft-icon">▣</span><div><strong>'+(products.length-published)+'</strong><span>Brouillons</span></div></div><div class="music-stat"><span class="music-stat-icon free-icon">₣</span><div><strong>'+free+'</strong><span>Gratuit</span></div></div></div><section class="music-library"><div class="music-library-head"><div><h2>Votre catalogue</h2><p>Recherchez, modifiez ou publiez vos contenus.</p></div><span id="musicResultCount" class="music-count"></span></div><div class="music-filters"><label class="music-search">⌕ <input id="musicSearch" type="search" placeholder="Titre ou artiste…"></label><select id="musicTypeFilter" aria-label="Filtrer le type"><option value="all">Tous les types</option><option value="single">Singles</option><option value="album">Albums / EP</option><option value="instrumental">Instrumentaux</option></select><select id="musicStateFilter" aria-label="Filtrer l’état"><option value="all">Tous les états</option><option value="published">En ligne</option><option value="draft">Brouillons</option></select></div><div id="musicCatalog" class="music-catalog"></div></section></div>';
 $('#newProduct').onclick=()=>productForm($('#productFormSlot'));
 const catalog=$('#musicCatalog'),search=$('#musicSearch'),tf=$('#musicTypeFilter'),sf=$('#musicStateFilter'),countLabel=$('#musicResultCount');
 const render=()=>{
  const q=search.value.trim().toLocaleLowerCase(),rows=products.filter(p=>(!q||String(p.title||'').toLocaleLowerCase().includes(q)||String(p.artist_name||'').toLocaleLowerCase().includes(q))&&(tf.value==='all'||p.product_type===tf.value)&&(sf.value==='all'||(sf.value==='published'?!!p.is_published:!p.is_published)));
  countLabel.textContent=rows.length+' contenu(s)';
  if(!rows.length){catalog.innerHTML='<div class="music-empty"><strong>Aucune publication trouvée</strong><p>Essayez un autre filtre ou ajoutez un contenu.</p></div>';return}
  catalog.innerHTML=rows.map(p=>'<article class="music-item"><div class="music-cover">♫</div><div class="music-item-main"><div class="music-item-top"><span class="music-type">'+esc(labels[p.product_type]||p.product_type||'Publication')+'</span><span class="pill '+(p.is_published?'good':'warn')+'">'+(p.is_published?'En ligne':'Brouillon')+'</span></div><h3>'+esc(p.title)+'</h3><p class="music-artist">'+esc(p.artist_name||'Artiste non renseigné')+'</p><div class="music-meta"><strong>'+(p.is_free?'<span class="pill good">Gratuit</span>':money(p.price_xof))+'</strong><span>'+(p.is_free?'Accès libre':'Prix de vente')+'</span></div><div class="music-actions"><button class="btn secondary" data-edit="'+p.id+'">✎ Modifier</button><button class="btn secondary" data-free="'+p.id+'">'+(p.is_free?'Rendre payant':'Rendre gratuit')+'</button><button class="btn '+(p.is_published?'secondary':'')+'" data-toggle="'+p.id+'" data-state="'+p.is_published+'">'+(p.is_published?'Dépublier':'Publier')+'</button></div></div></article>').join('');
  catalog.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editProductForm($('#productFormSlot'),products.find(p=>p.id===b.dataset.edit)));
  catalog.querySelectorAll('[data-free]').forEach(b=>b.onclick=async()=>{const p=products.find(x=>x.id===b.dataset.free);if(!p)return;let price=0;if(p.is_free){const raw=prompt('Nouveau prix de vente en FCFA :',String(p.price_xof>0?p.price_xof:1000));if(raw===null)return;price=Math.floor(Number(raw));if(!Number.isSafeInteger(price)||price<1){toast('Indiquez un prix valide supérieur à zéro.');return}}if(!confirm(p.is_free?'Confirmer le retour en mode payant ?':'Confirmer le passage en gratuit ? Les achats existants seront conservés.'))return;b.disabled=true;try{const {data,error}=await sb.from('products').update({is_free:!p.is_free,price_xof:price}).eq('id',p.id).select('id,is_free,price_xof').maybeSingle();if(error)throw error;if(!data||data.is_free===p.is_free||Number(data.price_xof)!==price)throw new Error('Modification non confirmée par Supabase.');toast(p.is_free?'Publication redevenue payante.':'Publication maintenant gratuite.');await productsPage(root)}catch(err){toast(errorText(err));b.disabled=false}});
  catalog.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const publish=b.dataset.state!=='true';const {error}=await sb.from('products').update({is_published:publish}).eq('id',b.dataset.toggle);if(error)throw error;toast(publish?'Publication en ligne. La notification automatique est déclenchée.':'Publication mise à jour.');await productsPage(root)}catch(err){toast(errorText(err));b.disabled=false}});
 };
 search.oninput=render;tf.onchange=render;sf.onchange=render;render();
}
async function editProductForm(slot,p){
 if(!p)return;
 const {data:tracks,error}=await sb.from('tracks').select('id,title,track_number,audio_path').eq('product_id',p.id).order('track_number');
 if(error){toast(errorText(error));return}
 slot.innerHTML='<div class="card section"><div class="heading"><h2>Modifier la publication</h2><span class="muted">'+esc(p.title)+'</span></div><form id="editProductForm"><div class="formgrid"><div class="field"><label>Type</label><select name="product_type"><option value="single">Single</option><option value="album">Album / EP</option><option value="instrumental">Instrumental</option></select></div><div class="field"><label>Prix (FCFA)</label><input name="price_xof" type="number" min="0" required></div><div class="field"><label>Titre</label><input name="title" required maxlength="180"></div><div class="field"><label>Artiste / Producteur</label><input name="artist_name" required maxlength="160"></div><div class="field span2"><label>Description</label><textarea name="description"></textarea></div><div class="field"><label>Remplacer la pochette (facultatif)</label><input name="cover" type="file" accept="image/jpeg,image/png,image/webp"><span class="filehint">Laissez vide pour conserver la pochette actuelle.</span></div><div class="field"><label>Tarification</label><label><input name="is_free" type="checkbox" style="width:auto"> Rendre cette publication gratuite</label></div></div><h3>Morceaux</h3><div class="track-edit-list">'+tracks.map(t=>'<div class="field"><label>'+esc('Piste '+t.track_number+' — '+t.title)+'</label><input type="text" name="track_title_'+t.id+'" value="'+esc(t.title)+'" required><input type="file" name="track_file_'+t.id+'" accept="audio/*"><span class="filehint">Fichier audio facultatif : laissez vide pour conserver le fichier actuel.</span></div>').join('')+'</div><div class="toolbar"><button class="btn" type="submit">Enregistrer les modifications</button><button class="btn secondary" type="button" id="cancelEdit">Annuler</button></div><p id="editStatus" class="muted" role="status"></p></form></div>';
 const form=$('#editProductForm');form.elements.product_type.value=p.product_type;form.elements.price_xof.value=p.price_xof;form.elements.title.value=p.title;form.elements.artist_name.value=p.artist_name;form.elements.description.value=p.description||'';form.elements.is_free.checked=!!p.is_free;
 form.elements.is_free.onchange=()=>{form.elements.price_xof.disabled=form.elements.is_free.checked;if(form.elements.is_free.checked)form.elements.price_xof.value=0;else if(Number(form.elements.price_xof.value)<=0)form.elements.price_xof.value=1000};
 form.elements.price_xof.disabled=!!p.is_free;
 $('#cancelEdit').onclick=()=>slot.innerHTML='';
 form.onsubmit=async e=>{
  e.preventDefault();const b=form.querySelector('[type=submit]'),status=$('#editStatus');if(b.disabled)return;b.disabled=true;
  try{
   const isFree=form.elements.is_free.checked,price=isFree?0:Math.floor(Number(form.elements.price_xof.value));
   if(!isFree&&(!Number.isSafeInteger(price)||price<1))throw new Error('Le prix doit être supérieur à zéro.');
   const patch={product_type:form.elements.product_type.value,title:form.elements.title.value.trim(),artist_name:form.elements.artist_name.value.trim(),description:form.elements.description.value.trim(),is_free:isFree,price_xof:price};
   const cover=form.elements.cover.files[0];
   if(cover){if(cover.size>10*1024*1024)throw new Error('La pochette dépasse 10 Mo.');const path=p.id+'/cover-edit-'+Date.now()+'-'+safeName(cover.name);status.textContent='Envoi de la nouvelle pochette…';const {error}=await sb.storage.from('dpc-covers').upload(path,cover,{contentType:cover.type,upsert:false});if(error)throw error;patch.cover_path=path}
   status.textContent='Enregistrement des informations…';const {error:updateError}=await sb.from('products').update(patch).eq('id',p.id);if(updateError)throw updateError;
   for(const t of tracks){
    const title=form.elements['track_title_'+t.id].value.trim();const file=form.elements['track_file_'+t.id].files[0];const trackPatch={title};
    if(file){status.textContent='Remplacement audio : '+t.title+'…';const path=p.id+'/audio-edit-'+t.id+'-'+Date.now()+'-'+safeName(file.name);const {error:uploadError}=await sb.storage.from('dpc-audio').upload(path,file,{contentType:file.type||'audio/mpeg',upsert:false});if(uploadError)throw uploadError;trackPatch.audio_path=path}
    const {error:trackError}=await sb.from('tracks').update(trackPatch).eq('id',t.id);if(trackError)throw trackError;
   }
   toast('Publication modifiée. Les achats et statistiques existants sont conservés.');await productsPage($('#page'));
  }catch(err){status.textContent='Modifications non terminées : '+errorText(err);toast(errorText(err))}
  finally{b.disabled=false}
 };
}

function productForm(slot){
 let attempt=null;
 const ATTEMPT_KEY='dpc_publish_attempt_v2';
 const saveAttempt=()=>{try{sessionStorage.setItem(ATTEMPT_KEY,JSON.stringify(attempt))}catch(_){}};
 const signatureOf=(fd,cover,audio)=>JSON.stringify({
  type:fd.get('product_type'),title:String(fd.get('title')||'').trim(),artist:String(fd.get('artist_name')||'').trim(),
  description:String(fd.get('description')||''),price:String(fd.get('price_xof')||''),isFree:fd.get('is_free')==='on',
  cover:[cover.name,cover.size,cover.lastModified],audio:audio.map((f,i)=>[String(fd.getAll('track_title')[i]||'').trim(),f.name,f.size,f.lastModified])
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
 slot.innerHTML='<div class="card section"><h2>Nouvelle publication</h2><form id="productForm"><div class="formgrid"><div class="field"><label>Type</label><select name="product_type"><option value="single">Single</option><option value="album">Album / EP</option><option value="instrumental">Instrumental</option></select></div><div class="field"><label>Prix (FCFA)</label><input name="price_xof" type="number" min="1" required></div><div class="field"><label>Tarification</label><label><input name="is_free" type="checkbox" style="width:auto"> Publier gratuitement</label></div><div class="field"><label>Titre</label><input name="title" required maxlength="180"></div><div class="field"><label>Artiste / Producteur</label><input name="artist_name" required maxlength="160"></div><div class="field span2"><label>Description</label><textarea name="description"></textarea></div><div class="field"><label>Image de couverture (JPG, PNG, WebP)</label><input name="cover" type="file" accept="image/jpeg,image/png,image/webp" required><span class="filehint">10 Mo maximum.</span></div><div class="field span2"><label>Liste des morceaux</label><div id="newTrackList" class="track-edit-list"></div><button class="btn secondary" type="button" id="addTrackRow">＋ Ajouter un morceau</button><span class="filehint">Pour un album ou EP, ajoutez chaque morceau dans sa propre ligne. Le transfert est reprenable : les fichiers déjà envoyés ne seront pas renvoyés.</span></div></div><div class="toolbar"><button class="btn" type="submit">Enregistrer comme brouillon</button><button class="btn secondary" type="button" id="cancelProduct">Fermer</button></div><p id="productStatus" class="muted" role="status"></p></form></div>';
 $('#cancelProduct').onclick=()=>{try{localStorage.removeItem('dpc_product_draft_v3');sessionStorage.removeItem(ATTEMPT_KEY)}catch(_){}slot.innerHTML='';};
 // Les références au formulaire sont initialisées AVANT toute sauvegarde/restauration.
 const form=$('#productForm');
 const status=$('#productStatus');
 const trackList=$('#newTrackList');
 const addTrackRow=()=>{const row=document.createElement('div');row.className='new-track-row';row.innerHTML='<div class="new-track-number"></div><div class="new-track-fields"><label>Titre du morceau<input name="track_title" maxlength="180" required placeholder="Ex. Nzambe nyonso"></label><label>Fichier audio<input name="audio" type="file" accept="audio/*" required></label></div><button type="button" class="btn danger new-track-remove" aria-label="Retirer ce morceau">Retirer</button>';row.querySelector('.new-track-remove').onclick=()=>{if(trackList.children.length<=1){toast('Un single ou album doit contenir au moins un morceau.');return}row.remove();renumberTracks()};trackList.appendChild(row);renumberTracks()};
 const renumberTracks=()=>{[...trackList.children].forEach((row,i)=>{row.querySelector('.new-track-number').textContent='Piste '+(i+1);row.querySelector('.new-track-remove').disabled=trackList.children.length<=1})};
 $('#addTrackRow').onclick=addTrackRow;addTrackRow();
 const draftKey='dpc_product_draft_v3';
 const draftFields=['product_type','price_xof','title','artist_name','description','is_free'];
 const restoreDraft=()=>{
  try{
   const saved=JSON.parse(localStorage.getItem(draftKey)||'null');
   if(!saved)return;
   draftFields.forEach(name=>{if(saved[name]!==undefined&&form.elements[name]){if(form.elements[name].type==='checkbox')form.elements[name].checked=!!saved[name];else form.elements[name].value=saved[name]}});
   form.elements.price_xof.disabled=form.elements.is_free.checked;
   status.textContent='Brouillon restauré après le retour du sélecteur Android. Pour des raisons de sécurité du navigateur, sélectionnez à nouveau la pochette et les fichiers audio.';
  }catch(err){console.warn('DPC draft restore failed',err)}
 };
 const saveDraft=()=>{
  try{
   const data={updatedAt:Date.now()};
   draftFields.forEach(name=>{if(form.elements[name])data[name]=form.elements[name].type==='checkbox'?form.elements[name].checked:form.elements[name].value});
   localStorage.setItem(draftKey,JSON.stringify(data));
  }catch(err){console.warn('DPC draft save failed',err)}
 };
 form.elements.is_free.checked=false;
 form.elements.is_free.onchange=()=>{form.elements.price_xof.disabled=form.elements.is_free.checked;if(form.elements.is_free.checked)form.elements.price_xof.value=0;else if(Number(form.elements.price_xof.value)<=0)form.elements.price_xof.value=1000;saveDraft()};
 form.addEventListener('input',saveDraft);
 form.addEventListener('change',e=>{if(e.target?.type!=='file')saveDraft()});
 // Ne pas intercepter submit ici : le gestionnaire d'envoi doit rester seul maître du formulaire.
 restoreDraft();
 $('#productForm').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget,b=form.querySelector('[type=submit]'),status=$('#productStatus');
  if(b.disabled)return;
  const fd=new FormData(form),cover=fd.get('cover'),audio=[...fd.getAll('audio')].filter(f=>f&&f.size),trackTitles=fd.getAll('track_title').map(v=>String(v||'').trim()),isFree=form.elements.is_free.checked,price=isFree?0:Math.floor(Number(fd.get('price_xof')));
  if(!isFree&&(!Number.isSafeInteger(price)||price<1)){status.textContent='Le prix doit être supérieur à zéro.';return}
  if(!cover||!cover.size||!audio.length){status.textContent='Ajoutez une pochette et au moins un fichier audio.';return}if(audio.some((f,i)=>!trackTitles[i])){status.textContent='Renseignez le titre de chaque morceau.';return}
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
    const {error}=await sb.from('products').insert({id:attempt.id,product_type:fd.get('product_type'),title:String(fd.get('title')).trim(),artist_name:String(fd.get('artist_name')).trim(),description:String(fd.get('description')||''),price_xof:price,is_free:isFree,cover_path:attempt.coverPath,is_published:false});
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
    const {error:insertTrackError}=await sb.from('tracks').insert({product_id:attempt.id,title:trackTitles[i]||file.name.replace(/\.[^.]+$/,''),track_number:trackNumber,audio_path:path});
    if(insertTrackError){
     const check=await sb.from('tracks').select('id').eq('product_id',attempt.id).eq('track_number',trackNumber).maybeSingle();
     if(check.error||!check.data)throw insertTrackError;
    }
    saveAttempt();
   }
   try{sessionStorage.removeItem(ATTEMPT_KEY);localStorage.removeItem(draftKey)}catch(_){}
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
async function ordersPage(root){
 const {data,error}=await sb.from('orders').select('*').order('created_at',{ascending:false}).limit(200);if(error)throw error;
 const rows=data||[],paid=rows.filter(o=>o.status==='paid'),pending=rows.filter(o=>o.status==='pending');
 const amount=arr=>arr.reduce((sum,o)=>sum+Number(o.total_xof||0),0);
 const statusLabel=s=>({paid:'Payée',pending:'En attente',cancelled:'Annulée',rejected:'Refusée',failed:'Échouée',processing:'En traitement'}[String(s||'').toLowerCase()]||String(s||'Inconnue'));
 const statusClass=s=>s==='paid'?'good':s==='pending'?'warn':'';
 root.innerHTML='<div class="orders-page"><div class="orders-hero"><div><div class="orders-eyebrow">SUIVI DES VENTES</div><h1>Commandes</h1><p>Consultez les commandes, les montants et leur état de paiement.</p></div><button class="btn secondary" id="ordersRefresh">↻ Actualiser</button></div>'+
 '<div class="orders-stats"><div class="orders-stat"><span class="orders-stat-icon">▤</span><div><strong>'+rows.length+'</strong><span>Commandes affichées</span></div></div><div class="orders-stat"><span class="orders-stat-icon paid">✓</span><div><strong>'+paid.length+'</strong><span>Payées</span></div></div><div class="orders-stat"><span class="orders-stat-icon pending">◷</span><div><strong>'+pending.length+'</strong><span>En attente</span></div></div><div class="orders-stat"><span class="orders-stat-icon">₣</span><div><strong>'+money(amount(paid))+'</strong><span>Total payé (FCFA)</span></div></div></div>'+
 '<section class="orders-library"><div class="orders-library-head"><div><h2>Historique des commandes</h2><p>Les 200 commandes les plus récentes.</p></div><span id="ordersCount" class="muted"></span></div><div class="orders-filters"><label class="orders-search">⌕ <input id="ordersSearch" type="search" placeholder="Référence ou état…"></label><select id="ordersStatus" aria-label="Filtrer par état"><option value="all">Tous les états</option><option value="paid">Payées</option><option value="pending">En attente</option><option value="cancelled">Annulées</option><option value="rejected">Refusées</option><option value="failed">Échouées</option></select></div><div id="ordersTableSlot"></div></section>'+
 '<div class="notice">Les données sont protégées par les règles d’accès Supabase. Les validations de paiements Mobile Money se font dans la section dédiée. Ne partagez jamais votre mot de passe ni une clé secrète.</div></div>';
 const render=()=>{const q=$('#ordersSearch').value.trim().toLowerCase(),filter=$('#ordersStatus').value;const filtered=rows.filter(o=>{const ref=String(o.id||'').slice(0,8).toUpperCase(),s=String(o.status||'').toLowerCase();return(!q||ref.toLowerCase().includes(q)||s.includes(q)||statusLabel(s).toLowerCase().includes(q))&&(filter==='all'||s===filter)});$('#ordersCount').textContent=filtered.length+' résultat(s)';$('#ordersTableSlot').innerHTML=filtered.length?'<div class="tablewrap"><table><thead><tr><th>Référence</th><th>Montant</th><th>État</th><th>Date de commande</th></tr></thead><tbody>'+filtered.map(o=>'<tr><td><strong class="order-ref">#'+esc(String(o.id||'').slice(0,8).toUpperCase())+'</strong></td><td><strong>'+money(o.total_xof)+'</strong></td><td><span class="pill '+statusClass(o.status)+'">'+esc(statusLabel(o.status))+'</span></td><td>'+new Date(o.created_at).toLocaleString('fr-FR')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="orders-empty">Aucune commande ne correspond à ces filtres.</div>'};
 $('#ordersSearch').oninput=render;$('#ordersStatus').onchange=render;$('#ordersRefresh').onclick=()=>ordersPage(root);render();
}
async function customersPage(root){
 if(profile?.role!=='superadmin')throw new Error("La gestion des comptes est réservée au superadministrateur.");
 const load=async()=>{
  const {data,error}=await sb.functions.invoke('dpc-admin-users',{body:{action:'list'}});
  if(error)throw error;if(data?.error)throw new Error(data.error);return data;
 };
 let result=await load(),users=result.users||[];
 const roleLabel=r=>({superadmin:'Super administrateur',admin:'Administrateur',publisher:'Artiste / éditeur',customer:'Utilisateur'}[r]||r||'Utilisateur');
 const phoneWa=p=>{let n=String(p||'').replace(/[^0-9]/g,'');if(n.startsWith('00'))n=n.slice(2);if(n.length===8)n='223'+n;return n};
 const dateFmt=v=>v?new Date(v).toLocaleDateString('fr-FR'):'—';
 const render=(query='',role='all',status='all')=>{
  const q=query.trim().toLocaleLowerCase('fr');
  const filtered=users.filter(u=>(role==='all'||u.role===role)&&(status==='all'||(status==='suspended'?u.is_suspended:!u.is_suspended))&&[u.full_name,u.phone,u.role,u.id].some(v=>String(v||'').toLocaleLowerCase('fr').includes(q)));
  $('#usersCountShown').textContent=filtered.length+' affiché(s) · '+users.length+' comptes chargés'+(result.truncated?' · liste limitée à 1 000':'');
  $('#usersList').innerHTML=filtered.length?filtered.map(u=>{
   const name=u.full_name||'Nom non renseigné',date=dateFmt(u.created_at),seen=u.last_seen_at||u.last_sign_in_at;
   const initials=name.trim().split(/\\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
   const phone=phoneWa(u.phone),whatsapp=phone?'<a class="btn user-whatsapp" href="https://wa.me/'+esc(phone)+'?text='+encodeURIComponent('Bonjour '+name+', nous vous contactons au sujet de votre compte Délivré par Christ.')+'" target="_blank" rel="noopener noreferrer">WhatsApp</a>':'<span class="user-no-phone">Téléphone absent</span>';
   const protectedAccount=u.role==='superadmin';
   const actions=protectedAccount?'<span class="user-protected">Compte protégé</span>':u.is_suspended?'<button class="btn user-restore" data-user-action="restore" data-user-id="'+esc(u.id)+'">Réactiver</button>':'<button class="btn user-suspend" data-user-action="suspend" data-user-id="'+esc(u.id)+'">Suspendre</button>';
   return '<article class="user-card '+(u.is_suspended?'user-suspended':'')+'"><div class="user-avatar">'+esc(initials)+'</div><div class="user-main"><div class="user-top"><h3>'+esc(name)+'</h3><span class="user-role '+(u.role==='superadmin'?'role-super':u.role==='admin'?'role-admin':u.role==='publisher'?'role-publisher':'')+'">'+esc(roleLabel(u.role))+'</span></div><p class="user-phone">'+(u.phone?'<span>☎</span> '+esc(u.phone):'Téléphone non renseigné')+'</p><div class="user-meta"><span>Inscrit le '+esc(date)+'</span><span>Achats : <strong>'+Number(u.purchases_count||0)+'</strong></span><span>Dernière activité : '+esc(dateFmt(seen))+'</span></div>'+(u.is_suspended?'<div class="user-suspension"><strong>Compte suspendu</strong>'+(u.suspension_reason?' · '+esc(u.suspension_reason):'')+'</div>':'')+'<div class="user-actions">'+whatsapp+(phone?'<a class="btn secondary user-call" href="tel:'+esc(phone)+'">Appeler</a>':'')+actions+'</div></div></article>';
  }).join(''):'<div class="users-empty"><strong>Aucun compte trouvé</strong><p>Modifiez la recherche ou le filtre.</p></div>';
 };
 root.innerHTML='<section class="users-page"><div class="users-hero"><div><span class="users-eyebrow">GESTION DES COMPTES · SUPER ADMIN</span><h1>Utilisateurs</h1><p>Contactez directement les comptes ou gérez leur accès à la plateforme.</p></div><button class="btn secondary" id="usersRefresh">↻ Actualiser</button></div>'+
 '<div class="users-stats"><article><span class="users-stat-icon">♙</span><div><strong>'+Number(result.total||users.length)+'</strong><small>Comptes inscrits</small></div></article><article><span class="users-stat-icon admin">♜</span><div><strong>'+users.filter(u=>['superadmin','admin'].includes(u.role)).length+'</strong><small>Administrateurs</small></div></article><article><span class="users-stat-icon artist">♫</span><div><strong>'+users.filter(u=>u.role==='publisher').length+'</strong><small>Artistes / éditeurs</small></div></article><article><span class="users-stat-icon recent">⛔</span><div><strong>'+users.filter(u=>u.is_suspended).length+'</strong><small>Comptes suspendus</small></div></article></div>'+
 '<div class="users-directory"><div class="users-directory-head"><div><h2>Annuaire des comptes</h2><p id="usersCountShown" class="muted"></p></div></div><div class="users-filters"><label class="users-search"><span>⌕</span><input id="usersSearch" type="search" placeholder="Nom, téléphone ou ID…"></label><select id="usersRole" aria-label="Filtrer par rôle"><option value="all">Tous les rôles</option><option value="customer">Utilisateurs</option><option value="publisher">Artistes / éditeurs</option><option value="admin">Administrateurs</option><option value="superadmin">Super administrateurs</option></select><select id="usersStatus" aria-label="Filtrer par état"><option value="all">Tous les états</option><option value="active">Actifs</option><option value="suspended">Suspendus</option></select></div><div id="usersList" class="users-list"></div></div></section>';
 const rerender=()=>render($('#usersSearch').value,$('#usersRole').value,$('#usersStatus').value);
 $('#usersSearch').addEventListener('input',rerender);$('#usersRole').addEventListener('change',rerender);$('#usersStatus').addEventListener('change',rerender);
 $('#usersRefresh').onclick=async()=>{const b=$('#usersRefresh');b.disabled=true;b.textContent='Actualisation…';try{result=await load();users=result.users||[];rerender();toast('Liste des comptes actualisée.')}catch(e){toast(errorText(e))}finally{b.disabled=false;b.textContent='↻ Actualiser'}};
 root.querySelector('#usersList').addEventListener('click',async e=>{
  const b=e.target.closest('[data-user-action]');if(!b)return;
  const action=b.dataset.userAction,id=b.dataset.userId,target=users.find(u=>u.id===id);if(!target)return;
  let reason='',duration='';
  if(action==='suspend'){reason=prompt('Motif de suspension (facultatif) :','');if(reason===null)return;duration=prompt('Durée : 24h, 7d, 30d ou permanente (876000h).','7d');if(duration===null)return;if(!['24h','7d','30d','876000h'].includes(duration)){toast('Durée non reconnue.');return}if(!confirm('Confirmer la suspension de '+(target.full_name||target.phone)+' ?'))return;}
  else if(!confirm('Réactiver le compte de '+(target.full_name||target.phone)+' ?'))return;
  b.disabled=true;b.textContent=action==='suspend'?'Suspension…':'Réactivation…';
  try{const {data,error}=await sb.functions.invoke('dpc-admin-users',{body:{action,user_id:id,reason,duration:action==='suspend'?duration:undefined}});if(error)throw error;if(data?.error)throw new Error(data.error);toast(data?.message||'Opération terminée.');result=await load();users=result.users||[];rerender();}
  catch(err){toast(errorText(err));b.disabled=false;b.textContent=action==='suspend'?'Suspendre':'Réactiver'}
 });
 render();
}

async function activityPage(root){
 if(!['superadmin','admin'].includes(profile?.role))throw new Error("Accès réservé aux administrateurs.");
 const {data:events,error}=await sb.from('dpc_user_activity').select('id,user_id,event_type,product_id,track_id,details,created_at').order('created_at',{ascending:false}).limit(300);
 if(error)throw error;
 const rows=events||[],uids=[...new Set(rows.map(x=>x.user_id))],pids=[...new Set(rows.map(x=>x.product_id).filter(Boolean))];
 const [usersRes,productsRes,offlineCount,playCount,purchaseCount]=await Promise.all([
  uids.length?sb.from('profiles').select('id,full_name,phone').in('id',uids):Promise.resolve({data:[]}),
  pids.length?sb.from('products').select('id,title,artist_name').in('id',pids):Promise.resolve({data:[]}),
  sb.from('dpc_user_activity').select('id',{count:'exact',head:true}).eq('event_type','offline_download_completed'),
  sb.from('dpc_user_activity').select('id',{count:'exact',head:true}).eq('event_type','playback_started'),
  sb.from('purchases').select('id',{count:'exact',head:true})
 ]);
 if(usersRes.error)throw usersRes.error;if(productsRes.error)throw productsRes.error;if(offlineCount.error)throw offlineCount.error;if(playCount.error)throw playCount.error;if(purchaseCount.error)throw purchaseCount.error;
 const users=new Map((usersRes.data||[]).map(x=>[x.id,x])),products=new Map((productsRes.data||[]).map(x=>[x.id,x]));
 const labels={offline_download_completed:'Téléchargement hors connexion terminé',offline_download_removed:'Téléchargement retiré',playback_started:'Écoute démarrée'};
 root.innerHTML='<div class="heading"><div><h1>Activité & téléchargements</h1><p class="muted">Historique réel des écoutes et des contenus enregistrés hors connexion.</p></div><button class="btn secondary" id="activityRefresh">Actualiser</button></div>'+
 '<div class="stats"><div class="stat"><strong>'+Number(offlineCount.count||0)+'</strong><span>Téléchargements hors ligne terminés</span></div><div class="stat"><strong>'+Number(playCount.count||0)+'</strong><span>Démarrages de lecture enregistrés</span></div><div class="stat"><strong>'+Number(purchaseCount.count||0)+'</strong><span>Achats enregistrés</span></div><div class="stat"><strong>'+rows.length+'</strong><span>Événements récents affichés</span></div></div>'+
 '<div class="notice">Les événements sont enregistrés depuis la version de l’application intégrant ce suivi. Les anciennes écoutes et les anciens téléchargements ne peuvent pas être reconstitués. Les ouvertures de lecture ne prouvent pas qu’un morceau a été écouté jusqu’au bout.</div>'+
 (rows.length?'<div class="tablewrap"><table><thead><tr><th>Utilisateur</th><th>Activité</th><th>Musique</th><th>Détails</th><th>Date</th></tr></thead><tbody>'+rows.map(x=>{const u=users.get(x.user_id)||{},p=products.get(x.product_id)||{},d=x.details||{};return '<tr><td><strong>'+esc(u.full_name||'Compte utilisateur')+'</strong><br><small>'+esc(u.phone||x.user_id.slice(0,8))+'</small></td><td>'+esc(labels[x.event_type]||x.event_type)+'</td><td>'+esc(p.title||'—')+(p.artist_name?' <small>· '+esc(p.artist_name)+'</small>':'')+'</td><td>'+ (x.event_type==='offline_download_completed'?esc(d.tracks_count||0)+' piste(s) · hors ligne':x.event_type==='playback_started'?(d.offline?'Hors connexion':'En ligne'):'—')+'</td><td><small>'+new Date(x.created_at).toLocaleString('fr-FR')+'</small></td></tr>'}).join('')+'</tbody></table></div>':'<div class="card empty">Aucune activité enregistrée depuis l’activation du suivi.</div>');
 $('#activityRefresh').onclick=()=>activityPage(root);
}

async function promotionsPage(root){
 if(!['superadmin','admin'].includes(profile?.role))throw new Error("Accès réservé aux administrateurs.");
 const [promoRes,prodRes]=await Promise.all([
  sb.from('promotions').select('*').order('created_at',{ascending:false}),
  sb.from('products').select('id,title,artist_name,product_type,price_xof,is_published').order('title')
 ]);
 if(promoRes.error)throw promoRes.error;if(prodRes.error)throw prodRes.error;
 const promos=promoRes.data||[],productsList=prodRes.data||[],productMap=new Map(productsList.map(p=>[p.id,p]));
 const now=Date.now(),active=promos.filter(p=>p.is_active&&new Date(p.starts_at).getTime()<=now&&new Date(p.ends_at).getTime()>=now).length;
 const published=productsList.filter(p=>p.is_published);
 const dt=v=>{const d=new Date(v);return isNaN(d)?'—':d.toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'})};
 const localDate=v=>{const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
 root.innerHTML='<div class="heading"><div><h1>Promotion des articles</h1><p class="muted">Créer des offres sur les albums, singles et autres articles publiés, gérer leur période et leur affichage promotionnel.</p></div><button class="btn secondary" id="promoRefresh">Actualiser</button></div>'+
 '<div class="stats"><div class="stat"><strong>'+promos.length+'</strong><span>Promotions créées</span></div><div class="stat"><strong>'+active+'</strong><span>Offres en cours</span></div><div class="stat"><strong>'+promos.filter(p=>p.is_active&&new Date(p.starts_at)>new Date()).length+'</strong><span>Programmées</span></div><div class="stat"><strong>'+promos.filter(p=>p.popup_enabled).length+'</strong><span>Pop-up activé</span></div></div>'+
 '<div class="card"><h2>＋ Créer une promotion</h2><form id="promoCreate" class="formgrid">'+
 '<label>Nom de l’offre<input name="title" required minlength="2" maxlength="100" placeholder="Ex. Offre de fin d’année"></label>'+
 '<label>Article concerné<select name="product_id" required><option value="">Choisir un article publié</option>'+published.map(p=>'<option value="'+p.id+'">'+esc(p.title)+(p.artist_name?' — '+esc(p.artist_name):'')+' ('+money(p.price_xof)+')</option>').join('')+'</select></label>'+
 '<label>Type de réduction<select name="discount_type"><option value="percentage">Pourcentage (%)</option><option value="fixed">Montant fixe (FCFA)</option></select></label>'+
 '<label>Valeur de la réduction<input name="discount_value" type="number" min="1" step="1" required placeholder="Ex. 20"></label>'+
 '<label>Date et heure de début<input name="starts_at" type="datetime-local" required value="'+localDate(new Date())+'"></label>'+
 '<label>Date et heure de fin<input name="ends_at" type="datetime-local" required value="'+localDate(new Date(Date.now()+7*86400000))+'"></label>'+
 '<label class="checkrow"><input name="popup_enabled" type="checkbox"> Afficher aussi une fenêtre pop-up</label>'+
 '<label>Message du pop-up (facultatif)<input name="popup_message" maxlength="500" placeholder="Message présenté aux visiteurs"></label>'+
 '<label>Fréquence du pop-up<select name="popup_frequency"><option value="daily">Une fois par jour</option><option value="once">Une seule fois</option></select></label>'+
 '<label>Image du pop-up (URL facultative)<input name="popup_image_url" type="url" placeholder="https://…"></label>'+
 '<div><button class="btn" type="submit" '+(!published.length?'disabled':'')+'>Créer la promotion</button></div></form>'+
 (!published.length?'<p class="muted">Aucun article publié disponible pour une promotion.</p>':'')+'</div>'+
 '<div class="card"><h2>Offres et campagnes</h2><div class="muted">Activez ou désactivez chaque offre. Les pop-ups se gèrent indépendamment.</div>'+
 (promos.length?'<div class="promo-list">'+promos.map(p=>{const prod=productMap.get(p.product_id)||{};const inPeriod=new Date(p.starts_at)<=new Date()&&new Date(p.ends_at)>=new Date();return '<article class="promo-item"><div class="promo-main"><div><h3>'+esc(p.title)+'</h3><p><strong>'+esc(prod.title||'Article indisponible')+'</strong>'+(prod.artist_name?' · '+esc(prod.artist_name):'')+'</p><p class="muted">'+(p.discount_type==='percentage'?p.discount_value+' % de réduction':money(p.discount_value)+' de réduction')+' · '+dt(p.starts_at)+' → '+dt(p.ends_at)+'</p><div class="promo-tags"><span class="pill '+(p.is_active&&inPeriod?'good':p.is_active?'warn':'')+'">'+(p.is_active?(inPeriod?'En cours':'Activée · hors période'):'Désactivée')+'</span><span class="pill '+(p.popup_enabled?'good':'warn')+'">'+(p.popup_enabled?'Pop-up actif':'Sans pop-up')+'</span></div></div><div class="promo-actions"><button class="btn secondary" data-promo-toggle="'+p.id+'" data-active="'+p.is_active+'">'+(p.is_active?'Désactiver l’offre':'Activer l’offre')+'</button><button class="btn secondary" data-promo-popup="'+p.id+'" data-popup="'+p.popup_enabled+'">'+(p.popup_enabled?'Désactiver pop-up':'Activer pop-up')+'</button><button class="btn danger" data-promo-delete="'+p.id+'" data-promo-title="'+esc(p.title)+'">Supprimer</button></div></div></article>'}).join('')+'</div>':'<div class="empty">Aucune promotion créée pour le moment.</div>')+'</div>';
 const form=root.querySelector('#promoCreate');
 form.onsubmit=async ev=>{ev.preventDefault();const fd=new FormData(form),start=new Date(fd.get('starts_at')),end=new Date(fd.get('ends_at')),value=Number(fd.get('discount_value')),type=fd.get('discount_type');
 if(!fd.get('product_id')||!fd.get('title')||!Number.isInteger(value)||value<=0||isNaN(start)||isNaN(end)||end<=start){toast('Vérifiez les champs : valeur positive et fin après le début.');return}
 const prod=productMap.get(fd.get('product_id'));if(type==='percentage'&&value>100){toast('Le pourcentage ne peut pas dépasser 100 %.');return}if(type==='fixed'&&prod&&value>=Number(prod.price_xof)){toast('La réduction fixe doit être inférieure au prix de l’article.');return}
 const payload={product_id:fd.get('product_id'),title:String(fd.get('title')).trim(),discount_type:type,discount_value:value,starts_at:start.toISOString(),ends_at:end.toISOString(),is_active:true,created_by:accessUserId,popup_enabled:fd.get('popup_enabled')==='on',popup_message:String(fd.get('popup_message')||'').trim()||null,popup_image_url:String(fd.get('popup_image_url')||'').trim()||null,popup_frequency:fd.get('popup_frequency')};
 const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const {error}=await sb.from('promotions').insert(payload);if(error)throw error;toast('Promotion créée.');await promotionsPage(root)}catch(e){toast(errorText(e));btn.disabled=false}
 };
 root.querySelector('#promoRefresh').onclick=()=>promotionsPage(root);
 root.querySelectorAll('[data-promo-toggle]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const {error}=await sb.from('promotions').update({is_active:b.dataset.active!=='true'}).eq('id',b.dataset.promoToggle);if(error)throw error;toast('État de la promotion modifié.');await promotionsPage(root)}catch(e){toast(errorText(e));b.disabled=false}});
 root.querySelectorAll('[data-promo-popup]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const {error}=await sb.from('promotions').update({popup_enabled:b.dataset.popup!=='true'}).eq('id',b.dataset.promoPopup);if(error)throw error;toast('Affichage pop-up modifié.');await promotionsPage(root)}catch(e){toast(errorText(e));b.disabled=false}});\n root.querySelectorAll('[data-promo-delete]').forEach(b=>b.onclick=async()=>{const title=b.dataset.promoTitle||'cette promotion';if(!confirm('Supprimer définitivement « '+title+' » ? Cette action est irréversible.'))return;b.disabled=true;try{const {error}=await sb.from('promotions').delete().eq('id',b.dataset.promoDelete);if(error)throw error;toast('Promotion supprimée.');await promotionsPage(root)}catch(e){toast(errorText(e));b.disabled=false}});
}
sb.auth.onAuthStateChange((event,session)=>{if(session){/* Ne pas lancer de requête Supabase depuis le callback GoTrue : cela peut bloquer le verrou d'authentification et vider les champs du formulaire. */window.setTimeout(()=>checkAccess(session).catch(err=>{console.error('DPC admin auth-state access check failed:',err);const savedEmail=emailField?.value||getSavedAdminEmail();if(emailField)emailField.value=savedEmail;$('#loginError').textContent='Connexion établie, mais le portail n’a pas pu charger les droits : '+errorText(err)}),0)}else if(event==='SIGNED_OUT'){profile=null;accessUserId=null;if(!loginInProgress)showLogin()}/* INITIAL_SESSION sans session ne doit jamais réinitialiser le formulaire pendant une tentative ou un rendu. */});
sb.auth.getSession().then(({data})=>checkAccess(data.session));
})();