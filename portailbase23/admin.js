(() => {
'use strict';
const SUPABASE_URL='https://gpvwycmgcwhchjynkmyl.supabase.co';
const SUPABASE_KEY='sb_publishable_Wtbukr6npAi7XQb0tDiIlQ_m9GG9dFX';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storageKey:'dpc-admin-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('fr-FR').format(Number(v)||0)+' FCFA';
let profile=null, products=[], currentPage='overview', accessUserId=null, accessCheckPromise=null;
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
  if(error||!data||!['superadmin','admin','publisher'].includes(data.role)){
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
function showLogin(msg=''){ $('#adminView').classList.add('hidden');$('#loginView').classList.remove('hidden');$('#loginError').textContent=msg; }
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const b=$('#loginBtn');b.disabled=true;b.textContent='Connexion…';$('#loginError').textContent='';try{const {data,error}=await sb.auth.signInWithPassword({email:$('#email').value.trim(),password:$('#password').value});if(error)throw error;await checkAccess(data.session)}catch(err){const message=errorText(err);showLogin(message);console.error('DPC admin login/access check failed:',err)}finally{b.disabled=false;b.textContent='Se connecter'}});
$('#logoutBtn').addEventListener('click',async()=>{const {error}=await sb.auth.signOut({scope:'local'});if(error)toast(errorText(error));else{profile=null;showLogin();toast('Déconnexion effectuée.')}});
document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));
async function navigate(page){currentPage=page;document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));const root=$('#page');root.innerHTML='<div class="card spinner">Chargement…</div>';try{if(page==='overview')await overview(root);if(page==='products')await productsPage(root);if(page==='orders')await ordersPage(root);if(page==='manual-payments')await manualPaymentsPage(root);if(page==='customers')await customersPage(root);if(page==='activity')await activityPage(root);if(page==='promotions')await promotionsPage(root);if(page==='announcements')await announcementsPage(root);if(page==='advertisements')await advertisementsPage(root);if(page==='notifications')await notificationsPage(root)}catch(e){root.innerHTML='<div class="notice error">'+esc(errorText(e))+'</div>'}}
async function sendDpcPush(payload){
 const {data,error}=await sb.functions.invoke('dpc-send-push',{body:payload});
 if(error)throw error;if(data?.error)throw new Error(data.error);return data||{};
}

