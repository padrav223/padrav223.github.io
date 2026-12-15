(() => {
'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('fr-FR').format(Number(n)||0)+' FCFA';
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),2800)};
async function dpcNormalizeImage(file,width,height,quality=.88){
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
 try{
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)throw new Error('Traitement image indisponible.');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  const scale=Math.max(width/bitmap.width,height/bitmap.height),sw=width/scale,sh=height/scale,sx=(bitmap.width-sw)/2,sy=(bitmap.height-sh)/2;
  ctx.drawImage(bitmap,sx,sy,sw,sh,0,0,width,height);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Conversion image impossible.')),'image/webp',quality));
  const ext=blob.type==='image/webp'?'webp':'png';
  return new File([blob],(file.name||'image').replace(/\.[^.]+$/,'')+'.'+ext,{type:blob.type,lastModified:Date.now()});
 }finally{bitmap.close?.();}
}
async function dpcAdminObjectExists(bucket,path){
 const parts=path.split('/'),name=parts.pop(),folder=parts.join('/');
 const {data,error}=await app.storage.from(bucket).list(folder,{search:name,limit:100});
 if(error)throw error;
 return (data||[]).some(x=>x.name===name);
}
async function dpcAdminUploadResumable(bucket,path,file,label,status){
 if(await dpcAdminObjectExists(bucket,path))return;
 if(!window.tus?.Upload)throw new Error('Le transfert reprenable ne s’est pas chargé. Vérifiez la connexion puis réessayez.');
 const {data:{session},error}=await app.auth.getSession();
 if(error||!session?.access_token)throw new Error('Session expirée. Reconnectez-vous avant de reprendre le transfert.');
 await new Promise((resolve,reject)=>{
  const upload=new window.tus.Upload(file,{
   endpoint:'https://gpvwycmgcwhchjynkmyl.storage.supabase.co/storage/v1/upload/resumable',
   retryDelays:[0,3000,5000,10000,20000],
   headers:{authorization:'Bearer '+session.access_token,apikey:window.DPC_SUPABASE_KEY,'x-upsert':'false'},
   uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
   metadata:{bucketName:bucket,objectName:path,contentType:file.type||'application/octet-stream',cacheControl:'31536000'},
   onError:reject,
   onProgress:(sent,total)=>{status.textContent=label+' — '+Math.floor(sent/total*100)+' % transféré. Vous pouvez reprendre en cas de coupure.';},
   onSuccess:resolve
  });
  upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]);upload.start();}).catch(reject);
 });
}
const app=window.supabase?.createClient(window.DPC_SUPABASE_URL,window.DPC_SUPABASE_KEY);
let user=null, products=[], reviews=[], promotions=[], orders=[], ads=[], notifications=[], buyerProfiles={}, notificationChannel=null, notificationTimer=null, activeTab='overview', pushStats={unique_push_accounts:0,push_endpoints:0,total_accounts:0}, isSuperadmin=false, userDirectory=[];
const main=$('#adminApp');
function loginView(message=''){main.innerHTML='<section class="login-card"><span class="eyebrow">ESPACE SÉCURISÉ</span><h1>Administration</h1><p>Connectez-vous avec votre compte DELIVREPARCHRIST autorisé.</p><form id="loginForm"><label>Adresse e-mail<input name="email" type="email" autocomplete="username" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button class="btn btn-primary" type="submit">Se connecter</button></form><p class="message" role="status">'+esc(message)+'</p><a class="back-link" href="../">← Retour à la boutique</a></section>';$('#loginForm').addEventListener('submit',login);}
async function login(e){e.preventDefault();const f=new FormData(e.currentTarget),b=e.currentTarget.querySelector('button');b.disabled=true;b.textContent='Connexion…';const {data,error}=await app.auth.signInWithPassword({email:String(f.get('email')).trim(),password:String(f.get('password'))});b.disabled=false;b.textContent='Se connecter';if(error)return loginView(error.message);user=data.user;await guard();}
async function guard(){if(!user){loginView();return;}const access=await app.rpc('dpc_portal_access');if(access.error){loginView('Vérification des droits impossible : '+access.error.message);return;}const {data,error}=await app.from('profiles').select('role,full_name').eq('id',user.id).maybeSingle();if(error){loginView('Profil inaccessible : '+error.message);return;}isSuperadmin=data?.role==='superadmin';if(access.data!==true){main.innerHTML='<section class="denied"><span class="eyebrow">ACCÈS RESTREINT</span><h1>Compte non autorisé</h1><p>Ce compte est connecté, mais son rôle ne permet pas d’ouvrir le portail administration.</p><button id="deniedLogout" class="btn btn-quiet">Se déconnecter</button><p class="message">Aucun droit administrateur n’a été accordé automatiquement.</p></section>';$('#deniedLogout').onclick=signOut;return;}$('#topUser').hidden=false;$('#userEmail').textContent=user.email||data.full_name||'Administrateur';await loadDashboard();}
async function signOut(){await app.auth.signOut({scope:'local'});user=null;$('#topUser').hidden=true;loginView();}
function shell(){main.innerHTML='<div class="admin-layout"><aside class="admin-sidebar"><div class="sidebar-label">ESPACE DE GESTION</div><nav class="tabs" aria-label="Navigation administration"><button class="tab active" data-tab="overview"><span>▦</span>Vue d’ensemble</button><button class="tab" data-tab="notifications"><span>♢</span>Notifications <span id="notificationBadge" class="notification-badge" hidden>0</span></button><button class="tab" data-tab="publish"><span>＋</span>Publier un contenu</button><button class="tab" data-tab="catalog"><span>♫</span>Catalogue</button><div class="sidebar-label sidebar-spaced">COMMUNICATION</div><button class="tab" data-tab="promotions"><span>％</span>Promotions</button><button class="tab" data-tab="ads"><span>▧</span>Publicités partenaires</button><button class="tab" data-tab="reviews"><span>☆</span>Avis des auditeurs</button>'+(isSuperadmin?'<div class="sidebar-label sidebar-spaced">ADMINISTRATION</div><button class="tab" data-tab="payments"><span>▣</span>Paiements Mali</button><button class="tab" data-tab="users"><span>♙</span>Utilisateurs</button>':'')+'</nav><div class="sidebar-foot"><span class="sidebar-live-dot"></span> Espace sécurisé</div></aside><section class="admin-workspace"><div class="dashboard-head"><div><span class="eyebrow">CENTRE DE PILOTAGE</span><h1 id="sectionTitle">Vue d’ensemble</h1><p id="sectionSubtitle">Les informations essentielles de votre plateforme, réunies au même endroit.</p></div><a class="btn btn-quiet" href="../">Voir la boutique ↗</a></div><div id="tabContent"></div></section></div>';document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));showTab(activeTab);}

