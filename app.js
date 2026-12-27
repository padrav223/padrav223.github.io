/* DPC SECURITY: never keep credentials in the URL. */
(function(){
  try{
    const params=new URLSearchParams(window.location.search);
    if(params.has('password')||params.has('email')||params.has('remember')){
      window.history.replaceState(window.history.state,'',window.location.pathname+window.location.hash);
    }
  }catch(error){console.warn('DPC URL cleanup:',error);}
})();
/* DELIVREPARCHRIST — catalogue alimenté exclusivement par Supabase. */
let CATALOG = [];
const DEMO_DURATION = 212; // conservé pour compatibilité du lecteur historique

const $ = s => document.querySelector(s);
const DPC_WA_COUNTRY_CODES = [
 ['ML','Mali','+223'],['BJ','Bénin','+229'],['BF','Burkina Faso','+226'],['CV','Cap-Vert','+238'],
 ['CI',"Côte d’Ivoire",'+225'],['GM','Gambie','+220'],['GH','Ghana','+233'],['GN','Guinée','+224'],
 ['GW','Guinée-Bissau','+245'],['LR','Liberia','+231'],['MR','Mauritanie','+222'],['NE','Niger','+227'],
 ['NG','Nigeria','+234'],['SN','Sénégal','+221'],['SL','Sierra Leone','+232'],['TG','Togo','+228']
];
function normalizeDpcPhone(value,countryCode){
 let raw=String(value||'').trim().replace(/[\s().-]/g,'');
 if(!raw)throw new Error('Saisissez votre numéro de téléphone.');
 if(raw.startsWith('00'))raw='+'+raw.slice(2);
 if(raw.startsWith('+')){if(!/^\+[1-9]\d{7,14}$/.test(raw))throw new Error('Numéro de téléphone invalide.');return raw;}
 const code=String(countryCode||'+223');
 if(!/^\+\d{1,3}$/.test(code)||!/^\d{6,12}$/.test(raw))throw new Error('Numéro invalide. Sélectionnez votre indicatif et saisissez le numéro sans indicatif.');
 return code+raw;
}
function dpcCountryOptions(){return DPC_WA_COUNTRY_CODES.map(([iso,name,code])=>'<option value="'+code+'" '+(iso==='ML'?'selected':'')+'>'+name+' ('+code+')</option>').join('');}
function dpcAuthIdentifier(value){const raw=String(value||'').trim();return raw.includes('@')?{email:raw}:{phone:normalizeDpcPhone(raw)};}