async function announcementsPage(root){
 if(!['superadmin','admin'].includes(profile?.role))throw new Error("Accès réservé aux administrateurs.");
 const {data,error}=await sb.from('dpc_announcements').select('id,title,body,target_url,created_at').order('created_at',{ascending:false}).limit(30);
 if(error)throw error;
 const rows=data||[];
 root.innerHTML='<div class="heading"><div><h1>Messages aux utilisateurs</h1><p class="muted">Publiez une information qui apparaîtra dans la cloche de notification de tous les comptes.</p></div><button class="btn" id="newAnnouncement">+ Nouveau message</button></div>'+
 '<div class="notice">Chaque publication crée une notification dans l’application et déclenche aussi une notification push si l’utilisateur a activé cette fonction.</div><div id="announcementFormSlot"></div>'+
 (rows.length?'<div class="tablewrap"><table><thead><tr><th>Message</th><th>Lien</th><th>Date</th></tr></thead><tbody>'+rows.map(x=>'<tr><td><strong>'+esc(x.title)+'</strong><br><span class="muted">'+esc(x.body)+'</span></td><td>'+esc(x.target_url)+'</td><td><small>'+new Date(x.created_at).toLocaleString('fr-FR')+'</small></td></tr>').join('')+'</tbody></table></div>':'<div class="card empty">Aucun message publié pour le moment.</div>');
 $('#newAnnouncement').onclick=()=>announcementForm($('#announcementFormSlot'),root);
}
function announcementForm(slot,root){
 slot.innerHTML='<div class="card section"><h2>Nouveau message</h2><form id="announcementForm"><div class="field"><label for="announcementTitle">Titre</label><input id="announcementTitle" maxlength="120" required placeholder="Information importante"></div><div class="field"><label for="announcementBody">Message</label><textarea id="announcementBody" maxlength="1000" required placeholder="Rédigez votre message pour les utilisateurs…"></textarea></div><div class="field"><label for="announcementUrl">Destination au clic</label><select id="announcementUrl"><option value="/#accueil">Accueil</option><option value="/#boutique">Boutique</option><option value="/#bibliotheque">Bibliothèque</option><option value="/#compte">Mon compte</option></select></div><div class="toolbar"><button class="btn" id="announcementSave" type="submit">Publier le message</button><button class="btn secondary" id="announcementCancel" type="button">Annuler</button></div><p id="announcementStatus" class="muted" role="status"></p></form></div>';
 const form=$('#announcementForm');
 $('#announcementCancel').onclick=()=>slot.innerHTML='';
 form.onsubmit=async e=>{
  e.preventDefault();const btn=$('#announcementSave'),status=$('#announcementStatus');if(btn.disabled)return;btn.disabled=true;status.textContent='Publication…';
  try{
   const title=form.elements.announcementTitle.value.trim(),body=form.elements.announcementBody.value.trim();
   if(title.length<2||body.length<2)throw new Error('Le titre et le message sont obligatoires.');
   const {error}=await sb.from('dpc_announcements').insert({title,body,target_url:form.elements.announcementUrl.value,created_by:profile.id});
   if(error)throw error;
   toast('Message publié et notifications envoyées.');await announcementsPage(root);
  }catch(err){status.textContent=errorText(err);btn.disabled=false;}
 };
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
 rows.map(x=>'<tr><td><img src="'+esc(publicUrl(x.image_path))+'" alt="" style="width:112px;height:48px;object-fit:cover;border-radius:7px"></td><td><strong>'+esc(x.title)+'</strong><br><span class="muted">'+esc(x.subtitle||'')+'</span></td><td>'+esc(x.sort_order)+'</td><td><small>'+ (x.starts_at?new Date(x.starts_at).toLocaleString('fr-FR'):'Dès activation')+'<br>'+ (x.ends_at?new Date(x.ends_at).toLocaleString('fr-FR'):'Sans fin')+'</small></td><td><span class="pill '+(x.is_active?'good':'warn')+'">'+(x.is_active?'Activée':'Désactivée')+'</span></td><td><div class="toolbar"><button class="btn secondary" data-ad-edit="'+x.id+'">Modifier</button><button class="btn secondary" data-ad-toggle="'+x.id+'" data-active="'+x.is_active+'">'+(x.is_active?'Désactiver':'Activer')+'</button></div></td></tr>').join('')+
 '</tbody></table></div>':'<div class="card empty">Aucune publicité enregistrée. Ajoutez votre première bannière.</div>');
 $('#newAd').onclick=()=>advertisementForm($('#adFormSlot'));
 root.querySelectorAll('[data-ad-edit]').forEach(b=>b.onclick=()=>advertisementForm($('#adFormSlot'),rows.find(x=>x.id===b.dataset.adEdit)));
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
async function overview(root){const activeSince=new Date(Date.now()-30*24*60*60*1000).toISOString();const [p,o,u,b,active]=await Promise.all([count('products'),count('orders'),count('profiles'),count('purchases'),sb.from('profiles').select('id',{count:'exact',head:true}).gte('last_seen_at',activeSince)]);if(active.error)throw active.error;const activeUsers=Number(active.count)||0;const {data:recent,error}=await sb.from('orders').select('id,total_xof,status,created_at').order('created_at',{ascending:false}).limit(6);if(error)throw error;root.innerHTML='<div class="heading"><h1>Vue générale</h1><span class="muted">Bienvenue, '+esc(profile.full_name||'administrateur')+'</span></div><div class="stats">'+[['Publications',p],['Commandes',o],['Comptes',u],['Achats confirmés',b],['Utilisateurs actifs',activeUsers]].map(x=>'<div class="stat"><strong>'+x[1]+'</strong><span>'+x[0]+'</span></div>').join('')+'</div><section class="section"><h2>Commandes récentes</h2>'+ordersTable(recent||[])+'</section><div class="notice">Les données et les actions sont protégées par les règles d’accès Supabase. Ne partagez jamais votre mot de passe ni une clé secrète.</div>'}
function ordersTable(rows){if(!rows.length)return '<div class="card empty">Aucune commande enregistrée.</div>';return '<div class="tablewrap"><table><thead><tr><th>Référence</th><th>Montant</th><th>État</th><th>Date</th></tr></thead><tbody>'+rows.map(o=>'<tr><td>'+esc(o.id.slice(0,8).toUpperCase())+'</td><td>'+money(o.total_xof)+'</td><td><span class="pill '+(o.status==='paid'?'good':'warn')+'">'+esc(o.status)+'</span></td><td>'+new Date(o.created_at).toLocaleString('fr-FR')+'</td></tr>').join('')+'</tbody></table></div>'}