async function loadDashboard(){shell();const [p,r,pr,ord,ad,ps,nt]=await Promise.all([app.from('products').select('id,title,artist_name,description,cover_path,product_type,price_xof,is_free,is_published,sales_count,created_at').order('created_at',{ascending:false}),app.from('product_reviews').select('id,product_id,rating,comment,created_at').order('created_at',{ascending:false}),app.from('promotions').select('id,product_id,title,discount_type,discount_value,starts_at,ends_at,is_active,created_at,popup_enabled,popup_message,popup_frequency').order('created_at',{ascending:false}),app.from('orders').select('id,total_xof,status,created_at,paid_at').eq('status','paid').order('paid_at',{ascending:false}),app.from('dpc_advertisements').select('*').order('sort_order',{ascending:true}).order('created_at',{ascending:false}),app.rpc('dpc_admin_push_stats'),app.from('dpc_notifications').select('id,user_id,order_id,notification_type,title,body,data,created_at,read_at').eq('user_id',user.id).eq('notification_type','admin_new_sale').order('created_at',{ascending:false}).limit(100)]);if(p.error){toast('Erreur catalogue : '+p.error.message);return;}products=p.data||[];reviews=r.data||[];promotions=pr.data||[];orders=ord.data||[];ads=ad.data||[];notifications=nt.error?[]:(nt.data||[]);await loadBuyerProfiles();updateNotificationBadge();if(nt.error)toast('Notifications indisponibles : '+nt.error.message);pushStats=ps.error?{unique_push_accounts:0,push_endpoints:0,total_accounts:0}:(ps.data||{unique_push_accounts:0,push_endpoints:0,total_accounts:0});if(ad.error)toast('Publicités : '+ad.error.message);if(ps.error)toast('Statistiques notifications indisponibles : '+ps.error.message);showTab(activeTab);startNotificationUpdates();}
function showTab(tab){activeTab=tab;document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));const titles={overview:['Vue d’ensemble','Les informations essentielles de votre plateforme, réunies au même endroit.'],publish:['Publier un contenu','Ajoutez un single ou un album à votre catalogue.'],catalog:['Catalogue musical','Retrouvez et gérez toutes vos publications.'],promotions:['Promotions','Créez et suivez vos campagnes commerciales.'],ads:['Publicités partenaires','Gérez les espaces et campagnes partenaires.'],reviews:['Avis des auditeurs','Consultez les retours de votre communauté.'],users:['Comptes utilisateurs','Comptes réellement inscrits, activité récente et contrôle des accès.'],notifications:['Notifications','Suivez les achats confirmés et les événements importants de la plateforme.'],payments:['Paiements Mobile Money · Mali','Configurez les bénéficiaires et vérifiez les preuves avant de débloquer les achats.']};const heading=titles[tab]||titles.overview;$('#sectionTitle').textContent=heading[0];$('#sectionSubtitle').textContent=heading[1];const c=$('#tabContent');if(!c)return;if(tab==='overview')c.innerHTML=overviewMarkup();if(tab==='notifications'){c.innerHTML=notificationsMarkup();bindNotifications();}if(tab==='publish')c.innerHTML=publishMarkup();if(tab==='catalog')c.innerHTML=catalogMarkup();if(tab==='promotions')c.innerHTML=promotionsMarkup();if(tab==='ads')c.innerHTML=adsMarkup();if(tab==='reviews')c.innerHTML=reviewsMarkup();if(tab==='users'){c.innerHTML=usersMarkup();loadUsers();}if(tab==='payments'){manualPaymentsPage(c);}if(tab==='publish'){$('#publishForm').addEventListener('submit',publishContent);$('#productType').addEventListener('change',toggleTrackInputs);$('#addTrack').onclick=addTrackRow;toggleTrackInputs();}if(tab==='catalog')c.querySelectorAll('[data-toggle-publish]').forEach(b=>b.onclick=()=>togglePublish(b.dataset.togglePublish));if(tab==='catalog')c.querySelectorAll('[data-edit-product]').forEach(b=>b.onclick=()=>editProduct(b.dataset.editProduct));if(tab==='promotions'){$('#promotionForm').addEventListener('submit',savePromotion);c.querySelectorAll('[data-promo-toggle]').forEach(b=>b.onclick=()=>togglePromotion(b.dataset.promoToggle));}if(tab==='ads'){$('#adForm').addEventListener('submit',saveAd);c.querySelectorAll('[data-ad-toggle]').forEach(b=>b.onclick=()=>toggleAd(b.dataset.adToggle));c.querySelectorAll('[data-ad-delete]').forEach(b=>b.onclick=()=>deleteAd(b.dataset.adDelete));c.querySelectorAll('[data-ad-edit]').forEach(b=>b.onclick=()=>editAd(b.dataset.adEdit));}if(tab==='reviews')c.querySelectorAll('[data-delete-review]').forEach(b=>b.onclick=()=>deleteReview(b.dataset.deleteReview));c.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));}

async function loadBuyerProfiles(){
 const ids=[...new Set(notifications.map(n=>n.data?.buyer_id).filter(Boolean))];
 buyerProfiles={};if(!ids.length)return;
 const {data,error}=await app.from('profiles').select('id,full_name,phone').in('id',ids);
 if(!error)(data||[]).forEach(p=>buyerProfiles[p.id]=p);if(isSuperadmin){const result=await app.functions.invoke('dpc-admin-users',{body:{action:'list'}});if(!result.error&&!result.data?.error)(result.data?.users||[]).forEach(u=>{buyerProfiles[u.id]={...(buyerProfiles[u.id]||{}),email:u.email,full_name:buyerProfiles[u.id]?.full_name||u.full_name,phone:buyerProfiles[u.id]?.phone||u.phone};});}
}
function updateNotificationBadge(){
 const count=notifications.filter(n=>!n.read_at).length,badge=$('#notificationBadge');
 if(badge){badge.textContent=count>99?'99+':String(count);badge.hidden=!count;}
}
function notificationsMarkup(){
 const unread=notifications.filter(n=>!n.read_at).length;
 return '<section class="panel"><div class="panel-head"><div><h2>Achats et ventes</h2><p class="sub">'+notifications.length+' notification(s) · '+unread+' non lue(s). Actualisation automatique.</p></div><button class="action-btn" id="refreshNotifications">Actualiser</button></div>'+
 (notifications.length?'<div class="notification-list">'+notifications.map(n=>{
 const buyer=buyerProfiles[n.data?.buyer_id],name=buyer?.full_name||'Acheteur DPC',email=buyer?.email||'',phone=buyer?.phone||'',stamp=new Date(n.created_at).toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'});
 return '<article class="notification-item '+(!n.read_at?'unread':'')+'"><span class="notification-icon">♫</span><div class="notification-copy"><div class="notification-title"><strong>'+esc(n.title||'Nouvelle vente')+'</strong><span class="notification-state">'+(!n.read_at?'Non lue':'Lue')+'</span></div><p>'+esc(n.body||'Achat confirmé')+'</p><small>Acheteur : '+esc(name)+(phone?' · '+esc(phone):'')+'</small><small>'+stamp+' · Réf. '+esc(String(n.order_id||'').slice(0,8).toUpperCase())+'</small></div><div class="notification-actions">'+(!n.read_at?'<button class="action-btn" data-notification-read="'+n.id+'">Marquer comme lue</button>':'')+'</div></article>';
 }).join('')+'</div>':'<div class="empty">Aucune vente à afficher pour le moment.</div>')+'</section>';
}
function bindNotifications(){
 $('#refreshNotifications')?.addEventListener('click',refreshNotifications);
 document.querySelectorAll('[data-notification-read]').forEach(b=>b.onclick=()=>markNotificationRead(b.dataset.notificationRead));
}
async function refreshNotifications(){
 const {data,error}=await app.from('dpc_notifications').select('id,user_id,order_id,notification_type,title,body,data,created_at,read_at').eq('user_id',user.id).eq('notification_type','admin_new_sale').order('created_at',{ascending:false}).limit(100);
 if(error){toast('Actualisation impossible : '+error.message);return;}
 const known=new Set(notifications.map(n=>n.id));notifications=data||[];await loadBuyerProfiles();updateNotificationBadge();
 const fresh=notifications.filter(n=>!known.has(n.id));
 if(fresh.length)toast(fresh.length+' nouvelle(s) vente(s) confirmée(s).');
 if(activeTab==='notifications'){const c=$('#tabContent');if(c){c.innerHTML=notificationsMarkup();bindNotifications();}}
}
async function markNotificationRead(id){
 const {error}=await app.from('dpc_notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('user_id',user.id);
 if(error){toast('Impossible de marquer comme lue : '+error.message);return;}
 notifications=notifications.map(n=>n.id===id?{...n,read_at:new Date().toISOString()}:n);updateNotificationBadge();
 if(activeTab==='notifications'){const c=$('#tabContent');if(c){c.innerHTML=notificationsMarkup();bindNotifications();}}
}
function startNotificationUpdates(){
 if(notificationTimer)clearInterval(notificationTimer);
 if(notificationChannel){app.removeChannel(notificationChannel);notificationChannel=null;}
 refreshNotifications();
 notificationChannel=app.channel('dpc-admin-sales-'+user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'dpc_notifications',filter:'user_id=eq.'+user.id},payload=>{
  if(payload.new?.notification_type==='admin_new_sale')refreshNotifications();
 }).subscribe();
 notificationTimer=setInterval(()=>{if(document.visibilityState==='visible')refreshNotifications();},20000);
}