// DPC AUTH SAFETY: never let native browser submission send credentials to the static Pages host.
// The normal Supabase submit handlers still run because propagation is not stopped.
if (!window.__DPC_AUTH_SUBMIT_GUARD__) {
  window.__DPC_AUTH_SUBMIT_GUARD__ = true;
  document.addEventListener('submit', function(event) {
    const form = event.target;
    if (!form || (form.id !== 'loginForm' && form.id !== 'signupForm')) return;
    event.preventDefault();
    if (form.dataset.dpcSubmitBound === 'true' || form.dataset.dpcFallbackBusy === 'true') return;
    // Fallback autonome : les identifiants restent envoyés uniquement à Supabase,
    // même si bindDpcForms n'a pas encore attaché le gestionnaire habituel.
    form.dataset.dpcFallbackBusy = 'true';
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    (async () => {
      try {
        if (typeof DPC === 'undefined' || !DPC) throw new Error('Connexion serveur indisponible. Réessayez dans un instant.');
        const values = new FormData(form);
        if (form.id === 'loginForm') {
          localStorage.setItem('dpc_remember_session', values.get('remember') === 'on' ? 'true' : 'false');
          const identifier=dpcAuthIdentifier(values.get('identifier'));
          const {data,error} = await DPC.auth.signInWithPassword({...identifier,password:String(values.get('password') || '')});
          if (error) throw error;
          window.DPC_USER=data.user;
          dpcAuthReady=true;
          if (location.hash !== '#accueil') location.hash='#accueil';
          render();
          if (typeof toast === 'function') toast('Connexion réussie.');
          Promise.resolve().then(()=>syncDpcSession()).catch(err=>console.warn('DPC session sync:',err));
        } else {
          const full_name=String(values.get('full_name') || '').trim(), phone=normalizeDpcPhone(values.get('phone'),values.get('country_code')), password=String(values.get('password') || '');
          if(password!==String(values.get('password_confirm')||''))throw new Error('Les deux mots de passe ne correspondent pas.');
          const {data,error}=await DPC.auth.signUp({phone,password,options:{data:{full_name,phone}}});
          if(error)throw error;
          if(data.session){window.DPC_USER=data.user;if(location.hash!=='#accueil')location.hash='#accueil';render();if(typeof toast==='function')toast('Bienvenue sur DELIVREPARCHRIST ! Votre inscription est confirmée.');}
          else if(typeof toast==='function')toast('Inscription enregistrée. Une notification de bienvenue vous attendra après votre première connexion, dès confirmation du numéro.');
        }
      } catch(error) {
        console.error('DPC auth fallback:',error);
        if(typeof toast==='function')toast(error.message || 'Connexion impossible. Réessayez.');
      } finally {
        delete form.dataset.dpcFallbackBusy;
        if(submit && submit.isConnected) submit.disabled=false;
      }
    })();
  }, true);
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('fr-FR').format(n).replace(/\u202f/g,' ') + ' FCFA';
const dpcIsMaliPaymentContext = () => { try { return String(window.DPC_USER?.phone||'').startsWith('+223') || Intl.DateTimeFormat().resolvedOptions().timeZone === 'Africa/Bamako'; } catch { return String(window.DPC_USER?.phone||'').startsWith('+223'); } };
const mmss = s => `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const pid = id => CATALOG.find(p => String(p.id) === String(id));

const store = {
  get(key, fallback){ try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } },
  set(key, value){ try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage indisponible */ } }
};
let state = {
  cart: store.get('dpc_cart', []),
  owned: store.get('dpc_owned', []),
  offline: store.get('dpc_offline', []), favorites: store.get('dpc_favorites', []), profile: null, loyaltyPoints: 0
};
const persist = () => { store.set('dpc_cart', state.cart); store.set('dpc_owned', state.owned); store.set('dpc_offline', state.offline); };
const isOwned = id => state.owned.some(x => String(x) === String(id));
const cartTotal = () => state.cart.filter(id => !isOwned(id)).map(pid).filter(Boolean).reduce((s, p) => s + (p.isFree ? 0 : p.price), 0);
const priceHTML = p => p?.isFree ? '<span class="free-price">GRATUIT</span>' : p && p.promoPrice && p.promoPrice < p.basePrice ? '<span class="promo-price"><del>'+money(p.basePrice)+'</del><strong>'+money(p.promoPrice)+'</strong></span>' : money(p?.price || 0);

let filter = 'all', query = '', selectedArtist = '', timer = null, pos = 0, playing = false, trackIdx = 0, deferredInstall = null;
let dpcQueue = [], dpcQueueIndex = 0, dpcCurrentProductId = null, dpcRefreshing = false, dpcRepeatMode = 'off', dpcPlayerMinimized = false, dpcQueueMenuOpen = false;

const ICON_CART = '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.2 11.1a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></svg>';

function artworkUrl(p){
  if (p.remote && p.art && /^https?:\/\//i.test(p.art)) return p.art;
  if (p.remote && p.art && DPC) return DPC.storage.from('dpc-covers').getPublicUrl(p.art).data.publicUrl;
  return './assets/' + encodeURIComponent(p.art || 'cover-adoration.jpg');
}
function cover(p, extra = '', showTypeBadge = false){
  const src=artworkUrl(p);
  const coverType = p.type === 'album' ? 'Album' : p.type === 'single' ? 'Single' : p.type === 'instrumental' ? 'Instrumentale' : 'Contenu';
  return `<div class="cover ${extra}" aria-label="Pochette : ${esc(p.title)}"><img class="cover-image" src="${esc(src)}" alt="Pochette de ${esc(p.title)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='./assets/cover-adoration.jpg';this.classList.add('cover-image-fallback')">${showTypeBadge?`<span class="cover-badge">${coverType}</span>`:''}</div>`;
}
function thumb(p){ const src=artworkUrl(p); return `<div class="thumb"><img class="thumb-image" src="${esc(src)}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='./assets/cover-adoration.jpg'"></div>`; }

function actionFor(p){
  if (isOwned(p.id)) return `<a class="btn btn-primary card-main-action" href="#lecteur/${p.id}">Écouter</a>`;
  if (p.isFree) return `<button class="btn btn-primary card-main-action" data-free-claim="${p.id}">Obtenir gratuitement</button>`;
  return `<a class="btn btn-primary card-main-action" href="#produit/${p.id}">Voir les options d’achat</a>`;
}

function card(p, home=false){
  return `<article class="product">
    <div class="product-cover-wrap">
      <a class="product-link" href="#produit/${p.id}" aria-label="Voir la fiche de ${esc(p.title)}">${cover(p, '', false)}</a>
      ${window.DPC_USER&&!home?'<button class="product-favorite" type="button" data-favorite="'+p.id+'" aria-pressed="'+state.favorites.includes(String(p.id))+'" aria-label="'+(state.favorites.includes(String(p.id))?'Retirer des favoris':'Ajouter aux favoris')+'">'+(state.favorites.includes(String(p.id))?'♥':'♡')+'</button>':''}
    </div>
    <div class="product-meta ${home?'':'shop-card-meta'}">
      <a class="product-title" href="#produit/${p.id}">${esc(p.title)}</a>
      <div class="product-artist">${esc(p.artist)}</div>
      ${home ? '<div class="product-foot"><span class="price">'+priceHTML(p)+'</span><span class="product-sales">'+Number(p.salesCount||0)+' achat(s)</span></div>' : '<div class="shop-card-bottom"><div class="product-controls">'+(window.DPC_USER?actionFor(p):'<a class="btn btn-ghost card-main-action" href="#produit/'+p.id+'">Découvrir</a>')+'</div></div>'}
    </div>
  </article>`;
}

function filteredList(){
  return CATALOG.filter(p=>{
    if(filter!=='all' && p.type!==filter)return false;
    if(selectedArtist && p.artist!==selectedArtist)return false;
    if(query){
      const haystack=[p.title,p.artist,p.type,p.desc].filter(Boolean).join(' ').toLocaleLowerCase('fr');
      if(!haystack.includes(query))return false;
    }
    return true;
  });
}
function gridHTML(home=false){
  const items=filteredList();
  if(!items.length)return '<div class="empty"><div class="ico">♫</div><h2>Aucun résultat</h2><p>Essayez un autre artiste ou une autre recherche.</p></div>';
  return '<div class="grid">'+items.map(p=>card(p,home)).join('')+'</div>';
}

function notFound(){
  return `<div class="empty"><div class="ico">○</div><h2>Contenu introuvable</h2><p>Ce titre n’existe plus ou n’est pas encore publié.</p><a class="btn btn-primary" href="#boutique">Voir la boutique</a></div>`;
}

/* ---------- Pages ---------- */

function searchMarkup(){
  return `<div class="search home-search"><input id="q" type="search" value="${esc(query)}" placeholder="Rechercher un album, un single, un beat ou un artiste" aria-label="Rechercher dans la boutique" autocomplete="off"></div>`;
}

function renderPartnerCarousel(){
 const ads=(Array.isArray(window.DPC_ADVERTISEMENTS)&&window.DPC_ADVERTISEMENTS.length)?window.DPC_ADVERTISEMENTS:store.get('dpc_advertisements_cache',[]);
 // Ne jamais afficher les anciennes images locales comme fausses publicités
 // pendant que les campagnes actives de Supabase sont encore en chargement.
 if(!Array.isArray(ads)||!ads.length)return '';
 const slides=ads.map((a,i)=>{const content='<img src="'+esc(a.image_url)+'" alt="" width="1280" height="400" decoding="async" '+(i?'loading="lazy" fetchpriority="low"':'fetchpriority="high"')+'>';return a.target_url?'<a class="hero-slide'+(i===0?' active':'')+'" href="'+esc(a.target_url)+'" target="_blank" rel="noopener noreferrer" aria-label="Publicité partenaire '+(i+1)+'">'+content+'</a>':'<div class="hero-slide'+(i===0?' active':'')+'" aria-label="Publicité partenaire '+(i+1)+'">'+content+'</div>';}).join('');
 const dots=ads.map((a,i)=>'<button class="carousel-dot'+(i===0?' active':'')+'" type="button" data-slide="'+i+'" aria-label="Publicité '+(i+1)+'" aria-pressed="'+(i===0)+'"></button>').join('');
 return '<section class="home-carousel" aria-label="Publicités partenaires">'+slides+'<button class="dpc-donation-cta" type="button" data-dpc-donation aria-label="Dons et offrandes, faire un don"><span aria-hidden="true">♥</span> Faire un don</button><div class="carousel-dots" role="group" aria-label="Choisir une publicité">'+dots+'</div></section>';
}

function artistStripMarkup(compact=false){
  // Classe les artistes selon le cumul des ventes de leurs albums et singles publiés.
  const totals=new Map();
  CATALOG.forEach(p=>{
    if(!p.artist)return;
    totals.set(p.artist,(totals.get(p.artist)||0)+Math.max(0,Number(p.salesCount)||0));
  });
  const artists=[...totals.keys()].sort((a,b)=>
    (totals.get(b)-totals.get(a)) || a.localeCompare(b,'fr')
  );
  if(!artists.length)return '';
  return `<section class="artist-strip${compact?' artist-strip-compact':''}" aria-label="Artistes classés par ventes">
    <div class="artist-strip-head"><h2>Artistes populaires</h2><span>Les plus écoutés par achat</span></div>
    <div class="artist-list">
      <button type="button" class="artist-circle ${!selectedArtist?'active':''}" data-artist="" aria-pressed="${!selectedArtist}"><span class="artist-avatar artist-all">♫</span><span class="artist-name">Tous</span></button>
      ${artists.map(name=>{const p=CATALOG.filter(x=>x.artist===name).sort((a,b)=>(Number(b.salesCount)||0)-(Number(a.salesCount)||0))[0];return `<button type="button" class="artist-circle ${selectedArtist===name?'active':''}" data-artist="${esc(name)}" aria-pressed="${selectedArtist===name}"><span class="artist-avatar" style="background-image:linear-gradient(180deg,transparent 35%,rgba(0,0,0,.3)),url('${esc(artworkUrl(p))}')"></span><span class="artist-name">${esc(name)}</span></button>`;}).join('')}
    </div>
  </section>`;
}
function homePurchasedCarousel(){
  // Défilement automatique continu des albums et singles les plus populaires.
  const items=CATALOG
    .filter(p=>p.type==='album'||p.type==='single')
    .sort((a,b)=>(Number(b.salesCount)||0)-(Number(a.salesCount)||0))
    .slice(0,16);
  if(!items.length)return '';
  const cards=items.map(p=>`<a class="home-purchased-item" href="#produit/${encodeURIComponent(p.id)}" aria-label="${esc(p.title)} — ${esc(p.artist)}">
        <span class="home-purchased-cover" style="background-image:url('${esc(artworkUrl(p))}')"></span>
        <span class="home-purchased-title">${esc(p.title)}</span>
        <span class="home-purchased-artist">${esc(p.artist)}</span>
        ${isOwned(p.id)?'<span class="home-purchased-owned">Déjà acheté</span>':''}
      </a>`).join('');
  return `<section class="home-purchased" aria-label="Les plus vendus">
    <div class="home-purchased-head">
      <div><span class="kicker">La sélection DPC</span><h2>Les plus vendus</h2></div>
      <a href="#boutique" aria-label="Voir tout le catalogue">Voir tout</a>
    </div>
    <div class="home-purchased-track">
      <div class="home-purchased-group">${cards}</div>
    </div>
  </section>`;
}
// Compteur public du nombre total de comptes enregistrés sur DELIVREPARCHRIST.
async function dpcRefreshRegisteredUsers(){
 const host=document.getElementById('dpcRegisteredUsers');
 if(!host||!DPC)return false;
 try{
  const result=await DPC.rpc('dpc_count_registered_users');
  if(result?.error)throw result.error;
  const count=Number(result?.data);
  if(!Number.isFinite(count))throw new Error('Réponse du compteur invalide');
  const label=host.querySelector('strong');
  if(label)label.textContent=new Intl.NumberFormat('fr-FR').format(count);
  host.dataset.counterStatus='ok';
  host.setAttribute('aria-label','Nombre total de personnes inscrites : '+count);
  return true;
 }catch(error){
  host.dataset.counterStatus='error';
  const label=host.querySelector('strong');
  if(label&&label.textContent==='—')label.textContent='Indisponible';
  console.warn('Compteur des inscrits DPC :',error);
  return false;
 }
}
async function dpcRefreshSiteVisits(){
 const host=document.getElementById('dpcSiteVisits');
 if(!host||!DPC)return false;
 try{
  const storageKey='dpc_site_visits_session_v1';
  const cachedCount=sessionStorage.getItem(storageKey);
  let count=cachedCount===null?NaN:Number(cachedCount);
  if(!Number.isFinite(count)||count<0){
   const result=await DPC.rpc('dpc_register_site_visit');
   if(result?.error)throw result.error;
   count=Number(result?.data);
   if(!Number.isFinite(count))throw new Error('Réponse du compteur de visites invalide');
   sessionStorage.setItem(storageKey,String(count));
  }
  const label=host.querySelector('strong');
  if(label)label.textContent=new Intl.NumberFormat('fr-FR').format(count);
  host.dataset.counterStatus='ok';
  return true;
 }catch(error){
  host.dataset.counterStatus='error';
  const label=host.querySelector('strong');
  if(label&&label.textContent==='—')label.textContent='Indisponible';
  console.warn('Compteur des visites DPC :',error);
  return false;
 }
}
function dpcStartRegisteredUsersCounter(){
 if(!window.__DPC_REGISTERED_USERS_COUNTER_TIMER__){
  window.__DPC_REGISTERED_USERS_COUNTER_TIMER__=setInterval(()=>{
   if(location.hash==='#accueil'||location.hash===''||location.hash==='#'){
    dpcRefreshRegisteredUsers();
    dpcRefreshSiteVisits();
   }
  },5000);
  document.addEventListener('visibilitychange',()=>{
   if(!document.hidden&&(location.hash==='#accueil'||location.hash===''||location.hash==='#')){
    dpcRefreshRegisteredUsers();
    dpcRefreshSiteVisits();
   }
  });
 }
 dpcRefreshRegisteredUsers();
 dpcRefreshSiteVisits();
}

function pageHome(){
  filter='all';
  return `
    ${renderPartnerCarousel()}
    ${searchMarkup()}
    <div id="dpcRegisteredUsers" class="dpc-active-users" role="status" aria-live="polite"><span class="dpc-active-dot"></span><span>Personnes inscrites : <strong>—</strong></span></div>
    <div id="dpcSiteVisits" class="dpc-active-users" role="status" aria-live="polite"><span class="dpc-active-dot"></span><span>Nombre de visites : <strong>—</strong></span></div>
    ${artistStripMarkup(true)}
    ${homePurchasedCarousel()}
    <section class="section home-music-section">
      <div class="head home-catalog-head">
        <div><span class="kicker">À explorer</span><h2>${selectedArtist?esc(selectedArtist):'Nos albums et singles'}</h2></div>
        <a href="#boutique">Tout voir</a>
      </div>
      <div id="homeGrid">${gridHTML(true)}</div>
    </section>`;
}
function pageShop(){
  const f=[['all','Tout'],['album','Albums'],['single','Singles'],['instrumental','Instrumentales']].map(([k,l])=>`<button class="filter" data-filter="${k}" aria-pressed="${filter===k}">${l}</button>`).join('');
  return `
    <section class="shop-intro">
      <div><p>Albums, singles et instrumentales</p></div>
      <span class="shop-catalog-count">${CATALOG.length} contenus</span>
    </section>
    ${searchMarkup()}
    <div class="filters shop-filters" role="group" aria-label="Filtrer le catalogue">${f}</div>
    ${artistStripMarkup(true)}
    <div class="shop-results-head"><h2>Catalogue musical</h2><span>Choisissez votre musique</span></div>
    <div id="grid">${gridHTML()}</div>`;
}
function pageLibrary(){
  const owned=CATALOG.filter(p=>isOwned(p.id));
  const albums=owned.filter(p=>p.type==='album');
  const singles=owned.filter(p=>p.type==='single');
  const instrumentals=owned.filter(p=>p.type==='instrumental');
  const favs=state.favorites.map(pid).filter(Boolean);
  const head='<section class="page-top library-hero"><span class="kicker">Votre espace musical</span><h1>Ma bibliothèque</h1><p class="lead">Vos achats et vos favoris, toujours à portée de main.</p><div class="library-summary"><span>♫</span><div><b>'+owned.length+' contenu'+(owned.length>1?'s':'')+'</b><small>'+albums.length+' album'+(albums.length>1?'s':'')+' · '+singles.length+' single'+(singles.length>1?'s':'')+' · '+instrumentals.length+' instrumental'+(instrumentals.length>1?'es':'')+'</small></div></div></section>';
  const activeAudio=$('#dpcAudio');
  const renderOwned=items=>items.length?'<div class="list library-list">'+items.map(p=>{
    const current=String(dpcCurrentProductId)===String(p.id)&&!!dpcQueue.length;
    const isPlaying=current&&activeAudio&&!activeAudio.paused;
    const downloaded=state.offline.some(x=>String(x)===String(p.id));
    return '<div class="row library-row" data-library-item data-library-search="'+esc((p.title+' '+p.artist).toLocaleLowerCase('fr'))+'">'+thumb(p)+'<div class="info"><b>'+esc(p.title)+'</b><span>'+esc(p.artist)+'</span><small class="offline-state">'+(downloaded?'Disponible sur cet appareil':'Écoute en ligne')+'</small></div><div class="library-actions"><a class="library-play'+(isPlaying?' is-playing':'')+'" href="#lecteur/'+p.id+'" aria-label="'+(isPlaying?'En écoute : ':'Écouter ')+esc(p.title)+'"><span aria-hidden="true">'+(isPlaying?'♫':'▶')+'</span> Écouter</a><button class="library-offline-btn" type="button" data-offline="'+p.id+'">'+(downloaded?'Retirer de cet appareil':'Activer hors connexion')+'</button></div></div>';
  }).join('')+'</div>':'<div class="library-empty-inline">Aucun contenu dans cette catégorie pour le moment.</div>';
  const empty='<div class="empty library-empty"><div class="ico">♫</div><h2>Votre bibliothèque vous attend</h2><p>Les albums et singles achetés apparaîtront ici. Découvrez les artistes et vos premières musiques.</p><a class="btn btn-primary" href="#boutique">Découvrir la musique</a></div>';
  const favHtml=favs.length?'<div class="list library-list">'+favs.map(p=>'<div class="row library-row" data-library-item data-library-search="'+esc((p.title+' '+p.artist).toLocaleLowerCase('fr'))+'">'+thumb(p)+'<div class="info"><b>'+esc(p.title)+'</b><span>'+esc(p.artist)+'</span><a class="link" href="#produit/'+p.id+'">Voir le titre</a></div><button class="favorite-btn" type="button" data-favorite="'+p.id+'" aria-pressed="true" aria-label="Retirer des favoris">♥</button></div>').join('')+'</div>':'<div class="library-empty-inline">Ajoutez des titres à vos favoris depuis la boutique pour les retrouver ici.</div>';
  const filters=[['all','Tout'],['album','Albums'],['single','Singles'],['instrumental','Instrumentales'],['favorite','Favoris']].map(([k,l],i)=>'<button type="button" class="library-filter" data-library-filter="'+k+'" aria-pressed="'+(i===0?'true':'false')+'">'+l+'</button>').join('');
  return head+'<section class="library-tools"><label class="library-search"><span aria-hidden="true">⌕</span><input id="librarySearch" type="search" placeholder="Rechercher dans ma bibliothèque" aria-label="Rechercher dans ma bibliothèque"></label><div class="library-filters" role="group" aria-label="Catégories de bibliothèque">'+filters+'</div></section>'
    +(owned.length?'<section class="library-section" data-library-section="album"><div class="head"><div><h2>Mes albums</h2><small>Vos albums achetés</small></div><span class="account-count">'+albums.length+'</span></div>'+renderOwned(albums)+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section><section class="library-section" data-library-section="single"><div class="head"><div><h2>Mes singles</h2><small>Vos titres achetés</small></div><span class="account-count">'+singles.length+'</span></div>'+renderOwned(singles)+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section><section class="library-section" data-library-section="instrumental"><div class="head"><div><h2>Mes instrumentales</h2><small>Vos beats achetés</small></div><span class="account-count">'+instrumentals.length+'</span></div>'+renderOwned(instrumentals)+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section>':'<section class="library-section">'+empty+'</section>')
    +'<section class="library-section" data-library-section="favorite"><div class="head"><div><h2>Mes favoris</h2><small>Les titres à retrouver facilement</small></div><span class="account-count">'+favs.length+'</span></div>'+favHtml+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section>';
}
function pageDetail(id){
  const p = pid(id); if (!p) return notFound();
  const owned = isOwned(p.id);
  const actions = !window.DPC_USER
    ? `<a class="btn btn-primary" href="#compte">Se connecter pour accéder</a>`
    : owned
      ? `<a class="btn btn-primary" href="#lecteur/${p.id}">Écouter</a>`
      : p.isFree
        ? `<button class="btn btn-primary" data-free-claim="${p.id}">Obtenir gratuitement</button>`
        : `<div class="dpc-purchase-actions detail-purchase-actions"><button class="btn btn-primary" data-buy-now="${p.id}">Acheter</button><button class="btn btn-vip" data-buy-vip="${p.id}">👑 Acheter VIP</button>${dpcIsMaliPaymentContext()?`<button class="btn btn-ghost" data-buy-manual="${p.id}" data-purchase-type="normal">Mobile Money Mali</button><button class="btn btn-ghost" data-buy-manual="${p.id}" data-purchase-type="vip">Mobile Money Mali VIP</button>`:""}<p class="purchase-payment-note">SASPay est proposé selon disponibilité. Au Mali, vous pouvez aussi payer par Orange Money, Wave ou Moov Money avec preuve et validation.</p></div>`;
  const trackRows=p.trackList?.length?p.trackList:[{title:p.title,number:1}];
  const tracks = trackRows.map((t,i)=>`<div class="track"><span class="n">${Number(t.number)||i+1}</span><span>${esc(t.title||('Piste '+(i+1)))}</span></div>`).join('');
  {
    const productTypeLabel = p.type === 'album' ? 'Album' : p.type === 'single' ? 'Single' : (p.type === 'instrumental' || p.type === 'beat') ? 'Instrumentale' : String(p.type||'Contenu').charAt(0).toUpperCase()+String(p.type||'Contenu').slice(1);
    const favoriteAction = window.DPC_USER
      ? `<button class="favorite-detail detail-single-favorite" type="button" data-favorite="${p.id}" aria-pressed="${state.favorites.includes(String(p.id))}">${state.favorites.includes(String(p.id)) ? "♥ Favori" : "♡ Ajouter aux favoris"}</button>`
      : '';
    return `
      <section class="detail detail-single" aria-label="Fiche produit">
        <div class="detail-single-top">
          <div class="detail-single-cover">
            ${cover(p)}
          </div>
          <div class="detail-single-info">
            <div class="detail-single-headingline">
              <span class="kicker">${productTypeLabel} · ${p.tracks} ${p.tracks > 1 ? 'titres' : 'titre'}</span>
              <div class="price-big">${owned ? '<span class="chip owned-label">Déjà acheté</span>' : priceHTML(p)}</div>
            </div>
            <h1>${esc(p.title)}</h1>
            <div class="detail-single-meta">
              <span class="meta-line">${esc(p.artist)}</span>
              <span class="detail-single-sales">♫ ${Number(p.salesCount||0)} achat(s)</span>
              <span class="detail-single-rating" id="reviewSummary">Chargement des avis…</span>
            </div>
          </div>
          <div class="detail-single-actions">
            ${favoriteAction}
            <div class="detail-single-primary">${actions}</div>
          </div>
        </div>
        <section class="detail-single-description" aria-label="Description">
          <h2>Description</h2>
          <p class="desc">${esc(p.desc)}</p>
        </section>
      </section>
      <section class="tracks-section detail-single-audio" aria-label="Aperçu audio">
        <div class="head"><h2>Aperçu audio</h2><span class="account-count">Après achat</span></div>
        <div class="tracks">${tracks}</div>
        <p class="sim-note">L’écoute est disponible après l’achat.</p>
      </section>
      <section class="reviews-section" id="reviewsSection" data-product-id="${esc(p.id)}">
        <div class="head"><h2>Avis des auditeurs</h2><span class="account-count" id="reviewCount">0 avis</span></div>
        <div id="reviewsList" class="reviews-list"><p class="lead">Chargement des commentaires…</p></div>
        ${window.DPC_USER && isOwned(p.id) ? `<form id="reviewForm" class="review-form"><h3>Votre avis compte</h3><label>Votre note</label><div class="rating-picker" role="radiogroup" aria-label="Note de 1 à 5">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="rating" value="${n}" ${n===5?'checked':''}><span aria-hidden="true">★</span></label>`).join('')}</div><label for="reviewComment">Votre commentaire</label><textarea id="reviewComment" name="comment" rows="4" minlength="3" maxlength="1200" required placeholder="Partagez votre expérience avec les autres auditeurs…"></textarea><button class="btn btn-primary" type="submit">Publier mon avis</button></form>` : `<p class="notice">${window.DPC_USER ? 'Achetez ce titre pour pouvoir laisser une note et un commentaire.' : 'Connectez-vous et achetez ce titre pour laisser un avis.'}</p>`}
      </section>`;
  }
  return `
    <section class="detail">
      <div>${cover(p)}</div>
      <div>
        <span class="kicker">${p.type === 'album' ? 'Album' : 'Single'} · ${p.tracks} ${p.tracks > 1 ? 'titres' : 'titre'}</span>
        <h1>${esc(p.title)}</h1>
        <div class="meta-line">${esc(p.artist)}</div>
        ${window.DPC_USER ? `<button class="favorite-detail" type="button" data-favorite="${p.id}" aria-pressed="${state.favorites.includes(String(p.id))}">${state.favorites.includes(String(p.id)) ? "♥ Retirer des favoris" : "♡ Ajouter aux favoris"}</button>` : ''}
        <div class="price-big">${owned ? '<span class="chip owned-label">Déjà acheté</span>' : priceHTML(p)}</div>
        <div class="product-social-proof"><span>♫ ${Number(p.salesCount||0)} achat(s)</span><span id="reviewSummary">Chargement des avis…</span></div>
        <div class="actions">${actions}<a class="btn btn-ghost" href="#boutique">Retour</a></div>
        <p class="desc">${esc(p.desc)}</p>
      </div>
    </section>
    <section class="tracks-section" aria-label="Contenu">
      <div class="tracks" style="margin-top:28px">${tracks}</div>
      <p class="sim-note">L’écoute est disponible après l’achat.</p>
    </section>
    <section class="reviews-section" id="reviewsSection" data-product-id="${esc(p.id)}">
      <div class="head"><h2>Avis des auditeurs</h2><span class="account-count" id="reviewCount">0 avis</span></div>
      <div id="reviewsList" class="reviews-list"><p class="lead">Chargement des commentaires…</p></div>
      ${window.DPC_USER && isOwned(p.id) ? `<form id="reviewForm" class="review-form"><h3>Votre avis compte</h3><label>Votre note</label><div class="rating-picker" role="radiogroup" aria-label="Note de 1 à 5">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="rating" value="${n}" ${n===5?'checked':''}><span aria-hidden="true">★</span></label>`).join('')}</div><label for="reviewComment">Votre commentaire</label><textarea id="reviewComment" name="comment" rows="4" minlength="3" maxlength="1200" required placeholder="Partagez votre expérience avec les autres auditeurs…"></textarea><button class="btn btn-primary" type="submit">Publier mon avis</button></form>` : `<p class="notice">${window.DPC_USER ? 'Achetez ce titre pour pouvoir laisser une note et un commentaire.' : 'Connectez-vous et achetez ce titre pour laisser un avis.'}</p>`}
    </section>`;
}

async function loadProductReviews(productId){
  if(!DPC) return;
  const section=$('#reviewsSection'); if(!section || section.dataset.productId!==String(productId)) return;
  const [rr,me]=await Promise.all([
    DPC.from('product_reviews').select('id,user_id,rating,comment,created_at').eq('product_id',productId).order('created_at',{ascending:false}),
    window.DPC_USER ? DPC.from('product_reviews').select('id,rating,comment').eq('product_id',productId).eq('user_id',window.DPC_USER.id).maybeSingle() : Promise.resolve({data:null})
  ]);
  if(rr.error){$('#reviewsList').innerHTML='<p class="notice">Les avis ne sont pas disponibles pour le moment.</p>';$('#reviewSummary').textContent='Avis indisponibles';return;}
  const rows=rr.data||[], avg=rows.length?rows.reduce((a,x)=>a+x.rating,0)/rows.length:0;
  $('#reviewSummary').innerHTML=rows.length?'★ '+avg.toFixed(1).replace('.',',')+'/5':'Aucune note';
  $('#reviewCount').textContent=rows.length+' avis';
  $('#reviewsList').innerHTML=rows.length?rows.map(x=>'<article class="review-item"><div class="review-top"><strong>Auditeur vérifié</strong><span class="review-stars" aria-label="'+x.rating+' sur 5">'+('★'.repeat(x.rating))+('☆'.repeat(5-x.rating))+'</span></div><p>'+esc(x.comment)+'</p><small>'+new Date(x.created_at).toLocaleDateString('fr-FR')+'</small></article>').join(''):'<p class="lead">Soyez le premier à partager votre avis après votre achat.</p>';
  const form=$('#reviewForm'); if(form && me.data){form.rating.value=String(me.data.rating);form.comment.value=me.data.comment;}
}
function pagePlayer(id){
  const p = pid(id);
  if (!p) return notFound();
  if (!isOwned(p.id)) return `<div class="empty"><div class="ico">🔒</div><h2>Réservé aux acheteurs</h2><p>Achetez ce contenu pour le retrouver dans votre bibliothèque.</p><a class="btn btn-primary" href="#produit/${p.id}">Voir la fiche</a></div>`;
  return `<section class="full-player-page" aria-label="Lecteur musical"><div class="full-player-top"><a class="full-player-back" href="#bibliotheque" aria-label="Retour à la bibliothèque">‹ <span>Bibliothèque</span></a><span>LECTEUR</span><button type="button" class="full-player-collapse" data-player-collapse aria-label="Réduire le lecteur">⌄</button></div><section class="player-panel full-player-panel" id="playerContent" data-product-id="${esc(p.id)}"><div class="player-loading"><span class="ico">♫</span><p>Préparation de votre écoute sécurisée…</p></div></section><p class="full-player-security">Écoute sécurisée · Réservée aux acheteurs</p></section>`;
}

let dpcAutoPlayerKey=null,dpcAutoPlayerLoading=false,dpcLastPositionSave=0,dpcShuffleEnabled=false;
function dpcPlaybackStorageKey(){
  return 'dpc_playback_'+(window.DPC_USER?.id||'');
}
function saveDpcPlayback(force=false){
  const audio=$('#dpcAudio'),track=dpcQueue[dpcQueueIndex];
  if(!audio||!track||!window.DPC_USER)return;
  const now=Date.now();
  if(!force&&now-dpcLastPositionSave<1500)return;
  dpcLastPositionSave=now;
  store.set(dpcPlaybackStorageKey(),{
    trackId:String(track.id),productId:String(track.productId||dpcCurrentProductId),
    currentTime:Number.isFinite(audio.currentTime)?Math.max(0,audio.currentTime):0,
    savedAt:now
  });
}

/* ---------- Téléchargement hors connexion chiffré ---------- */
const DPC_OFFLINE_DB='dpc-offline-v1';
function openDpcOfflineDB(){
  return new Promise((resolve,reject)=>{
    if(!('indexedDB' in window))return reject(new Error('Le stockage privé hors connexion n’est pas pris en charge.'));
    const request=indexedDB.open(DPC_OFFLINE_DB,1);
    request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('tracks'))db.createObjectStore('tracks',{keyPath:'key'});if(!db.objectStoreNames.contains('keys'))db.createObjectStore('keys',{keyPath:'key'});};
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error('Stockage indisponible.'));
  });
}
async function dpcOfflineRequest(storeName,mode,operation){
  const db=await openDpcOfflineDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,mode),store=tx.objectStore(storeName);let result;
    let request;try{request=operation(store);}catch(error){db.close();reject(error);return;}
    request.onsuccess=()=>{result=request.result;};
    request.onerror=()=>{db.close();reject(request.error||new Error('Erreur de stockage.'));};
    tx.oncomplete=()=>{db.close();resolve(result);};
    tx.onerror=()=>{db.close();reject(tx.error||new Error('Erreur de stockage.'));};
    tx.onabort=()=>{db.close();reject(tx.error||new Error('Écriture interrompue.'));};
  });
}
const dpcOfflineGet=(name,key)=>dpcOfflineRequest(name,'readonly',s=>s.get(key));
const dpcOfflinePut=(name,value)=>dpcOfflineRequest(name,'readwrite',s=>s.put(value));
const dpcOfflineAll=name=>dpcOfflineRequest(name,'readonly',s=>s.getAll());
const dpcOfflineDelete=(name,key)=>dpcOfflineRequest(name,'readwrite',s=>s.delete(key));
async function getDpcOfflineKey(uid){
  const keyId='user:'+uid;let saved=await dpcOfflineGet('keys',keyId);
  if(saved?.cryptoKey)return saved.cryptoKey;
  const cryptoKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  await dpcOfflinePut('keys',{key:keyId,cryptoKey});
  return cryptoKey;
}
async function getDpcOfflineRecords(uid,productId){
  const rows=await dpcOfflineAll('tracks');
  return rows.filter(x=>x.userId===uid&&(!productId||String(x.productId)===String(productId)));
}
async function dpcOfflineProductIds(uid){
  const rows=await getDpcOfflineRecords(uid);
  return [...new Set(rows.map(x=>String(x.productId)))];
}
async function dpcOfflineObjectUrl(track){
  if(track._offlineUrl)return track._offlineUrl;
  const uid=window.DPC_USER?.id;if(!uid)throw new Error('Reconnectez-vous au compte acheteur.');
  const record=await dpcOfflineGet('tracks',uid+':'+track.id);
  if(!record)throw new Error('Ce titre n’est pas téléchargé sur cet appareil.');
  const key=await getDpcOfflineKey(uid);
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv},key,record.cipher);
  track._offlineUrl=URL.createObjectURL(new Blob([clear],{type:record.mime||'audio/mpeg'}));
  track.offline=true;return track._offlineUrl;
}
async function refreshDpcOfflineProducts(){
  if(!window.DPC_USER)return;
  try{state.offline=await dpcOfflineProductIds(window.DPC_USER.id);persist();}catch(error){console.warn('Bibliothèque hors connexion :',error);}
}
async function removeDpcOfflineProduct(productId,button){
  if(!window.DPC_USER)return toast('Connectez-vous au compte acheteur.');
  if(button)button.disabled=true;
  try{
    const uid=window.DPC_USER.id,records=await getDpcOfflineRecords(uid,productId);
    for(const record of records)await dpcOfflineDelete('tracks',record.key);
    state.offline=await dpcOfflineProductIds(uid);persist();
    await recordDpcActivity('offline_download_removed',productId,null,{device:'pwa'});
    toast('Téléchargement retiré de cet appareil.');render();
  }catch(error){if(button)button.disabled=false;toast(error.message||'Suppression impossible.');}
}

async function recordDpcActivity(eventType,productId,trackId=null,details={}){
  try{if(!DPC||!window.DPC_USER?.id)return;await DPC.from('dpc_user_activity').insert({user_id:window.DPC_USER.id,event_type:eventType,product_id:productId||null,track_id:trackId||null,details});}catch(error){console.warn('DPC activity log unavailable:',error);}
}
async function downloadDpcProductOffline(productId,button){
  if(!DPC||!window.DPC_USER)return toast('Connectez-vous pour télécharger vos achats.');
  if(!isOwned(productId))return toast('Ce téléchargement est réservé aux acheteurs.');
  if(!navigator.onLine)return toast('Connectez-vous à Internet pour télécharger cette musique.');
  if(button){button.disabled=true;button.textContent='Préparation…';}
  try{
    const uid=window.DPC_USER.id;
    const purchase=await DPC.from('purchases').select('id').eq('user_id',uid).eq('product_id',productId).maybeSingle();
    if(purchase.error||!purchase.data)throw new Error('Achat non vérifié. Reconnectez-vous à Internet.');
    const result=await DPC.from('tracks').select('id,title,track_number,product_id').eq('product_id',productId).order('track_number',{ascending:true});
    if(result.error||!result.data?.length)throw new Error('Aucun fichier audio disponible pour ce contenu.');
    if(navigator.storage?.persist)await navigator.storage.persist().catch(()=>false);
    const estimate=await navigator.storage?.estimate?.().catch(()=>null);
    const existing=await getDpcOfflineRecords(uid,productId);
    const already=new Set(existing.map(x=>String(x.trackId)));
    const tracks=result.data.filter(x=>!already.has(String(x.id)));
    if(!tracks.length){state.offline=await dpcOfflineProductIds(uid);persist();toast('Cette musique est déjà disponible hors connexion.');if(button){button.disabled=false;}render();return;}
    const expected=Number(estimate?.quota||0)-Number(estimate?.usage||0);
    if(expected>0&&expected<8*1024*1024)throw new Error('Espace de stockage insuffisant sur le téléphone.');
    const key=await getDpcOfflineKey(uid),product=pid(productId);let saved=0;
    for(let i=0;i<tracks.length;i++){
      const track=tracks[i];
      if(button)button.textContent='Préparation hors connexion '+(i+1)+'/'+tracks.length+'…';
      const grant=await DPC.functions.invoke('dpc-audio-stream',{body:{action:'create',track_id:track.id}});
      if(grant.error||!grant.data?.stream_url)throw new Error('Le serveur n’a pas autorisé le téléchargement de '+(track.title||'la piste')+'.');
      const response=await fetch(grant.data.stream_url,{method:'GET',cache:'no-store',credentials:'omit'});
      if(!response.ok)throw new Error('Téléchargement interrompu ('+response.status+'). Réessayez avec une meilleure connexion.');
      const expectedBytes=Number(response.headers.get('Content-Length')||0),storageNow=await navigator.storage?.estimate?.().catch(()=>null),freeBytes=Number(storageNow?.quota||0)-Number(storageNow?.usage||0);
      if(expectedBytes&&freeBytes>0&&freeBytes<expectedBytes+5*1024*1024)throw new Error('Espace insuffisant pour enregistrer cette piste. Libérez de la mémoire puis réessayez.');
      const mime=response.headers.get('Content-Type')||'audio/mpeg';
      if(!mime.toLowerCase().startsWith('audio/')&&!mime.toLowerCase().includes('octet-stream'))throw new Error('Le serveur n’a pas renvoyé un fichier audio valide.');
      const bytes=await response.arrayBuffer();
      if(!bytes.byteLength)throw new Error('Le fichier audio reçu est vide.');
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes);
      await dpcOfflinePut('tracks',{key:uid+':'+track.id,userId:uid,trackId:String(track.id),productId:String(productId),title:track.title||product?.title||'Musique',productTitle:product?.title||'Musique',artist:product?.artist||'',trackNumber:Number(track.track_number)||1,mime,iv,cipher,size:bytes.byteLength,savedAt:Date.now()});
      saved++;
    }
    state.offline=await dpcOfflineProductIds(uid);persist();
    await recordDpcActivity('offline_download_completed',productId,null,{tracks_count:saved,device:'pwa'});
    toast(saved+' piste(s) enregistrée(s) dans cet appareil. Écoute hors connexion activée.');
    render();
  }catch(error){console.error('Préparation hors connexion :',error);toast(error.message||'Téléchargement impossible.');if(button){button.disabled=false;button.textContent=state.offline.includes(String(productId))?'Retirer de cet appareil':'Activer hors connexion';}}
}
async function loadOfflinePlayerTracks(productId,host){
  const uid=window.DPC_USER?.id;if(!uid)return false;
  try{
    const records=await getDpcOfflineRecords(uid,productId);
    const allowed=records.filter(x=>isOwned(x.productId));
    if(!allowed.length){
      if(host)host.innerHTML='<div class="empty"><h2>Aucune musique disponible hors connexion</h2><p>Activez d’abord l’écoute hors connexion depuis votre bibliothèque lorsque vous avez Internet.</p></div>';
      return false;
    }
    allowed.sort((a,b)=>Number(a.trackNumber)-Number(b.trackNumber));
    // Ne déchiffre pas tout l'album d'un coup : chaque piste est préparée
    // uniquement lorsqu'elle devient la piste active, pour limiter la RAM mobile.
    const queue=allowed.map(record=>({
      id:String(record.trackId),productId:String(record.productId),
      productTitle:record.productTitle,artist:record.artist,title:record.title,
      track_number:record.trackNumber,offline:true,playUrl:null,_offlineUrl:null
    }));
    if(!queue.length)return false;
    const audio=$('#dpcAudio');if(audio){saveDpcPlayback(true);audio.pause();}
    const saved=store.get(dpcPlaybackStorageKey(),null);dpcQueue=queue;
    const savedIndex=saved?.trackId?dpcQueue.findIndex(t=>String(t.id)===String(saved.trackId)):-1;
    const targetIndex=savedIndex>=0?savedIndex:0;
    const resumeAt=savedIndex>=0?Math.max(0,Number(saved?.currentTime)||0):0;
    dpcCurrentProductId=dpcQueue[targetIndex].productId;dpcPlayerMinimized=true;
    await playDpcTrack(targetIndex,false,resumeAt);
    if(host)renderPlayerQueue(host);showPersistentPlayer();return true;
  }catch(error){
    console.error('Lecture hors connexion :',error);
    if(host)host.innerHTML='<div class="empty"><h2>Lecture hors connexion impossible</h2><p>Reconnectez-vous puis réessayez de télécharger ce titre.</p></div>';
    return false;
  }
}

async function loadPlayerTracks(productId, automatic=false){
  const host=$('#playerContent');
  if((!automatic && (!host || host.dataset.productId!==String(productId))) || !DPC || !window.DPC_USER)return;
  const uid=window.DPC_USER.id;
  const activeElement=$('#dpcAudio');
  if(!navigator.onLine)return loadOfflinePlayerTracks(productId,host);
  // Réutilise la file active : ne recharge jamais une piste déjà en cours de lecture.
  const existingIndex=dpcQueue.findIndex(t=>String(t.productId)===String(productId));
  if(existingIndex>=0&&activeElement&&activeElement.src&&dpcQueue.length){
    if(String(dpcQueue[dpcQueueIndex]?.productId)!==String(productId))await playDpcTrack(existingIndex,true);
    if(host)renderPlayerQueue(host);
    showPersistentPlayer();
    return;
  }
  if(host)host.innerHTML='<div class="player-loading"><span class="ico">♫</span><p>Préparation de votre bibliothèque musicale…</p></div>';
  const owned=await DPC.from('purchases').select('product_id').eq('user_id',uid);
  if(owned.error){const offlineLoaded=await loadOfflinePlayerTracks(productId,host);if(!offlineLoaded&&host)host.innerHTML='<div class="empty"><h2>Bibliothèque indisponible</h2><p>Impossible de vérifier vos achats. Téléchargez vos titres lorsque vous avez une connexion.</p></div>';return;}
  const productIds=[...new Set((owned.data||[]).map(x=>String(x.product_id)))];
  if(!productIds.includes(String(productId))){if(host)host.innerHTML='<div class="empty"><h2>Achat non vérifié</h2><p>Ce contenu ne figure pas dans votre bibliothèque.</p></div>';return;}
  const result=await DPC.from('tracks').select('id,title,track_number,product_id').in('product_id',productIds).order('track_number',{ascending:true});
  if(result.error){const offlineLoaded=await loadOfflinePlayerTracks(productId,host);if(!offlineLoaded&&host)host.innerHTML='<div class="empty"><h2>Lecture indisponible</h2><p>Impossible de charger les pistes audio. Vérifiez votre connexion ou téléchargez ce titre à l’avance.</p></div>';return;}
  const allTracks=(result.data||[]).sort((x,y)=>{
    const px=CATALOG.findIndex(p=>String(p.id)===String(x.product_id));
    const py=CATALOG.findIndex(p=>String(p.id)===String(y.product_id));
    return px-py || Number(x.track_number||0)-Number(y.track_number||0);
  });
  if(!allTracks.length){if(host)host.innerHTML='<div class="empty"><h2>Aucun fichier audio</h2><p>Votre bibliothèque ne contient pas encore de piste disponible.</p></div>';return;}
  const secured=[];
  for(const track of allTracks){
    const product=pid(track.product_id);
    const localRecord=await dpcOfflineGet('tracks',uid+':'+track.id).catch(()=>null);
    if(!navigator.onLine&&localRecord){const localTrack={...track,productId:String(track.product_id),productTitle:product?.title||localRecord.productTitle||'Musique',artist:product?.artist||localRecord.artist||'',offline:true};try{localTrack.playUrl=await dpcOfflineObjectUrl(localTrack);secured.push(localTrack);}catch(error){console.warn('Piste hors connexion illisible:',error);}continue;}
    const grant=await DPC.functions.invoke('dpc-audio-stream',{body:{action:'create',track_id:track.id}});
    if(grant.error || !grant.data?.stream_url){console.warn('Accès audio refusé:',grant.error||grant.data);if(localRecord){const localTrack={...track,productId:String(track.product_id),productTitle:product?.title||localRecord.productTitle||'Musique',artist:product?.artist||localRecord.artist||'',offline:true};try{localTrack.playUrl=await dpcOfflineObjectUrl(localTrack);secured.push(localTrack);}catch{}}continue;}
    secured.push({...track,productId:String(track.product_id),productTitle:product?.title||'Musique',artist:product?.artist||'',playUrl:grant.data.stream_url});
  }
  if(!secured.length){const offlineLoaded=await loadOfflinePlayerTracks(productId,host);if(!offlineLoaded&&host)host.innerHTML='<div class="empty"><h2>Lecture sécurisée indisponible</h2><p>Le serveur n’a autorisé aucune piste. Réessayez dans un instant.</p></div>';return;}
  const audio=$('#dpcAudio');
  // Sauvegarde l'ancien lecteur avant de remplacer sa file (notamment après un retour navigateur).
  if(audio){saveDpcPlayback(true);audio.pause();}
  const saved=store.get(dpcPlaybackStorageKey(),null);
  dpcQueue=secured;
  const savedIndex=saved?.trackId?dpcQueue.findIndex(t=>String(t.id)===String(saved.trackId)):-1;
  dpcQueueIndex=savedIndex>=0?savedIndex:Math.max(0,dpcQueue.findIndex(t=>String(t.productId)===String(saved?.productId||productId)));
  dpcCurrentProductId=dpcQueue[dpcQueueIndex].productId;
  dpcPlayerMinimized=true;
  if(audio){
    const resumeAt=savedIndex>=0&&Number.isFinite(Number(saved?.currentTime))?Math.max(0,Number(saved.currentTime)):0;
    audio.src=dpcQueue[dpcQueueIndex].playUrl;
    audio.addEventListener('loadedmetadata',function restoreDpcPosition(){
      audio.removeEventListener('loadedmetadata',restoreDpcPosition);
      if(resumeAt>0&&Number.isFinite(audio.duration))audio.currentTime=Math.min(resumeAt,Math.max(0,audio.duration-0.5));
      saveDpcPlayback(true);
      updatePersistentPlayer();
    },{once:true});
    audio.load();
  }
  if(host)renderPlayerQueue(host);
  showPersistentPlayer();
}
function renderPlayerQueue(host){
  const track=dpcQueue[dpcQueueIndex];
  const p=pid(track?.productId||dpcCurrentProductId);
  if(!p || !dpcQueue.length)return;
  dpcCurrentProductId=String(track.productId||dpcCurrentProductId);
  const audio=$('#dpcAudio'),duration=Number.isFinite(audio?.duration)?audio.duration:0,elapsed=audio?.currentTime||0;
  host.innerHTML='<div class="full-player-art">'+cover(p)+'</div>'+
    '<div class="full-player-info"><span class="full-player-kicker">'+esc(track.productTitle||p.title)+'</span><h1 id="fullPlayerTitle">'+esc(track.title||p.title)+'</h1><p id="fullPlayerArtist">'+esc(track.artist||p.artist)+'</p>'+
    '<div class="full-player-progress"><input id="fullPlayerSeek" type="range" min="0" max="1000" value="'+Math.round(elapsed*10)+'" step="1" aria-label="Position dans le morceau" '+(!duration?'disabled':'')+'><div class="full-player-times"><span id="fullPlayerElapsed">'+formatPlayerTime(elapsed)+'</span><span id="fullPlayerDuration">'+formatPlayerTime(duration)+'</span></div></div>'+
    '<div class="full-player-controls"><button type="button" data-player-shuffle aria-label="Lecture aléatoire" aria-pressed="'+String(dpcShuffleEnabled)+'" class="'+(dpcShuffleEnabled?'is-active':'')+'">⤨</button><button type="button" data-player-prev aria-label="Titre précédent">|‹</button><button type="button" id="fullPlayerPlay" data-player-play aria-label="'+(audio?.paused?'Lecture':'Pause')+'">'+(audio?.paused?'▶':'Ⅱ')+'</button><button type="button" data-player-next aria-label="Titre suivant">›|</button><button type="button" data-player-repeat aria-label="Mode répétition" aria-pressed="'+String(dpcRepeatMode!=='off')+'">'+(dpcRepeatMode==='one'?'↻¹':'↻')+'</button></div>'+
    '<div class="full-player-queue-menu">'+
    '<button type="button" class="full-player-queue-toggle" data-player-queue-toggle aria-expanded="'+String(dpcQueueMenuOpen)+'"><span>☷ Liste de lecture</span><span class="full-player-queue-menu-meta">'+dpcQueue.length+' sons · '+String(dpcQueueIndex+1)+' / '+dpcQueue.length+' <b aria-hidden="true">'+(dpcQueueMenuOpen?'⌃':'⌄')+'</b></span></button>'+
    '<div class="player-track-list" '+(dpcQueueMenuOpen?'':'hidden')+'><div class="player-track-list-head"><span>À suivre</span><button type="button" data-player-queue-toggle aria-label="Réduire la liste de lecture">Réduire <b aria-hidden="true">⌄</b></button></div>'+dpcQueue.map((t,i)=>'<button type="button" class="player-track '+(i===dpcQueueIndex?'active':'')+'" data-player-track="'+i+'"><span class="player-track-number">'+String(i+1).padStart(2,'0')+'</span><span><b>'+esc(t.title||('Piste '+(i+1)))+'</b><small>'+esc((t.productTitle?t.productTitle+' · ':'')+(t.artist||''))+'</small></span><span>'+(i===dpcQueueIndex&&!audio?.paused?'<span class="player-track-spectrum" role="img" aria-label="Lecture en cours"><i></i><i></i><i></i><i></i><i></i></span>':'▶')+'</span></button>').join('')+'</div></div></div>';
  host._tracks=dpcQueue;
}
function showPersistentPlayer(){
  const dock=$('#persistentPlayer'),audio=$('#dpcAudio');
  if(!dock||!audio||!dpcQueue.length)return;
  dock.hidden=currentRoute().name==='lecteur';
  dock.classList.toggle('is-minimized',dpcPlayerMinimized);
  updatePersistentPlayer();
}
function formatPlayerTime(value){
  if(!Number.isFinite(value)||value<0)return '0:00';
  const n=Math.floor(value),h=Math.floor(n/3600),m=Math.floor((n%3600)/60),s=n%60;
  return h? h+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0'):m+':'+String(s).padStart(2,'0');
}
function updatePersistentPlayer(){
  const dock=$('#persistentPlayer'),audio=$('#dpcAudio'),track=dpcQueue[dpcQueueIndex],p=pid(track?.productId||dpcCurrentProductId);
  if(!dock||!audio||!track||!p)return;
  dock.hidden=currentRoute().name==='lecteur';
  dock.classList.toggle('is-minimized',dpcPlayerMinimized);
  dpcCurrentProductId=String(track.productId||dpcCurrentProductId);
  $('#persistentPlayerTitle').textContent=(track.productTitle?track.productTitle+' — ':'')+(track.title||p.title);
  $('#persistentPlayerArtist').textContent=(track.artist||p.artist)+' · DELIVREPARCHRIST';
  const cover=$('#persistentPlayerCover'),coverUrl=artworkUrl(p);
  if(cover&&cover.getAttribute('src')!==coverUrl)cover.src=coverUrl;
  if($('#persistentPlayerStatus'))$('#persistentPlayerStatus').textContent=(audio.paused?'En pause':'Lecture en cours')+' · '+(dpcQueueIndex+1)+'/'+dpcQueue.length;
  const playBtn=$('#persistentPlayerPlay');
  if(playBtn){playBtn.textContent=audio.paused?'▶':'Ⅱ';playBtn.setAttribute('aria-label',audio.paused?'Lecture':'Pause');}
  const duration=Number.isFinite(audio.duration)?audio.duration:0,elapsed=audio.currentTime||0;
  const seek=$('#playerSeek');
  if(seek){seek.max=String(Math.max(1,Math.round(duration*10)));if(document.activeElement!==seek)seek.value=String(Math.min(Number(seek.max),Math.round(elapsed*10)));seek.disabled=!duration;}
  if($('#playerElapsed'))$('#playerElapsed').textContent=formatPlayerTime(elapsed);
  if($('#playerDuration'))$('#playerDuration').textContent=formatPlayerTime(duration);
  document.querySelectorAll('[data-player-track]').forEach((b,i)=>b.classList.toggle('active',i===dpcQueueIndex));
  if($('#playerTrackTitle'))$('#playerTrackTitle').textContent=track.title||p.title;
  const fullSeek=$('#fullPlayerSeek');
  if(fullSeek){fullSeek.max=String(Math.max(1,Math.round(duration*10)));if(document.activeElement!==fullSeek)fullSeek.value=String(Math.min(Number(fullSeek.max),Math.round(elapsed*10)));fullSeek.disabled=!duration;}
  if($('#fullPlayerElapsed'))$('#fullPlayerElapsed').textContent=formatPlayerTime(elapsed);
  if($('#fullPlayerDuration'))$('#fullPlayerDuration').textContent=formatPlayerTime(duration);
  const fullPlay=$('#fullPlayerPlay');
  if(fullPlay){fullPlay.textContent=audio.paused?'▶':'Ⅱ';fullPlay.setAttribute('aria-label',audio.paused?'Lecture':'Pause');}
  document.querySelectorAll('[data-player-shuffle]').forEach(b=>{b.classList.toggle('is-active',dpcShuffleEnabled);b.setAttribute('aria-pressed',String(dpcShuffleEnabled));});
  const fullRepeat=document.querySelector('.full-player-controls [data-player-repeat]');
  if(fullRepeat){fullRepeat.textContent=dpcRepeatMode==='one'?'↻¹':'↻';fullRepeat.setAttribute('aria-pressed',String(dpcRepeatMode!=='off'));}
  const repeat=$('#playerRepeat');
  if(repeat){repeat.textContent=dpcRepeatMode==='one'?'↻¹':dpcRepeatMode==='all'?'↻':'↻';repeat.setAttribute('aria-label',dpcRepeatMode==='one'?'Répéter ce titre':dpcRepeatMode==='all'?'Répéter la file':'Répétition désactivée');repeat.setAttribute('aria-pressed',String(dpcRepeatMode!=='off'));}
  if(navigator.mediaSession && typeof MediaMetadata!=='undefined'){
    navigator.mediaSession.metadata=new MediaMetadata({title:track.title||p.title,artist:track.artist||p.artist,album:track.productTitle||'DELIVREPARCHRIST',artwork:[{src:coverUrl,sizes:'512x512',type:'image/jpeg'}]});
    navigator.mediaSession.playbackState=audio.paused?'paused':'playing';
  }
}
async function playDpcTrack(index,autoplay=true,resumeAt=null){
  dpcQueueMenuOpen=false;
  const audio=$('#dpcAudio');
  if(!audio||!dpcQueue.length)return;
  const previousTrack=dpcQueue[dpcQueueIndex];
  audio.pause();
  dpcQueueIndex=(index+dpcQueue.length)%dpcQueue.length;
  const track=dpcQueue[dpcQueueIndex];
  dpcCurrentProductId=String(track.productId||dpcCurrentProductId);
  try{
    if(track.offline&&!track.playUrl)track.playUrl=await dpcOfflineObjectUrl(track);
    if(!track.playUrl)throw new Error('Fichier audio indisponible sur cet appareil.');
    if(previousTrack&&previousTrack!==track&&previousTrack.offline&&previousTrack._offlineUrl){
      URL.revokeObjectURL(previousTrack._offlineUrl);
      previousTrack._offlineUrl=null;
      previousTrack.playUrl=null;
    }
    audio.src=track.playUrl;
    if(resumeAt!==null){
      audio.addEventListener('loadedmetadata',function restoreOfflinePosition(){
        audio.removeEventListener('loadedmetadata',restoreOfflinePosition);
        if(Number.isFinite(audio.duration)&&audio.duration>0){
          audio.currentTime=Math.min(Math.max(0,Number(resumeAt)||0),Math.max(0,audio.duration-0.5));
        }
        updatePersistentPlayer();
      },{once:true});
    }
    audio.load();
    saveDpcPlayback(true);
    updatePersistentPlayer();
    if(autoplay){try{await audio.play();}catch(e){toast('Touchez Lecture pour démarrer le titre.');}}
    const host=$('#playerContent');if(host)renderPlayerQueue(host);
  }catch(error){
    console.error('Préparation de la piste audio :',error);
    toast(error.message||'Lecture impossible sur cet appareil.');
  }
}
function playPreviousTrack(){
  const audio=$('#dpcAudio');
  if(!audio||!dpcQueue.length)return;
  if(audio.currentTime>3){audio.currentTime=0;return;}
  return playDpcTrack(dpcQueueIndex-1,true);
}
function playNextTrack(){
  if(!dpcQueue.length)return;
  if(dpcShuffleEnabled&&dpcQueue.length>1){
    let next=dpcQueueIndex;while(next===dpcQueueIndex)next=Math.floor(Math.random()*dpcQueue.length);
    return playDpcTrack(next,true);
  }
  return playDpcTrack(dpcQueueIndex+1,true);
}
function toggleDpcShuffle(){
  dpcShuffleEnabled=!dpcShuffleEnabled;updatePersistentPlayer();
  const host=$('#playerContent');if(host)renderPlayerQueue(host);
  toast(dpcShuffleEnabled?'Lecture aléatoire activée':'Lecture aléatoire désactivée');
}
function cycleRepeatMode(){
  dpcRepeatMode=dpcRepeatMode==='off'?'all':dpcRepeatMode==='all'?'one':'off';
  updatePersistentPlayer();
  toast(dpcRepeatMode==='all'?'Lecture en boucle de la bibliothèque':dpcRepeatMode==='one'?'Répétition du titre':'Lecture sans boucle');
}
async function refreshDpcPlayback(){
  if(dpcQueue[dpcQueueIndex]?.offline){toast('Lecture hors connexion.');return;}
  if(dpcRefreshing||!DPC||!window.DPC_USER||!dpcQueue[dpcQueueIndex])return;
  dpcRefreshing=true;
  const audio=$('#dpcAudio'),track=dpcQueue[dpcQueueIndex],wasPlaying=!audio.paused,at=audio.currentTime||0;
  try{
    const grant=await DPC.functions.invoke('dpc-audio-stream',{body:{action:'create',track_id:track.id}});
    if(grant.error||!grant.data?.stream_url)throw grant.error||new Error('Autorisation de lecture indisponible');
    track.playUrl=grant.data.stream_url;
    audio.src=track.playUrl;
    audio.load();
    audio.addEventListener('loadedmetadata',async function restore(){
      audio.removeEventListener('loadedmetadata',restore);
      try{audio.currentTime=at;}catch{}
      if(wasPlaying)try{await audio.play();}catch{}
    },{once:true});
  }catch(e){console.warn('Renouvellement de lecture impossible',e);const offlineLoaded=await loadOfflinePlayerTracks(track.productId,$('#playerContent'));if(!offlineLoaded)toast('Connexion perdue. Ce titre n’est pas téléchargé sur cet appareil.');}
  finally{dpcRefreshing=false;}
}
function setupPersistentPlayer(){
  const audio=$('#dpcAudio');
  if(!audio||audio.dataset.bound)return;
  audio.dataset.bound='1';
  audio.addEventListener('play',()=>{saveDpcPlayback(true);updatePersistentPlayer();const t=dpcQueue[dpcQueueIndex];if(t)recordDpcActivity('playback_started',t.productId,t.id,{offline:!!t.offline,title:t.title||''});});
  audio.addEventListener('pause',()=>{saveDpcPlayback(true);updatePersistentPlayer();});
  audio.addEventListener('ended',()=>{
    if(dpcRepeatMode==='one'){audio.currentTime=0;audio.play().catch(()=>{});return;}
    if(dpcQueueIndex<dpcQueue.length-1 || dpcRepeatMode==='all')playNextTrack();
    else updatePersistentPlayer();
  });
  audio.addEventListener('error',()=>{if(dpcQueue.length&&!dpcQueue[dpcQueueIndex]?.offline)refreshDpcPlayback();});
  audio.addEventListener('timeupdate',()=>{
    saveDpcPlayback(false);
    updatePersistentPlayer();
    if(navigator.mediaSession?.setPositionState && Number.isFinite(audio.duration) && audio.duration>0){
      try{navigator.mediaSession.setPositionState({duration:audio.duration,playbackRate:audio.playbackRate,position:Math.min(audio.currentTime,audio.duration)});}catch{}
    }
  });
  audio.addEventListener('loadedmetadata',updatePersistentPlayer);
  audio.addEventListener('durationchange',updatePersistentPlayer);
  if(navigator.mediaSession){
    const actions={play:()=>audio.play().catch(()=>{}),pause:()=>audio.pause(),previoustrack:playPreviousTrack,nexttrack:playNextTrack};
    Object.entries(actions).forEach(([name,handler])=>{try{navigator.mediaSession.setActionHandler(name,handler);}catch{}});
  }
}
function clearPersistentPlayer(){
  const audio=$('#dpcAudio'),dock=$('#persistentPlayer');
  if(audio){audio.pause();audio.removeAttribute('src');audio.load();}
  dpcQueue.forEach(track=>{if(track?._offlineUrl)URL.revokeObjectURL(track._offlineUrl);});
  if(window.DPC_USER)try{localStorage.removeItem(dpcPlaybackStorageKey());}catch{}
  dpcQueue=[];dpcQueueIndex=0;dpcCurrentProductId=null;dpcPlayerMinimized=false;
  if(dock){dock.hidden=true;dock.classList.remove('is-minimized');}
  if(navigator.mediaSession){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';}
}
function pTitle(productId){return pid(productId)?.title||'Audio';}

function pageCart(){
  const items = state.cart.filter(id => !isOwned(id)).map(pid).filter(Boolean);
  if (!items.length) return `<section class="page-top"><span class="kicker">Votre sélection</span><h1>Finaliser mon achat</h1></section><div class="empty"><div class="ico">＋</div><h2>Aucun achat à finaliser</h2><p>Choisissez un album ou un single dans la boutique pour acheter directement.</p><a class="btn btn-primary" href="#boutique">Voir la boutique</a></div>`;
  const freeItems=items.filter(p=>p.isFree),paidItems=items.filter(p=>!p.isFree),total=paidItems.reduce((sum,p)=>sum+p.price,0);
  return `<section class="page-top"><span class="kicker">Votre sélection</span><h1>Finaliser mon achat</h1><p class="lead">${items.length} article(s) dans votre commande</p></section>
  <section class="cart-items" aria-label="Récapitulatif de l’achat"><div class="list">${items.map(p=>`<div class="row cart-item-row">${thumb(p)}<div class="info cart-item-info"><b>${esc(p.title)}</b><span>${esc(p.artist)}</span><strong>${priceHTML(p)}</strong></div><button class="remove" type="button" data-remove="${p.id}" aria-label="Retirer ${esc(p.title)} de la commande">Retirer</button></div>`).join('')}</div></section>
  <section class="cart-summary" aria-label="Récapitulatif de la commande"><div class="total"><span>${paidItems.length?'Total à payer':'Total'}</span><strong>${money(total)}</strong></div><div class="cart-actions">
  ${freeItems.length?`<button class="btn btn-primary btn-block" type="button" data-free-claim-cart>Obtenir gratuitement (${freeItems.length})</button>`:''}
  ${paidItems.length?`<button class="btn btn-primary btn-block cart-pay-button" type="button" data-saspay-pay>Payer maintenant · ${money(total)}</button>${dpcIsMaliPaymentContext()?`<button class="btn btn-ghost btn-block" type="button" data-manual-pay-cart>Mobile Money Mali (Mali)</button>`:""}`:''}
  <button class="btn btn-ghost btn-block cart-clear-button" type="button" data-clear-cart>Annuler</button></div>
  <div class="notice">${freeItems.length?'Les contenus gratuits seront ajoutés directement à votre bibliothèque, sans paiement. ':''}${paidItems.length?'Les articles payants seront ajoutés uniquement après confirmation effective du paiement SASPay.':''}</div></section>`;
}



function pageOrders(){
  return `<section class="page-top"><span class="kicker">SUIVI DE VOS ACHATS</span><h1>Mes commandes</h1><p class="lead">Suivez vos achats, consultez leur statut et retrouvez vos factures.</p></section><div id="ordersList" class="orders-list"><div class="empty"><p>Chargement de vos commandes…</p></div></div>`;
}
let dpcOrders=[];
function orderStatusHTML(order){
  const status=String(order.status||"pending");
  const labels={pending:"En attente",paid:"Acceptée",cancelled:"Refusée",failed:"Échec du paiement",refunded:"Remboursée"};
  const cls={pending:"pending",paid:"accepted",cancelled:"rejected",failed:"rejected",refunded:"refunded"};
  return '<span class="order-status order-status-'+(cls[status]||"pending")+'">'+esc(labels[status]||"En traitement")+'</span>';
}
function orderRowsHTML(){
  if(!dpcOrders.length)return '<div class="empty"><div class="ico">▤</div><h2>Aucune commande pour le moment</h2><p>Vos commandes apparaîtront ici dès que vous aurez lancé un achat.</p><a class="btn btn-primary" href="#boutique">Découvrir la boutique</a></div>';
  return dpcOrders.map(order=>{
    const date=new Date(order.created_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric'});
    const items=Array.isArray(order.order_items)?order.order_items:[];
    const names=items.map(item=>item.products?.title||"Musique").join(" · ");
    const note=order.manual_payment_review_note?'<p class="order-review-note">'+esc(order.manual_payment_review_note)+'</p>':"";
    const invoice=Array.isArray(order.dpc_invoices)?order.dpc_invoices[0]:order.dpc_invoices;
    return '<article class="order-card"><div class="order-card-top"><div><span class="kicker">COMMANDE · '+esc(String(order.id).slice(0,8).toUpperCase())+'</span><h2>'+esc(date)+'</h2></div>'+orderStatusHTML(order)+'</div><p class="order-card-items">'+esc(names||"Contenu musical")+'</p><div class="order-card-bottom"><strong>'+money(order.total_xof)+'</strong><span>'+esc(order.payment_provider==="saspay"?"SASPay":order.manual_payment_method==="orange_money"?"Orange Money":order.manual_payment_method==="moov_money"?"Moov Money":order.manual_payment_method==="wave"?"Wave":"Paiement")+'</span></div>'+note+(invoice?'<a class="btn btn-ghost order-invoice-link" href="#factures">Consulter la facture · '+esc(invoice.invoice_number||"PDF")+'</a>':order.status==="paid"?'<a class="btn btn-ghost order-invoice-link" href="#factures">Voir mes factures</a>':"")+'</article>';
  }).join("");
}
async function loadDpcOrders(){
  const host=$('#ordersList');
  if(!host||!DPC||!window.DPC_USER)return;
  host.innerHTML='<div class="empty"><p>Chargement de vos commandes…</p></div>';
  const {data,error}=await DPC.from('orders').select('id,total_xof,currency,payment_provider,status,created_at,paid_at,manual_payment_review_note,manual_payment_method,order_items(product_id,unit_price_xof,products(title,artist_name)),dpc_invoices(id,invoice_number)').eq('user_id',window.DPC_USER.id).order('created_at',{ascending:false}).limit(100);
  if(currentRoute().name!=='commandes')return;
  if(error){console.warn('Chargement des commandes DPC:',error);host.innerHTML='<div class="notice">Impossible de charger vos commandes. Réessayez plus tard.</div>';return;}
  dpcOrders=data||[];
  host.innerHTML=orderRowsHTML();
}

let dpcInvoices = [];

function pageInvoices(){
  return `<section class="page-top"><span class="kicker">Historique de vos achats</span><h1>Mes factures</h1><p class="lead">Retrouvez vos justificatifs de paiement et conservez-les en PDF.</p></section><div id="invoiceList" class="invoice-list"><div class="empty"><p>Chargement de vos factures…</p></div></div>`;
}
function invoiceRowsHTML(){
  if(!dpcInvoices.length)return '<div class="empty"><div class="ico">▤</div><h2>Aucune facture pour le moment</h2><p>Vos factures apparaîtront ici après confirmation d’un achat.</p><a class="btn btn-primary" href="#boutique">Découvrir la boutique</a></div>';
  return dpcInvoices.map(inv=>{
    const d=inv.invoice_data||{}, items=Array.isArray(d.items)?d.items:[];
    const date=new Date(inv.issued_at||d.issued_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric'});
    return '<article class="invoice-card"><div class="invoice-card-head"><div><span class="kicker">FACTURE D’ACHAT</span><h2>'+esc(inv.invoice_number)+'</h2><small>'+esc(date)+'</small></div><strong class="invoice-amount">'+money(inv.total_xof)+'</strong></div><div class="invoice-card-items">'+items.map(x=>'<div><span>'+esc(x.title||'Musique')+' · '+esc(x.artist||'')+'</span><strong>'+money(x.unit_price_xof||0)+'</strong></div>').join('')+'</div><div class="invoice-card-actions"><button class="btn btn-primary" type="button" data-invoice-print="'+esc(inv.id)+'">Enregistrer en PDF</button></div></article>';
  }).join('');
}
async function loadDpcInvoices(){
  const host=$('#invoiceList');
  if(!host||!DPC||!window.DPC_USER)return;
  host.innerHTML='<div class="empty"><p>Chargement de vos factures…</p></div>';
  const {data,error}=await DPC.from('dpc_invoices').select('id,invoice_number,total_xof,currency,invoice_data,issued_at').eq('user_id',window.DPC_USER.id).order('issued_at',{ascending:false});
  if(currentRoute().name!=='factures')return;
  if(error){host.innerHTML='<div class="notice">Impossible de charger vos factures pour le moment. Réessayez plus tard.</div>';return;}
  dpcInvoices=data||[];
  host.innerHTML=invoiceRowsHTML();
}
function invoicePrintHTML(inv){
  const d=inv.invoice_data||{}, items=Array.isArray(d.items)?d.items:[];
  const date=new Date(inv.issued_at||d.issued_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric'});
  const rows=items.map(x=>'<tr><td>'+esc(x.title||'Musique')+'<br><small>'+esc(x.artist||'')+'</small></td><td>'+money(x.unit_price_xof||0)+'</td></tr>').join('');
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(inv.invoice_number)+'</title><style>*{box-sizing:border-box}body{font:14px/1.5 Arial,sans-serif;color:#171717;max-width:760px;margin:35px auto;padding:24px}header{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #e87932;padding-bottom:20px}h1{font-size:25px;margin:0 0 5px}h2{font-size:18px;margin:0 0 8px}.muted,small{color:#666}.meta{margin:26px 0;display:grid;grid-template-columns:1fr 1fr;gap:20px}.meta p{margin:4px 0}table{width:100%;border-collapse:collapse;margin-top:25px}th,td{text-align:left;padding:13px 8px;border-bottom:1px solid #ddd}th:last-child,td:last-child{text-align:right}.grand{margin:25px 0 0 auto;width:280px;display:flex;justify-content:space-between;font-size:19px;font-weight:bold;border-top:2px solid #222;padding-top:14px}.thanks{margin-top:55px;padding-top:15px;border-top:1px solid #ddd;color:#666;font-size:12px}.actions{margin:0 0 25px}button{padding:10px 16px;background:#e87932;color:white;border:0;border-radius:8px;font-weight:bold}@media print{body{margin:0 auto;padding:0}.actions{display:none}@page{size:A4;margin:18mm}}</style></head><body><div class="actions"><button onclick="window.print()">Enregistrer / Imprimer en PDF</button></div><header><div><h1>DELIVREPARCHRIST</h1><div class="muted">L’Évangélisation par la Musique</div><div class="muted">padrav223.github.io</div></div><div style="text-align:right"><h2>FACTURE D’ACHAT</h2><strong>'+esc(inv.invoice_number)+'</strong><div class="muted">'+esc(date)+'</div></div></header><section class="meta"><div><strong>Vendeur</strong><p>DELIVREPARCHRIST</p><p class="muted">Plateforme de musique chrétienne</p></div><div><strong>Client</strong><p>'+esc(d.customer_name||'Client')+'</p><p>'+esc(d.customer_email||'')+'</p><p>'+esc(d.customer_phone||'')+'</p></div></section><table><thead><tr><th>Article</th><th>Montant</th></tr></thead><tbody>'+rows+'</tbody></table><div class="grand"><span>Total payé</span><span>'+money(inv.total_xof)+'</span></div><div class="thanks">Merci pour votre achat. Cette facture confirme les articles associés à une commande dont le paiement a été confirmé.</div></body></html>';
}
function printDpcInvoice(id){
  const inv=dpcInvoices.find(x=>String(x.id)===String(id));
  if(!inv)return toast('Facture introuvable.');
  const w=window.open('','_blank');
  if(!w)return toast('Autorisez les fenêtres contextuelles pour enregistrer votre facture.');
  w.document.open();w.document.write(invoicePrintHTML(inv));w.document.close();
  w.focus();
  setTimeout(()=>{try{w.print();}catch(e){console.warn('Impression facture:',e);}},350);
}

let authMode = 'login';
// Les fournisseurs OAuth renvoient HTTP 400 dans Supabase tant que leurs identifiants ne sont pas configurés.
const DPC_OAUTH_READY = {google:false,facebook:false};
function authFormMarkup(){ const remember=localStorage.getItem('dpc_remember_session')!=='false'; return '<div class="auth-card"><div class="auth-tabs"><button class="auth-tab '+(authMode==='login'?'active':'')+'" data-auth-mode="login" type="button">Se connecter</button><button class="auth-tab '+(authMode==='signup'?'active':'')+'" data-auth-mode="signup" type="button">Créer un compte</button></div>'+(authMode==='login'?'<form id="loginForm" class="auth-form" method="post" autocomplete="on"><label>Téléphone ou e-mail<input name="identifier" type="text" autocomplete="username" placeholder="+223 70 00 00 00 ou votre e-mail" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button class="btn btn-primary btn-block" type="submit">Se connecter</button><label class="remember-session"><input name="remember" type="checkbox" '+(remember?'checked':'')+'><span>Rester connecté sur cet appareil</span></label></form>':'<form id="signupForm" class="auth-form" method="post" autocomplete="on"><label>Nom complet<input name="full_name" autocomplete="name" required minlength="2" maxlength="100"></label><label>Numéro de téléphone</label><div class="phone-entry"><select name="country_code" aria-label="Indicatif du pays">'+dpcCountryOptions()+'</select><input name="phone" type="tel" autocomplete="tel-national" inputmode="numeric" placeholder="70 00 00 00" aria-label="Numéro sans indicatif" required></div><small>Indicatifs disponibles : Afrique de l’Ouest. Saisissez votre numéro sans l’indicatif.</small><label>Mot de passe<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><label>Confirmer le mot de passe<input name="password_confirm" type="password" autocomplete="new-password" minlength="8" required></label><button class="btn btn-primary btn-block" type="submit">Créer mon compte</button></form>')+'<div class="auth-divider"><span>ou continuer avec</span></div><div class="social-auth"><button class="social-btn google-btn" type="button" data-oauth="google"><span class="google-mark" aria-hidden="true">G</span>Continuer avec Google</button><button class="social-btn facebook-btn" type="button" data-oauth="facebook"><span class="facebook-mark" aria-hidden="true">f</span>Continuer avec Facebook</button></div>'+'<p class="auth-note">Votre numéro est votre identifiant unique. Votre mot de passe est protégé par Supabase et n’est jamais stocké en clair.</p></div>'; }
function pageAccount(){
 const user=window.DPC_USER;
 if(!user)return '<section class="auth-shell auth-shell-music">'+authFormMarkup()+'</section>';
 const p=state.profile||{},name=p.full_name||user.user_metadata?.full_name||user.email||user.phone||'Mon compte',phone=p.phone||user.user_metadata?.phone||user.phone||'',avatar=p.avatar_url||user.user_metadata?.avatar_url||user.user_metadata?.picture||'';
 const initials=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
 const loyaltyPoints=Math.max(0,Number(state.loyaltyPoints||0));
 const loyaltyProgress=Math.min(100,Math.round(loyaltyPoints/500*100));
 const loyaltyRemaining=Math.max(0,500-loyaltyPoints);
 return '<section class="account-page account-page-tabs">'+
 '<header class="account-hero account-hero-new"><div class="account-avatar">'+(avatar?'<img src="'+esc(avatar)+'" alt="Photo de profil">':'<span>'+esc(initials||'♪')+'</span>')+'</div><div class="account-identity"><span class="kicker">MON ESPACE</span><h1>'+esc(name)+'</h1><p>'+esc(user.email||'Compte par téléphone')+'</p><p>'+esc(phone||'Téléphone non renseigné')+'</p></div></header>'+
 '<nav class="account-tabs" role="tablist" aria-label="Rubriques de mon compte">'+
 '<button class="account-tab is-active" type="button" role="tab" aria-selected="true" data-account-tab="overview">Aperçu</button>'+
 '<button class="account-tab" type="button" role="tab" aria-selected="false" data-account-tab="profile">Mon profil</button>'+
 '<button class="account-tab" type="button" role="tab" aria-selected="false" data-account-tab="rewards">Fidélité</button>'+
 '<button class="account-tab" type="button" role="tab" aria-selected="false" data-account-tab="notifications">Notifications</button></nav>'+
 '<section class="account-tab-panel is-active" role="tabpanel" data-account-panel="overview">'+
 '<div class="account-shortcuts" aria-label="Accès rapides">'+
 '<a class="account-shortcut" href="#bibliotheque"><span class="account-shortcut-icon">♫</span><span><b>Ma bibliothèque et mes favoris</b><small>Retrouver vos achats et titres enregistrés</small></span><strong>›</strong></a>'+
 '<a class="account-shortcut" href="#boutique"><span class="account-shortcut-icon">⌕</span><span><b>Découvrir la boutique</b><small>Albums et singles</small></span><strong>›</strong></a>'+
 '<a class="account-shortcut" href="#commandes"><span class="account-shortcut-icon">▤</span><span><b>Mes commandes</b><small>Suivre les commandes et leurs validations</small></span><strong>›</strong></a><a class="account-shortcut" href="#factures"><span class="account-shortcut-icon">▤</span><span><b>Mes factures</b><small>Consulter et enregistrer vos factures PDF</small></span><strong>›</strong></a></div>'+
 '<div class="account-panel account-summary-note"><span class="kicker">VOTRE COMPTE</span><p>Gérez vos informations, votre fidélité et vos notifications depuis les onglets ci-dessus.</p></div></section>'+
 '<section class="account-tab-panel" role="tabpanel" data-account-panel="profile" hidden><section class="account-panel account-profile-panel">'+
 '<div class="account-section-title"><div><span class="kicker">INFORMATIONS PERSONNELLES</span><h2>Mon profil</h2></div></div>'+
 '<div class="profile-edit-intro"><p>Consultez vos informations et modifiez-les uniquement lorsque nécessaire.</p><button class="btn btn-secondary" id="showProfileEditor" type="button" aria-expanded="false" aria-controls="profileForm">Modifier mon profil</button></div>'+
 '<form id="profileForm" class="profile-form" hidden><div class="profile-fields">'+
 '<label>Nom complet<input name="full_name" value="'+esc(p.full_name||user.user_metadata?.full_name||'')+'" placeholder="Votre nom complet" required minlength="2" maxlength="100" autocomplete="name"></label>'+
 '<label>Téléphone<input name="phone" type="tel" value="'+esc(phone)+'" placeholder="Ex. 70 00 00 00" minlength="6" maxlength="24" autocomplete="tel"></label></div>'+
 '<div class="profile-photo-row"><div class="profile-photo-preview" data-avatar-preview>'+(avatar?'<img src="'+esc(avatar)+'" alt="Aperçu de la photo de profil">':'<span>'+esc(initials||'♪')+'</span>')+'</div>'+
 '<div class="profile-photo-copy"><b>Photo de profil</b><small>JPG, PNG ou WebP · 3 Mo maximum</small><label class="profile-photo-button" for="avatarFile">Choisir une photo</label><input id="avatarFile" name="avatar" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choisir une photo de profil"></div></div>'+
 '<button class="btn btn-primary" type="submit">Enregistrer les modifications</button><p class="profile-form-status" id="profileFormStatus" role="status" aria-live="polite"></p></form></section></section>'+
 '<section class="account-tab-panel" role="tabpanel" data-account-panel="rewards" hidden><section class="account-panel dpc-rewards-panel">'+
 '<div class="account-section-title"><div><span class="kicker">DPC REWARDS</span><h2>Ma fidélité</h2></div><strong class="rewards-balance">'+Number(state.loyaltyPoints||0)+' pts</strong></div>'+
 '<p class="lead">Chaque 100 FCFA d’achat confirmé vous rapporte 1 point. Vos achats d’albums et de singles s’additionnent automatiquement.</p><div class="rewards-info"><strong>Palier fidélité : 500 points après 50 000 FCFA d’achats cumulés</strong><div class="rewards-progress" role="progressbar" aria-label="Progression vers 500 points" aria-valuemin="0" aria-valuemax="500" aria-valuenow="'+loyaltyPoints+'"><span style="display:block;width:'+loyaltyProgress+'%;height:8px;background:#d6a943;border-radius:99px"></span></div><small>'+loyaltyPoints+' / 500 points · '+(loyaltyRemaining?loyaltyRemaining+' points restants avant le prochain palier':'Palier de 500 points atteint')+'</small><p>Vos points vous permettront de profiter des récompenses DPC : réductions, tickets de concert et avantages exclusifs selon les offres disponibles.</p><small>Les points sont crédités uniquement après confirmation du paiement. Les récompenses et leur échange seront proposés selon les campagnes activées par DPC.</small></div></section></section>'+
 '<section class="account-tab-panel" role="tabpanel" data-account-panel="notifications" hidden><section class="account-panel notification-settings">'+
 '<div class="account-section-title"><div><span class="kicker">RESTER INFORMÉ</span><h2>Notifications</h2></div></div>'+
 '<p class="lead">Recevez une alerte pour les nouveaux albums, singles et promotions, même lorsque l’application est fermée.</p>'+
 '<button class="btn btn-primary btn-block" id="enablePushBtn" type="button">Activer les notifications</button><small class="notification-status" id="pushStatus">Vérification de cet appareil…</small></section></section>'+
 '<button class="btn btn-ghost btn-block logout-button" id="logoutBtn" type="button">Se déconnecter</button></section>';
}

/* ---------- Informations publiques ---------- */
function infoPageShell(kicker,title,intro,body){
 return '<section class="info-page"><a class="info-back" href="#accueil">← Retour à l’application</a><header class="info-hero"><span class="kicker">'+kicker+'</span><h1>'+title+'</h1><p class="lead">'+intro+'</p></header><div class="info-content">'+body+'</div></section>';
}
function pageAbout(){
 const body='<section class="info-block"><h2>Notre histoire</h2><p>Délivré par Christ a été créé en septembre 2019 par <strong>Jonathan Emmanuel</strong>, fondateur d’Impact Digital Academy (IDA). Le projet est né d’une volonté : aider les chantres chrétiens à se faire connaître, à partager leurs œuvres et à toucher un public plus large.</p><p>La plateforme souhaite également permettre aux fidèles chrétiens du Mali et d’autres pays d’accéder plus facilement à une bibliothèque de musique chrétienne, de découvrir de nouveaux artistes et de retrouver des œuvres qui nourrissent leur foi.</p></section>'+
 '<section class="info-block"><h2>Notre mission</h2><p>Valoriser les artistes et leurs créations, faciliter la découverte de la musique chrétienne et rapprocher les chantres de celles et ceux qui souhaitent écouter et partager leurs œuvres.</p></section>'+
 '<section class="info-block"><h2>Notre vision</h2><p>Contribuer au développement d’un espace numérique de référence pour la musique chrétienne au Mali, en Afrique et au-delà, où les œuvres peuvent rencontrer leur public et franchir les frontières.</p></section>'+
 '<section class="info-block"><h2>Nos engagements</h2><ul><li>Donner davantage de visibilité aux chantres et créateurs.</li><li>Faciliter l’accès aux œuvres musicales chrétiennes.</li><li>Encourager le partage de messages de foi, d’espérance et d’amour.</li><li>Respecter les artistes, leurs créations et les droits qui y sont attachés.</li><li>Améliorer continuellement l’expérience des auditeurs.</li></ul></section>'+
 '<section class="info-block"><h2>Notre équipe</h2><p>Délivré par Christ est porté par une équipe qui contribue à la réalisation de cette vision. Les portraits de l’équipe seront ajoutés prochainement.</p><div class="team-list">'+
 '<article class="team-member"><span class="team-placeholder">JE</span><div><h3>Jonathan Emmanuel</h3><p>Fondateur et responsable technique</p><small>Vision du projet et développement technique de la plateforme.</small></div></article>'+
 '<article class="team-member"><span class="team-placeholder">JK</span><div><h3>Jonathan Kamate</h3><p>Chargé des relations extérieures et intérieures</p><small>Relations avec les artistes, partenaires et interlocuteurs du projet.</small></div></article>'+
 '<article class="team-member"><span class="team-placeholder">BD</span><div><h3>Benjamin Dara</h3><p>Responsable de la communication</p><small>Coordination et visibilité des actions de communication.</small></div></article>'+
 '<article class="team-member"><span class="team-placeholder">SD</span><div><h3>Souleymane Dembélé</h3><p>Agent de terrain – Communication</p><small>Appui aux activités de terrain et à la communication de proximité.</small></div></article>'+
 '<article class="team-member"><span class="team-placeholder">JC</span><div><h3>Job Coulibaly</h3><p>Agent de terrain – Communication</p><small>Appui à la promotion de la plateforme et aux actions de terrain.</small></div></article>'+
 '</div></section>'+
 '<section class="info-callout"><h2>La musique qui rassemble</h2><p>Que chaque œuvre puisse trouver son public et que chaque mélodie puisse toucher un cœur.</p><a class="btn btn-primary" href="#boutique">Découvrir la musique</a></section>';
 return infoPageShell('QUI SOMMES-NOUS ?','Délivré par Christ','La musique chrétienne qui rassemble, inspire et édifie.',body);
}
function pageSupport(){
 if(!window.DPC_USER)return infoPageShell('ASSISTANCE','Comment pouvons-nous vous aider ?','Connectez-vous pour envoyer une demande et suivre les réponses de notre équipe.','<section class="info-block"><p>Le support intégré est disponible après connexion.</p><a class="btn btn-primary btn-block" href="#compte">Se connecter ou créer un compte</a><p>Vous pouvez également nous joindre par WhatsApp au <a href="https://wa.me/22390908767" target="_blank" rel="noopener noreferrer">+223 90 90 87 67</a>.</p></section>');
 return '<section class="support-page"><header class="page-top"><span class="kicker">ASSISTANCE DELIVREPARCHRIST</span><h1>Centre de support</h1><p class="lead">Posez votre question et suivez ici les réponses de notre équipe.</p></header><section class="account-panel support-new-ticket"><h2>Envoyer une demande</h2><form id="dpcSupportTicketForm" class="support-ticket-form"><label>Sujet<input name="subject" maxlength="120" minlength="3" placeholder="Ex. Problème avec mon achat" required></label><label>Catégorie<select name="category" required><option value="compte">Compte</option><option value="achat">Achat</option><option value="paiement">Paiement</option><option value="musique">Musique / écoute</option><option value="technique">Problème technique</option><option value="autre">Autre question</option></select></label><label>Votre message<textarea name="message" rows="4" maxlength="4000" minlength="2" placeholder="Expliquez-nous comment nous pouvons vous aider…" required></textarea></label><button class="btn btn-primary" type="submit">Envoyer au support</button><p class="support-form-status" id="dpcSupportFormStatus" role="status" aria-live="polite"></p></form></section><section class="support-ticket-history"><div class="account-section-title"><div><span class="kicker">SUIVI</span><h2>Mes demandes</h2></div></div><div id="dpcSupportTicketList"><div class="empty"><p>Chargement de vos demandes…</p></div></div></section><section class="support-alternatives"><p>Besoin d\'une réponse rapide ?</p><a href="https://wa.me/22390908767" target="_blank" rel="noopener noreferrer">WhatsApp · +223 90 90 87 67</a> · <a href="mailto:info@delivreparchrist.net">E-mail</a></section></section>';
}
function pageSupportAdmin(){
 return '<section class="support-page"><header class="page-top"><span class="kicker">PORTAIL ADMINISTRATEUR</span><h1>Demandes de support</h1><p class="lead">Consultez les demandes des utilisateurs et répondez-leur.</p></header><div id="dpcSupportAdminList"><div class="empty"><p>Vérification des autorisations et chargement…</p></div></div></section>';
}
function pageLegal(){
 const body='<p class="info-updated">Informations générales – dernière mise à jour : 12 décembre 2026.</p>'+
 '<section class="info-block"><h2>Éditeur du service</h2><p><strong>Délivré par Christ</strong> est une plateforme numérique consacrée à la découverte, à l’écoute et à la diffusion de musique chrétienne. Le projet a été fondé en septembre 2019 par Jonathan Emmanuel, fondateur d’Impact Digital Academy (IDA).</p><p>Contact : <a href="mailto:info@delivreparchrist.net">info@delivreparchrist.net</a><br>Site : <a href="https://www.delivreparchrist.net">www.delivreparchrist.net</a><br>Téléphone : +223 90 90 87 67</p><p>Les informations relatives à la dénomination juridique, à l’adresse officielle et à l’immatriculation de l’éventuelle entité éditrice devront être complétées lorsqu’elles seront confirmées.</p></section>'+
 '<section class="info-block"><h2>Hébergement et prestataires techniques</h2><p>Le service s’appuie sur des prestataires techniques tiers pour l’hébergement de l’application, l’authentification, le stockage et le fonctionnement de certaines fonctionnalités. Les paiements sont proposés via le prestataire de paiement indiqué au moment de la transaction.</p></section>'+
 '<section class="info-block"><h2>Propriété intellectuelle</h2><p>Les éléments propres à la plateforme (notamment son identité, son interface, ses textes et ses éléments graphiques) ne peuvent être reproduits ou exploités sans autorisation, sous réserve des droits de leurs titulaires.</p><p>Les musiques, pochettes, noms d’artistes et autres contenus restent la propriété de leurs auteurs, artistes, producteurs ou ayants droit respectifs. Leur présence sur la plateforme ne transfère aucun droit de propriété à l’utilisateur.</p></section>'+
 '<section class="info-block"><h2>Utilisation de la plateforme</h2><p>L’utilisateur s’engage à fournir des informations exactes, à préserver la confidentialité de ses identifiants et à ne pas tenter de perturber le service, de contourner ses protections ou d’accéder à des contenus sans autorisation.</p><p>Les achats et accès aux contenus sont soumis aux conditions affichées au moment de l’achat. Les disponibilités peuvent évoluer en fonction des droits et des autorisations applicables.</p></section>'+
 '<section class="info-block"><h2>Responsabilité et signalements</h2><p>Délivré par Christ s’efforce de maintenir un service accessible et des informations exactes, sans pouvoir garantir une disponibilité permanente ni l’absence de toute interruption technique. Tout contenu qui semblerait porter atteinte à des droits peut être signalé à <a href="mailto:info@delivreparchrist.net">info@delivreparchrist.net</a>, avec les éléments permettant de l’identifier et d’examiner la demande.</p></section>'+
 '<section class="info-block"><h2>Contact</h2><p>Pour toute question relative aux présentes informations : <a href="mailto:info@delivreparchrist.net">info@delivreparchrist.net</a>.</p></section>';
 return infoPageShell('INFORMATIONS','Mentions légales','Les informations relatives à l’éditeur et aux règles d’utilisation de la plateforme.',body);
}
function pagePrivacy(){
 const body='<p class="info-updated">Politique de confidentialité – dernière mise à jour : 12 décembre 2026.</p>'+
 '<section class="info-block"><h2>Notre engagement</h2><p>Délivré par Christ traite les informations nécessaires au fonctionnement de votre compte, à la fourniture des contenus achetés, à la gestion des paiements et à l’assistance. Nous cherchons à limiter ces traitements à ce qui est utile au service.</p></section>'+
 '<section class="info-block"><h2>Quelles informations peuvent être traitées ?</h2><ul><li><strong>Compte :</strong> adresse e-mail, nom, numéro de téléphone et photo de profil si vous les renseignez.</li><li><strong>Achats :</strong> commandes, contenus achetés, statut des transactions et informations nécessaires aux factures.</li><li><strong>Fonctionnalités :</strong> favoris, préférences et abonnements aux notifications si vous les activez.</li><li><strong>Technique :</strong> données de connexion et informations techniques nécessaires à la sécurité, au diagnostic et au bon fonctionnement de l’application, selon les services utilisés.</li></ul></section>'+
 '<section class="info-block"><h2>Pourquoi utilisons-nous ces informations ?</h2><ul><li>Créer et gérer votre compte.</li><li>Vous donner accès à votre bibliothèque et à vos achats.</li><li>Traiter et vérifier les paiements et établir les factures.</li><li>Envoyer les notifications que vous avez autorisées.</li><li>Répondre à vos demandes et améliorer la sécurité et la fiabilité du service.</li></ul></section>'+
 '<section class="info-block"><h2>Paiements et prestataires</h2><p>Les paiements sont traités par le prestataire de paiement présenté lors de l’achat. Délivré par Christ reçoit les informations nécessaires au suivi de la commande et à la confirmation du paiement. Les prestataires techniques intervenant pour l’hébergement, la base de données, l’authentification ou les notifications peuvent traiter certaines données pour fournir leurs services.</p></section>'+
 '<section class="info-block"><h2>Conservation et sécurité</h2><p>Les informations sont conservées pendant la durée nécessaire au fonctionnement du compte, au suivi des achats, à la sécurité et au respect des obligations applicables. Certaines données liées aux transactions ou aux factures peuvent devoir être conservées plus longtemps. Des mesures techniques et organisationnelles sont mises en œuvre pour protéger les informations, sans qu’aucun système ne puisse garantir une sécurité absolue.</p></section>'+
 '<section class="info-block"><h2>Vos choix et vos droits</h2><p>Vous pouvez modifier certaines informations depuis votre profil et désactiver les notifications dans les réglages de votre appareil ou de votre compte lorsque cette option est disponible. Pour demander l’accès, la correction ou la suppression de vos données, écrivez à <a href="mailto:info@delivreparchrist.net">info@delivreparchrist.net</a>. Nous pourrons demander des informations permettant de vérifier votre identité. Certaines données peuvent être conservées lorsque la loi ou la sécurité l’exige.</p></section>'+
 '<section class="info-block"><h2>Mineurs</h2><p>La création d’un compte et les achats doivent être effectués par une personne autorisée à le faire. Les parents ou tuteurs peuvent nous contacter pour toute question concernant les informations d’un mineur.</p></section>'+
 '<section class="info-block"><h2>Mise à jour de cette politique</h2><p>Cette politique peut évoluer pour refléter les changements du service ou des obligations applicables. La version publiée sur cette page est la version en vigueur.</p></section>'+
 '<section class="info-block"><h2>Nous contacter</h2><p>Pour toute question relative à la confidentialité : <a href="mailto:info@delivreparchrist.net">info@delivreparchrist.net</a>.</p></section>';
 return infoPageShell('VOS DONNÉES','Confidentialité','Comment les informations nécessaires au service sont utilisées et protégées.',body);
}

const ROUTES = {accueil: pageHome, boutique: pageShop, bibliotheque: pageLibrary, panier: pageCart, compte: pageAccount, factures: pageInvoices, commandes: pageOrders, apropos: pageAbout, support: pageSupport, portailbase23: pageSupportAdmin, mentions: pageLegal, confidentialite: pagePrivacy};
const NAV_FOR = {accueil:'accueil', boutique:'boutique', produit:'boutique', bibliotheque:'bibliotheque', lecteur:'bibliotheque', panier:'commandes', commandes:'commandes', compte:'compte', factures:'compte'};

function currentRoute(){
  const [r, id] = decodeURIComponent(location.hash.slice(1)).split('/');
  return {name: r || 'accueil', id};
}

function stopPlayer(){ clearInterval(timer); timer = null; playing = false; }

function updateLibraryView(selected){
  const active=document.querySelector('[data-library-filter][aria-pressed="true"]');
  const filter=selected||active?.dataset.libraryFilter||'all';
  const query=String($('#librarySearch')?.value||'').trim().toLocaleLowerCase('fr');
  document.querySelectorAll('[data-library-section]').forEach(section=>{
    const type=section.dataset.librarySection,visible=filter==='all'||filter===type;
    section.hidden=!visible;if(!visible)return;
    let count=0;
    section.querySelectorAll('[data-library-item]').forEach(item=>{const match=!query||(item.dataset.librarySearch||'').includes(query);item.hidden=!match;if(match)count++;});
    const empty=section.querySelector('.library-no-results');if(empty)empty.hidden=!query||count>0;
    const list=section.querySelector('.library-list');if(list)list.hidden=!!query&&count===0;
  });
}
function render(options={}){
  let {name, id} = currentRoute();
  // Visiteurs : accueil, boutique et fiches produits restent consultables.
  // Les espaces personnels, achats et fonctions protégées exigent une connexion.
  const publicGuestRoutes = ['accueil','boutique','produit','apropos','mentions','confidentialite'];
  if (!window.DPC_USER && !publicGuestRoutes.includes(name)) {
    if (dpcAuthReady && name !== 'compte') location.hash = '#compte';
    name = 'compte'; id = undefined;
  }
  const guestAuthScreen = !window.DPC_USER && name === 'compte';
  document.body.classList.toggle('auth-view', guestAuthScreen);
  document.body.classList.toggle('auth-page', guestAuthScreen);
  document.body.classList.toggle('auth-home-view', false);
  document.body.classList.toggle('dpc-home-page', name==='accueil');
  const notificationBell=document.getElementById('dpcNotificationBell');if(notificationBell)notificationBell.hidden=!window.DPC_USER;
  const infoMenuButton=document.getElementById('dpcMenuToggle');if(infoMenuButton)infoMenuButton.hidden=false;
  const infoMenu=document.getElementById('dpcInfoMenu');if(infoMenu){infoMenu.hidden=true;infoMenu.setAttribute('aria-hidden','true');}
  if(infoMenuButton)infoMenuButton.setAttribute('aria-expanded','false');
  const footer=document.querySelector('.footer');if(footer)footer.hidden=guestAuthScreen;
  updateDpcNotificationBell();
  const mobileNav = document.querySelector('.mobile-nav');
  if (mobileNav) {
    mobileNav.hidden = guestAuthScreen;
    mobileNav.classList.toggle('is-authenticated', !!window.DPC_USER);
    mobileNav.querySelectorAll('[data-auth-only]').forEach(item => { item.hidden = !window.DPC_USER; });
  }
  let html;
  if (name === 'produit') html = pageDetail(id);
  else if (name === 'lecteur') html = pagePlayer(id);
  else html = (ROUTES[name] || pageHome)();
  $('#app').innerHTML = html;
  if(name==='accueil')dpcStartRegisteredUsersCounter();
  if(name==='bibliotheque')updateLibraryView();
  if(name==='support' && window.DPC_USER)loadDpcSupportTickets(false);
  if(name==='portailbase23' && window.DPC_USER)loadDpcSupportTickets(true);
  if(name==='accueil' && window.DPC_USER){
    const support=document.createElement('a');
    support.className='dpc-support-fab';
    support.href='https://wa.me/22390908767?text=Bonjour%2C%20je%20contacte%20le%20support%2024%2F7%20de%20DPC.';
    support.target='_blank';
    support.rel='noopener noreferrer';
    support.setAttribute('aria-label','Support 24/7 sur WhatsApp');
    support.title='Support 24/7';
    support.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13v-1a9 9 0 0 1 18 0v1"/><rect x="2.5" y="12" width="4" height="7" rx="2"/><rect x="17.5" y="12" width="4" height="7" rx="2"/><path d="M18 19a6 6 0 0 1-6 3h-2"/></svg>';
    $('#app').appendChild(support);
  }
  // Accès au don disponible sur toutes les pages, sans dépendre de la bannière d'accueil.
  let donationFab=document.getElementById('dpcDonationFab');
  if(!donationFab){
    donationFab=document.createElement('button');
    donationFab.id='dpcDonationFab';donationFab.type='button';donationFab.className='dpc-donation-fab';
    donationFab.setAttribute('aria-label','Faire un don à DELIVRÉ PAR CHRIST');
    donationFab.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg><span>Soutenir DPC</span>';
    donationFab.addEventListener('click',openDpcDonationModal);
    document.body.appendChild(donationFab);
  }
  donationFab.hidden=name==='accueil' || !!document.getElementById('dpcDonationModal');
  if(dpcQueue.length)updatePersistentPlayer();
  if(window.DPC_CLEAR_ERROR) window.DPC_CLEAR_ERROR();
  const key = NAV_FOR[name] || 'accueil';
  document.querySelectorAll('.mobile-nav [data-route]').forEach(a => {
    a.toggleAttribute('aria-current', false);
    if (a.dataset.route === key) a.setAttribute('aria-current', 'page');
  });
  updateCartBadge();
  if (!options.preserveScroll) window.scrollTo({top:0, behavior:'auto'});
  else window.scrollTo({top:Math.max(0, Number(options.scrollY)||0), behavior:'instant'});
  $('#app').focus({preventScroll:true});
  if(name==='produit' && DPC) loadProductReviews(id);
  if(name==='lecteur' && DPC && window.DPC_USER) loadPlayerTracks(id);
  if(name==='compte' && window.DPC_USER) setupPushNotifications();
  if(name==='factures' && DPC && window.DPC_USER) loadDpcInvoices();
  if(name==='commandes' && DPC && window.DPC_USER) loadDpcOrders();
}

function updateCartBadge(){
  const b = $('#cartCount');
  if(!b) return; // Le compteur n'existe pas sur toutes les pages (connexion/profil).
  b.textContent = state.cart.length;
  b.hidden = state.cart.length === 0;
}


const DPC_VAPID_PUBLIC_KEY='BBu73o35F1qfbn0nJXTtbNYJ92KpRHsFlt8_f-UNy7eAIK5GEhYYyx3YnpTLVLt_fL9nxabevaBF-QFdFlq7dig';

// Signature sonore originale DPC : trois notes douces, jouées lorsqu'une page
// DELIVREPARCHRIST ouverte reçoit une notification push.
let dpcNotificationAudioContext=null,dpcNotificationMasterGain=null,dpcNotificationCompressor=null;
function playDpcNotificationSound(){
 const AudioCtx=window.AudioContext||window.webkitAudioContext;
 if(!AudioCtx)return;
 try{
  if(!dpcNotificationAudioContext)dpcNotificationAudioContext=new AudioCtx();
  const ctx=dpcNotificationAudioContext;
  if(!dpcNotificationMasterGain){dpcNotificationMasterGain=ctx.createGain();dpcNotificationMasterGain.gain.setValueAtTime(1,ctx.currentTime);dpcNotificationCompressor=ctx.createDynamicsCompressor();dpcNotificationCompressor.threshold.setValueAtTime(-6,ctx.currentTime);dpcNotificationCompressor.knee.setValueAtTime(0,ctx.currentTime);dpcNotificationCompressor.ratio.setValueAtTime(12,ctx.currentTime);dpcNotificationCompressor.attack.setValueAtTime(0.003,ctx.currentTime);dpcNotificationCompressor.release.setValueAtTime(0.18,ctx.currentTime);dpcNotificationMasterGain.connect(dpcNotificationCompressor);dpcNotificationCompressor.connect(ctx.destination);}
  const play=()=>{
   const start=ctx.currentTime+0.025;
   [[659.25,0.00,0.19],[783.99,0.16,0.21],[987.77,0.34,0.29]].forEach(([frequency,offset,duration])=>{
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(frequency,start+offset);
    gain.gain.setValueAtTime(0.0001,start+offset);
    gain.gain.exponentialRampToValueAtTime(0.30,start+offset+0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001,start+offset+duration);
    osc.connect(gain);gain.connect(dpcNotificationMasterGain);
    osc.start(start+offset);osc.stop(start+offset+duration+0.025);
   });
  };
  if(ctx.state==='suspended')ctx.resume().then(play).catch(()=>{});else play();
 }catch(error){console.warn('Son de notification DPC indisponible :',error);}
}
// Déverrouille le moteur audio au premier geste utilisateur, selon les règles mobiles.
document.addEventListener('pointerdown',()=>{
 const AudioCtx=window.AudioContext||window.webkitAudioContext;
 if(!AudioCtx)return;
 try{
  if(!dpcNotificationAudioContext)dpcNotificationAudioContext=new AudioCtx();
  if(dpcNotificationAudioContext.state==='suspended')dpcNotificationAudioContext.resume().catch(()=>{});
 }catch(_){}
},{once:true,passive:true});
if('serviceWorker' in navigator){
 navigator.serviceWorker.addEventListener('message',event=>{
  if(event.data?.type==='DPC_PLAY_NOTIFICATION_SOUND')playDpcNotificationSound();
 });
}
function pushKeyBytes(value){const pad='='.repeat((4-value.length%4)%4);const raw=atob((value+pad).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
async function savePushSubscription(sub){
 const j=sub.toJSON(),keys=j.keys||{};
 const saved=await DPC.from('dpc_push_subscriptions').upsert({user_id:window.DPC_USER.id,endpoint:j.endpoint,p256dh:keys.p256dh,auth:keys.auth,updated_at:new Date().toISOString()},{onConflict:'endpoint'});
 if(saved.error)throw saved.error;
 return sub;
}
async function enablePushSubscription(){
 if(!window.DPC_USER||!DPC)throw new Error('Connectez-vous pour activer les notifications.');
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw new Error('Les notifications ne sont pas prises en charge par ce navigateur.');
 let permission=Notification.permission;
 if(permission!=='granted')permission=await Notification.requestPermission();
 if(permission!=='granted')throw new Error('Autorisation refusée. Autorisez les notifications dans les paramètres du téléphone.');
 const reg=await navigator.serviceWorker.ready;
 let sub=await reg.pushManager.getSubscription();
 if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKeyBytes(DPC_VAPID_PUBLIC_KEY)});
 await savePushSubscription(sub);
 return sub;
}
async function setupPushNotifications(){
 const status=$('#pushStatus'),btn=$('#enablePushBtn');if(!status||!btn)return;btn.onclick=togglePushNotifications;
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){status.textContent='Les notifications ne sont pas prises en charge par ce navigateur.';btn.disabled=true;return;}
 if(Notification.permission==='denied'){status.textContent='Notifications bloquées dans les paramètres du navigateur.';btn.textContent='Notifications bloquées';btn.disabled=true;return;}
 try{
  const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
  if(sub){await savePushSubscription(sub);status.textContent='Notifications activées et appareil enregistré.';btn.textContent='Désactiver les notifications';btn.dataset.enabled='true';}
  else if(Notification.permission==='granted'){status.textContent='Autorisation accordée. Terminez l’activation pour enregistrer cet appareil.';btn.textContent='Finaliser l’activation';}
 }catch(e){console.error('Vérification push :',e);status.textContent='Enregistrement incomplet : '+(e.message||'réessayez.');}
}
async function togglePushNotifications(){
 const btn=$('#enablePushBtn'),status=$('#pushStatus');if(!btn||!status||!window.DPC_USER||!DPC)return;btn.disabled=true;
 try{
  const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
  if(sub){const del=await DPC.from('dpc_push_subscriptions').delete().eq('user_id',window.DPC_USER.id).eq('endpoint',sub.endpoint);if(del.error)throw del.error;await sub.unsubscribe();status.textContent='Notifications désactivées sur cet appareil.';btn.textContent='Activer les notifications';delete btn.dataset.enabled;return;}
  await enablePushSubscription();status.textContent='Notifications activées et appareil enregistré.';btn.textContent='Désactiver les notifications';btn.dataset.enabled='true';
 }catch(err){console.error(err);status.textContent='Activation impossible : '+(err.message||'réessayez.');}
 finally{btn.disabled=false;}
}
function dismissPushOnboarding(){
 const modal=document.getElementById('dpcPushOnboarding');if(modal)modal.remove();
 localStorage.setItem('dpc_push_prompt_after',String(Date.now()+7*24*60*60*1000));
}
async function maybePromptPushOnboarding(){
 if(!window.DPC_USER||!DPC||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return;
 if(!(isStandalone||localStorage.getItem('dpc_pwa_installed')==='1'))return;
 if(Notification.permission==='denied'||document.getElementById('dpcPushOnboarding'))return;
 if(Number(localStorage.getItem('dpc_push_prompt_after')||0)>Date.now())return;
 try{
  const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
  if(sub){await savePushSubscription(sub);localStorage.setItem('dpc_push_prompt_after','0');return;}
  const modal=document.createElement('div');modal.id='dpcPushOnboarding';modal.className='push-onboarding-backdrop';
  modal.innerHTML='<section class="push-onboarding-card" role="dialog" aria-modal="true" aria-labelledby="dpcPushTitle"><div class="push-onboarding-icon" aria-hidden="true">♫</div><span class="push-onboarding-kicker">DELIVREPARCHRIST</span><h2 id="dpcPushTitle">Restez au courant</h2><p>Recevez les nouveautés dès leur publication : singles, albums et promotions, avec leur pochette et leur prix.</p><button class="btn btn-primary btn-block" id="dpcPushOnboardingEnable" type="button">Autoriser les notifications</button><button class="push-onboarding-later" id="dpcPushOnboardingLater" type="button">Pas maintenant</button><small id="dpcPushOnboardingStatus" role="status" aria-live="polite"></small></section>';
  document.body.appendChild(modal);
  modal.querySelector('#dpcPushOnboardingLater').addEventListener('click',dismissPushOnboarding);
  modal.addEventListener('click',e=>{if(e.target===modal)dismissPushOnboarding();});
  modal.querySelector('#dpcPushOnboardingEnable').addEventListener('click',async e=>{
   const button=e.currentTarget,status=modal.querySelector('#dpcPushOnboardingStatus');button.disabled=true;button.textContent='Activation…';
   try{await enablePushSubscription();localStorage.setItem('dpc_push_prompt_after','0');modal.remove();toast('Notifications activées sur cet appareil.');}
   catch(err){status.textContent=err.message||'Activation impossible. Réessayez.';button.disabled=false;button.textContent='Réessayer';}
  });
 }catch(err){console.warn('Préparation des notifications :',err);}
}

/* ---------- Actions ---------- */

function toast(msg){
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

async function claimFreeProducts(ids,button){
  if(!DPC||!window.DPC_USER)return toast('Connectez-vous pour ajouter ces contenus gratuits à votre bibliothèque.');
  const productIds=[...new Set((ids||[]).map(String).filter(id=>pid(id)?.isFree))];
  if(!productIds.length)return toast('Aucun contenu gratuit à ajouter.');
  if(button){button.disabled=true;button.textContent='Ajout à la bibliothèque…';}
  try{
    const {error}=await DPC.rpc('dpc_claim_free_products',{p_product_ids:productIds});if(error)throw error;
    const {data:ownedRows,error:ownedError}=await DPC.from('purchases').select('product_id').eq('user_id',window.DPC_USER.id);if(ownedError)throw ownedError;
    state.owned=[...new Set((ownedRows||[]).map(x=>String(x.product_id)))];state.cart=state.cart.filter(id=>!productIds.includes(String(id)));persist();
    if(state.owned.length)queueOwnedPlayer();toast('Contenu(s) gratuit(s) ajouté(s) à votre bibliothèque.');render();
  }catch(error){if(button){button.disabled=false;button.textContent='Réessayer';}toast(error.message||'Impossible d’ajouter le contenu gratuit.');}
}

function addToCart(id){
  id = String(id);
  if (isOwned(id)) return toast('Vous possédez déjà ce contenu.');
  if (state.cart.includes(id)) return toast('Déjà dans votre commande.');
  state.cart.push(id); persist();
  toast('Ajouté à votre commande.');
  // En Boutique, ne pas reconstruire la page : cela évite tout saut de défilement.
  if (currentRoute().name === 'boutique') {
    updateCartBadge();
    const product = pid(id);
    const card = document.querySelector('[data-add="'+CSS.escape(id)+'"]')?.closest('.product');
    const controls = card?.querySelector('.product-controls');
    if (product && controls) {
      controls.innerHTML = actionFor(product);
    }
    return;
  }
  render();
}



function togglePlay(){
  playing = !playing;
  if (playing) timer = setInterval(tick, 1000); else clearInterval(timer);
  const btn = $('[data-toggle]');
  if (btn){ btn.textContent = playing ? '❚❚' : '▶'; btn.setAttribute('aria-label', playing ? 'Pause' : 'Lecture'); }
}
function tick(){
  pos = Math.min(DEMO_DURATION, pos + 1);
  if ($('#bar')) $('#bar').style.width = (pos / DEMO_DURATION * 100) + '%';
  if ($('#cur')) $('#cur').textContent = mmss(pos);
  if (pos >= DEMO_DURATION){ stopPlayer(); const btn = $('[data-toggle]'); if (btn){ btn.textContent = '▶'; btn.setAttribute('aria-label','Lecture'); } }
}

/* ---------- Événements ---------- */

async function beginProductCheckout(productId,purchaseType,button){
  if(!DPC||!window.DPC_USER)return toast('Connectez-vous pour effectuer un achat.');
  const product=pid(String(productId));
  if(!product)return toast('Ce contenu est introuvable. Actualisez la boutique.');
  if(isOwned(product.id))return toast('Vous possédez déjà ce contenu.');
  if(product.isFree)return toast('Ce contenu est gratuit : utilisez le bouton Obtenir gratuitement.');
  if(!['normal','vip'].includes(purchaseType))return toast('Option d’achat invalide.');
  const original=button?.textContent||'Acheter';
  window.DPC_PAYMENT_IN_PROGRESS=true;
  if(button){button.disabled=true;button.textContent='Ouverture du paiement sécurisé…';}
  try{
    const {data,error}=await DPC.functions.invoke('dpc-saspay-checkout',{body:{product_ids:[product.id],purchase_type:purchaseType}});
    if(error||!data?.checkout_url)throw new Error(data?.error||error?.message||'Impossible de préparer le paiement SASPay.');
    location.assign(data.checkout_url);
  }catch(error){
    window.DPC_PAYMENT_IN_PROGRESS=false;
    if(button){button.disabled=false;button.textContent=original;}
    toast(error?.message||'Paiement indisponible. Aucun débit effectué.');
  }
}


async function beginManualPayment(productIds,purchaseType,button,clearCart=false){
  if(!DPC||!window.DPC_USER)return toast('Connectez-vous pour effectuer un achat.');
  const ids=[...new Set((productIds||[]).map(String))];
  const products=ids.map(pid).filter(Boolean);
  if(!products.length||products.length!==ids.length)return toast('Sélection de produits invalide.');
  if(purchaseType==='vip'&&products.length!==1)return toast('L’achat VIP concerne un seul contenu.');
  if(products.some(p=>p.isFree||isOwned(p.id)))return toast('Retirez les titres gratuits ou déjà achetés de votre sélection.');
  const original=button?.textContent||'Mobile Money';
  if(button){button.disabled=true;button.textContent='Chargement des moyens de paiement…';}
  window.DPC_PAYMENT_IN_PROGRESS=true;
  try{
    const {data,error}=await DPC.functions.invoke('dpc-manual-payment',{body:{action:'get-config'}});
    if(error||!Array.isArray(data?.methods)||!data.methods.length)throw new Error(data?.error||'Aucun moyen Mobile Money n’est actuellement disponible.');
    const methods=data.methods;
    const total=purchaseType==='vip'?10000:products.reduce((sum,p)=>sum+Number(p.promoPrice||p.price||0),0);
    const overlay=document.createElement('div');
    overlay.className='dpc-payment-modal';
    overlay.id='dpcManualPaymentModal';
    overlay.innerHTML=`<section class="dpc-payment-dialog" role="dialog" aria-modal="true" aria-labelledby="dpcManualPaymentTitle">
      <header class="dpc-payment-head"><div><span class="kicker">PAIEMENT AU MALI</span><h2 id="dpcManualPaymentTitle">Payer avec votre téléphone</h2></div><button type="button" class="dpc-payment-close" aria-label="Fermer">×</button></header>
      <p class="dpc-payment-total">Vous devez payer <strong>${money(total)}</strong></p>
      <form id="dpcManualPaymentForm" class="dpc-payment-form">
        <div class="dpc-mm-intro"><strong>Mobile Money Mali</strong><span>Choisissez l’application avec laquelle vous allez payer.</span></div>