async function manualPaymentsPage(root){
 if(!['superadmin','admin'].includes(profile?.role))throw new Error("Accès réservé aux administrateurs.");
 const {data,error}=await sb.functions.invoke('dpc-manual-payment',{body:{action:'admin-list'}});
 if(error||data?.error)throw new Error(data?.error||errorText(error));
 const orders=data?.orders||[],settings=data?.settings||[];
 const labels={orange_money:'Orange Money',moov_money:'Moov Money',wave:'Wave'};
 const pending=orders.filter(o=>o.status==='pending').length;
 root.innerHTML='<div class="heading"><div><h1>Paiements Mobile Money</h1><p class="muted">'+pending+' paiement(s) en attente de vérification. Un paiement approuvé débloque automatiquement les titres et génère la facture.</p></div><button class="btn secondary" id="refreshManualPayments">Actualiser</button></div>'+
 '<div class="card"><h2>Coordonnées de réception</h2><div class="tablewrap"><table><thead><tr><th>Moyen</th><th>Numéro</th><th>Titulaire</th><th>État</th></tr></thead><tbody>'+settings.map(s=>'<tr><td>'+esc(s.display_name||labels[s.provider]||s.provider)+'</td><td>'+esc(s.account_number)+'</td><td>'+esc(s.holder_name)+'</td><td><span class="pill '+(s.enabled?'good':'warn')+'">'+(s.enabled?'Activé':'Désactivé')+'</span></td></tr>').join('')+'</tbody></table></div></div>'+
 (orders.length?'<div class="tablewrap"><table><thead><tr><th>Client / commande</th><th>Moyen / référence</th><th>Montant</th><th>Preuve</th><th>Décision</th></tr></thead><tbody>'+orders.map(o=>{
  const buyer=o.buyer||{},items=(o.items||[]).map(i=>i.products?.title||i.products?.artist_name||'Contenu musical').join(', ');
  const status=o.status==='pending'?'En attente':o.status==='paid'?'Payé':o.status==='cancelled'?'Refusé':o.status;
  const date=new Date(o.created_at).toLocaleString('fr-FR');
  const vip=o.purchase_type==='vip'?' · VIP':'';
  return '<tr><td><strong>'+esc(buyer.full_name||'Client')+'</strong><br><span class="muted">'+esc(buyer.phone||'')+'</span><br><small>'+esc(items||'Contenu musical')+esc(vip)+'</small><br><small class="muted">'+esc(date)+'</small><br><small class="muted">#'+esc(o.id.slice(0,8).toUpperCase())+'</small></td><td>'+esc(labels[o.manual_payment_method]||o.manual_payment_method||'Mobile Money')+'<br><small class="muted">'+esc(o.manual_payment_reference||'Sans référence')+'</small></td><td><strong>'+money(o.total_xof)+'</strong><br><span class="pill '+(o.status==='paid'?'good':o.status==='pending'?'warn':'')+'">'+esc(status)+'</span></td><td>'+(o.proof_url?'<a class="btn secondary" href="'+esc(o.proof_url)+'" target="_blank" rel="noopener">Voir la preuve</a>':'<span class="muted">Aucune preuve</span>')+'</td><td>'+(o.status==='pending'?'<textarea data-manual-note="'+esc(o.id)+'" rows="2" maxlength="500" placeholder="Note facultative"></textarea><div class="toolbar"><button class="btn" data-manual-review="'+esc(o.id)+'" data-decision="approve">Approuver</button><button class="btn secondary" data-manual-review="'+esc(o.id)+'" data-decision="reject">Refuser</button></div>':'<span class="muted">'+esc(o.manual_payment_review_note||'Traité')+'</span>')+'</td></tr>';
 }).join('')+'</tbody></table></div>':'<div class="card empty">Aucun paiement Mobile Money enregistré.</div>');
 $('#refreshManualPayments').onclick=()=>manualPaymentsPage(root);
 root.querySelectorAll('[data-manual-review]').forEach(button=>button.addEventListener('click',async()=>{
  const orderId=button.dataset.manualReview,decision=button.dataset.decision;
  if(decision==='reject'&&!window.confirm('Confirmer le refus de ce paiement ?'))return;
  const note=root.querySelector('[data-manual-note="'+orderId+'"]')?.value||'';
  button.disabled=true;
  try{
   const {data:result,error:reviewError}=await sb.functions.invoke('dpc-manual-payment',{body:{action:'admin-review',order_id:orderId,decision,note}});
   if(reviewError||result?.error||!result?.ok)throw new Error(result?.error||errorText(reviewError));
   toast(decision==='approve'?'Paiement validé. Les achats et la facture sont activés.':'Paiement refusé.');
   await manualPaymentsPage(root);
  }catch(e){toast(errorText(e));button.disabled=false}
 }));
}
async function loadProducts(){const {data,error}=await sb.from('products').select('*').order('created_at',{ascending:false});if(error)throw error;products=data||[];return products}
async function productsPage(root){
 await loadProducts();
 root.innerHTML='<div class="heading"><h1>Musique & publications</h1><button id="newProduct" class="btn">+ Ajouter une publication</button></div><div id="productFormSlot"></div><div class="tablewrap"><table><thead><tr><th>Titre</th><th>Artiste</th><th>Type</th><th>Tarif</th><th>Visibilité</th><th>Actions</th></tr></thead><tbody>'+products.map(p=>'<tr><td>'+esc(p.title)+'</td><td>'+esc(p.artist_name)+'</td><td>'+esc(p.product_type)+'</td><td>'+(p.is_free?'<span class="pill good">Gratuit</span>':money(p.price_xof))+'</td><td><span class="pill '+(p.is_published?'good':'warn')+'">'+(p.is_published?'Publié':'Brouillon')+'</span></td><td><div class="toolbar"><button class="btn secondary" data-edit="'+p.id+'">Modifier</button><button class="btn secondary" data-free="'+p.id+'" data-isfree="'+!!p.is_free+'">'+(p.is_free?'Rendre payant':'Rendre gratuit')+'</button><button class="btn secondary" data-toggle="'+p.id+'" data-state="'+p.is_published+'">'+(p.is_published?'Dépublier':'Publier')+'</button></div></td></tr>').join('')+'</tbody></table></div>';
 $('#newProduct').onclick=()=>productForm($('#productFormSlot'));
 root.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editProductForm($('#productFormSlot'),products.find(p=>p.id===b.dataset.edit)));
 root.querySelectorAll('[data-free]').forEach(b=>b.onclick=async()=>{
  const p=products.find(x=>x.id===b.dataset.free);if(!p)return;
  let nextPrice=0;
  if(p.is_free){const raw=prompt('Nouveau prix de vente en FCFA :',String(p.price_xof>0?p.price_xof:1000));if(raw===null)return;nextPrice=Math.floor(Number(raw));if(!Number.isSafeInteger(nextPrice)||nextPrice<1){toast('Indiquez un prix valide supérieur à zéro.');return}}
  if(!confirm(p.is_free?'Confirmer le retour en mode payant ?':'Confirmer le passage en gratuit ? Les achats existants seront conservés.'))return;
  b.disabled=true;
  try{const {data,error}=await sb.from('products').update({is_free:!p.is_free,price_xof:nextPrice}).eq('id',p.id).select('id,is_free,price_xof').maybeSingle();if(error)throw error;if(!data||data.is_free===p.is_free||Number(data.price_xof)!==nextPrice)throw new Error('La modification n’a pas été confirmée par la base de données. Vérifiez les droits Supabase.');toast(p.is_free?'Publication redevenue payante.':'Publication maintenant gratuite.');await productsPage(root)}
  catch(e){toast(errorText(e));b.disabled=false}
 });
 root.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const publish=b.dataset.state!=='true';const {error}=await sb.from('products').update({is_published:publish}).eq('id',b.dataset.toggle);if(error)throw error;toast(publish?'Publication en ligne. La notification automatique est déclenchée.':'Publication mise à jour.');await productsPage(root)}catch(e){toast(errorText(e));b.disabled=false}});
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
 slot.innerHTML=`<div class="publish-page">
<style>
#productFormSlot .publish-page{max-width:980px;margin:0 auto;padding:clamp(12px,3vw,28px);background:linear-gradient(145deg,#101b2a,#0b1220);border:1px solid #26384e;border-radius:20px;color:#edf4ff}
#productFormSlot .publish-top{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:22px}
#productFormSlot .publish-kicker{font-size:11px;text-transform:uppercase;letter-spacing:1.6px;color:#70d6bd;font-weight:800}
#productFormSlot .publish-title{font-size:clamp(22px,4vw,30px);margin:6px 0;font-weight:800}
#productFormSlot .publish-subtitle{color:#9fb0c5;font-size:13px;line-height:1.55;margin:0;max-width:580px}
#productFormSlot .publish-close{border:1px solid #34465d;background:#172538;color:#dce8f7;border-radius:10px;padding:9px 13px;font-weight:700}
#productFormSlot .publish-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
#productFormSlot .publish-card{background:#111d2c;border:1px solid #283b51;border-radius:15px;padding:17px;min-width:0}
#productFormSlot .publish-card.full{grid-column:1/-1}
#productFormSlot .publish-card-head{display:flex;gap:11px;align-items:center;margin-bottom:15px}
#productFormSlot .publish-icon{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:#183b3b;color:#79e0c3;font-size:18px;font-weight:800}
#productFormSlot .publish-card-head h3{margin:0;font-size:14px;color:#f3f7fc}
#productFormSlot .publish-card-head p{margin:3px 0 0;font-size:11px;color:#91a4ba}
#productFormSlot .publish-page .field{display:flex;flex-direction:column;gap:7px;margin-bottom:13px}
#productFormSlot .publish-page .field:last-child{margin-bottom:0}
#productFormSlot .publish-page .field label{font-size:12px;color:#c6d5e6;font-weight:700}
#productFormSlot .publish-page input:not([type=checkbox]),#productFormSlot .publish-page select,#productFormSlot .publish-page textarea{width:100%;box-sizing:border-box;background:#0b1421;color:#f4f7fb;border:1px solid #31445c;border-radius:10px;padding:12px;font-size:14px;min-height:44px}
#productFormSlot .publish-page input[type=file]{font-size:12px!important;min-height:auto!important;padding:10px!important}
#productFormSlot .publish-page textarea{min-height:105px;resize:vertical}
#productFormSlot .publish-page .filehint{font-size:11px;color:#8fa3ba;line-height:1.45}
#productFormSlot .publish-page .price-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;align-items:end}
#productFormSlot .publish-page .free-option{display:flex;gap:9px;align-items:center;border:1px solid #31445c;background:#0b1421;padding:12px;border-radius:10px;min-height:20px}
#productFormSlot .publish-page .free-option label{font-size:12px!important;margin:0}
#productFormSlot .publish-page .publish-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:18px}
#productFormSlot .publish-page .publish-actions button{min-height:46px;padding:11px 18px;border-radius:11px;font-weight:800}
#productFormSlot .publish-page .publish-save{background:#19a982;color:white;border:0;flex:1}
#productFormSlot .publish-page .publish-cancel{background:#172538;color:#dce8f7;border:1px solid #34465d}
#productFormSlot .publish-page #productStatus{background:#0b1421;border-radius:10px;padding:10px;margin-top:12px;font-size:12px;line-height:1.5}
#productFormSlot .audio-track-inputs{display:grid;gap:9px}#productFormSlot .audio-track-row{display:grid;grid-template-columns:28px minmax(0,1fr) 34px;gap:8px;align-items:center;background:#0b1421;border:1px solid #31445c;border-radius:10px;padding:7px}#productFormSlot .audio-track-number{display:grid;place-items:center;width:26px;height:26px;border-radius:8px;background:#183b3b;color:#79e0c3;font-weight:800;font-size:12px}#productFormSlot .audio-track-row input[type=file]{min-width:0;width:100%;border:0;background:transparent;padding:6px!important}#productFormSlot .audio-track-remove{height:32px;border-radius:8px;border:1px solid #34465d;background:#172538;color:#fda4af;font-size:20px}#productFormSlot .audio-track-remove:disabled{opacity:.3}#productFormSlot .audio-track-add{margin-top:10px;width:100%;padding:11px;border:1px dashed #4b7188;border-radius:10px;background:#122a38;color:#8de5cd;font-weight:800}
@media(max-width:640px){#productFormSlot .publish-page{padding:12px;border-radius:14px}#productFormSlot .publish-top{margin-bottom:14px}#productFormSlot .publish-grid{grid-template-columns:minmax(0,1fr);gap:10px}#productFormSlot .publish-card.full{grid-column:auto}#productFormSlot .publish-card{padding:13px}#productFormSlot .publish-page .price-row{grid-template-columns:minmax(0,1fr)}#productFormSlot .publish-page .publish-actions{display:grid;grid-template-columns:minmax(0,1fr)}#productFormSlot .publish-page .publish-save{order:-1}}
</style>
<div class="publish-top"><div><div class="publish-kicker">Espace administration · Contenu</div><h2 class="publish-title">Créer une publication</h2><p class="publish-subtitle">Ajoutez votre musique en quelques étapes. Renseignez les informations, choisissez la pochette et sélectionnez les fichiers audio.</p></div><button class="publish-close" type="button" id="cancelProduct">✕ Fermer</button></div>
<form id="productForm">
<div class="publish-grid">
<section class="publish-card"><div class="publish-card-head"><div class="publish-icon">♫</div><div><h3>Type de publication</h3><p>Single, album ou instrumental</p></div></div><div class="field"><label>Format musical</label><select name="product_type"><option value="single">Single — un titre</option><option value="album">Album / EP — plusieurs titres</option><option value="instrumental">Instrumental</option></select></div><div class="field"><label>Titre de la publication</label><input name="title" placeholder="Ex. : N'teri" required maxlength="180"></div><div class="field"><label>Artiste / Producteur</label><input name="artist_name" placeholder="Nom de l'artiste ou du producteur" required maxlength="160"></div></section>
<section class="publish-card"><div class="publish-card-head"><div class="publish-icon">₣</div><div><h3>Tarification</h3><p>Définissez le prix pour les acheteurs</p></div></div><div class="price-row"><div class="field"><label>Prix de vente (FCFA)</label><input name="price_xof" type="number" min="1" step="1" placeholder="Ex. : 1000" required></div><div class="field"><label>Mode de publication</label><div class="free-option"><input name="is_free" type="checkbox" style="width:auto"><label>Contenu gratuit</label></div></div></div><p class="filehint">En gratuit, le prix sera automatiquement fixé à 0 FCFA.</p></section>
<section class="publish-card full"><div class="publish-card-head"><div class="publish-icon">✎</div><div><h3>Description</h3><p>Présentez la sortie musicale aux utilisateurs</p></div></div><div class="field"><label>Description (facultatif)</label><textarea name="description" placeholder="Quelques mots sur le single, l'album, l'artiste ou le projet…"></textarea></div></section>
<section class="publish-card"><div class="publish-card-head"><div class="publish-icon">▧</div><div><h3>Pochette musicale</h3><p>Image qui accompagnera la publication</p></div></div><div class="field"><label>Image de couverture · JPG, PNG ou WebP</label><input name="cover" type="file" accept="image/jpeg,image/png,image/webp" required><span class="filehint">Format conseillé : carré. Taille maximale : 10 Mo.</span></div></section>
<section class="publish-card"><div class="publish-card-head"><div class="publish-icon">♫</div><div><h3>Fichiers audio</h3><p>Ajoutez le ou les morceaux</p></div></div><div class="field"><label>Morceaux audio</label><div id="audioTrackInputs" class="audio-track-inputs"><div class="audio-track-row"><span class="audio-track-number">1</span><input name="audio" type="file" accept="audio/*" required aria-label="Fichier audio du morceau 1"><button type="button" class="audio-track-remove" disabled aria-label="Retirer le morceau 1">×</button></div></div><button type="button" id="addAudioTrack" class="audio-track-add">＋ Ajouter un morceau</button><span class="filehint">Single : ajoutez une piste. Album ou EP : ajoutez chaque morceau séparément. Cette méthode fonctionne même si le sélecteur de votre téléphone ne permet de choisir qu’un fichier à la fois. Le transfert peut reprendre sans renvoyer les fichiers déjà envoyés.</span></div></section>
</div>
<div class="publish-actions"><button class="publish-save" type="submit">Enregistrer comme brouillon →</button><button class="publish-cancel" type="button" id="cancelProductBottom">Annuler</button></div><p id="productStatus" class="muted" role="status"></p>
</form></div>`;

 const closeProduct=()=>{try{localStorage.removeItem('dpc_product_draft_v3');sessionStorage.removeItem(ATTEMPT_KEY)}catch(_){}slot.innerHTML='';};\n $('#cancelProduct').onclick=closeProduct;$('#cancelProductBottom').onclick=closeProduct;
 // Les références au formulaire sont initialisées AVANT toute sauvegarde/restauration.
 const form=$('#productForm');
 const status=$('#productStatus');
 const trackInputs=$('#audioTrackInputs');
 const addTrackButton=$('#addAudioTrack');
 const refreshTrackRows=()=>{const rows=[...trackInputs.querySelectorAll('.audio-track-row')];rows.forEach((row,i)=>{row.querySelector('.audio-track-number').textContent=String(i+1);const input=row.querySelector('input[type=file]');input.setAttribute('aria-label','Fichier audio du morceau '+(i+1));input.required=i===0;const remove=row.querySelector('.audio-track-remove');remove.disabled=rows.length===1;remove.setAttribute('aria-label','Retirer le morceau '+(i+1));});};
 const addTrackInput=()=>{const row=document.createElement('div');row.className='audio-track-row';row.innerHTML='<span class="audio-track-number"></span><input name="audio" type="file" accept="audio/*"><button type="button" class="audio-track-remove" aria-label="Retirer ce morceau">×</button>';row.querySelector('.audio-track-remove').onclick=()=>{row.remove();refreshTrackRows();saveDraft();};trackInputs.appendChild(row);refreshTrackRows();};
 addTrackButton.onclick=addTrackInput;
 trackInputs.querySelector('.audio-track-remove').onclick=()=>{if(trackInputs.querySelectorAll('.audio-track-row').length>1){trackInputs.querySelector('.audio-track-row').remove();refreshTrackRows();}};
 refreshTrackRows();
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
  const fd=new FormData(form),cover=fd.get('cover'),audio=[...fd.getAll('audio')].filter(f=>f&&f.size),isFree=form.elements.is_free.checked,price=isFree?0:Math.floor(Number(fd.get('price_xof')));
  if(!isFree&&(!Number.isSafeInteger(price)||price<1)){status.textContent='Le prix doit être supérieur à zéro.';return}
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
    const {error:insertTrackError}=await sb.from('tracks').insert({product_id:attempt.id,title:file.name.replace(/\.[^.]+$/,''),track_number:trackNumber,audio_path:path});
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
async function ordersPage(root){const {data,error}=await sb.from('orders').select('*').order('created_at',{ascending:false}).limit(200);if(error)throw error;root.innerHTML='<div class="heading"><h1>Commandes & paiements</h1><span class="muted">200 dernières commandes maximum</span></div>'+ordersTable(data||[])}
async function customersPage(root){const {data,error}=await sb.from('profiles').select('id,full_name,phone,role,created_at').order('created_at',{ascending:false}).limit(300);if(error)throw error;root.innerHTML='<div class="heading"><h1>Utilisateurs</h1><span class="muted">'+data.length+' comptes affichés</span></div><div class="tablewrap"><table><thead><tr><th>Nom</th><th>Téléphone</th><th>Rôle</th><th>Inscription</th></tr></thead><tbody>'+data.map(u=>'<tr><td>'+esc(u.full_name)+'</td><td>'+esc(u.phone)+'</td><td><span class="pill">'+esc(u.role)+'</span></td><td>'+new Date(u.created_at).toLocaleDateString('fr-FR')+'</td></tr>').join('')+'</tbody></table></div>'}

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
 const {data,error}=await sb.from('promotions').select('*').order('created_at',{ascending:false});if(error)throw error;
 root.innerHTML='<div class="heading"><h1>Promotions</h1></div><div class="card"><p class="muted">Activez une promotion pour la rendre visible. Une notification est envoyée lorsqu’elle est activée et que sa période a commencé.</p>'+
 (data.length?'<div class="tablewrap"><table><thead><tr><th>Offre</th><th>Produit</th><th>Début</th><th>Fin</th><th>État</th><th>Action</th></tr></thead><tbody>'+data.map(x=>'<tr><td>'+esc(x.title)+'</td><td>'+esc(x.product_id.slice(0,8))+'</td><td>'+new Date(x.starts_at).toLocaleDateString('fr-FR')+'</td><td>'+new Date(x.ends_at).toLocaleDateString('fr-FR')+'</td><td><span class="pill '+(x.is_active?'good':'warn')+'">'+(x.is_active?'Active':'Inactive')+'</span></td><td><button class="btn secondary" data-promo-toggle="'+x.id+'" data-active="'+x.is_active+'">'+(x.is_active?'Désactiver':'Activer')+'</button></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">Aucune promotion enregistrée.</div>')+'</div>';
 root.querySelectorAll('[data-promo-toggle]').forEach(b=>b.onclick=async()=>{
  b.disabled=true;const next=b.dataset.active!=='true';
  try{
   const {error}=await sb.from('promotions').update({is_active:next}).eq('id',b.dataset.promoToggle);if(error)throw error;
   toast(next?'Promotion activée. La notification automatique est déclenchée si la période est en cours.':'Promotion désactivée.');
   await promotionsPage(root);
  }catch(e){toast(errorText(e));b.disabled=false}
 });
}
sb.auth.onAuthStateChange((_event,session)=>{if(session){/* Eviter les requêtes Supabase dans le callback auth pour ne pas bloquer le verrou GoTrue. */window.setTimeout(()=>checkAccess(session).catch(err=>{console.error('DPC admin auth-state access check failed:',err);showLogin('Connexion établie, mais le portail n’a pas pu charger les droits : '+errorText(err))}),0)}else if(profile){profile=null;accessUserId=null;showLogin()}});
sb.auth.getSession().then(({data})=>checkAccess(data.session));
})();