function overviewMarkup(){const recentOrders=orders.slice(0,6),recentProducts=products.slice(0,6),paidRevenue=orders.reduce((s,o)=>s+(Number(o.total_xof)||0),0),now=Date.now(),activePromos=promotions.filter(x=>x.is_active&&new Date(x.starts_at).getTime()<=now&&new Date(x.ends_at).getTime()>now);return '<section class="stats"><article class="stat"><small>Chiffre d’affaires encaissé</small><strong>'+money(paidRevenue)+'</strong><span class="stat-note">Commandes payées</span></article><article class="stat"><small>Ventes confirmées</small><strong>'+products.reduce((s,x)=>s+(Number(x.sales_count)||0),0)+'</strong><span class="stat-note">Achats comptabilisés</span></article><article class="stat"><small>Publications en ligne</small><strong>'+products.filter(x=>x.is_published).length+'</strong><span class="stat-note">'+products.length+' contenus au total</span></article><article class="stat"><small>Albums</small><strong>'+products.filter(x=>x.product_type==='album').length+'</strong></article><article class="stat"><small>Singles</small><strong>'+products.filter(x=>x.product_type==='single').length+'</strong></article><article class="stat"><small>Instrumentales</small><strong>'+products.filter(x=>x.product_type==='instrumental').length+'</strong></article><article class="stat"><small>Promotions actives</small><strong>'+activePromos.length+'</strong></article><article class="stat"><small>Comptes uniques avec notifications</small><strong>'+Number(pushStats.unique_push_accounts||0)+'</strong><span class="stat-note">Un compte compte une seule fois, même sur plusieurs téléphones</span></article><article class="stat"><small>Abonnements push enregistrés</small><strong>'+Number(pushStats.push_endpoints||0)+'</strong><span class="stat-note">Plusieurs navigateurs peuvent appartenir au même compte</span></article><article class="stat"><small>Comptes inscrits</small><strong>'+Number(pushStats.total_accounts||0)+'</strong></article></section><section class="quick-actions"><button class="quick-action" data-tab="publish"><span>＋</span><b>Nouvelle publication</b><small>Ajouter un album, un single ou un beat</small></button><button class="quick-action" data-tab="catalog"><span>♫</span><b>Gérer le catalogue</b><small>Publier ou retirer un contenu</small></button><button class="quick-action" data-tab="promotions"><span>％</span><b>Créer une promotion</b><small>Mettre une offre en avant</small></button></section><div class="overview-grid"><section class="panel"><div class="panel-head"><div><h2>Publications récentes</h2><p class="sub">Les derniers contenus ajoutés à votre catalogue.</p></div><button class="action-btn" data-tab="catalog">Voir tout</button></div>'+(recentProducts.length?'<div class="table-wrap"><table><thead><tr><th>Publication</th><th>Type</th><th>Date d’ajout</th><th>Statut</th></tr></thead><tbody>'+recentProducts.map(p=>'<tr><td><strong>'+esc(p.title)+'</strong><small>'+esc(p.artist_name)+'</small></td><td>'+esc(p.product_type==='album'?'Album':p.product_type==='instrumental'?'Instrumental / Beat':'Single')+'</td><td>'+new Date(p.created_at).toLocaleDateString('fr-FR')+'</td><td><span class="status '+(p.is_published?'live':'')+'">'+(p.is_published?'En ligne':'Brouillon')+'</span></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">Aucune publication pour le moment.</div>')+'</section><section class="panel"><div class="panel-head"><div><h2>Dernières ventes</h2><p class="sub">Commandes confirmées.</p></div><span class="status live">'+orders.length+'</span></div>'+(recentOrders.length?'<div class="recent-orders">'+recentOrders.map(o=>'<div class="recent-order"><span><b>#'+esc(o.id.slice(0,8).toUpperCase())+'</b><small>'+new Date(o.paid_at||o.created_at).toLocaleDateString('fr-FR')+'</small></span><strong>'+money(o.total_xof)+'</strong></div>').join('')+'</div>':'<div class="empty">Aucune commande payée pour le moment.</div>')+'</section></div><section class="panel"><div class="panel-head"><div><h2>État de la plateforme</h2><p class="sub">Un aperçu rapide de vos contenus et de votre communauté.</p></div></div><div class="overview-pills"><span>'+products.filter(x=>!x.is_published).length+' brouillon(s)</span><span>'+reviews.length+' avis reçus</span><span>'+ads.filter(x=>x.is_active).length+' publicité(s) active(s)</span><span>'+activePromos.length+' promotion(s) active(s)</span></div></section>';}

function publishMarkup(){return '<section class="panel"><h2>Ajouter un contenu musical</h2><p class="sub">Publiez un single, un album ou une instrumentale chrétienne. Les fichiers audio restent dans le stockage privé.</p><form id="publishForm"><div class="form-grid"><label>Type de contenu<select id="productType" name="productType"><option value="single">Single</option><option value="album">Album</option><option value="instrumental">Instrumental / Beat</option></select></label><label>Titre du single ou de l’album<input name="title" maxlength="140" required placeholder="Ex. : Nzambe na ngai"></label><label>Nom de l’artiste<input name="artist" maxlength="120" required placeholder="Nom affiché au public"></label><label>Prix de vente (FCFA)<input name="price" type="number" min="1" step="1" required placeholder="1000"></label><label class="full">Description<textarea name="description" maxlength="1200" placeholder="Quelques mots sur cette publication…"></textarea></label><label>Pochette (JPG, PNG, WebP)<input name="cover" type="file" accept="image/jpeg,image/png,image/webp" required><span class="file-hint">10 Mo maximum · format carré · recadrage auto 1200 × 1200</span></label><div class="full"><div class="track-editor-head"><strong>Fichiers audio</strong><button class="action-btn" type="button" id="addTrack">+ Ajouter une piste</button></div><div id="trackRows"></div><span class="file-hint">MP3, AAC, WAV, FLAC ou OGG · 200 Mo maximum par piste. Pour un album, ajoutez toutes les pistes dans l’ordre souhaité.</span></div><label class="check-row full"><input type="checkbox" name="publish" checked> Publier immédiatement après l’enregistrement</label></div><div class="notice">Le paiement n’est pas encore activé. Les ventes et revenus affichés correspondent uniquement aux commandes réellement marquées comme payées.</div><div class="form-actions"><button class="btn btn-primary" type="submit">Enregistrer la publication</button><div class="progress"><span id="uploadProgress"></span></div><span id="uploadStatus" class="file-hint"></span></div></form></section>';}
function addTrackRow(){const box=$('#trackRows'),n=box.children.length+1;const row=document.createElement('div');row.className='track-upload-row';row.innerHTML='<span class="track-number">'+n+'</span><div class="track-fields"><label>Titre de la piste<input type="text" name="trackTitle" maxlength="140" value="Piste '+n+'" required></label><label class="track-file-label">Fichier audio<input type="file" name="audioFiles" accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/flac" required></label></div><button type="button" class="action-btn track-remove" aria-label="Retirer la piste">Retirer</button>';row.querySelector('button').onclick=()=>{if(box.children.length===1)return toast('Une publication doit contenir au moins une piste.');row.remove();[...box.children].forEach((x,i)=>{x.querySelector('.track-number').textContent=i+1;x.querySelector('input[name="trackTitle"]').value='Piste '+(i+1);});};box.append(row);}
function toggleTrackInputs(){const type=$('#productType').value,album=type==='album',instrumental=type==='instrumental';const rows=$('#trackRows');rows.innerHTML='';addTrackRow();$('#addTrack').hidden=!album;const title=$('#publishForm input[name="title"]');title.placeholder=instrumental?'Ex. : Instrumental louange':'Ex. : Nzambe na ngai';}
async function sendDpcPush(title,body,url,extra={}){try{const {error}=await app.functions.invoke('dpc-send-push',{body:{title,body,url,...extra}});if(error)console.warn('Notification non envoyée :',error);}catch(e){console.warn('Notification non envoyée :',e);}}
async function publishContent(e){
 e.preventDefault();
 const form=e.currentTarget,fd=new FormData(form),btn=form.querySelector('[type=submit]');
 const cover=fd.get('cover'),files=[...form.querySelectorAll('input[name="audioFiles"]')].map(x=>x.files[0]).filter(Boolean);
 const type=String(fd.get('productType')),title=String(fd.get('title')||'').trim(),artist=String(fd.get('artist')||'').trim();
 const price=Number(fd.get('price')),description=String(fd.get('description')||'').trim(),publish=fd.get('publish')==='on';
 if(!cover?.size||!files.length)return toast('Ajoutez une pochette et au moins une piste audio.');
 if(cover.size>10*1024*1024)return toast('La pochette dépasse 10 Mo.');
 if(!/^image\/(jpeg|png|webp)$/.test(cover.type))return toast('Format de pochette non accepté.');
 if(files.some(f=>f.size>200*1024*1024))return toast('Une piste dépasse 200 Mo.');
 if(files.some(f=>!/^audio\/(mpeg|mp4|aac|ogg|wav|flac)$/.test(f.type)))return toast('Un format audio n’est pas accepté.');
 if(type!=='album'&&files.length!==1)return toast('Un single ou une instrumentale doit contenir un seul fichier audio.');
 if(!title||!artist||!Number.isSafeInteger(price)||price<1)return toast('Vérifiez le titre, l’artiste et le prix.');
 const signature=JSON.stringify({type,title,artist,description,price,cover:[cover.name,cover.size,cover.lastModified],audio:files.map(f=>[f.name,f.size,f.lastModified])});
 const ATTEMPT_KEY='dpc_admin_publish_attempt_v3';
 let attempt=null;
 try{const saved=JSON.parse(localStorage.getItem(ATTEMPT_KEY)||'null');if(saved?.signature===signature)attempt=saved;}catch(_){}
 if(!attempt){
  attempt={id:crypto.randomUUID(),signature,coverPath:'',audioPaths:[]};
  const ext=cover.type==='image/webp'?'webp':cover.type==='image/png'?'png':'jpg';
  attempt.coverPath=attempt.id+'/cover.'+ext;
  attempt.audioPaths=files.map((f,i)=>attempt.id+'/'+String(i+1).padStart(2,'0')+'-'+((f.name.split('.').pop()||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp3'));
  try{localStorage.setItem(ATTEMPT_KEY,JSON.stringify(attempt));}catch(_){}
 }
 btn.disabled=true;
 const status=$('#uploadStatus'),progress=$('#uploadProgress');
 const set=(n,m)=>{progress.style.width=n+'%';status.textContent=m;};
 try{
  const normalizedCover=await dpcNormalizeImage(cover,1200,1200);
  set(3,'Préparation du transfert sécurisé…');
  await dpcAdminUploadResumable('dpc-covers',attempt.coverPath,normalizedCover,'Pochette',status);
  set(12,'Pochette transférée. Vérification de la publication…');
  let existing=await app.from('products').select('id').eq('id',attempt.id).maybeSingle();
  if(existing.error)throw existing.error;
  if(!existing.data){
   const ins=await app.from('products').insert({id:attempt.id,product_type:type,title,artist_name:artist,description,price_xof:price,cover_path:attempt.coverPath,is_published:false});
   if(ins.error){const check=await app.from('products').select('id').eq('id',attempt.id).maybeSingle();if(check.error||!check.data)throw ins.error;}
  }
  for(let i=0;i<files.length;i++){
   const file=files[i],trackNumber=i+1,path=attempt.audioPaths[i];
   const existingTrack=await app.from('tracks').select('id,audio_path').eq('product_id',attempt.id).eq('track_number',trackNumber).maybeSingle();
   if(existingTrack.error)throw existingTrack.error;
   if(existingTrack.data?.audio_path){set(15+Math.round(70*(i+1)/files.length),'Piste '+trackNumber+' déjà enregistrée.');continue;}
   set(15+Math.round(70*i/files.length),'Transfert de la piste '+trackNumber+'/'+files.length+'…');
   await dpcAdminUploadResumable('dpc-audio',path,file,'Piste '+trackNumber,status);
   const trackTitle=type!=='album'?title:(file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim()||('Piste '+trackNumber));
   const inserted=await app.from('tracks').insert({product_id:attempt.id,title:trackTitle,track_number:trackNumber,audio_path:path});
   if(inserted.error){const check=await app.from('tracks').select('id').eq('product_id',attempt.id).eq('track_number',trackNumber).maybeSingle();if(check.error||!check.data)throw inserted.error;}
  }
  if(publish){
   const updated=await app.from('products').update({is_published:true}).eq('id',attempt.id);
   if(updated.error)throw updated.error;
  }
  try{localStorage.removeItem(ATTEMPT_KEY);}catch(_){}
  set(100,publish?'Publication en ligne.':'Brouillon enregistré.');
  toast(type==='album'?'Album enregistré avec '+files.length+' piste(s).':type==='instrumental'?'Instrumentale enregistrée.':'Single enregistré.');
  if(publish){const coverUrl=app.storage.from('dpc-covers').getPublicUrl(attempt.coverPath).data.publicUrl;sendDpcPush(type==='album'?'Nouvel album publié':type==='instrumental'?'Nouvelle instrumentale publiée':'Nouveau single publié',title+' — '+artist+' · '+money(price),'#produit/'+attempt.id,{image:coverUrl,tag:'dpc-publication-'+attempt.id});}
  await loadDashboard();activeTab='catalog';showTab('catalog');
 }catch(err){
  console.error('Publication administration interrompue :',err);
  set(0,'Transfert interrompu. Vos fichiers déjà envoyés sont conservés.');
  toast('Transfert interrompu : '+(err.message||'erreur inconnue')+'. Réessayez avec les mêmes fichiers pour reprendre.');
 }finally{btn.disabled=false;btn.textContent='Enregistrer la publication';}
}
function catalogMarkup(){
 if(!products.length)return '<section class="panel"><div class="empty">Aucun titre n’a encore été ajouté.</div></section>';
 return '<section class="panel"><h2>Catalogue musical</h2><p class="sub">Modifiez une publication sans perdre ses ventes, ses achats ni les avis des auditeurs.</p><div class="table-wrap"><table><thead><tr><th>Titre</th><th>Type</th><th>Prix</th><th>Achats</th><th>État</th><th>Gestion</th></tr></thead><tbody>'+products.map(p=>'<tr><td><strong>'+esc(p.title)+'</strong><small>'+esc(p.artist_name)+'</small></td><td>'+esc(p.product_type)+'</td><td>'+(p.is_free?'<span class="status live">Gratuit</span>':money(p.price_xof))+'</td><td>'+Number(p.sales_count||0)+'</td><td><span class="status '+(p.is_published?'live':'')+'">'+(p.is_published?'En ligne':'Masqué / brouillon')+'</span></td><td><div class="catalog-actions"><button class="action-btn" data-edit-product="'+p.id+'">Modifier</button><button class="action-btn" data-toggle-publish="'+p.id+'">'+(p.is_published?'Masquer':'Publier')+'</button></div></td></tr>').join('')+'</tbody></table></div></section><div id="productEditModal" class="product-edit-modal" hidden></div>';
}
async function editProduct(id){
 const p=products.find(x=>x.id===id);if(!p)return;
 const modal=$('#productEditModal');if(!modal)return;
 modal.hidden=false;modal.innerHTML='<div class="product-edit-dialog"><div class="product-edit-head"><div><span class="eyebrow">GESTION DU CATALOGUE</span><h2>Modifier la publication</h2><p class="sub">Les achats et avis existants seront conservés.</p></div><button type="button" class="action-btn" id="closeProductEdit">Fermer</button></div><div class="empty">Chargement des pistes…</div></div>';
 $('#closeProductEdit').onclick=()=>{modal.hidden=true;};
 const {data:tracks,error:trackError}=await app.from('tracks').select('id,title,track_number,audio_path').eq('product_id',id).order('track_number',{ascending:true});
 if(trackError){modal.querySelector('.empty').textContent='Impossible de charger les pistes : '+trackError.message;return;}
 const history=await app.from('dpc_product_admin_events').select('action,created_at,before_data,after_data').eq('product_id',id).order('created_at',{ascending:false}).limit(8);
 modal.innerHTML='<div class="product-edit-dialog"><div class="product-edit-head"><div><span class="eyebrow">GESTION DU CATALOGUE</span><h2>'+esc(p.title)+'</h2><p class="sub">Modifiez les informations, le prix, la gratuité, la visibilité et les fichiers.</p></div><button type="button" class="action-btn" id="closeProductEdit">Fermer</button></div><form id="productEditForm"><div class="form-grid"><label>Titre<input name="title" maxlength="140" required value="'+esc(p.title)+'"></label><label>Artiste<input name="artist" maxlength="120" required value="'+esc(p.artist_name)+'"></label><label class="full">Description<textarea name="description" maxlength="1200">'+esc(p.description||'')+'</textarea></label><label>Prix de référence (FCFA)<input name="price" type="number" min="1" step="1" required value="'+Number(p.price_xof||1)+'"><span class="file-hint">Ce prix est conservé même si le titre devient gratuit.</span></label><label>Visibilité<select name="published"><option value="true" '+(p.is_published?'selected':'')+'>Visible dans la boutique</option><option value="false" '+(!p.is_published?'selected':'')+'>Masqué de la boutique</option></select></label><label class="check-row full"><input type="checkbox" name="is_free" '+(p.is_free?'checked':'')+'> Proposer gratuitement (sans paiement)</label><label class="full">Remplacer la pochette (facultatif)<input name="cover" type="file" accept="image/jpeg,image/png,image/webp"><span class="file-hint">JPG, PNG ou WebP · 10 Mo maximum · recadrage carré automatique.</span></label></div><div class="track-editor-head"><strong>Pistes audio</strong><span class="file-hint">Laisser le fichier vide pour conserver l’audio actuel.</span></div><div class="edit-track-list">'+(tracks||[]).map(t=>'<div class="edit-track-row"><label>Piste '+Number(t.track_number)+' — titre<input name="track-title-'+t.id+'" maxlength="140" required value="'+esc(t.title)+'"></label><label>Remplacer le fichier audio<input type="file" name="track-audio-'+t.id+'" accept="audio/*"><span class="file-hint">200 Mo maximum.</span></label></div>').join('')+'</div><div class="form-actions"><button class="btn btn-primary" type="submit">Enregistrer les modifications</button><span id="productEditStatus" class="file-hint"></span></div></form><section class="product-edit-history"><h3>Historique des modifications</h3>'+(history.error?'<p class="file-hint">Historique momentanément indisponible.</p>':(history.data||[]).length?(history.data||[]).map(x=>'<p><strong>'+esc(({update:'Informations modifiées',pricing:'Prix modifié',free_status:'Statut gratuit modifié',publish_status:'Visibilité modifiée',cover_replace:'Pochette remplacée',track_update:'Pistes modifiées'})[x.action]||'Modification')+'</strong><small>'+new Date(x.created_at).toLocaleString('fr-FR')+'</small></p>').join(''):'<p class="file-hint">Aucune modification enregistrée.</p>')+'</section></div>';
 $('#closeProductEdit').onclick=()=>{modal.hidden=true;};
 $('#productEditForm').addEventListener('submit',async e=>{
  e.preventDefault();const form=e.currentTarget,fd=new FormData(form),btn=form.querySelector('[type=submit]'),status=$('#productEditStatus');
  const title=String(fd.get('title')||'').trim(),artist=String(fd.get('artist')||'').trim(),description=String(fd.get('description')||'').trim(),price=Number(fd.get('price')),isFree=fd.get('is_free')==='on',published=String(fd.get('published'))==='true';
  if(title.length<2||artist.length<2||!Number.isSafeInteger(price)||price<1){toast('Vérifiez le titre, l’artiste et le prix.');return;}
  btn.disabled=true;btn.textContent='Enregistrement…';status.textContent='Mise à jour du catalogue…';
  const before={title:p.title,artist_name:p.artist_name,description:p.description,price_xof:p.price_xof,is_free:!!p.is_free,is_published:!!p.is_published,cover_path:p.cover_path,tracks:(tracks||[]).map(t=>({id:t.id,title:t.title,audio_path:t.audio_path}))};
  try{
   const coverFile=fd.get('cover');let coverPath=p.cover_path;
   if(coverFile&&coverFile.size){
    if(coverFile.size>10*1024*1024||!/^image\/(jpeg|png|webp)$/.test(coverFile.type))throw new Error('Pochette invalide : JPG, PNG ou WebP, 10 Mo maximum.');
    const normalized=await dpcNormalizeImage(coverFile,1200,1200),ext=normalized.type==='image/webp'?'webp':'png';
    coverPath=p.id+'/cover-revised-'+crypto.randomUUID()+'.'+ext;
    await dpcAdminUploadResumable('dpc-covers',coverPath,normalized,'Pochette',status);
   }
   const updated=await app.from('products').update({title,artist_name:artist,description,price_xof:price,is_free:isFree,is_published:published,cover_path:coverPath,updated_at:new Date().toISOString()}).eq('id',p.id);
   if(updated.error)throw updated.error;
   for(const t of tracks||[]){
    const trackTitle=String(fd.get('track-title-'+t.id)||'').trim();if(trackTitle.length<1)throw new Error('Chaque piste doit avoir un titre.');
    const trackUpdate={title:trackTitle};
    const audioFile=fd.get('track-audio-'+t.id);
    if(audioFile&&audioFile.size){
     if(audioFile.size>200*1024*1024||!audioFile.type.startsWith('audio/'))throw new Error('Fichier audio invalide ou supérieur à 200 Mo.');
     const ext=(audioFile.name.split('.').pop()||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp3';
     const newPath=p.id+'/track-'+t.id+'-'+crypto.randomUUID()+'.'+ext;
     await dpcAdminUploadResumable('dpc-audio',newPath,audioFile,'Piste '+t.track_number,status);
     trackUpdate.audio_path=newPath;
    }
    const tr=await app.from('tracks').update(trackUpdate).eq('id',t.id);if(tr.error)throw tr.error;
   }
   const action=(isFree!==!!p.is_free)?'free_status':(published!==!!p.is_published)?'publish_status':(price!==Number(p.price_xof))?'pricing':'update';
   const after={title,artist_name:artist,description,price_xof:price,is_free:isFree,is_published:published,cover_path:coverPath,tracks:(tracks||[]).map(t=>({id:t.id,title:String(fd.get('track-title-'+t.id)||'').trim(),audio_replaced:!!(fd.get('track-audio-'+t.id)?.size)}))};
   const audit=await app.from('dpc_product_admin_events').insert({product_id:p.id,admin_id:user.id,action,before_data:before,after_data:after});
   if(audit.error)console.warn('Historique non enregistré :',audit.error.message);
   toast('Publication mise à jour. Les achats et avis existants sont conservés.');
   await loadDashboard();activeTab='catalog';showTab('catalog');
  }catch(err){console.error('Modification catalogue DPC:',err);status.textContent=err.message||'Erreur pendant la modification.';toast('Modification partielle ou impossible : '+(err.message||'erreur inconnue'));}
  finally{btn.disabled=false;btn.textContent='Enregistrer les modifications';}
 });
 modal.addEventListener('click',e=>{if(e.target===modal)modal.hidden=true;},{once:true});
}

function promoStatus(p){const now=Date.now(),a=new Date(p.starts_at).getTime(),b=new Date(p.ends_at).getTime();if(!p.is_active)return 'Désactivée';if(now<a)return 'À venir';if(now>=b)return 'Terminée';return 'Active';}
function promotionsMarkup(){const rows=promotions.map(p=>{const product=products.find(x=>x.id===p.product_id),status=promoStatus(p);return '<tr><td><strong>'+esc(p.title)+'</strong><small>'+esc(product?.title||'Contenu supprimé')+'</small></td><td>'+(p.discount_type==='percentage'?p.discount_value+' %':money(p.discount_value))+'</td><td>'+new Date(p.starts_at).toLocaleString('fr-FR')+'</td><td>'+new Date(p.ends_at).toLocaleString('fr-FR')+'</td><td><span class="status '+(status==='Active'?'live':'')+'">'+status+'</span></td><td><button class="action-btn" data-promo-toggle="'+p.id+'">'+(p.is_active?'Désactiver':'Réactiver')+'</button></td></tr>';}).join('');return '<section class="panel"><h2>Créer une promotion</h2><p class="sub">Planifiez une remise sur un album ou un single. Le statut se met à jour selon les dates.</p><form id="promotionForm"><div class="form-grid"><label>Nom de la campagne<input name="title" maxlength="100" required placeholder="Ex. : Offre de Noël"></label><label>Contenu concerné<select name="product_id" required><option value="">Choisir un album ou single</option>'+products.map(p=>'<option value="'+p.id+'">'+esc(p.title)+' — '+esc(p.artist_name)+'</option>').join('')+'</select></label><label>Type de réduction<select name="discount_type"><option value="percentage">Pourcentage (%)</option><option value="fixed">Montant fixe (FCFA)</option></select></label><label>Valeur de la réduction<input name="discount_value" type="number" min="1" step="1" required placeholder="20"></label><label>Date et heure de début<input name="starts_at" type="datetime-local" required></label><label>Date et heure de fin<input name="ends_at" type="datetime-local" required></label><label class="full check-row"><input type="checkbox" name="popup_enabled"> Afficher cette offre dans une fenêtre à l’ouverture de l’application</label><label>Message de la fenêtre (facultatif)<input name="popup_message" maxlength="240" placeholder="Profitez de cette offre spéciale…"></label><label>Fréquence d’affichage<select name="popup_frequency"><option value="daily">Une fois par jour</option><option value="once">Une seule fois par appareil</option></select></label></div><div class="notice">La réduction sera appliquée automatiquement au prix lors de la création d’une commande. La fenêtre promotionnelle est facultative et n’interrompt pas la navigation après fermeture.</div><button class="btn btn-primary" type="submit">Programmer la promotion</button></form></section><section class="panel"><h2>Historique des promotions</h2><p class="sub">Campagnes à venir, actives, terminées ou désactivées.</p>'+(rows?'<div class="table-wrap"><table><thead><tr><th>Campagne</th><th>Remise</th><th>Début</th><th>Fin</th><th>Statut</th><th>Action</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty">Aucune promotion enregistrée.</div>')+'</section>';}
async function savePromotion(e){e.preventDefault();const f=new FormData(e.currentTarget),type=String(f.get('discount_type')),value=Number(f.get('discount_value')),start=new Date(String(f.get('starts_at'))),end=new Date(String(f.get('ends_at')));if(!f.get('product_id')||!Number.isInteger(value)||value<1||end<=start)return toast('Vérifiez le contenu, la réduction et les dates.');if(type==='percentage'&&value>90)return toast('La réduction ne peut pas dépasser 90 %.');const {error}=await app.from('promotions').insert({title:String(f.get('title')).trim(),product_id:String(f.get('product_id')),discount_type:type,discount_value:value,starts_at:start.toISOString(),ends_at:end.toISOString(),is_active:true,created_by:user.id,popup_enabled:f.get('popup_enabled')==='on',popup_message:String(f.get('popup_message')||'').trim()||null,popup_frequency:String(f.get('popup_frequency')||'daily')});if(error)return toast('Création impossible : '+error.message);toast('Promotion programmée.');const promoProduct=products.find(p=>String(p.id)===String(f.get('product_id')));if(promoProduct){const base=Number(promoProduct.price_xof)||0,discounted=type==='percentage'?Math.max(1,Math.round(base*(100-value)/100)):Math.max(1,base-value),kind=promoProduct.product_type==='album'?'Album':promoProduct.product_type==='instrumental'?'Instrumentale':'Single',coverUrl=promoProduct.cover_path?app.storage.from('dpc-covers').getPublicUrl(promoProduct.cover_path).data.publicUrl:'';const priceText=money(discounted)+(discounted<base?' au lieu de '+money(base):'');sendDpcPush('Promotion : '+String(f.get('title')).trim(),kind+' · '+promoProduct.title+' — '+promoProduct.artist_name+' · '+priceText,'#produit/'+promoProduct.id,{image:coverUrl,tag:'dpc-promotion-'+crypto.randomUUID()});}await loadDashboard();activeTab='promotions';showTab('promotions');}
async function togglePromotion(id){const p=promotions.find(x=>x.id===id);if(!p)return;const {error}=await app.from('promotions').update({is_active:!p.is_active}).eq('id',id);if(error)return toast('Modification impossible : '+error.message);toast(p.is_active?'Promotion désactivée.':'Promotion réactivée.');await loadDashboard();activeTab='promotions';showTab('promotions');}


function adsMarkup(){
 const rows=ads.map(a=>{const url=app.storage.from('dpc-ads').getPublicUrl(a.image_path).data.publicUrl;return '<article class="ad-admin-row"><img src="'+esc(url)+'" alt=""><div class="ad-admin-info"><strong>'+esc(a.title)+'</strong><small>'+esc(a.subtitle||'')+'</small><small>Position '+Number(a.sort_order||0)+' · '+(a.is_active?'Active':'Désactivée')+'</small></div><div class="ad-admin-actions"><button class="action-btn" data-ad-edit="'+a.id+'">Modifier</button><button class="action-btn" data-ad-toggle="'+a.id+'">'+(a.is_active?'Désactiver':'Activer')+'</button><button class="action-btn danger" data-ad-delete="'+a.id+'">Supprimer</button></div></article>';}).join('');
 return '<section class="panel"><h2>Ajouter une publicité partenaire</h2><p class="sub">Ajoutez autant de bannières que nécessaire. Toutes les publicités actives et dans leurs dates de diffusion défileront dans le carousel de l’accueil.</p><form id="adForm"><div class="form-grid"><label>Nom de l’entreprise / campagne<input name="title" maxlength="120" required placeholder="Ex. : Orange Mali"></label><label>Texte secondaire<input name="subtitle" maxlength="180" placeholder="Une offre, un événement…"></label><label class="full">Image publicitaire (JPG, PNG ou WebP)<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required><span class="file-hint">8 Mo maximum · format horizontal · recadrage auto 1600 × 500 (1280 × 400 px).</span></label><label class="full">Lien au clic (facultatif)<input name="target_url" type="url" placeholder="https://…"></label><label>Ordre d’affichage<input name="sort_order" type="number" min="0" step="1" value="'+(ads.length+1)+'"></label><label>Début de diffusion (facultatif)<input name="starts_at" type="datetime-local"></label><label>Fin de diffusion (facultatif)<input name="ends_at" type="datetime-local"></label><label class="check-row"><input type="checkbox" name="is_active" checked> Publicité active</label></div><button class="btn btn-primary" type="submit">Ajouter la publicité</button></form></section><section class="panel"><h2>Mes publicités ('+ads.length+')</h2><p class="sub">Vous pouvez modifier le texte, remplacer l’image, changer l’ordre ou suspendre une campagne à tout moment.</p>'+(rows||'<div class="empty">Aucune publicité partenaire ajoutée pour le moment.</div>')+'</section>';
}
async function saveAd(e){
 e.preventDefault();const f=e.currentTarget,fd=new FormData(f),file=f.querySelector('[name=image]').files[0],title=String(fd.get('title')||'').trim(),url=String(fd.get('target_url')||'').trim(),start=fd.get('starts_at')?new Date(String(fd.get('starts_at'))):null,end=fd.get('ends_at')?new Date(String(fd.get('ends_at'))):null;
 if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024)return toast('Choisissez une image JPG, PNG ou WebP de 8 Mo maximum.');
 if(url){try{const parsed=new URL(url);if(!['https:','http:'].includes(parsed.protocol))throw new Error();}catch{return toast('Le lien doit commencer par https:// ou http://');}}
 if(start&&end&&end<=start)return toast('La date de fin doit être après la date de début.');
 const normalizedImage=await dpcNormalizeImage(file,1600,500),id=crypto.randomUUID(),ext=normalizedImage.type==='image/webp'?'webp':'png',path=id+'/banner.'+ext,btn=f.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Envoi…';
 try{const up=await app.storage.from('dpc-ads').upload(path,normalizedImage,{contentType:normalizedImage.type,upsert:false,cacheControl:'3600'});if(up.error)throw up.error;
 const {error}=await app.from('dpc_advertisements').insert({title,subtitle:String(fd.get('subtitle')||'').trim()||null,image_path:path,target_url:url||null,sort_order:Math.max(0,Number(fd.get('sort_order'))||0),is_active:fd.get('is_active')==='on',starts_at:start?.toISOString()||null,ends_at:end?.toISOString()||null});
 if(error){await app.storage.from('dpc-ads').remove([path]);throw error;}toast('Publicité ajoutée au carousel.');await loadDashboard();activeTab='ads';showTab('ads');
 }catch(err){toast('Enregistrement impossible : '+(err.message||'erreur'));}finally{btn.disabled=false;btn.textContent='Ajouter la publicité';}
}
async function toggleAd(id){const a=ads.find(x=>x.id===id);if(!a)return;const {error}=await app.from('dpc_advertisements').update({is_active:!a.is_active,updated_at:new Date().toISOString()}).eq('id',id);if(error)return toast('Modification impossible : '+error.message);toast(a.is_active?'Publicité désactivée.':'Publicité activée.');await loadDashboard();activeTab='ads';showTab('ads');}
async function deleteAd(id){const a=ads.find(x=>x.id===id);if(!a||!confirm('Supprimer cette publicité définitivement ?'))return;const {error}=await app.from('dpc_advertisements').delete().eq('id',id);if(error)return toast('Suppression impossible : '+error.message);if(a.image_path)await app.storage.from('dpc-ads').remove([a.image_path]);toast('Publicité supprimée.');await loadDashboard();activeTab='ads';showTab('ads');}
async function editAd(id){
 const a=ads.find(x=>x.id===id);if(!a)return;
 const title=prompt('Nom de la publicité',a.title);if(title===null)return;
 const subtitle=prompt('Texte secondaire',a.subtitle||'');if(subtitle===null)return;
 const target=prompt('Lien (laisser vide si aucun)',a.target_url||'');if(target===null)return;
 const order=prompt('Ordre d’affichage (nombre)',String(a.sort_order||0));if(order===null)return;
 const replace=confirm('Voulez-vous aussi remplacer l’image de cette publicité ?');
 const save=async(file)=>{
  let image_path=a.image_path;
  if(file){if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024)return toast('Image invalide ou supérieure à 8 Mo.');const normalizedImage=await dpcNormalizeImage(file,1600,500),ext=normalizedImage.type==='image/webp'?'webp':'png',path=a.id+'/banner-'+Date.now()+'.'+ext;const up=await app.storage.from('dpc-ads').upload(path,normalizedImage,{contentType:normalizedImage.type,upsert:false});if(up.error)return toast(up.error.message);image_path=path;}
  let safeTarget=target.trim();if(safeTarget){try{const u=new URL(safeTarget);if(!['https:','http:'].includes(u.protocol))throw new Error();}catch{return toast('Lien invalide.');}}
  const {error}=await app.from('dpc_advertisements').update({title:title.trim(),subtitle:subtitle.trim()||null,target_url:safeTarget||null,sort_order:Math.max(0,Number(order)||0),image_path,updated_at:new Date().toISOString()}).eq('id',id);
  if(error)return toast('Modification impossible : '+error.message);if(image_path!==a.image_path)await app.storage.from('dpc-ads').remove([a.image_path]);toast('Publicité modifiée.');await loadDashboard();activeTab='ads';showTab('ads');
 };
 if(!replace)return save(null);
 const fileInput=document.createElement('input');fileInput.type='file';fileInput.accept='image/jpeg,image/png,image/webp';fileInput.onchange=()=>{if(fileInput.files[0])save(fileInput.files[0]);};fileInput.click();
}

function usersMarkup(){
 return '<section class="stats"><article class="stat"><small>Comptes inscrits</small><strong id="userCountTotal">—</strong></article><article class="stat"><small>Actifs récemment</small><strong id="userCountActive">—</strong><span class="stat-note">Activité détectée dans les 5 dernières minutes</span></article><article class="stat"><small>Comptes suspendus</small><strong id="userCountSuspended">—</strong></article></section><section class="panel"><div class="panel-head"><div><h2>Comptes réels</h2><p class="sub">Données issues de Supabase Auth et des profils enregistrés. La présence est actualisée pendant l’utilisation de l’application.</p></div><button class="action-btn" id="refreshUsers">Actualiser</button></div><div class="form-grid"><label>Rechercher un compte<input id="userSearch" type="search" placeholder="Nom, e-mail ou téléphone"></label><label>Filtrer<select id="userFilter"><option value="all">Tous les comptes</option><option value="active">Actifs récemment</option><option value="suspended">Suspendus</option><option value="inactive">Pas actifs récemment</option></select></label></div><div id="userTableStatus" class="file-hint" style="margin:12px 0">Chargement des comptes…</div><div id="userTableWrap" class="table-wrap"></div></section>';
}
function userLastActivity(u){
 const value=u.last_seen_at||u.last_sign_in_at;
 if(!value)return 'Jamais détectée';
 const date=new Date(value);
 if(Number.isNaN(date.getTime()))return 'Inconnue';
 return date.toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});
}
function userRecentlyActive(u){
 const value=u.last_seen_at||u.last_sign_in_at;
 return !!value&&(Date.now()-new Date(value).getTime())<=5*60*1000;
}
function renderUserRows(){
 const q=String($('#userSearch')?.value||'').trim().toLowerCase(),filter=$('#userFilter')?.value||'all';
 const rows=userDirectory.filter(u=>{
  const hay=[u.email,u.full_name,u.phone,u.id].join(' ').toLowerCase();
  if(q&&!hay.includes(q))return false;
  if(filter==='suspended'&&!u.is_suspended)return false;
  if(filter==='active'&&(u.is_suspended||!userRecentlyActive(u)))return false;
  if(filter==='inactive'&&(u.is_suspended||userRecentlyActive(u)))return false;
  return true;
 });
 const wrap=$('#userTableWrap');if(!wrap)return;
 wrap.innerHTML=rows.length?'<table class="users-table"><thead><tr><th>Utilisateur</th><th>Inscription</th><th>Dernière activité</th><th>Achats</th><th>Statut</th><th>Gestion du compte</th></tr></thead><tbody>'+rows.map(u=>{
  const active=userRecentlyActive(u),label=u.is_suspended?'Suspendu':active?'En ligne':u.last_seen_at||u.last_sign_in_at?'Inactif':'Jamais connecté';
  const displayName=u.full_name||u.email||'Compte sans nom';
  const initials=String(displayName).trim().split(/[\\s._-]+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'U';
  const action=u.is_suspended?'<button class="action-btn user-restore" data-user-restore="'+u.id+'">Réactiver le compte</button>':'<div class="user-actions"><select data-user-duration="'+u.id+'" aria-label="Durée de suspension"><option value="24h">24 heures</option><option value="7d" selected>7 jours</option><option value="30d">30 jours</option><option value="876000h">Indéfinie</option></select><button class="action-btn user-suspend" data-user-suspend="'+u.id+'">Suspendre</button></div>';
  return '<tr><td><div class="user-identity"><span class="user-avatar">'+esc(initials)+'</span><span class="user-main"><strong>'+esc(displayName)+'</strong><small>'+esc(u.email||'E-mail non renseigné')+'</small>'+(u.phone?'<small>'+esc(u.phone)+'</small>':'')+'<span class="user-role">'+esc(u.role||'auditeur')+'</span></span></div></td><td><strong>'+new Date(u.created_at).toLocaleDateString('fr-FR')+'</strong><small>'+(u.confirmed_at?'E-mail confirmé':'E-mail non confirmé')+'</small></td><td><strong>'+userLastActivity(u)+'</strong><small>'+(active?'Session détectée récemment':u.last_seen_at||u.last_sign_in_at?'Dernière présence connue':'Aucune présence enregistrée')+'</small></td><td><span class="purchase-count">'+Number(u.purchases_count||0)+'</span></td><td><span class="user-status '+(u.is_suspended?'suspended':active?'online':'offline')+'"><i></i>'+label+'</span>'+(u.suspension_reason?'<small class="suspension-reason">Motif : '+esc(u.suspension_reason)+'</small>':'')+'</td><td>'+action+'</td></tr>';
 }).join('')+'</tbody></table>':'<div class="empty">Aucun compte ne correspond à cette recherche.</div>';
 $('#userTableStatus').textContent=rows.length+' compte(s) affiché(s) sur '+userDirectory.length+'.';
 wrap.querySelectorAll('[data-user-suspend]').forEach(b=>b.onclick=()=>changeUserStatus(b.dataset.userSuspend,'suspend'));
 wrap.querySelectorAll('[data-user-restore]').forEach(b=>b.onclick=()=>changeUserStatus(b.dataset.userRestore,'restore'));
}

async function manualPaymentsPage(root){
 root.innerHTML='<section class="panel"><h2>Paiements Mobile Money · Mali</h2><p class="sub">Chargement des coordonnées et des preuves reçues…</p></section>';
 const {data,error}=await app.functions.invoke('dpc-manual-payment',{body:{action:'admin-list'}});
 if(error||!data){root.innerHTML='<section class="panel"><p class="notice">Impossible de charger les paiements : '+esc(data?.error||error?.message||'erreur inconnue')+'</p></section>';return;}
 const settings=Array.isArray(data.settings)?data.settings:[];
 const rows=Array.isArray(data.orders)?data.orders:[];
 const labels={orange_money:'Orange Money',moov_money:'Moov Money',wave:'Wave'};
 root.innerHTML=`
 <section class="panel"><div class="panel-head"><div><h2>Coordonnées de réception</h2><p class="sub">Les numéros activés seront visibles aux acheteurs au Mali. Utilisez uniquement des comptes DPC vérifiés.</p></div></div>
 <form id="dpcManualSettings" class="form-grid">
 ${['orange_money','moov_money','wave'].map(provider=>{const x=settings.find(s=>s.provider===provider)||{};return '<div class="panel"><h3>'+labels[provider]+'</h3><label>Numéro / identifiant bénéficiaire<input name="'+provider+'_number" maxlength="80" value="'+esc(x.account_number||'')+'" placeholder="Numéro officiel DPC"></label><label>Nom du bénéficiaire<input name="'+provider+'_holder" maxlength="100" value="'+esc(x.holder_name||'')+'" placeholder="Nom affiché par l’opérateur"></label><label class="check-row"><input type="checkbox" name="'+provider+'_enabled" '+(x.enabled?'checked':'')+'> Activer ce moyen de paiement</label></div>';}).join('')}
 <div class="full"><button class="btn btn-primary" type="submit">Enregistrer les coordonnées</button></div></form></section>
 <section class="panel"><div class="panel-head"><div><h2>Preuves de paiement reçues</h2><p class="sub">${rows.length} commande(s) manuelle(s) affichée(s).</p></div><button class="action-btn" id="dpcManualRefresh">Actualiser</button></div>
 ${rows.length?'<div class="table-wrap"><table><thead><tr><th>Acheteur</th><th>Opérateur</th><th>Articles</th><th>Montant</th><th>Preuve</th><th>Décision</th></tr></thead><tbody>'+rows.map(o=>'<tr><td><strong>'+esc(o.buyer?.full_name||'Client')+'</strong><small>'+esc(o.buyer?.phone||'')+'</small><small>'+new Date(o.created_at).toLocaleString('fr-FR')+'</small></td><td>'+esc(labels[o.manual_payment_method]||o.manual_payment_method)+'<small>'+esc(o.manual_payment_reference||'Sans référence')+'</small></td><td>'+((o.items||[]).map(i=>esc(i.products?.title||'Musique')).join('<br>'))+'</td><td>'+money(o.total_xof)+'</td><td>'+(o.proof_url?'<a class="action-btn" target="_blank" rel="noopener" href="'+esc(o.proof_url)+'">Voir la capture</a>':'<span class="status">Preuve absente</span>')+'</td><td><span class="status '+(o.status==='paid'?'live':'')+'">'+esc(o.status)+'</span>'+(o.status==='pending'?'<div class="form-actions" style="margin-top:8px"><button class="btn btn-primary" data-dpc-manual-review="approve" data-order="'+o.id+'">Valider</button><button class="action-btn" data-dpc-manual-review="reject" data-order="'+o.id+'">Refuser</button></div>':'')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">Aucune demande de paiement manuel.</div>'}
 </section>`;
 const form=root.querySelector('#dpcManualSettings');
 form.addEventListener('submit',async e=>{
  e.preventDefault();const b=form.querySelector('button[type=submit]');b.disabled=true;
  const fd=new FormData(form),payload=['orange_money','moov_money','wave'].map(provider=>({provider,account_number:String(fd.get(provider+'_number')||'').trim(),holder_name:String(fd.get(provider+'_holder')||'').trim(),enabled:fd.get(provider+'_enabled')==='on'}));
  try{const {data,error}=await app.functions.invoke('dpc-manual-payment',{body:{action:'admin-save-settings',settings:payload}});if(error||!data?.ok)throw new Error(data?.error||error?.message||'Enregistrement impossible.');toast('Coordonnées enregistrées.');await manualPaymentsPage(root);}catch(err){toast(err.message||'Erreur de configuration.');b.disabled=false;}
 });
 root.querySelector('#dpcManualRefresh').onclick=()=>manualPaymentsPage(root);
 root.querySelectorAll('[data-dpc-manual-review]').forEach(b=>b.onclick=async()=>{
  const approve=b.dataset.dpcManualReview==='approve';
  if(approve&&!confirm('As-tu vérifié que les fonds sont réellement arrivés ? Cette validation débloquera les achats.'))return;
  if(!approve&&!confirm('Confirmer le refus de ce paiement ?'))return;
  const note=approve?'Paiement vérifié par l’administration.':(prompt('Motif du refus (facultatif)')||'');
  b.disabled=true;
  try{const {data,error}=await app.functions.invoke('dpc-manual-payment',{body:{action:'admin-review',order_id:b.dataset.order,decision:approve?'approve':'reject',note}});if(error||!data?.ok)throw new Error(data?.error||error?.message||'Décision impossible.');toast(approve?'Paiement validé, achat débloqué.':'Paiement refusé.');await manualPaymentsPage(root);}catch(err){toast(err.message||'Erreur de validation.');b.disabled=false;}
 });
}

async function loadUsers(){
 if(!isSuperadmin){toast('Accès réservé au superadministrateur.');return;}
 const status=$('#userTableStatus');if(status)status.textContent='Chargement des comptes réels…';
 const {data,error}=await app.functions.invoke('dpc-admin-users',{body:{action:'list'}});
 if(error){if(status)status.textContent='Impossible de charger les comptes : '+error.message;return;}
 if(data?.error){if(status)status.textContent=data.error;return;}
 userDirectory=data?.users||[];
 const active=userDirectory.filter(u=>!u.is_suspended&&userRecentlyActive(u)).length;
 if($('#userCountTotal'))$('#userCountTotal').textContent=String(data.total??userDirectory.length);
 if($('#userCountActive'))$('#userCountActive').textContent=String(active);
 if($('#userCountSuspended'))$('#userCountSuspended').textContent=String(userDirectory.filter(u=>u.is_suspended).length);
 if(data?.truncated&&status)status.textContent='Affichage limité aux 1 000 comptes les plus récents. '+userDirectory.length+' compte(s) chargés.';
 renderUserRows();
 if($('#refreshUsers'))$('#refreshUsers').onclick=loadUsers;
 $('#userSearch')?.addEventListener('input',renderUserRows);
 $('#userFilter')?.addEventListener('change',renderUserRows);
}
async function changeUserStatus(id,action){
 const target=userDirectory.find(u=>u.id===id);if(!target)return;
 const reason=prompt(action==='suspend'?'Motif de suspension (facultatif) :':'Motif de réactivation (facultatif) :',action==='suspend'?'Non-respect des règles de la plateforme':'');
 if(reason===null)return;
 const duration=action==='suspend'?($('[data-user-duration="'+id+'"]')?.value||'7d'):'none';
 const verb=action==='suspend'?'suspendre':'réactiver';
 if(!confirm('Confirmer : '+verb+' le compte '+(target.email||target.id)+' ?'))return;
 const buttons=[...document.querySelectorAll('[data-user-suspend="'+id+'"],[data-user-restore="'+id+'"]')];buttons.forEach(b=>b.disabled=true);
 const {data,error}=await app.functions.invoke('dpc-admin-users',{body:{action,user_id:id,reason,duration}});
 if(error||data?.error){toast('Opération impossible : '+(data?.error||error?.message||'erreur inconnue'));buttons.forEach(b=>b.disabled=false);return;}
 toast(data.message||'Compte mis à jour.');
 await loadUsers();
}

function reviewsMarkup(){if(!reviews.length)return '<section class="panel"><h2>Avis des auditeurs</h2><div class="empty">Aucun avis pour le moment.</div></section>';return '<section class="panel"><h2>Avis des auditeurs</h2><p class="sub">Commentaires laissés par les acheteurs vérifiés.</p>'+reviews.map(r=>{const p=products.find(x=>x.id===r.product_id);return '<article class="review"><div class="review-head"><strong>'+esc(p?.title||'Titre supprimé')+'</strong><span class="stars">'+('★'.repeat(r.rating))+('☆'.repeat(5-r.rating))+'</span></div><p>'+esc(r.comment)+'</p><small>'+new Date(r.created_at).toLocaleDateString('fr-FR')+'</small> <button class="action-btn" data-delete-review="'+r.id+'">Supprimer</button></article>';}).join('')+'</section>';}
async function togglePublish(id){const p=products.find(x=>x.id===id);if(!p)return;const {error}=await app.from('products').update({is_published:!p.is_published,updated_at:new Date().toISOString()}).eq('id',id);if(error)return toast('Modification impossible : '+error.message);toast(p.is_published?'Titre dépublié.':'Titre publié.');await loadDashboard();}
async function deleteReview(id){if(!confirm('Supprimer définitivement cet avis ?'))return;const {error}=await app.from('product_reviews').delete().eq('id',id);if(error)return toast('Suppression impossible : '+error.message);toast('Avis supprimé.');await loadDashboard();activeTab='reviews';showTab('reviews');}
async function init(){if(!app){loginView('Configuration Supabase introuvable.');return;}const {data:{session}}=await app.auth.getSession();user=session?.user||null;if(user)await guard();else loginView();app.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;if(!user){$('#topUser').hidden=true;loginView();}});}
$('#logoutBtn').onclick=signOut;init();
})();