<div class="dpc-mm-methods" role="group" aria-label="Choisir le moyen de paiement">${methods.map(m=>{const p=String(m.provider||"").toLowerCase();const mark=p.includes("orange")?'<span class="dpc-mm-logo dpc-mm-orange" aria-hidden="true"><b>OM</b></span>':p.includes("moov")?'<span class="dpc-mm-logo dpc-mm-moov" aria-hidden="true"><b>M</b></span>':'<span class="dpc-mm-logo dpc-mm-wave" aria-hidden="true"><svg viewBox="0 0 36 24"><path d="M2 15c5-9 9-9 14 0s9 9 14 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></span>';return '<button type="button" class="dpc-mm-choice" data-provider="'+esc(m.provider)+'" aria-pressed="false">'+mark+'<span>'+esc(m.display_name)+'</span><span class="dpc-mm-check" aria-hidden="true">✓</span></button>';}).join("")}</div>
<select name="method" id="dpcManualMethod" class="dpc-mm-native-select" required aria-label="Moyen de paiement">${methods.map(m=>'<option value="'+esc(m.provider)+'">'+esc(m.display_name)+'</option>').join("")}</select>
        <div class="dpc-payment-account" id="dpcManualAccount"></div>
        <label>Numéro ou référence de paiement (si disponible)<input name="reference" type="text" maxlength="120" placeholder="Saisissez la référence reçue"></label>
        <label>Photo ou capture du reçu de paiement <span>(obligatoire)</span><input name="proof" type="file" accept="image/jpeg,image/png,image/webp" required></label>
        <p class="dpc-payment-help">Ajoutez la capture ou la photo du reçu. Formats JPG, PNG ou WebP · 5 Mo maximum. DPC vérifiera votre paiement avant de vous donner accès à votre achat.</p>
        <p class="dpc-payment-status" id="dpcManualStatus" role="status" aria-live="polite"></p>
        <button class="btn btn-primary btn-block" type="submit">Envoyer mon reçu</button>
      </form>
    </section>`;
    document.body.appendChild(overlay);
    const form=overlay.querySelector('#dpcManualPaymentForm');
    const select=overlay.querySelector('#dpcManualMethod');
    const account=overlay.querySelector('#dpcManualAccount');
    const status=overlay.querySelector('#dpcManualStatus');
    const close=()=>{
      overlay.remove();window.DPC_PAYMENT_IN_PROGRESS=false;
      if(button&&button.isConnected){button.disabled=false;button.textContent=original;}
    };
    const updateAccount=()=>{
      const m=methods.find(x=>x.provider===select.value)||methods[0];
      account.innerHTML='<strong>Envoyez le paiement à ce numéro</strong><span>Service : <b>'+esc(m.display_name)+'</b></span><span>Numéro : <b>'+esc(m.account_number)+'</b></span><span>Nom du bénéficiaire : <b>'+esc(m.holder_name)+'</b></span><small>Vérifiez le numéro et le nom avant de confirmer le transfert.</small>';
    };
    const choices=[...overlay.querySelectorAll('.dpc-mm-choice')];
const updateChoices=()=>choices.forEach(choice=>{const selected=choice.dataset.provider===select.value;choice.classList.toggle('is-selected',selected);choice.setAttribute('aria-pressed',String(selected));});
choices.forEach(choice=>choice.addEventListener('click',()=>{select.value=choice.dataset.provider;updateChoices();updateAccount();}));
select.addEventListener('change',()=>{updateChoices();updateAccount();});
updateChoices();
updateAccount();
    overlay.querySelector('.dpc-payment-close').addEventListener('click',close);
    overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const file=form.elements.proof.files?.[0];
      if(!file)return status.textContent='Ajoutez la capture du paiement.';
      if(file.size>5*1024*1024)return status.textContent='La capture dépasse 5 Mo.';
      if(!['image/jpeg','image/png','image/webp'].includes(file.type))return status.textContent='Format de fichier non accepté.';
      const submit=form.querySelector('[type="submit"]');
      submit.disabled=true;submit.textContent='Envoi de la preuve…';status.textContent='Envoi sécurisé de votre reçu…';
      try{
        const base64=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||'').split(',')[1]||'');reader.onerror=()=>reject(new Error('Lecture de la capture impossible.'));reader.readAsDataURL(file);
        });
        const {data:result,error:submitError}=await DPC.functions.invoke('dpc-manual-payment',{body:{
          action:'submit',method:select.value,product_ids:ids,purchase_type:purchaseType,
          reference:String(form.elements.reference.value||'').trim(),proof_mime:file.type,proof_base64:base64
        }});
        if(submitError||!result?.ok)throw new Error(result?.error||submitError?.message||'Impossible d’enregistrer la preuve.');
        if(clearCart){state.cart=[];persist();}
        status.textContent='Votre reçu a été envoyé. DPC va vérifier le paiement.';
        toast('Reçu envoyé. Votre achat sera activé après vérification.');
        close();
        location.hash='#commandes';render();
      }catch(err){
        status.textContent=err?.message||'Envoi impossible. Réessayez.';
        submit.disabled=false;submit.textContent='Réessayer l’envoi';
      }
    });
  }catch(error){
    window.DPC_PAYMENT_IN_PROGRESS=false;
    if(button&&button.isConnected){button.disabled=false;button.textContent=original;}
    toast(error?.message||'Paiement Mobile Money indisponible.');
  }
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-add],[data-buy-now],[data-buy-vip],[data-buy-manual],[data-manual-pay-cart],[data-free-claim],[data-free-claim-cart],[data-remove],[data-clear-cart],[data-saspay-pay],[data-invoice-print],[data-favorite],[data-filter],[data-artist],[data-pay],[data-clear],[data-offline],[data-toggle],[data-prev],[data-next],[data-track],[data-player-track],[data-player-prev],[data-player-next],[data-player-repeat],[data-player-shuffle],[data-player-open],[data-player-collapse],[data-player-minimize],[data-player-restore],[data-player-close],[data-player-play],[data-player-queue-toggle]');
  if (!t) return;
  if (t.dataset.buyNow !== undefined) return beginProductCheckout(t.dataset.buyNow,'normal',t);
  if (t.dataset.buyVip !== undefined) return beginProductCheckout(t.dataset.buyVip,'vip',t);
  if (t.dataset.buyManual !== undefined) return beginManualPayment([t.dataset.buyManual],t.dataset.purchaseType||'normal',t);
  if (t.dataset.manualPayCart !== undefined) return beginManualPayment(state.cart.filter(id=>!isOwned(id)&&!pid(id)?.isFree), 'normal',t,true);
  if (t.dataset.freeClaim !== undefined) return claimFreeProducts([t.dataset.freeClaim],t);
  if (t.dataset.freeClaimCart !== undefined) return claimFreeProducts(state.cart.filter(id=>pid(id)?.isFree),t);
  if (t.dataset.add !== undefined) return addToCart(t.dataset.add);
  if (t.dataset.remove !== undefined){ state.cart = state.cart.filter(id => String(id) !== String(t.dataset.remove) && !isOwned(id)); persist(); return render(); }
  if (t.dataset.clearCart !== undefined){ state.cart=[]; persist(); toast('Sélection annulée.'); return render(); }
  if (t.dataset.invoicePrint !== undefined){ return printDpcInvoice(t.dataset.invoicePrint); }
  if (t.dataset.saspayPay !== undefined) {
    if (!DPC || !window.DPC_USER) return toast('Connectez-vous pour effectuer un paiement.');
    const products=state.cart.filter(id=>!isOwned(id)).map(pid).filter(Boolean);
    if(!products.length)return toast('Votre commande est vide.');
    const valid=products.every(p=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(p.id)));
    if(!valid)return toast('Un article de la commande est invalide. Actualisez la boutique.');
    t.disabled=true;const original=t.textContent;t.textContent='Préparation du paiement…';window.DPC_PAYMENT_IN_PROGRESS=true;
    try{
      const {data,error}=await DPC.functions.invoke('dpc-saspay-checkout',{body:{product_ids:products.map(p=>p.id)}});
      if(error||!data?.checkout_url)throw new Error(data?.error||error?.message||'Impossible de préparer le paiement.');
      location.assign(data.checkout_url);
    }catch(err){window.DPC_PAYMENT_IN_PROGRESS=false;t.disabled=false;t.textContent=original;toast(err.message||'Paiement indisponible.');}
    return;
  }
  if(t.dataset.favorite!==undefined){if(!window.DPC_USER)return toast('Connectez-vous pour enregistrer vos favoris.');const id=String(t.dataset.favorite),has=state.favorites.includes(id),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);if(uuid){const r=has?await DPC.from('favorite_products').delete().eq('user_id',window.DPC_USER.id).eq('product_id',id):await DPC.from('favorite_products').insert({user_id:window.DPC_USER.id,product_id:id});if(r.error)return toast('Erreur lors de la mise à jour des favoris.');}state.favorites=has?state.favorites.filter(x=>x!==id):[...state.favorites,id];store.set('dpc_favorites',state.favorites);return render();}
  if (t.dataset.filter !== undefined){ filter = t.dataset.filter; return render(); }
  if (t.dataset.artist !== undefined){ selectedArtist = t.dataset.artist; query=''; return render(); }
  if (t.dataset.pay !== undefined) return toast('Le paiement sécurisé sera activé après intégration du prestataire. Aucun débit effectué.');
  if (t.dataset.clear !== undefined){ query = ''; $('#q').value = ''; return render(); }
  if (t.dataset.offline !== undefined){
    const id=String(t.dataset.offline);
    if(state.offline.some(x=>String(x)===id))return removeDpcOfflineProduct(id,t);
    return downloadDpcProductOffline(id,t);
  }
  if(t.dataset.playerOpen!==undefined){const productId=dpcQueue[dpcQueueIndex]?.productId||dpcCurrentProductId;if(productId)location.hash='#lecteur/'+productId;return;}
  if(t.dataset.playerShuffle!==undefined)return toggleDpcShuffle();
  if(t.dataset.playerQueueToggle!==undefined){dpcQueueMenuOpen=!dpcQueueMenuOpen;const host=$('#playerContent');if(host)renderPlayerQueue(host);return;}
  if(t.dataset.playerCollapse!==undefined){location.hash='#bibliotheque';return;}
  if(t.dataset.playerMinimize!==undefined){dpcPlayerMinimized=true;updatePersistentPlayer();return;}
  if(t.dataset.playerRestore!==undefined){dpcPlayerMinimized=false;updatePersistentPlayer();return;}
  if(t.dataset.playerClose!==undefined){clearPersistentPlayer();toast('Lecteur fermé.');return;}
  if(t.dataset.playerPlay!==undefined){const audio=$('#dpcAudio');if(audio?.paused)audio.play().catch(()=>{});else audio?.pause();return;}
  if (t.dataset.playerTrack !== undefined){return playDpcTrack(Number(t.dataset.playerTrack),true);}
  if(t.dataset.playerPrev!==undefined)return playPreviousTrack();
  if(t.dataset.playerNext!==undefined)return playNextTrack();
  if(t.dataset.playerRepeat!==undefined)return cycleRepeatMode();
   if (t.dataset.toggle !== undefined) return togglePlay();
  if (t.dataset.prev !== undefined || t.dataset.next !== undefined){
    const p = pid(currentRoute().id); const n = p ? p.tracks : 1;
    trackIdx = (trackIdx + (t.dataset.next !== undefined ? 1 : n - 1)) % n;
    pos = 0; return render();
  }
  if (t.dataset.track !== undefined){ trackIdx = Number(t.dataset.track); pos = 0; return render(); }
});

document.addEventListener('click',e=>{const b=e.target.closest('[data-library-filter]');if(!b)return;document.querySelectorAll('[data-library-filter]').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));updateLibraryView(b.dataset.libraryFilter);});
document.addEventListener('input', e => {
  if(e.target.id==='librarySearch'){updateLibraryView();return;}
  if(e.target.id==='playerSeek'||e.target.id==='fullPlayerSeek'){
    const audio=$('#dpcAudio');
    if(audio&&Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=Number(e.target.value)/10;
    const elapsed=e.target.id==='fullPlayerSeek'?$('#fullPlayerElapsed'):$('#playerElapsed');
    if(elapsed)elapsed.textContent=formatPlayerTime(Number(e.target.value)/10);
    return;
  }
  if (e.target.id !== 'q') return;
  query = e.target.value.trim().toLowerCase();
  const route=currentRoute().name;
  if(route==='accueil'){
    const grid=$('#homeGrid');if(grid)grid.innerHTML=gridHTML(true);
    const count=$('.home-count');if(count)count.textContent=filteredList().length+' publication(s)';
    return;
  }
  if(route==='boutique'){const grid=$('#grid');if(grid)grid.innerHTML=gridHTML();}
});

// Menu d’informations de l’en-tête : navigation interne à la PWA, sans rechargement.
function closeDpcInfoMenu(){
  const menu=document.getElementById('dpcInfoMenu');
  const toggle=document.getElementById('dpcMenuToggle');
  if(menu){menu.hidden=true;menu.setAttribute('aria-hidden','true');}
  if(toggle)toggle.setAttribute('aria-expanded','false');
}
document.addEventListener('click',e=>{
  const toggle=e.target.closest('#dpcMenuToggle');
  const menu=document.getElementById('dpcInfoMenu');
  if(toggle&&menu){
    const opening=menu.hidden;
    menu.hidden=!opening;
    menu.setAttribute('aria-hidden',opening?'false':'true');
    toggle.setAttribute('aria-expanded',opening?'true':'false');
    return;
  }
  if(e.target.closest('#dpcInfoMenu a')){closeDpcInfoMenu();return;}
  if(menu&&!menu.hidden&&!e.target.closest('#dpcInfoMenu'))closeDpcInfoMenu();
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')closeDpcInfoMenu();
});

window.addEventListener('hashchange', render);
window.addEventListener('hashchange', closeDpcInfoMenu);

// Navigation par onglets dans la page Compte.
document.addEventListener('click',e=>{
 const tab=e.target.closest('[data-account-tab]');if(!tab)return;
 const page=tab.closest('.account-page-tabs');if(!page)return;
 const selected=tab.dataset.accountTab;
 page.querySelectorAll('[data-account-tab]').forEach(b=>{const active=b===tab;b.classList.toggle('is-active',active);b.setAttribute('aria-selected',active?'true':'false');});
 page.querySelectorAll('[data-account-panel]').forEach(p=>{const active=p.dataset.accountPanel===selected;p.hidden=!active;p.classList.toggle('is-active',active);});
});
document.addEventListener('change',e=>{
 if(e.target.id!=='avatarFile')return;
 const input=e.target,file=input.files&&input.files[0],form=input.closest('#profileForm'),preview=form?.querySelector('[data-avatar-preview]'),status=form?.querySelector('#profileFormStatus');
 if(!file||!preview)return;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>3145728){
  input.value='';
  if(status)status.textContent='Photo invalide : choisissez un fichier JPG, PNG ou WebP de 3 Mo maximum.';
  toast('Photo invalide : JPG, PNG ou WebP, 3 Mo maximum.');
  return;
 }
 try{
  const localUrl=URL.createObjectURL(file),img=document.createElement('img');
  img.alt='Aperçu de la nouvelle photo';
  img.onload=()=>{preview.replaceChildren(img);if(status)status.textContent='Photo prête. Appuyez sur « Enregistrer les modifications » pour la sauvegarder.';};
  img.onerror=()=>{URL.revokeObjectURL(localUrl);if(status)status.textContent='Impossible de lire cette image. Essayez une autre photo.';toast('Impossible de lire cette image.');};
  img.src=localUrl;
 }catch(err){
  console.error('Aperçu de la photo :',err);
  if(status)status.textContent='Impossible d’afficher cette photo. Essayez une autre image.';
 }
});
// Account actions use delegated events so they survive re-rendering.
document.addEventListener('click',e=>{const b=e.target.closest('#showProfileEditor');if(!b)return;const form=document.getElementById('profileForm');if(!form)return;const opening=form.hidden;form.hidden=!opening;b.setAttribute('aria-expanded',opening?'true':'false');b.textContent=opening?'Fermer la modification':'Modifier mon profil';if(opening)form.querySelector('input[name="full_name"]')?.focus();});
document.addEventListener('click',async e=>{const b=e.target.closest('#logoutBtn');if(!b)return;e.preventDefault();b.disabled=true;b.textContent='Déconnexion…';try{const {error}=await DPC.auth.signOut({scope:'local'});if(error)throw error;window.DPC_USER=null;clearPersistentPlayer();dpcAutoPlayerKey=null;state.profile=null;state.favorites=[];state.owned=[];authMode='login';if(location.hash!=='#accueil')location.hash='#accueil';render();toast('Vous êtes déconnecté.');}catch(err){b.disabled=false;b.textContent='Se déconnecter';toast(err.message||'Déconnexion impossible.');}});
document.addEventListener('submit',async e=>{
  if(e.target.id!=='reviewForm')return;
  e.preventDefault();
  if(!DPC || !window.DPC_USER)return toast('Connectez-vous pour publier un avis.');
  const form=e.target,btn=form.querySelector('[type=submit]'),productId=$('#reviewsSection')?.dataset.productId;
  const rating=Number(new FormData(form).get('rating')),comment=String(new FormData(form).get('comment')||'').trim();
  if(!productId || rating<1 || rating>5 || comment.length<3)return toast('Vérifiez votre note et votre commentaire.');
  btn.disabled=true;btn.textContent='Publication…';
  const result=await DPC.from('product_reviews').upsert({product_id:productId,user_id:window.DPC_USER.id,rating,comment,updated_at:new Date().toISOString()},{onConflict:'product_id,user_id'});
  btn.disabled=false;btn.textContent='Publier mon avis';
  if(result.error)return toast(result.error.message.includes('row-level security')?'Seuls les acheteurs vérifiés peuvent publier un avis.':result.error.message);
  toast('Merci pour votre avis !');await loadProductReviews(productId);
});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='profileForm')return;e.preventDefault();
 if(!DPC||!window.DPC_USER)return toast('Session expirée. Reconnectez-vous.');
 const form=e.target,btn=form.querySelector('[type=submit]'),status=$('#profileFormStatus'),fd=new FormData(form);
 const full_name=String(fd.get('full_name')||'').trim(),phone=String(fd.get('phone')||'').trim(),file=form.querySelector('#avatarFile')?.files?.[0];
 if(full_name.length<2)return toast('Le nom doit contenir au moins 2 caractères.');
 btn.disabled=true;btn.textContent='Enregistrement…';if(status)status.textContent='';
 try{
  let avatar_url=state.profile?.avatar_url||window.DPC_USER.user_metadata?.avatar_url||null;
  if(file){
   if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>3145728)throw new Error('Photo invalide (JPG, PNG ou WebP, 3 Mo maximum).');
   const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg',path=window.DPC_USER.id+'/profile-'+crypto.randomUUID()+'.'+ext;
   // Nouveau chemin à chaque photo : évite l'écrasement Storage (upsert) qui déclenche des droits supplémentaires.
   const up=await DPC.storage.from('dpc-avatars').upload(path,file,{upsert:false,contentType:file.type,cacheControl:'3600'});
   if(up.error)throw up.error;
   avatar_url=DPC.storage.from('dpc-avatars').getPublicUrl(path).data.publicUrl+'?v='+Date.now();
  }
  const r=await DPC.from('profiles').upsert({id:window.DPC_USER.id,full_name,phone,avatar_url,updated_at:new Date().toISOString()},{onConflict:'id'});
  if(r.error)throw r.error;
  state.profile={...(state.profile||{}),full_name,phone,avatar_url};
  window.DPC_USER={...window.DPC_USER,user_metadata:{...(window.DPC_USER.user_metadata||{}),full_name,phone,avatar_url}};
  // Met à jour les éléments visibles sans relancer render() : l'utilisateur reste dans Modifier mon profil.
  const avatarPreview=form.querySelector('[data-avatar-preview]');
  if(avatarPreview)avatarPreview.innerHTML=avatar_url?'<img src="'+esc(avatar_url)+'" alt="Aperçu de la photo de profil">':'<span>'+esc(full_name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'♪')+'</span>';
  const accountAvatar=document.querySelector('.account-hero .account-avatar');
  if(accountAvatar)accountAvatar.innerHTML=avatar_url?'<img src="'+esc(avatar_url)+'" alt="Photo de profil">':'<span>'+esc(full_name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'♪')+'</span>';
  const identity=document.querySelector('.account-identity');
  if(identity){const h=identity.querySelector('h1');const ps=identity.querySelectorAll('p');if(h)h.textContent=full_name;if(ps[1])ps[1].textContent=phone||'Téléphone non renseigné';}
  if(status)status.textContent='Profil mis à jour avec succès.';
  btn.disabled=false;btn.textContent='Enregistrer les modifications';
  toast('Profil mis à jour.');
 }catch(err){
  console.error('Enregistrement du profil :',err);
  const detail=[err?.message,err?.status,err?.statusCode,err?.error].filter(Boolean).join(' · ');
  if(status)status.textContent=detail||'Échec réseau pendant l’enregistrement. Vérifiez la connexion et réessayez.';
  btn.disabled=false;btn.textContent='Enregistrer les modifications';
 }
});
/* ---------- Installation PWA : détection et invitation non répétitive ---------- */
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installPromptAvailable = false;

let dpcInstallSetupDone=false;
function setupInstall(){
  if(!window.DPC_USER||dpcInstallSetupDone)return;
  dpcInstallSetupDone=true;
  const modal = $('#installBox');
  const title = $('#installTitle');
  const text = $('#installText');
  const action = $('#installBtn');
  const later = $('#installClose');
  const laterText = $('#installCloseText');
  const already = $('#installAlready');
  const help = $('#installHelp');
  const installed = () => localStorage.getItem('dpc_pwa_installed') === '1';
  const snoozed = () => Number(localStorage.getItem('dpc_install_prompt_snooze_until') || 0) > Date.now();

  if (isStandalone) localStorage.setItem('dpc_pwa_installed','1');
  if (!modal || isStandalone || installed() || snoozed()) return;

  const show = () => { modal.hidden = false; document.body.classList.add('install-modal-open'); };
  const hide = () => { modal.hidden = true; document.body.classList.remove('install-modal-open'); };
  const markInstalled = () => {
    localStorage.setItem('dpc_pwa_installed','1');
    localStorage.removeItem('dpc_install_prompt_snooze_until');
    hide();
  };
  const dismissForLater = () => {
    localStorage.setItem('dpc_install_prompt_snooze_until', String(Date.now() + 30*24*60*60*1000));
    hide();
  };

  if (isIOS) {
    title.textContent = 'Installez l’application';
    text.textContent = 'Profitez de DELIVREPARCHRIST directement depuis l’écran d’accueil de votre iPhone.';
    action.textContent = 'Voir comment installer';
    help.innerHTML = '<ol><li>Ouvrez ce site dans <strong>Safari</strong>.</li><li>Touchez le bouton <strong>Partager</strong> (le carré avec la flèche).</li><li>Choisissez <strong>Sur l’écran d’accueil</strong>, puis touchez <strong>Ajouter</strong>.</li></ol>';
    action.addEventListener('click', () => { help.hidden = false; action.hidden = true; });
  } else {
    title.textContent = 'Emportez DELIVREPARCHRIST partout';
    text.textContent = 'Installez l’application sur votre téléphone pour la retrouver facilement, comme vos autres applications.';
    action.textContent = 'Installer maintenant';
    help.innerHTML = '<p>Si le bouton d’installation n’apparaît pas, ouvrez le menu de votre navigateur puis choisissez <strong>Installer l’application</strong> ou <strong>Ajouter à l’écran d’accueil</strong>.</p>';
    action.addEventListener('click', async () => {
      if (deferredInstall) {
        const promptEvent = deferredInstall;
        deferredInstall = null;
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === 'accepted') markInstalled();
      } else {
        help.hidden = false;
      }
    });
  }

  later?.addEventListener('click', dismissForLater);
  laterText?.addEventListener('click', dismissForLater);
  already?.addEventListener('click', markInstalled);
  modal.addEventListener('click', e => { if (e.target === modal) dismissForLater(); });
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstall = e;
    installPromptAvailable = true;
    action.textContent = 'Installer maintenant';
    action.hidden = false;
    help.hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    markInstalled();
    if(window.DPC_USER)setTimeout(maybePromptPushOnboarding,800);
  });
  show();
}

/* ---------- Supabase : authentification et catalogue ---------- */
const dpcAuthStorage={
  getItem:async key=>{
    const remember=localStorage.getItem('dpc_remember_session')!=='false';
    if(remember)return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    localStorage.removeItem(key);
    return sessionStorage.getItem(key);
  },
  setItem:async(key,value)=>{
    if(localStorage.getItem('dpc_remember_session')==='false'){
      sessionStorage.setItem(key,value);
      localStorage.removeItem(key);
    }else localStorage.setItem(key,value);
  },
  removeItem:async key=>{localStorage.removeItem(key);sessionStorage.removeItem(key);}
};
const DPC = window.supabase && window.DPC_SUPABASE_URL && window.DPC_SUPABASE_KEY
  ? window.supabase.createClient(window.DPC_SUPABASE_URL, window.DPC_SUPABASE_KEY,{auth:{storage:dpcAuthStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}) : null;

/* ---------- Centre de notifications DPC ---------- */
let dpcNotificationRows=[];
let dpcNotificationPanelOpen=false;
function dpcNotificationUrl(row){
  const raw=String(row?.data?.url||'').trim();
  if(raw.startsWith('/#'))return raw;
  if(raw.startsWith('#'))return raw;
  if(/^https:\/\//i.test(raw))return raw;
  return '#accueil';
}
function updateDpcNotificationBell(){
  const bell=document.getElementById('dpcNotificationBell');
  const count=document.getElementById('dpcNotificationCount');
  if(!bell||!count)return;
  bell.hidden=!window.DPC_USER;
  const unread=dpcNotificationRows.filter(n=>!n.read_at).length;
  count.textContent=unread>99?'99+':String(unread);
  count.hidden=unread===0;
  bell.setAttribute('aria-label',unread?('Notifications, '+unread+' non lue(s)'):'Notifications');
}
function renderDpcNotificationPanel(){
  let panel=document.getElementById('dpcNotificationPanel');
  if(!dpcNotificationPanelOpen){if(panel)panel.remove();return;}
  if(!panel){panel=document.createElement('section');panel.id='dpcNotificationPanel';panel.className='dpc-notification-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','dpcNotificationTitle');document.body.appendChild(panel);}
  const unread=dpcNotificationRows.filter(n=>!n.read_at).length;
  const items=dpcNotificationRows.length?dpcNotificationRows.map(n=>{
    const date=new Date(n.created_at);
    const when=Number.isNaN(date.getTime())?'':date.toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'});
    const href=dpcNotificationUrl(n);
    return '<button type="button" class="dpc-notification-item'+(n.read_at?'':' is-unread')+'" data-dpc-notification-open="'+esc(n.id)+'" data-notification-url="'+esc(href)+'"><span class="dpc-notification-dot" aria-hidden="true"></span><span class="dpc-notification-copy"><strong>'+esc(n.title)+'</strong><span>'+esc(n.body)+'</span><small>'+esc(when)+'</small></span><span class="dpc-notification-arrow" aria-hidden="true">›</span></button>';
  }).join(''):'<div class="dpc-notification-empty"><span aria-hidden="true">♬</span><strong>Aucune notification</strong><p>Vos achats, nouveautés, promotions et messages apparaîtront ici.</p></div>';
  panel.innerHTML='<div class="dpc-notification-backdrop" data-dpc-notification-close></div><div class="dpc-notification-sheet"><header><div><span class="kicker">VOTRE ESPACE DPC</span><h2 id="dpcNotificationTitle">Notifications</h2><small>'+(unread?unread+' non lue(s)':'Tout est à jour')+'</small></div><button type="button" class="dpc-notification-close" data-dpc-notification-close aria-label="Fermer">×</button></header><div class="dpc-notification-list">'+items+'</div><a class="dpc-notification-support" href="#support" data-dpc-support-open><span aria-hidden="true">✉</span><span><strong>Besoin d’aide ?</strong><small>Contacter le support DELIVREPARCHRIST</small></span><b>›</b></a><footer>'+(unread?'<button type="button" class="dpc-notification-readall" data-dpc-notification-readall>Tout marquer comme lu</button>':'<span>Historique des notifications</span>')+'</footer></div>';
}
async function loadDpcNotifications(){
  if(!DPC||!window.DPC_USER){dpcNotificationRows=[];updateDpcNotificationBell();return;}
  const {data,error}=await DPC.from('dpc_notifications').select('id,notification_type,title,body,data,created_at,read_at,order_id').eq('user_id',window.DPC_USER.id).order('created_at',{ascending:false}).limit(50);
  if(error){console.warn('Centre de notifications DPC:',error.message);return;}
  dpcNotificationRows=data||[];
  updateDpcNotificationBell();
  if(dpcNotificationPanelOpen)renderDpcNotificationPanel();
}
async function markDpcNotificationRead(id){
  if(!DPC||!window.DPC_USER)return;
  const row=dpcNotificationRows.find(n=>String(n.id)===String(id));
  if(!row||row.read_at)return;
  const readAt=new Date().toISOString();
  const {error}=await DPC.from('dpc_notifications').update({read_at:readAt}).eq('id',id).eq('user_id',window.DPC_USER.id);
  if(error){toast('Impossible de mettre à jour cette notification.');return;}
  row.read_at=readAt;updateDpcNotificationBell();
}
document.addEventListener('click',async e=>{
  const bell=e.target.closest('#dpcNotificationBell');
  if(bell){if(!window.DPC_USER)return;dpcNotificationPanelOpen=!dpcNotificationPanelOpen;await loadDpcNotifications();renderDpcNotificationPanel();return;}
  if(e.target.closest('[data-dpc-notification-close]')){dpcNotificationPanelOpen=false;renderDpcNotificationPanel();return;}
  if(e.target.closest('[data-dpc-support-open]')){dpcNotificationPanelOpen=false;renderDpcNotificationPanel();return;}
  const item=e.target.closest('[data-dpc-notification-open]');
  if(item){const id=item.dataset.dpcNotificationOpen,url=item.dataset.notificationUrl||'#accueil';await markDpcNotificationRead(id);dpcNotificationPanelOpen=false;renderDpcNotificationPanel();if(url.startsWith('https://'))window.open(url,'_blank','noopener');else location.hash=url.startsWith('/#')?url.slice(1):url.slice(1);return;}
  if(e.target.closest('[data-dpc-notification-readall]')){if(!DPC||!window.DPC_USER)return;const {error}=await DPC.from('dpc_notifications').update({read_at:new Date().toISOString()}).is('read_at',null).eq('user_id',window.DPC_USER.id);if(error){toast('Impossible de mettre à jour les notifications.');return;}await loadDpcNotifications();return;}
  if(dpcNotificationPanelOpen&&!e.target.closest('#dpcNotificationPanel')){dpcNotificationPanelOpen=false;renderDpcNotificationPanel();}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dpcNotificationPanelOpen){dpcNotificationPanelOpen=false;renderDpcNotificationPanel();}});

async function loadDpcSupportTickets(admin=false){
 const host=document.getElementById(admin?'dpcSupportAdminList':'dpcSupportTicketList');
 if(!host||!DPC||!window.DPC_USER)return;
 host.innerHTML='<div class="empty"><p>Chargement des demandes…</p></div>';
 let query=DPC.from('dpc_support_tickets').select('id,user_id,subject,category,status,created_at,updated_at,dpc_support_messages(id,sender_id,message,is_admin,created_at)').order('updated_at',{ascending:false}).limit(60);
 if(!admin)query=query.eq('user_id',window.DPC_USER.id);
 const {data,error}=await query;
 if(error){host.innerHTML='<div class="notice">Accès indisponible. Vérifiez votre connexion ou vos autorisations.</div>';console.warn('DPC support tickets:',error.message);return;}
 if(admin&&!data.length){host.innerHTML='<div class="empty"><h2>Aucune demande</h2><p>Les demandes des utilisateurs apparaîtront ici.</p></div>';return;}
 if(!admin&&!data.length){host.innerHTML='<div class="empty"><h2>Aucune demande pour le moment</h2><p>Lorsque vous contactez le support, votre conversation apparaîtra ici.</p></div>';return;}
 const labels={open:'En attente',in_progress:'En cours',waiting_user:'Votre réponse attendue',resolved:'Résolue',closed:'Fermée'};
 host.innerHTML=data.map(t=>{
  const msgs=(t.dpc_support_messages||[]).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  const thread=msgs.map(m=>'<div class="support-message '+(m.is_admin?'from-support':'from-user')+'"><small>'+(m.is_admin?'Support DELIVREPARCHRIST':'Vous')+' · '+esc(new Date(m.created_at).toLocaleString('fr-FR'))+'</small><p>'+esc(m.message)+'</p></div>').join('');
  const status=labels[t.status]||t.status;
  return '<article class="support-ticket-card" data-support-ticket="'+esc(t.id)+'"><header><div><span class="support-ticket-category">'+esc(t.category)+'</span><h3>'+esc(t.subject)+'</h3><small>'+esc(new Date(t.created_at).toLocaleString('fr-FR'))+'</small></div><span class="support-ticket-status status-'+esc(t.status)+'">'+esc(status)+'</span></header><div class="support-thread">'+thread+'</div>'+(admin?'<div class="support-admin-controls"><select data-support-status="'+esc(t.id)+'"><option value="open" '+(t.status==='open'?'selected':'')+'>En attente</option><option value="in_progress" '+(t.status==='in_progress'?'selected':'')+'>En cours</option><option value="waiting_user" '+(t.status==='waiting_user'?'selected':'')+'>Attente utilisateur</option><option value="resolved" '+(t.status==='resolved'?'selected':'')+'>Résolue</option><option value="closed" '+(t.status==='closed'?'selected':'')+'>Fermée</option></select></div>':'')+'<form class="support-reply-form" data-support-reply="'+esc(t.id)+'"><textarea name="message" rows="2" maxlength="4000" placeholder="'+(admin?'Écrire une réponse à l’utilisateur…':'Écrire un complément à votre demande…')+'" required></textarea><button class="btn btn-primary" type="submit">Envoyer</button></form></article>';
 }).join('');
}
document.addEventListener('submit',async e=>{
 const ticketForm=e.target.closest('#dpcSupportTicketForm');
 if(ticketForm){
  e.preventDefault();if(!DPC||!window.DPC_USER)return toast('Connectez-vous pour contacter le support.');
  const btn=ticketForm.querySelector('[type=submit]'),status=document.getElementById('dpcSupportFormStatus');if(btn.disabled)return;btn.disabled=true;
  try{
   const f=new FormData(ticketForm),subject=String(f.get('subject')||'').trim(),category=String(f.get('category')||'autre'),message=String(f.get('message')||'').trim();
   const {data:ticket,error}=await DPC.from('dpc_support_tickets').insert({user_id:window.DPC_USER.id,subject,category}).select('id').single();if(error)throw error;
   const {error:msgError}=await DPC.from('dpc_support_messages').insert({ticket_id:ticket.id,sender_id:window.DPC_USER.id,message,is_admin:false});if(msgError)throw msgError;
   ticketForm.reset();if(status)status.textContent='Votre demande a bien été envoyée. Vous pouvez suivre la réponse dans cette page.';toast('Demande envoyée au support.');await loadDpcSupportTickets(false);
  }catch(err){console.error('DPC support ticket:',err);if(status)status.textContent=err.message||'Envoi impossible. Réessayez.';toast('Impossible d’envoyer votre demande.');}
  finally{btn.disabled=false;}
  return;
 }
 const replyForm=e.target.closest('[data-support-reply]');
 if(replyForm){
  e.preventDefault();if(!DPC||!window.DPC_USER)return;
  const btn=replyForm.querySelector('[type=submit]');if(btn.disabled)return;btn.disabled=true;
  try{
   const f=new FormData(replyForm),message=String(f.get('message')||'').trim(),ticketId=replyForm.dataset.supportReply,admin=currentRoute().name==='portailbase23';
   const {error}=await DPC.from('dpc_support_messages').insert({ticket_id:ticketId,sender_id:window.DPC_USER.id,message,is_admin:admin});if(error)throw error;
   if(admin)await DPC.from('dpc_support_tickets').update({status:'waiting_user'}).eq('id',ticketId);
   replyForm.reset();toast('Message envoyé.');await loadDpcSupportTickets(admin);
  }catch(err){console.error('DPC support reply:',err);toast('Impossible d’envoyer le message.');}
  finally{btn.disabled=false;}
 }
});
document.addEventListener('change',async e=>{
 const select=e.target.closest('[data-support-status]');if(!select||!DPC||!window.DPC_USER)return;
 const {error}=await DPC.from('dpc_support_tickets').update({status:select.value}).eq('id',select.dataset.supportStatus);
 if(error){toast('Impossible de modifier le statut.');return;}
 toast('Statut de la demande mis à jour.');
});

window.DPC_USER = null;
let dpcAuthReady = !DPC;
let dpcBootstrapping = !!DPC;
let dpcSessionSyncPromise = null;
async function dpcTouchActivity(){
  if(!DPC||!window.DPC_USER)return false;
  const {error}=await DPC.rpc('dpc_touch_last_seen');
  if(!error)return true;
  if(error.code==='42501'||/suspend|authentification requise/i.test(error.message||'')){
    try{await DPC.auth.signOut({scope:'local'});}catch(_){}
    window.DPC_USER=null;
    clearPersistentPlayer();
    toast('Ce compte est suspendu ou la session n’est plus valide. Contactez le support DELIVREPARCHRIST.');
    return false;
  }
  console.warn('Activité du compte DPC non synchronisée :',error.message);
  return false;
}
async function queueOwnedPlayer(){
  if(!DPC||!window.DPC_USER||!state.owned.length||!CATALOG.length||dpcAutoPlayerLoading)return;
  const ids=state.owned.map(String).sort(),key=window.DPC_USER.id+':'+ids.join(',');
  if(dpcAutoPlayerKey===key&&dpcQueue.length)return;
  dpcAutoPlayerLoading=true;
  try{await loadPlayerTracks(ids[0],true);if(dpcQueue.length)dpcAutoPlayerKey=key;}
  finally{dpcAutoPlayerLoading=false;}
}
async function syncDpcSessionInternal(){
  if(!DPC){dpcAuthReady=true;return;}
  const {data:{session}} = await DPC.auth.getSession();
  window.DPC_USER = session?.user || null;
  dpcAuthReady = true;

  if(window.DPC_USER)await dpcTouchActivity();
  if(window.DPC_USER){const uid=window.DPC_USER.id;const [pr,pu,fa,ll]=await Promise.all([DPC.from('profiles').select('full_name,phone,avatar_url').eq('id',uid).maybeSingle(),DPC.from('purchases').select('product_id').eq('user_id',uid),DPC.from('favorite_products').select('product_id').eq('user_id',uid),DPC.from('dpc_loyalty_ledger').select('points').eq('user_id',uid)]);state.profile=pr.data||null;state.loyaltyPoints=ll.error?state.loyaltyPoints:(ll.data||[]).reduce((sum,row)=>sum+Number(row.points||0),0);state.owned=pu.error?store.get('dpc_owned',state.owned):(pu.data||[]).map(x=>x.product_id);state.cart=state.cart.filter(id=>!isOwned(id));persist();state.favorites=fa.error?store.get('dpc_favorites',state.favorites):[...new Set([...(fa.data||[]).map(x=>String(x.product_id)),...store.get('dpc_favorites',[]).map(String)])];await refreshDpcOfflineProducts();if(!state.owned.length){clearPersistentPlayer();dpcAutoPlayerKey=null;}else queueOwnedPlayer();}else{clearPersistentPlayer();dpcAutoPlayerKey=null;state.profile=null;state.owned=[];state.favorites=[];state.loyaltyPoints=0;}const profileForm=document.getElementById('profileForm');if(!profileForm||profileForm.hidden)render();if(!dpcBootstrapping && (!profileForm||profileForm.hidden))render();if(window.DPC_USER){setupInstall();loadDpcNotifications();setTimeout(maybePromptPushOnboarding,900);}else{dpcNotificationRows=[];updateDpcNotificationBell();dpcNotificationPanelOpen=false;renderDpcNotificationPanel();}
}
function syncDpcSession(){
  if(dpcSessionSyncPromise)return dpcSessionSyncPromise;
  dpcSessionSyncPromise=syncDpcSessionInternal().catch(error=>{
    console.error('DPC session sync:',error);
    dpcAuthReady=true;
    throw error;
  }).finally(()=>{dpcSessionSyncPromise=null;});
  return dpcSessionSyncPromise;
}
async function loadDpcAdvertisements(){
  if(!DPC)return;
  const now=new Date().toISOString();
  const {data,error}=await DPC.from('dpc_advertisements').select('id,title,subtitle,image_path,target_url,sort_order').eq('is_active',true).or('starts_at.is.null,starts_at.lte.'+now).or('ends_at.is.null,ends_at.gt.'+now).order('sort_order',{ascending:true});
  if(error){console.warn('Publicités Supabase:',error.message);return;}
  const nextAds=(data||[]).filter(a=>a.image_path).map(a=>{const target=String(a.target_url||'').trim();let safe='';if(target){try{const u=new URL(target);if(['https:','http:'].includes(u.protocol))safe=u.href;}catch{}}return {...a,target_url:safe,image_url:DPC.storage.from('dpc-ads').getPublicUrl(a.image_path).data.publicUrl};});
  const snapshot=JSON.stringify(nextAds),changed=snapshot!==window.DPC_ADVERTISEMENTS_SNAPSHOT;
  window.DPC_ADVERTISEMENTS=nextAds;
  window.DPC_ADVERTISEMENTS_SNAPSHOT=snapshot;
  store.set('dpc_advertisements_cache',nextAds);
  if(changed&&currentRoute().name==='accueil')render({preserveScroll:true,scrollY:window.scrollY});
}
async function loadDpcCatalog(options={}){
  if(!DPC) return;
  const now=new Date().toISOString();
  const [catalogResult,promoResult]=await Promise.all([DPC.from('products').select('id,product_type,title,artist_name,description,price_xof,is_free,cover_path,is_published,sales_count,created_at').eq('is_published',true).order('created_at',{ascending:false}),DPC.from('promotions').select('id,product_id,title,discount_type,discount_value,starts_at,ends_at,popup_enabled,popup_message,popup_frequency').eq('is_active',true).lte('starts_at',now).gt('ends_at',now)]);
  const {data,error}=catalogResult;
  if(error){console.warn('Catalogue Supabase:',error.message);const cached=store.get('dpc_catalog_cache',[]);if(cached.length){CATALOG=cached;if(state.owned.length)queueOwnedPlayer();if(!options.silentUI&&['accueil','boutique','bibliotheque','lecteur'].includes(currentRoute().name))render();}return;}
  if(data){
    const promoByProduct=new Map((promoResult.data||[]).map(x=>[String(x.product_id),x]));
    const trackResult=data.length?await DPC.from('tracks').select('product_id,title,track_number').in('product_id',data.map(x=>x.id)).order('track_number',{ascending:true}):{data:[]};
    const tracksByProduct=new Map();(trackResult.data||[]).forEach(t=>{const key=String(t.product_id);if(!tracksByProduct.has(key))tracksByProduct.set(key,[]);tracksByProduct.get(key).push({title:t.title,number:t.track_number});});
    const next=data.map(p=>{const isFree=p.is_free===true||p.is_free===1||String(p.is_free).toLowerCase()==='true',base=isFree?0:(Number(p.price_xof)||0),pr=promoByProduct.get(String(p.id));let discounted=base;if(pr&&!isFree){discounted=pr.discount_type==='percentage'?Math.max(1,Math.round(base*(100-Number(pr.discount_value))/100)):Math.max(1,base-Number(pr.discount_value));}const trackList=tracksByProduct.get(String(p.id))||[];return {id:p.id,type:p.product_type,title:p.title,artist:p.artist_name,price:isFree?0:discounted,basePrice:base,isFree,promoPrice:!isFree&&discounted<base?discounted:null,promoTitle:pr?.title||'',tracks:trackList.length||1,trackList,art:p.cover_path||'cover-adoration.jpg',desc:p.description||'',salesCount:p.sales_count||0,remote:true};});
    window.DPC_ACTIVE_POPUPS=(promoResult.data||[]).filter(x=>x.popup_enabled);if(!options.silentUI)maybeShowDpcPopup();
    const changed=JSON.stringify(next)!==JSON.stringify(CATALOG);
    CATALOG=next;
    store.set('dpc_catalog_cache',next);
    if(state.owned.length)queueOwnedPlayer();
    if(changed && !options.silentUI && ['accueil','boutique','bibliotheque','lecteur'].includes(currentRoute().name)){
      const y=window.scrollY, activeId=document.activeElement?.id;
      const selectionStart=document.activeElement?.selectionStart, selectionEnd=document.activeElement?.selectionEnd;
      render();window.scrollTo({top:y,behavior:'instant'});
      if(activeId){const next=document.getElementById(activeId);if(next){next.focus({preventScroll:true});if(typeof selectionStart==='number' && typeof next.setSelectionRange==='function')next.setSelectionRange(selectionStart,selectionEnd);}}
    }
  }
}

function maybeShowDpcPopup(){
  const promos=window.DPC_ACTIVE_POPUPS||[];
  const now=Date.now();
  const p=promos.find(x=>{
    const key='dpc_popup_'+x.id,seen=store.get(key,0);
    return x.is_active!==false && (!seen || (x.popup_frequency==='daily' && now-seen>86400000));
  });
  if(!p||document.getElementById('dpcPromoModal'))return;
  const product=CATALOG.find(x=>String(x.id)===String(p.product_id));
  const coverUrl=product?artworkUrl(product):'';
  const modal=document.createElement('div');modal.id='dpcPromoModal';modal.className='dpc-promo-backdrop';
  modal.innerHTML='<section class="dpc-promo-modal" role="dialog" aria-modal="true" aria-labelledby="dpcPromoTitle"><button class="dpc-promo-close" type="button" aria-label="Fermer" data-promo-close>×</button>'+(coverUrl?'<img class="dpc-promo-cover" src="'+esc(coverUrl)+'" alt="">':'')+'<span class="kicker">OFFRE DPC</span><h2 id="dpcPromoTitle">'+esc(p.title)+'</h2><p>'+esc(p.popup_message||'Découvrez cette offre spéciale dans notre boutique musicale.')+'</p>'+(product?'<a class="btn btn-primary btn-block" href="#produit/'+encodeURIComponent(product.id)+'" data-promo-close>Découvrir l’offre</a>':'<a class="btn btn-primary btn-block" href="#boutique" data-promo-close>Découvrir la boutique</a>')+'<button class="dpc-promo-later" type="button" data-promo-close>Peut-être plus tard</button></section>';
  document.body.appendChild(modal);
  const dismiss=()=>{store.set('dpc_popup_'+p.id,Date.now());modal.remove();};
  modal.querySelectorAll('[data-promo-close]').forEach(b=>b.addEventListener('click',dismiss));
  modal.addEventListener('click',e=>{if(e.target===modal)dismiss();});
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const m=document.getElementById('dpcPromoModal');if(m){m.remove();}}});

function openDpcDonationModal(){
  if(document.getElementById('dpcDonationModal'))return;
  const modal=document.createElement('div');modal.id='dpcDonationModal';modal.className='dpc-payment-modal dpc-donation-modal';
  modal.innerHTML='<section class="dpc-payment-dialog" role="dialog" aria-modal="true" aria-labelledby="dpcDonationTitle"><header class="dpc-payment-head"><div><span class="kicker">SOUTENIR DELIVRÉ PAR CHRIST</span><h2 id="dpcDonationTitle">Faire un don</h2></div><button type="button" class="dpc-payment-close" aria-label="Fermer">×</button></header><p class="dpc-donation-intro">Votre soutien contribue au développement de la musique chrétienne et à la visibilité des artistes.</p><label class="dpc-donation-field">Montant du don <span class="dpc-donation-currency">FCFA</span><input id="dpcDonationAmount" type="number" min="100" step="100" inputmode="numeric" placeholder="Ex. 2 000" required></label><div class="dpc-donation-presets" aria-label="Montants suggérés"><button type="button" data-donation-amount="1000">1 000 F</button><button type="button" data-donation-amount="2000">2 000 F</button><button type="button" data-donation-amount="5000">5 000 F</button><button type="button" data-donation-amount="10000">10 000 F</button></div><label class="dpc-donation-field">Moyen de paiement<select id="dpcDonationMethod"><option value="orange">Orange Money</option><option value="wave">Wave</option><option value="moov">Moov Money</option></select></label><div class="dpc-payment-account" id="dpcDonationAccount"></div><p class="dpc-payment-help">Effectuez le transfert depuis votre application Mobile Money. Vérifiez le numéro et le nom du bénéficiaire avant de confirmer.</p><div class="dpc-donation-actions"><button class="btn btn-primary btn-block" type="button" id="dpcDonationCopy">Copier le numéro</button><button class="btn btn-ghost btn-block" type="button" id="dpcDonationWhatsApp">Confirmer mon don sur WhatsApp</button></div><p class="dpc-payment-status" id="dpcDonationStatus" role="status" aria-live="polite"></p></section>';
  document.body.appendChild(modal);
  const close=()=>modal.remove(),method=modal.querySelector('#dpcDonationMethod'),account=modal.querySelector('#dpcDonationAccount'),amount=modal.querySelector('#dpcDonationAmount'),status=modal.querySelector('#dpcDonationStatus');
  modal.querySelectorAll('[data-donation-amount]').forEach(button=>button.addEventListener('click',()=>{amount.value=button.dataset.donationAmount;modal.querySelectorAll('[data-donation-amount]').forEach(item=>item.classList.toggle('active',item===button));}));
  amount.addEventListener('input',()=>modal.querySelectorAll('[data-donation-amount]').forEach(item=>item.classList.toggle('active',Number(item.dataset.donationAmount)===Number(amount.value))));
  const details={orange:{name:'Orange Money',number:'90908767',holder:'Jonathan Dakouo'},wave:{name:'Wave',number:'90908767',holder:'Jonathan Dakouo'},moov:{name:'Moov Money',number:'64676798',holder:'Jonathan Dakouo'}};
  const update=()=>{const m=details[method.value];account.innerHTML='<strong>'+esc(m.name)+'</strong><span>Numéro : <b>'+esc(m.number)+'</b></span><span>Bénéficiaire : <b>'+esc(m.holder)+'</b></span>';};
  modal.querySelector('.dpc-payment-close').addEventListener('click',close);modal.addEventListener('click',e=>{if(e.target===modal)close();});method.addEventListener('change',update);
  modal.querySelector('#dpcDonationCopy').addEventListener('click',async()=>{const m=details[method.value];try{await navigator.clipboard.writeText(m.number);status.textContent='Numéro copié : '+m.number;}catch(_){status.textContent='Numéro à saisir : '+m.number;}});
  modal.querySelector('#dpcDonationWhatsApp').addEventListener('click',()=>{const value=Math.floor(Number(amount.value));if(!Number.isFinite(value)||value<100){status.textContent='Indiquez un montant d’au moins 100 FCFA.';amount.focus();return;}const m=details[method.value],message='Bonjour DPC, je souhaite confirmer un don de '+value.toLocaleString('fr-FR')+' FCFA par '+m.name+' au '+m.number+' au nom de '+m.holder+'.';window.open('https://wa.me/22390908767?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');});
  update();
}
function setupHomeCarousel(){
  const root=$('.home-carousel');
  if(!root || root.dataset.ready) return;
  root.dataset.ready='1';
  const slides=[...root.querySelectorAll('.hero-slide')];
  const dots=[...root.querySelectorAll('.carousel-dot')];
  const donationButton=root.querySelector('[data-dpc-donation]');
  if(donationButton) donationButton.addEventListener('click',openDpcDonationModal);
  if(slides.length<2) return;
  let active=0, timer=null;
  const show=(index)=>{
    active=(index+slides.length)%slides.length;
    slides.forEach((slide,i)=>slide.classList.toggle('active',i===active));
    dots.forEach((dot,i)=>{dot.classList.toggle('active',i===active);dot.setAttribute('aria-pressed',String(i===active));});
  };
  const start=()=>{clearInterval(timer);timer=setInterval(()=>show(active+1),5000);};
  dots.forEach((dot)=>dot.addEventListener('click',()=>{show(Number(dot.dataset.slide));start();}));
  root.addEventListener('mouseenter',()=>clearInterval(timer));
  root.addEventListener('mouseleave',start);
  root.addEventListener('focusin',()=>clearInterval(timer));
  root.addEventListener('focusout',start);
  start();
}
function bindDpcForms(){
  // Onglets connexion/inscription : délégation en capture pour rester fiables
  // après chaque rendu PWA et éviter qu'un autre gestionnaire bloque le clic.
  if(!bindDpcForms.authTabsBound){
    document.addEventListener('click',e=>{
      const btn=e.target.closest('[data-auth-mode]');
      if(!btn)return;
      const next=btn.dataset.authMode;
      if(next!=='login'&&next!=='signup')return;
      e.preventDefault();e.stopPropagation();
      if(authMode===next)return;
      authMode=next;
      render();
    },true);
    bindDpcForms.authTabsBound=true;
  }
  document.querySelectorAll('[data-oauth]').forEach(btn=>btn.addEventListener('click',async()=>{
    const provider=btn.dataset.oauth;
    if(!DPC_OAUTH_READY[provider]) return toast('Connexion '+(provider==='google'?'Google':'Facebook')+' pas encore activée. Utilisez votre e-mail en attendant.');
    if(!DPC) return toast('Connexion serveur indisponible.');
    btn.disabled=true;
    const {error}=await DPC.auth.signInWithOAuth({provider,options:{redirectTo:`${location.origin}/#accueil`}});
    if(error){btn.disabled=false;toast(error.message);}
  }));
  const sf=$('#signupForm'); if(sf){sf.dataset.dpcSubmitBound='true'; sf.addEventListener('submit',async e=>{
     e.preventDefault(); if(!DPC) return toast('Connexion serveur indisponible.');
     const submit=sf.querySelector('[type=submit]'); if(submit.disabled)return; submit.disabled=true;
     try{
       const f=new FormData(sf), full_name=String(f.get('full_name')).trim(), phone=normalizeDpcPhone(f.get('phone'),f.get('country_code')), password=String(f.get('password'));
       if(password!==String(f.get('password_confirm')))throw new Error('Les deux mots de passe ne correspondent pas.');
       const {data,error}=await DPC.auth.signUp({phone,password,options:{data:{full_name,phone}}});
       if(error)throw error;
       if(data.session){window.DPC_USER=data.user;location.hash='#accueil';toast('Bienvenue sur DELIVREPARCHRIST ! Votre inscription est confirmée.');render();}
       else toast('Inscription enregistrée. Une notification de bienvenue vous attendra après votre première connexion, dès confirmation du numéro.');
     }catch(error){console.error('Inscription DPC:',error);toast(error.message||'Inscription impossible. Réessayez.');}
     finally{if(submit.isConnected)submit.disabled=false;}
   });}
   const lf=$('#loginForm'); if(lf){lf.dataset.dpcSubmitBound='true'; lf.addEventListener('submit',async e=>{
    e.preventDefault(); if(!DPC) return toast('Connexion serveur indisponible.');
    const submit=lf.querySelector('[type=submit]'); if(submit.disabled)return; submit.disabled=true;
    try{
      const f=new FormData(lf);
      localStorage.setItem('dpc_remember_session',f.get('remember')==='on'?'true':'false');
      const identifier=dpcAuthIdentifier(f.get('identifier'));
       const {data,error}=await DPC.auth.signInWithPassword({...identifier,password:String(f.get('password'))});
      if(error)throw error;
      // L'authentification est déjà confirmée par Supabase : afficher immédiatement
      // l'espace connecté et laisser la synchronisation secondaire se terminer en arrière-plan.
      window.DPC_USER=data.user;dpcAuthReady=true;
      if(location.hash!=='#accueil')location.hash='#accueil';
      render();
      toast('Connexion réussie.');
      Promise.resolve().then(async()=>{
        const pendingSync=dpcSessionSyncPromise;
        if(pendingSync)await pendingSync.catch(()=>{});
        await syncDpcSession();
      }).catch(syncError=>console.warn('Synchronisation du compte après connexion :',syncError));
    }catch(error){console.error('Connexion DPC:',error);toast(error.message||'Connexion impossible. Vérifiez votre connexion Internet et réessayez.');}
    finally{if(submit.isConnected)submit.disabled=false;}
  });}
}
const originalRender=render;
render=function(){originalRender();bindDpcForms();setupHomeCarousel();};
let dpcCatalogRefreshBusy=false;
async function refreshDpcCatalogSafely(){
  if(!DPC||dpcCatalogRefreshBusy||document.visibilityState!=='visible')return;
  const active=document.activeElement, audio=document.getElementById('dpcAudio');
  // Synchronisation réseau en arrière-plan : ne remplace jamais l'écran affiché.
  if((active&&(/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)||active.isContentEditable))||
     (audio&&!audio.paused)||window.DPC_PAYMENT_IN_PROGRESS)return;
  dpcCatalogRefreshBusy=true;
  try{await loadDpcCatalog({silentUI:true});}
  catch(error){console.warn('Actualisation silencieuse du catalogue DPC :',error);}
  finally{dpcCatalogRefreshBusy=false;}
}
if(DPC){
  DPC.auth.onAuthStateChange(()=>{setTimeout(async()=>{try{await syncDpcSession();await Promise.all([loadDpcAdvertisements(),loadDpcCatalog()]);}catch(error){console.warn('Actualisation après connexion :',error);}if(currentRoute().name==='accueil')render({preserveScroll:true,scrollY:window.scrollY});},0)});
  let dpcFocusRefreshAt=0;
  const refreshAfterReturn=()=>{
    if(document.visibilityState==='hidden')return;
    const route=currentRoute().name;
    if(!['accueil','boutique'].includes(route))return;
    // Ne jamais remplacer un formulaire en cours de saisie ou un profil en édition.
    const loginForm=document.getElementById('loginForm'),signupForm=document.getElementById('signupForm');
    const profileForm=document.getElementById('profileForm'),avatarInput=document.getElementById('avatarFile');
    if(loginForm||signupForm||(profileForm&&!profileForm.hidden)||(avatarInput&&avatarInput.files&&avatarInput.files.length))return;
    const now=Date.now();if(now-dpcFocusRefreshAt<4000)return;dpcFocusRefreshAt=now;
    syncDpcSession();refreshDpcCatalogSafely();
  };
  window.addEventListener('focus',refreshAfterReturn);
  document.addEventListener('visibilitychange',refreshAfterReturn);
  window.addEventListener('pageshow',event=>{if(event.persisted)refreshAfterReturn();});
}

/* Conserve la position même si le navigateur ferme/recharge brutalement l'onglet. */
window.addEventListener('pagehide',()=>saveDpcPlayback(true));
window.addEventListener('beforeunload',()=>saveDpcPlayback(true));

/* ---------- Démarrage ---------- */

$('#year').textContent = new Date().getFullYear();
if (!location.hash) location.hash = '#accueil';
setupInstall();
setupPersistentPlayer();
if(DPC){
  syncDpcSession().catch(()=>{}).finally(()=>{
    loadDpcAdvertisements().catch(error=>console.warn('Chargement des publicités DPC :',error));
    dpcBootstrapping=false;
    // Une ancienne route Compte restaurée par Android ne doit pas devenir la page d'accueil d'un visiteur.
    if(new URLSearchParams(location.search).get('source')==='pwa' && currentRoute().name==='compte')location.hash='#accueil';
    render();window.dispatchEvent(new Event('dpc-app-ready'));setTimeout(refreshDpcCatalogSafely,0);
  });
  setInterval(refreshDpcCatalogSafely,15000);
  setInterval(()=>{if(window.DPC_USER)dpcTouchActivity().catch(error=>console.warn('Présence DPC :',error));},5*60*1000);
}else{dpcBootstrapping=false;render();window.dispatchEvent(new Event('dpc-app-ready'));}

/* Vérification PWA silencieuse : contrôle des nouveaux fichiers en arrière-plan,
   sans recharger la page ni interrompre la session en cours. */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('./service-worker.js',{updateViaCache:'none'}).then(reg=>{
      if(reg.waiting)reg.waiting.postMessage({type:'DPC_SKIP_WAITING'});
      const inspect=()=>{
        if(document.visibilityState==='visible')reg.update().catch(()=>{});
      };
      inspect();
      setInterval(inspect,15000);
    }).catch(error=>console.warn('DELIVREPARCHRIST : vérification des mises à jour indisponible.',error));
  });
}
