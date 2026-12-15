/* DELIVREPARCHRIST — catalogue alimenté exclusivement par Supabase. */
let CATALOG = [];
const DEMO_DURATION = 212; // conservé pour compatibilité du lecteur historique

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('fr-FR').format(n).replace(/\u202f/g,' ') + ' FCFA';
const mmss = s => `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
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
const cartTotal = () => state.cart.filter(id => !isOwned(id)).map(pid).filter(Boolean).reduce((s, p) => s + p.price, 0);
const priceHTML = p => p?.isFree ? '<span class="free-price">Gratuit</span>' : p && p.promoPrice && p.promoPrice < p.basePrice ? '<span class="promo-price"><del>'+money(p.basePrice)+'</del><strong>'+money(p.promoPrice)+'</strong></span>' : money(p?.price || 0);

let filter = 'all', query = '', selectedArtist = '', timer = null, pos = 0, playing = false, trackIdx = 0, deferredInstall = null;
let dpcSessionSyncVersion = 0;
// Empêche le rendu provisoire sans session de laisser un utilisateur connecté sur Profil au démarrage.
let dpcStartupRoutePending = true;
let dpcQueue = [], dpcQueueIndex = 0, dpcCurrentProductId = null, dpcRefreshing = false, dpcRepeatMode = 'off', dpcPlayerMinimized = false;

const ICON_CART = '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.2 11.1a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></svg>';

function artworkUrl(p){
  if (p.remote && p.art && /^https?:\/\//i.test(p.art)) return p.art;
  if (p.remote && p.art && DPC) return DPC.storage.from('dpc-covers').getPublicUrl(p.art).data.publicUrl;
  return './assets/' + encodeURIComponent(p.art || 'cover-adoration.jpg');
}
function cover(p, extra = ''){
  const src=artworkUrl(p);
  return `<div class="cover ${extra}" role="img" aria-label="Pochette : ${esc(p.title)}" style="background-image:linear-gradient(180deg,transparent 45%,rgba(0,0,0,.55)),url('${esc(src)}')"><span class="cover-badge">${p.type === 'album' ? 'Album' : 'Single'}</span></div>`;
}
function thumb(p){ const src=artworkUrl(p); return `<div class="thumb" role="img" aria-label="${esc(p.title)}" style="background-image:url('${esc(src)}')"></div>`; }

function actionFor(p){
  if (isOwned(p.id)) return `<a class="btn btn-primary card-main-action" href="#lecteur/${p.id}">Écouter</a>`;
  if (p.isFree) return window.DPC_USER ? `<button class="btn btn-primary card-main-action" data-free-claim="${p.id}">Obtenir gratuitement</button>` : `<a class="btn btn-primary card-main-action" href="#compte">Se connecter</a>`;
  if (state.cart.includes(p.id)) return `<a class="btn btn-ghost card-main-action" href="#panier">Voir le panier</a>`;
  return `<button class="btn btn-primary card-main-action" data-add="${p.id}" aria-label="Acheter ${esc(p.title)}">Acheter</button>`;
}

function card(p, home=false){
  const sales = Number(p.salesCount||0);
  return `<article class="product">
    <div class="product-cover-wrap">
      <a class="product-link" href="#produit/${p.id}" aria-label="Voir la fiche de ${esc(p.title)}">${cover(p)}</a>
    </div>
    <div class="product-meta">
      <a class="product-title" href="#produit/${p.id}">${esc(p.title)}</a>
      <div class="product-artist">${esc(p.artist)}</div>
      <div class="product-foot"><span class="price">${isOwned(p.id) ? '<span class="chip owned-label">Déjà acheté</span>' : priceHTML(p)}</span>${home ? '<span class="product-sales">♫ '+sales+' vente(s)</span>' : '<div class="product-controls">'+actionFor(p)+'</div>'}</div>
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
 const ads=window.DPC_ADVERTISEMENTS||[];
 if(!ads.length)return `<section class="home-carousel" aria-label="Espaces publicitaires partenaires">
 <div class="hero-slide active"><img src="./assets/hero-worship.jpg" alt="Espace publicitaire partenaire" width="1280" height="400"><div class="ad-overlay"><span class="ad-kicker">Espace partenaire 01</span><strong>Votre publicité ici</strong><small>Présentez votre marque à notre communauté</small></div></div>
 <div class="hero-slide"><img src="./assets/cover-louange.jpg" alt="Espace publicitaire partenaire" width="1280" height="400" loading="lazy"><div class="ad-overlay"><span class="ad-kicker">Espace partenaire 02</span><strong>Devenez partenaire</strong><small>Faites connaître vos produits et événements</small></div></div>
 <div class="hero-slide"><img src="./assets/cover-fidele.jpg" alt="Espace publicitaire partenaire" width="1280" height="400" loading="lazy"><div class="ad-overlay"><span class="ad-kicker">Espace partenaire 03</span><strong>Réservez votre bannière</strong><small>Votre campagne peut apparaître ici</small></div></div>
 <div class="carousel-dots"><button class="carousel-dot active" data-slide="0" aria-label="Publicité 1"></button><button class="carousel-dot" data-slide="1" aria-label="Publicité 2"></button><button class="carousel-dot" data-slide="2" aria-label="Publicité 3"></button></div></section>`;
 const slides=ads.map((a,i)=>{const content='<img src="'+esc(a.image_url)+'" alt="'+esc(a.title)+'" width="1280" height="400" '+(i?'loading="lazy"':'fetchpriority="high"')+'><div class="ad-overlay"><span class="ad-kicker">Partenaire · '+String(i+1).padStart(2,'0')+'</span><strong>'+esc(a.title)+'</strong>'+(a.subtitle?'<small>'+esc(a.subtitle)+'</small>':'')+'</div>';return a.target_url?'<a class="hero-slide'+(i===0?' active':'')+'" href="'+esc(a.target_url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(a.title)+'">'+content+'</a>':'<div class="hero-slide'+(i===0?' active':'')+'" aria-label="'+esc(a.title)+'">'+content+'</div>';}).join('');
 const dots=ads.map((a,i)=>'<button class="carousel-dot'+(i===0?' active':'')+'" type="button" data-slide="'+i+'" aria-label="Publicité '+(i+1)+'" aria-pressed="'+(i===0)+'"></button>').join('');
 return '<section class="home-carousel" aria-label="Publicités partenaires">'+slides+'<div class="carousel-dots" role="group" aria-label="Choisir une publicité">'+dots+'</div></section>';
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
function pageHome(){
  filter='all';
  return `
    ${renderPartnerCarousel()}
    ${searchMarkup()}
    <section class="section home-music-section">
      ${selectedArtist?`<div class="head home-selected-artist"><h2>${esc(selectedArtist)}</h2></div>`:''}
      <div id="homeGrid">${gridHTML(true)}</div>
    </section>`;
}
function pageShop(){
  const f=[['instrumental','Instrumentales / Beats'],['album','Albums'],['single','Singles']].map(([k,l])=>`<button class="filter" data-filter="${k}" aria-pressed="${filter===k}">${l}</button>`).join('');
  return `
    ${artistStripMarkup()}
    ${searchMarkup()}
    <div class="filters" role="group" aria-label="Filtrer">${f}</div>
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
    return '<div class="row library-row" data-library-item data-library-search="'+esc((p.title+' '+p.artist).toLocaleLowerCase('fr'))+'">'+thumb(p)+'<div class="info"><b>'+esc(p.title)+'</b><span>'+esc(p.artist)+'</span><small class="offline-state">'+(downloaded?'Disponible sur cet appareil':'Écoute en ligne')+'</small></div><div class="library-actions"><a class="library-play'+(isPlaying?' is-playing':'')+'" href="#lecteur/'+p.id+'" aria-label="'+(isPlaying?'En écoute : ':'Écouter ')+esc(p.title)+'"><span aria-hidden="true">'+(isPlaying?'♫':'▶')+'</span> Écouter</a><button class="library-offline-btn" type="button" data-offline="'+p.id+'">'+(downloaded?'Retirer':'Télécharger')+'</button></div></div>';
  }).join('')+'</div>':'<div class="library-empty-inline">Aucun contenu dans cette catégorie pour le moment.</div>';
  const empty='<div class="empty library-empty"><div class="ico">♫</div><h2>Votre bibliothèque vous attend</h2><p>Les albums et singles achetés apparaîtront ici. Découvrez les artistes et vos premières musiques.</p><a class="btn btn-primary" href="#boutique">Découvrir la musique</a></div>';
  const favHtml=favs.length?'<div class="list library-list">'+favs.map(p=>'<div class="row library-row" data-library-item data-library-search="'+esc((p.title+' '+p.artist).toLocaleLowerCase('fr'))+'">'+thumb(p)+'<div class="info"><b>'+esc(p.title)+'</b><span>'+esc(p.artist)+'</span><a class="link" href="#produit/'+p.id+'">Voir le titre</a></div><button class="favorite-btn" type="button" data-favorite="'+p.id+'" aria-pressed="true" aria-label="Retirer des favoris">♥</button></div>').join('')+'</div>':'<div class="library-empty-inline">Ajoutez des titres à vos favoris depuis la boutique pour les retrouver ici.</div>';
  const filters=[['all','Tout'],['album','Albums'],['single','Singles'],['instrumental','Instrumentales'],['favorite','Favoris']].map(([k,l],i)=>'<button type="button" class="library-filter" data-library-filter="'+k+'" aria-pressed="'+(i===0?'true':'false')+'">'+l+'</button>').join('');
  return head+'<section class="library-tools"><label class="library-search"><span aria-hidden="true">⌕</span><input id="librarySearch" type="search" placeholder="Rechercher dans ma bibliothèque" aria-label="Rechercher dans ma bibliothèque"></label><div class="library-filters" role="group" aria-label="Filtrer la bibliothèque">'+filters+'</div></section>'
    +(owned.length?'<section class="library-section" data-library-section="album"><div class="head"><div><h2>Mes albums</h2><small>Vos albums achetés</small></div><span class="account-count">'+albums.length+'</span></div>'+renderOwned(albums)+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section><section class="library-section" data-library-section="single"><div class="head"><div><h2>Mes singles</h2><small>Vos titres achetés</small></div><span class="account-count">'+singles.length+'</span></div>'+renderOwned(singles)+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section><section class="library-section" data-library-section="instrumental"><div class="head"><div><h2>Mes instrumentales</h2><small>Vos beats achetés</small></div><span class="account-count">'+instrumentals.length+'</span></div>'+renderOwned(instrumentals)+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section>':'<section class="library-section">'+empty+'</section>')
    +'<section class="library-section" data-library-section="favorite"><div class="head"><div><h2>Mes favoris</h2><small>Les titres à retrouver facilement</small></div><span class="account-count">'+favs.length+'</span></div>'+favHtml+'<p class="library-no-results" hidden>Aucun résultat pour cette recherche.</p></section>';
}
function pageDetail(id){
  const p = pid(id); if (!p) return notFound();
  const owned = isOwned(p.id);
  const inCart = state.cart.includes(p.id);
  const typeLabel = p.type === 'album' ? 'Album' : p.type === 'instrumental' ? 'Instrumentale' : 'Single';
  const trackRows = Array.isArray(p.trackList) ? p.trackList : [];
  const trackCount = Number(p.tracks) || trackRows.length || 1;
  const actions = owned
    ? `<a class="btn btn-primary detail-buy-button" href="#lecteur/${p.id}">Écouter maintenant</a>`
    : p.isFree
      ? (window.DPC_USER ? `<button class="btn btn-primary detail-buy-button" type="button" data-free-claim="${p.id}">Ajouter gratuitement à ma bibliothèque</button>` : `<a class="btn btn-primary detail-buy-button" href="#compte">Se connecter pour obtenir ce titre</a>`)
      : inCart
        ? `<a class="btn btn-primary detail-buy-button" href="#panier">Voir mon panier</a>`
        : `<button class="btn btn-primary detail-buy-button" type="button" data-add="${p.id}">Ajouter au panier</button>`;
  const favoriteLabel = state.favorites.includes(String(p.id)) ? "♥ Dans mes favoris" : "♡ Ajouter aux favoris";
  const tracks = trackRows.length > 1 ? `
    <section class="detail-content-section" aria-label="Liste des pistes">
      <div class="detail-section-heading"><div><span class="kicker">LE CONTENU</span><h2>${p.type === 'album' ? 'Titres de l’album' : 'Pistes disponibles'}</h2></div><span class="detail-count">${trackRows.length} piste${trackRows.length > 1 ? 's' : ''}</span></div>
      <ol class="detail-track-list">${trackRows.map((t,i)=>`<li><span class="detail-track-number">${Number(t.number)||i+1}</span><span class="detail-track-title">${esc(t.title||('Piste '+(i+1)))}</span></li>`).join('')}</ol>
    </section>` : '';
  const description = String(p.desc || '').trim();
  return `
    <div class="product-detail-page">
      <a class="detail-back" href="#boutique"><span aria-hidden="true">←</span> Retour à la boutique</a>
      <section class="detail">
        <div class="detail-artwork-column">
          <div class="detail-artwork">${cover(p)}</div>
        </div>
        <div class="detail-info">
          <div class="detail-heading-line">
            <span class="detail-type">${typeLabel}</span>
            <h1>${esc(p.title)}</h1>
            <p class="detail-artist"><span>Interprète :</span><strong>${esc(p.artist || 'Artiste non renseigné')}</strong></p>
          </div>
          <div class="detail-social-proof"><span>♫ ${Number(p.salesCount||0)} achat${Number(p.salesCount||0)>1?'s':''}</span><span id="reviewSummary">Chargement des avis…</span><span class="detail-track-total">${trackCount} titre${trackCount > 1 ? 's' : ''}</span></div>
        </div>
      </section>
      <section class="detail-purchase" aria-label="Achat de cet article">
        <div class="detail-price-panel"><span>${owned ? 'Votre achat' : 'Prix de vente'}</span><div class="price-big">${owned ? '<span class="chip owned-label">Déjà acheté</span>' : priceHTML(p)}</div></div>
        <div class="detail-actions">${actions}</div>
      </section>
      <div class="detail-secondary-row">
        ${window.DPC_USER ? `<button class="favorite-detail detail-favorite" type="button" data-favorite="${p.id}" aria-pressed="${state.favorites.includes(String(p.id))}">${favoriteLabel}</button>` : ''}
        ${description ? `<div class="detail-description"><h2>À propos de ce contenu</h2><p>${esc(description)}</p></div>` : ''}
      </div>
      ${tracks}
      <section class="reviews-section detail-reviews" id="reviewsSection" data-product-id="${esc(p.id)}">
        <div class="head"><div><span class="kicker">COMMUNAUTÉ</span><h2>Avis des auditeurs</h2></div><span class="account-count" id="reviewCount">0 avis</span></div>
        <div id="reviewsList" class="reviews-list"><p class="lead">Chargement des commentaires…</p></div>
        ${window.DPC_USER && owned ? `<form id="reviewForm" class="review-form"><h3>Votre avis compte</h3><label>Votre note</label><div class="rating-picker" role="radiogroup" aria-label="Note de 1 à 5">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="rating" value="${n}" ${n===5?'checked':''}><span aria-hidden="true">★</span></label>`).join('')}</div><label for="reviewComment">Votre commentaire</label><textarea id="reviewComment" name="comment" rows="4" minlength="3" maxlength="1200" required placeholder="Partagez votre expérience avec les autres auditeurs…"></textarea><button class="btn btn-primary" type="submit">Publier mon avis</button></form>` : `<p class="notice">${window.DPC_USER ? 'Achetez ce titre pour pouvoir laisser une note et un commentaire.' : 'Connectez-vous et achetez ce titre pour laisser un avis.'}</p>`}
      </section>
    </div>`;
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
  $('#reviewsList').innerHTML=rows.length?rows.map(x=>'<article class="review-item"><div class="review-top"><strong>Auditeur</strong><span class="review-stars" aria-label="'+x.rating+' sur 5">'+('★'.repeat(x.rating))+('☆'.repeat(5-x.rating))+'</span></div><p>'+esc(x.comment)+'</p><small>'+new Date(x.created_at).toLocaleDateString('fr-FR')+'</small></article>').join(''):'<p class="lead">Soyez le premier à partager votre avis après votre achat.</p>';
  const form=$('#reviewForm'); if(form && me.data){form.rating.value=String(me.data.rating);form.comment.value=me.data.comment;}
}
function pagePlayer(id){
  const p = pid(id);
  if (!p) return notFound();
  if (!isOwned(p.id)) return `<div class="empty"><div class="ico">🔒</div><h2>Réservé aux acheteurs</h2><p>Achetez ce contenu pour le retrouver dans votre bibliothèque.</p><a class="btn btn-primary" href="#produit/${p.id}">Voir la fiche</a></div>`;
  return `<section class="full-player-page" aria-label="Lecteur musical"><div class="full-player-top"><a class="full-player-back" href="#bibliotheque" aria-label="Retour à la bibliothèque">‹ <span>Bibliothèque</span></a></div><section class="player-panel full-player-panel" id="playerContent" data-product-id="${esc(p.id)}"><div class="player-loading"><span class="ico">♫</span><p>Préparation de votre écoute sécurisée…</p></div></section><p class="full-player-security">Écoute sécurisée · Réservée aux acheteurs</p></section>`;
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
    const request=indexedDB.open(DPC_OFFLINE_DB,2);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains('tracks'))db.createObjectStore('tracks',{keyPath:'key'});
      if(!db.objectStoreNames.contains('keys'))db.createObjectStore('keys',{keyPath:'key'});
      if(!db.objectStoreNames.contains('downloads'))db.createObjectStore('downloads',{keyPath:'key'});
      if(!db.objectStoreNames.contains('chunks'))db.createObjectStore('chunks',{keyPath:'key'});
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error('Stockage indisponible.'));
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
  let parts=[];
  if(record.chunked){
    const rows=await dpcOfflineAll('chunks');
    const chunks=rows.filter(x=>x.downloadKey===record.key).sort((a,b)=>a.index-b.index);
    if(chunks.length!==record.chunkCount)throw new Error('Le téléchargement hors connexion est incomplet. Reconnectez-vous pour le reprendre.');
    for(const chunk of chunks){
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:chunk.iv},key,chunk.cipher);
      parts.push(new Uint8Array(clear));
    }
  }else{
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv},key,record.cipher);
    parts=[clear];
  }
  track._offlineUrl=URL.createObjectURL(new Blob(parts,{type:record.mime||'audio/mpeg'}));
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
    const allChunks=await dpcOfflineAll('chunks'),allDownloads=await dpcOfflineAll('downloads');
    const downloadKeys=new Set([...records.map(x=>x.key),...allDownloads.filter(x=>x.userId===uid&&String(x.productId)===String(productId)).map(x=>x.key)]);
    for(const record of records)await dpcOfflineDelete('tracks',record.key);
    for(const chunk of allChunks.filter(x=>downloadKeys.has(x.downloadKey)))await dpcOfflineDelete('chunks',chunk.key);
    for(const download of allDownloads.filter(x=>downloadKeys.has(x.key)))await dpcOfflineDelete('downloads',download.key);
    state.offline=await dpcOfflineProductIds(uid);persist();
    toast('Téléchargement retiré de cet appareil.');render();
  }catch(error){if(button)button.disabled=false;toast(error.message||'Suppression impossible.');}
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
    if(!tracks.length){state.offline=await dpcOfflineProductIds(uid);persist();toast('Cette musique est déjà disponible hors connexion.');if(button)button.disabled=false;render();return;}
    const free=Number(estimate?.quota||0)-Number(estimate?.usage||0);
    if(estimate?.quota&&free<8*1024*1024)throw new Error('Espace de stockage insuffisant sur le téléphone.');
    const key=await getDpcOfflineKey(uid),product=pid(productId);
    const CHUNK_SIZE=1024*1024;
    let saved=0;
    for(let i=0;i<tracks.length;i++){
      const track=tracks[i],downloadKey=uid+':'+track.id;
      if(button)button.textContent='Préparation '+(i+1)+'/'+tracks.length+'…';
      // Chaque piste est autorisée côté serveur avant son transfert. Les requêtes Range
      // permettent de reprendre au dernier bloc chiffré déjà validé.
      const grant=await DPC.functions.invoke('dpc-audio-stream',{body:{action:'create',track_id:track.id}});
      if(grant.error||!grant.data?.stream_url)throw new Error('Le serveur n’a pas autorisé le téléchargement de '+(track.title||'la piste')+'.');
      let streamUrl=grant.data.stream_url;
      const head=await fetch(streamUrl,{method:'HEAD',cache:'no-store',credentials:'omit'});
      if(!head.ok)throw new Error('Impossible de préparer le téléchargement ('+head.status+').');
      const total=Number(head.headers.get('Content-Length')||0);
      if(!Number.isSafeInteger(total)||total<=0)throw new Error('La taille de cette piste ne peut pas être vérifiée. Réessayez avec une meilleure connexion.');
      const mime=head.headers.get('Content-Type')||'audio/mpeg';
      if(!mime.toLowerCase().startsWith('audio/')&&!mime.toLowerCase().includes('octet-stream'))throw new Error('Le serveur n’a pas renvoyé un fichier audio valide.');
      let progress=await dpcOfflineGet('downloads',downloadKey);
      if(progress&&(progress.totalBytes!==total||progress.mime!==mime)){
        const stale=await dpcOfflineAll('chunks');
        for(const chunk of stale.filter(x=>x.downloadKey===downloadKey))await dpcOfflineDelete('chunks',chunk.key);
        await dpcOfflineDelete('downloads',downloadKey);progress=null;
      }
      if(!progress){
        progress={key:downloadKey,userId:uid,trackId:String(track.id),productId:String(productId),totalBytes:total,mime,chunkSize:CHUNK_SIZE,nextIndex:0,createdAt:Date.now()};
        await dpcOfflinePut('downloads',progress);
      }
      let offset=progress.nextIndex*CHUNK_SIZE;
      const storageCheck=await navigator.storage?.estimate?.().catch(()=>null);
      const remainingBytes=total-offset;
      const availableBytes=Number(storageCheck?.quota||0)-Number(storageCheck?.usage||0);
      if(storageCheck?.quota&&availableBytes<remainingBytes+5*1024*1024)throw new Error('Espace insuffisant pour terminer cette piste. Libérez de la mémoire puis reprenez le téléchargement.');
      while(offset<total){
        if(!navigator.onLine)throw new Error('Connexion interrompue. '+Math.floor(offset/total*100)+' % conservés : relancez le téléchargement pour reprendre.');
        const end=Math.min(total-1,offset+CHUNK_SIZE-1);
        let response=await fetch(streamUrl,{method:'GET',headers:{Range:'bytes='+offset+'-'+end},cache:'no-store',credentials:'omit'});
        if(response.status===401){
          const renewed=await DPC.functions.invoke('dpc-audio-stream',{body:{action:'create',track_id:track.id}});
          if(renewed.error||!renewed.data?.stream_url)throw new Error('Autorisation expirée. Reconnectez-vous puis reprenez le téléchargement.');
          streamUrl=renewed.data.stream_url;
          response=await fetch(streamUrl,{method:'GET',headers:{Range:'bytes='+offset+'-'+end},cache:'no-store',credentials:'omit'});
        }
        if(response.status!==206)throw new Error('Le serveur ne permet pas de reprendre ce téléchargement (HTTP '+response.status+'). Les blocs déjà reçus sont conservés.');
        const contentRange=response.headers.get('Content-Range')||'';
        const match=contentRange.match(/^bytes (\d+)-(\d+)\/(\d+)$/i);
        if(!match||Number(match[1])!==offset||Number(match[2])!==end||Number(match[3])!==total)throw new Error('Réponse de téléchargement invalide. Les blocs déjà reçus sont conservés.');
        const bytes=await response.arrayBuffer();
        if(bytes.byteLength!==end-offset+1)throw new Error('Bloc audio incomplet. Relancez pour reprendre le téléchargement.');
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes);
        // Écrire le bloc avant d'avancer le curseur : en cas de fermeture brutale,
        // le pire cas est de retélécharger un seul bloc, jamais toute la piste.
        const index=progress.nextIndex,chunkKey=downloadKey+':'+index;
        await dpcOfflinePut('chunks',{key:chunkKey,downloadKey,index,iv,cipher,size:bytes.byteLength});
        progress={...progress,nextIndex:index+1,updatedAt:Date.now()};
        await dpcOfflinePut('downloads',progress);
        offset=progress.nextIndex*CHUNK_SIZE;
        const percent=Math.min(100,Math.floor(offset/total*100));
        if(button)button.textContent='Téléchargement '+percent+' % · '+(i+1)+'/'+tracks.length;
      }
      const chunks=(await dpcOfflineAll('chunks')).filter(x=>x.downloadKey===downloadKey);
      if(chunks.length!==progress.nextIndex||chunks.reduce((sum,x)=>sum+x.size,0)!==total)throw new Error('Vérification des blocs échouée. Relancez le téléchargement.');
      // Enregistrement final : le lecteur déchiffre les blocs en mémoire et crée
      // une URL Blob interne. Aucun fichier n'est écrit dans les téléchargements Android.
      await dpcOfflinePut('tracks',{key:downloadKey,userId:uid,trackId:String(track.id),productId:String(productId),title:track.title||product?.title||'Musique',productTitle:product?.title||'Musique',artist:product?.artist||'',trackNumber:Number(track.track_number)||1,mime,size:total,chunked:true,chunkCount:chunks.length,savedAt:Date.now()});
      await dpcOfflineDelete('downloads',downloadKey);
      saved++;
    }
    state.offline=await dpcOfflineProductIds(uid);persist();
    toast(saved+' piste(s) enregistrée(s) dans cet appareil. Écoute hors connexion activée.');
    render();
  }catch(error){
    console.error('Téléchargement hors connexion :',error);
    toast(error.message||'Téléchargement interrompu. Les blocs déjà reçus seront repris au prochain essai.');
    if(button){button.disabled=false;button.textContent='Reprendre le téléchargement';}
  }
}
async function loadOfflinePlayerTracks(productId,host){
  const uid=window.DPC_USER?.id;if(!uid)return false;
  try{
    const records=await getDpcOfflineRecords(uid);
    const allowed=records.filter(x=>isOwned(x.productId));
    if(!allowed.length|| (productId&&!allowed.some(x=>String(x.productId)===String(productId)))){
      if(host)host.innerHTML='<div class="empty"><h2>Aucune musique disponible hors connexion</h2><p>Téléchargez d’abord cette musique depuis votre bibliothèque lorsque vous avez Internet.</p></div>';
      return false;
    }
    const order=new Map(CATALOG.map((p,i)=>[String(p.id),i]));
    allowed.sort((a,b)=>(order.get(String(a.productId))??999999)-(order.get(String(b.productId))??999999)||Number(a.trackNumber)-Number(b.trackNumber));
    const queue=[];
    for(const record of allowed){
      const track={id:record.trackId,productId:String(record.productId),productTitle:record.productTitle,artist:record.artist,title:record.title,track_number:record.trackNumber,offline:true};
      track.playUrl=await dpcOfflineObjectUrl(track);queue.push(track);
    }
    if(!queue.length)return false;
    const audio=$('#dpcAudio');if(audio){saveDpcPlayback(true);audio.pause();}
    const saved=store.get(dpcPlaybackStorageKey(),null);dpcQueue=queue;
    const savedIndex=saved?.trackId?dpcQueue.findIndex(t=>String(t.id)===String(saved.trackId)):-1;
    dpcQueueIndex=savedIndex>=0?savedIndex:Math.max(0,dpcQueue.findIndex(t=>String(t.productId)===String(productId)));
    dpcCurrentProductId=dpcQueue[dpcQueueIndex].productId;dpcPlayerMinimized=true;
    if(audio){audio.src=dpcQueue[dpcQueueIndex].playUrl;audio.load();const resumeAt=savedIndex>=0?Math.max(0,Number(saved?.currentTime)||0):0;audio.addEventListener('loadedmetadata',function restoreOfflinePosition(){audio.removeEventListener('loadedmetadata',restoreOfflinePosition);if(resumeAt>0&&Number.isFinite(audio.duration))audio.currentTime=Math.min(resumeAt,Math.max(0,audio.duration-0.5));updatePersistentPlayer();},{once:true});}
    if(host)renderPlayerQueue(host);showPersistentPlayer();return true;
  }catch(error){console.error('Lecture hors connexion :',error);if(host)host.innerHTML='<div class="empty"><h2>Lecture hors connexion impossible</h2><p>Reconnectez-vous puis réessayez de télécharger ce titre.</p></div>';return false;}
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
    '<button type="button" class="full-player-library-trigger" data-player-menu-toggle aria-expanded="false" aria-controls="fullPlayerLibraryMenu">'+
      '<span class="full-player-library-label"><strong>Ma bibliothèque</strong><small>'+dpcQueue.length+' titre'+(dpcQueue.length>1?'s':'')+' disponible'+(dpcQueue.length>1?'s':'')+'</small></span>'+
      '<span class="full-player-library-icon" aria-hidden="true">☰</span><span class="full-player-library-chevron" aria-hidden="true">›</span></button>'+
    '<button type="button" class="full-player-drawer-backdrop" data-player-menu-close aria-label="Fermer la file d’attente" hidden></button>'+
    '<aside class="full-player-drawer" id="fullPlayerLibraryMenu" aria-label="File d’attente" aria-hidden="true" inert>'+
      '<button type="button" class="full-player-sheet-handle" data-player-menu-close aria-label="Fermer"><span></span></button>'+
      '<div class="full-player-drawer-head"><div><strong>File d’attente</strong><small>Lecture en cours : '+esc(track.productTitle||p.title)+'</small></div><button type="button" data-player-menu-close aria-label="Fermer">×</button></div>'+
      '<div class="full-player-drawer-list">'+dpcQueue.map((t,i)=>{const tp=pid(t.productId),art=tp?artworkUrl(tp):'';return i===dpcQueueIndex?('<div class="player-track active is-current" aria-current="true"><span class="queue-cover" style="background-image:url(\''+esc(art)+'\')"></span><span class="queue-mini-spectrum" aria-label="Lecture en cours"><i></i><i></i><i></i><i></i></span><span class="queue-track-copy"><b>'+esc(t.title||('Piste '+(i+1)))+'</b><small>'+esc(t.artist||'')+'</small></span></div>'):('<button type="button" class="player-track" data-player-track="'+i+'"><span class="queue-cover" style="background-image:url(\''+esc(art)+'\')"></span><span class="queue-track-copy"><b>'+esc(t.title||('Piste '+(i+1)))+'</b><small>'+esc(t.artist||'')+'</small></span><span class="queue-track-handle" aria-hidden="true">≡</span></button>');}).join('')+'</div>'+
    '</aside></div>';
  host._tracks=dpcQueue;
  const playerPage=host.closest('.full-player-page');
  if(playerPage){
    let backdrop=playerPage.querySelector('.full-player-blur-layer');
    if(!backdrop){
      backdrop=document.createElement('div');
      backdrop.className='full-player-blur-layer';
      backdrop.setAttribute('aria-hidden','true');
      const image=document.createElement('img');
      image.alt='';
      backdrop.appendChild(image);
      playerPage.insertBefore(backdrop,playerPage.firstChild);
    }
    const backdropImage=backdrop.querySelector('img');
    const backdropUrl=artworkUrl(p);
    if(backdropImage&&backdropImage.getAttribute('src')!==backdropUrl)backdropImage.setAttribute('src',backdropUrl);
  }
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
  const currentQueueRow=$('.full-player-drawer-list .player-track.is-current');
  if(currentQueueRow)currentQueueRow.classList.toggle('is-playing',!audio.paused&&!audio.ended);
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
async function playDpcTrack(index,autoplay=true){
  const audio=$('#dpcAudio');
  if(!window.DPC_USER){clearPersistentPlayer();toast('Connectez-vous pour écouter votre bibliothèque.');return;}
  if(!audio||!dpcQueue.length)return;
  audio.pause();
  dpcQueueIndex=(index+dpcQueue.length)%dpcQueue.length;
  const track=dpcQueue[dpcQueueIndex];
  dpcCurrentProductId=String(track.productId||dpcCurrentProductId);
  audio.src=track.playUrl;
  audio.load();
  saveDpcPlayback(true);
  updatePersistentPlayer();
  if(autoplay){try{await audio.play();}catch(e){toast('Touchez Lecture pour démarrer le titre.');}}
  const host=$('#playerContent');if(host)renderPlayerQueue(host);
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
  audio.addEventListener('play',()=>{saveDpcPlayback(true);updatePersistentPlayer();});
  audio.addEventListener('playing',()=>{if(navigator.mediaSession)navigator.mediaSession.playbackState='playing';saveDpcPlayback(false);updatePersistentPlayer();});
  audio.addEventListener('pause',()=>{saveDpcPlayback(true);updatePersistentPlayer();});
  audio.addEventListener('emptied',()=>{if(navigator.mediaSession)navigator.mediaSession.playbackState='none';});
  audio.addEventListener('waiting',()=>{if(navigator.mediaSession)navigator.mediaSession.playbackState=audio.paused?'paused':'playing';});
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
    const seekBy=seconds=>{if(!Number.isFinite(audio.duration))return;audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+seconds));};
    const actions={
      play:()=>{if(audio.src)audio.play().catch(()=>{});},
      pause:()=>audio.pause(),
      stop:()=>audio.pause(),
      previoustrack:playPreviousTrack,
      nexttrack:playNextTrack,
      seekbackward:details=>seekBy(-(Number(details?.seekOffset)||10)),
      seekforward:details=>seekBy(Number(details?.seekOffset)||10),
      seekto:details=>{if(Number.isFinite(Number(details?.seekTime))&&Number.isFinite(audio.duration))audio.currentTime=Math.max(0,Math.min(audio.duration,Number(details.seekTime)));updatePersistentPlayer();}
    };
    Object.entries(actions).forEach(([name,handler])=>{try{navigator.mediaSession.setActionHandler(name,handler);}catch{}});
    try{navigator.mediaSession.setPositionState({duration:audio.duration||0,playbackRate:audio.playbackRate||1,position:audio.currentTime||0});}catch{}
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
  if (!items.length) return `<section class="page-top"><span class="kicker">Votre sélection</span><h1>Panier</h1></section><div class="empty"><div class="ico">＋</div><h2>Votre panier est vide</h2><p>Ajoutez un album ou un single pour le retrouver ici.</p><a class="btn btn-primary" href="#boutique">Voir la boutique</a></div>`;
  return `
    <section class="page-top"><span class="kicker">Votre sélection</span><h1>Panier</h1><p class="lead">${items.length} article(s) dans votre panier</p></section>
    <section class="cart-items" aria-label="Articles du panier">
      <div class="list">${items.map(p => `
        <div class="row cart-item-row">${thumb(p)}
          <div class="info cart-item-info"><b>${esc(p.title)}</b><span>${esc(p.artist)}</span><strong>${priceHTML(p)}</strong></div>
          <button class="remove" type="button" data-remove="${p.id}" aria-label="Retirer ${esc(p.title)} du panier">Retirer</button>
        </div>`).join('')}</div>
    </section>
    <section class="cart-summary" aria-label="Récapitulatif de la commande">
      <div class="total"><span>Total à payer</span><strong>${money(cartTotal())}</strong></div>
      <div class="cart-actions">
        <button class="btn btn-primary btn-block cart-pay-button" type="button" data-saspay-pay>Payer maintenant · ${money(cartTotal())}</button>
        <button class="btn btn-ghost btn-block cart-clear-button" type="button" data-clear-cart>Vider le panier</button>
      </div>
      <div class="notice">Paiement sécurisé. Selon votre pays, choisissez le paiement disponible. Vos morceaux sont ajoutés à votre bibliothèque uniquement après confirmation du paiement.</div>
    </section>`;
}


async function openDpcManualPaymentModal(products){
  if(!DPC||!window.DPC_USER)throw new Error('Connectez-vous pour effectuer un paiement.');
  const {data:config,error}=await DPC.functions.invoke('dpc-manual-payment',{body:{action:'get-config'}});
  if(error)throw new Error(config?.error||error.message||'Impossible de charger les moyens de paiement.');
  const methods=Array.isArray(config?.methods)?config.methods:[];
  const overlay=document.createElement('div');
  overlay.className='dpc-manual-overlay';
  const total=products.reduce((sum,p)=>sum+Number(p.price||0),0);
  overlay.innerHTML=\`
    <section class="dpc-manual-modal" role="dialog" aria-modal="true" aria-labelledby="dpcManualTitle">
      <header class="dpc-manual-head"><img src="./assets/logo-delivreparchrist.svg" alt="DELIVREPARCHRIST"><button type="button" class="dpc-manual-close" aria-label="Fermer">×</button></header>
      <div class="dpc-manual-intro"><span class="dpc-manual-icon">▣</span><div><h2 id="dpcManualTitle">Paiement de votre achat</h2><p>\${products.length} article(s) · <strong>\${money(total)}</strong></p></div></div>
      <section class="dpc-manual-country">
        <div class="dpc-manual-country-title"><strong>🇲🇱 Mali</strong><span>Paiement manuel</span></div>
        <p class="dpc-manual-hint">Effectuez un transfert Mobile Money puis envoyez la preuve. Votre achat sera activé après vérification du paiement reçu.</p>
        \${methods.length?'<div class="dpc-manual-methods">'+methods.map((m,i)=>'<button type="button" class="dpc-manual-method '+(i===0?'is-selected':'')+'" data-manual-method="'+esc(m.provider)+'" aria-pressed="'+(i===0?'true':'false')+'"><span class="dpc-manual-method-mark">'+(m.provider==='orange_money'?'OM':m.provider==='moov_money'?'M':'W')+'</span><strong>'+esc(m.display_name)+'</strong></button>').join('')+'</div>':'<div class="dpc-manual-empty">Les coordonnées de réception ne sont pas encore configurées. Contactez DPC ou réessayez plus tard.</div>'}
        <div class="dpc-manual-recipient" \${methods.length?'':'hidden'}>
          <div><small>Montant à envoyer</small><strong class="dpc-manual-total">\${money(total)}</strong></div>
          <div><small>Numéro bénéficiaire</small><strong data-manual-number></strong></div>
          <div><small>Au nom de</small><strong data-manual-holder></strong></div>
          <button type="button" class="dpc-manual-copy">Copier le numéro</button>
        </div>
        <p class="dpc-manual-warning">Ne confirmez aucun paiement si le nom du bénéficiaire affiché dans votre application Mobile Money ne correspond pas.</p>
        <label class="dpc-manual-field">Référence de transaction <span>(facultatif)</span><input data-manual-reference maxlength="120" placeholder="Référence indiquée par votre opérateur"></label>
        <label class="dpc-manual-field">Capture de paiement <span>JPG, PNG ou WebP · 5 Mo maximum</span><input data-manual-proof type="file" accept="image/jpeg,image/png,image/webp" required></label>
        <button type="button" class="dpc-manual-submit" \${methods.length?'':'disabled'}>J’ai payé : envoyer ma preuve</button>
      </section>
      <section class="dpc-manual-other"><div><strong>Autres pays</strong><span>Paiement automatique</span><p>Pour les pays où SasPay est disponible, utilisez le paiement sécurisé habituel.</p></div><span class="dpc-manual-saspay">SasPay</span></section>
      <footer class="dpc-manual-foot">La musique sera ajoutée à votre bibliothèque uniquement après validation du paiement.</footer>
    </section>\`;
  document.body.appendChild(overlay);
  let selected=methods[0]||null;
  const close=()=>overlay.remove();
  overlay.querySelector('.dpc-manual-close').addEventListener('click',close);
  overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
  const number=overlay.querySelector('[data-manual-number]');
  const holder=overlay.querySelector('[data-manual-holder]');
  const recipient=overlay.querySelector('.dpc-manual-recipient');
  const copy=overlay.querySelector('.dpc-manual-copy');
  const submit=overlay.querySelector('.dpc-manual-submit');
  const paint=()=>{
    overlay.querySelectorAll('[data-manual-method]').forEach(b=>{
      const active=b.dataset.manualMethod===selected?.provider;
      b.classList.toggle('is-selected',active);b.setAttribute('aria-pressed',String(active));
    });
    if(selected){number.textContent=selected.account_number;holder.textContent=selected.holder_name;recipient.hidden=false;}
  };
  overlay.querySelectorAll('[data-manual-method]').forEach(b=>b.addEventListener('click',()=>{selected=methods.find(m=>m.provider===b.dataset.manualMethod)||null;paint()}));
  if(selected)paint();
  copy.addEventListener('click',async()=>{if(!selected)return;try{await navigator.clipboard.writeText(selected.account_number);toast('Numéro copié.')}catch{toast('Copie impossible sur cet appareil.')}});
  submit.addEventListener('click',async()=>{
    const file=overlay.querySelector('[data-manual-proof]').files?.[0];
    const reference=overlay.querySelector('[data-manual-reference]').value.trim();
    if(!selected)return toast('Aucun moyen de paiement n’est configuré.');
    if(!file)return toast('Ajoutez la capture de votre paiement.');
    if(file.size>5*1024*1024)return toast('La capture dépasse 5 Mo.');
    if(!['image/jpeg','image/png','image/webp'].includes(file.type))return toast('Format de capture non accepté.');
    submit.disabled=true;submit.textContent='Envoi de la preuve…';
    try{
      const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(new Error('Lecture de la capture impossible.'));reader.readAsDataURL(file)});
      const base64=String(dataUrl).split(',')[1]||'';
      const {data,error}=await DPC.functions.invoke('dpc-manual-payment',{body:{action:'submit',method:selected.provider,product_ids:products.map(p=>p.id),reference,proof_mime:file.type,proof_base64:base64}});
      if(error||!data?.ok)throw new Error(data?.error||error?.message||'Envoi impossible.');
      state.cart=state.cart.filter(id=>!products.some(p=>String(p.id)===String(id)));persist();close();render();
      toast('Preuve envoyée. Votre achat sera débloqué après vérification.');
    }catch(err){submit.disabled=false;submit.textContent='J’ai payé : envoyer ma preuve';toast(err.message||'Impossible d’envoyer la preuve.');}
  });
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
function authFormMarkup(){ const remember=(()=>{try{return localStorage.getItem('dpc_remember_session')!=='false';}catch{return true;}})(); return '<div class="auth-card"><div class="auth-tabs"><button class="auth-tab '+(authMode==='login'?'active':'')+'" data-auth-mode="login" type="button">Se connecter</button><button class="auth-tab '+(authMode==='signup'?'active':'')+'" data-auth-mode="signup" type="button">Créer un compte</button></div>'+(authMode==='login'?'<form id="loginForm" class="auth-form"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><label class="remember-session"><input name="remember" type="checkbox" '+(remember?'checked':'')+'><span>Rester connecté sur cet appareil</span></label><button class="btn btn-primary btn-block" type="submit">Se connecter</button></form>':'<form id="signupForm" class="auth-form"><label>Nom<input name="full_name" autocomplete="name" required></label><label>Téléphone<input name="phone" type="tel" autocomplete="tel" required></label><label>E-mail<input name="email" type="email" autocomplete="email" required></label><label>Mot de passe<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><button class="btn btn-primary btn-block" type="submit">Créer mon compte</button></form>')+'<div class="auth-divider"><span>ou continuer avec</span></div><div class="social-auth"><button class="social-btn google-btn" type="button" data-oauth="google"><span class="google-mark" aria-hidden="true">G</span>Continuer avec Google</button><button class="social-btn facebook-btn" type="button" data-oauth="facebook"><span class="facebook-mark" aria-hidden="true">f</span>Continuer avec Facebook</button></div><p class="auth-note">Vos identifiants ne sont pas enregistrés en clair. La session est conservée de façon sécurisée par le navigateur.</p></div>'; }
function pageAccount(){
 const user=window.DPC_USER;
 if(!user)return '<section class="auth-shell auth-shell-music">'+authFormMarkup()+'</section>';
 const p=state.profile||{},name=p.full_name||user.user_metadata?.full_name||user.email||'Mon compte',phone=p.phone||user.user_metadata?.phone||'',avatar=p.avatar_url||user.user_metadata?.avatar_url||user.user_metadata?.picture||'';
 const initials=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
 return '<section class="account-page account-page-tabs">'+
 '<header class="account-hero account-hero-new"><div class="account-avatar">'+(avatar?'<img src="'+esc(avatar)+'" alt="Photo de profil">':'<span>'+esc(initials||'♪')+'</span>')+'</div><div class="account-identity"><span class="kicker">MON ESPACE</span><h1>'+esc(name)+'</h1><p>'+esc(user.email||'')+'</p><p>'+esc(phone||'Téléphone non renseigné')+'</p></div></header>'+
 '<nav class="account-tabs" role="tablist" aria-label="Rubriques de mon compte">'+
 '<button class="account-tab is-active" type="button" role="tab" aria-selected="true" data-account-tab="overview">Aperçu</button>'+
 '<button class="account-tab" type="button" role="tab" aria-selected="false" data-account-tab="profile">Mon profil</button>'+
 '<button class="account-tab" type="button" role="tab" aria-selected="false" data-account-tab="rewards">Fidélité</button>'+
 '<button class="account-tab" type="button" role="tab" aria-selected="false" data-account-tab="notifications">Notifications</button></nav>'+
 '<section class="account-tab-panel is-active" role="tabpanel" data-account-panel="overview">'+
 '<div class="account-shortcuts" aria-label="Accès rapides">'+
 '<a class="account-shortcut" href="#bibliotheque"><span class="account-shortcut-icon">♫</span><span><b>Ma bibliothèque et mes favoris</b><small>Retrouver vos achats et titres enregistrés</small></span><strong>›</strong></a>'+
 '<a class="account-shortcut" href="#boutique"><span class="account-shortcut-icon">⌕</span><span><b>Découvrir la boutique</b><small>Albums et singles</small></span><strong>›</strong></a>'+
 '<a class="account-shortcut" href="#factures"><span class="account-shortcut-icon">▤</span><span><b>Mes factures</b><small>Consulter et enregistrer vos factures PDF</small></span><strong>›</strong></a></div>'+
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
 '<p class="lead">Gagnez 1 point pour chaque 100 FCFA d’achat confirmé.</p><div class="rewards-info"><strong>Objectif : 100 points = 500 FCFA de réduction</strong><small>L’échange des points n’est pas encore activé. Vos points sont crédités après confirmation du paiement.</small></div></section></section>'+
 '<section class="account-tab-panel" role="tabpanel" data-account-panel="notifications" hidden><section class="account-panel notification-settings">'+
 '<div class="account-section-title"><div><span class="kicker">RESTER INFORMÉ</span><h2>Notifications</h2></div></div>'+
 '<p class="lead">Recevez une alerte pour les nouveaux albums, singles, promotions et confirmations de vos achats, même lorsque l’application est fermée.</p>'+
 '<button class="btn btn-primary btn-block" id="enablePushBtn" type="button">Activer les notifications</button><small class="notification-status" id="pushStatus">Vérification de cet appareil…</small>'+
 '<div class="dpc-notification-inbox"><h3>Votre historique</h3><div id="dpcNotificationList"><p class="notification-status">Chargement des notifications…</p></div></div></section></section>'+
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
 const body='<section class="info-block"><h2>Nous sommes à votre écoute</h2><p>Une difficulté avec votre compte, un achat, un paiement ou la lecture d’un titre ? Une question sur la publication d’une œuvre ou un partenariat ? Contactez notre équipe : nous vous répondrons dès que possible.</p><ul><li>Connexion et gestion de votre compte.</li><li>Achats, paiements et factures.</li><li>Lecture des titres et accès à votre bibliothèque.</li><li>Demandes des artistes, partenariats et suggestions.</li><li>Signalement d’un contenu ou d’un problème technique.</li></ul></section>'+
 '<section class="info-contact"><div class="contact-line"><span class="contact-symbol">✉</span><div><small>Adresse e-mail</small><a href="mailto:info@delivreparchrist.net">info@delivreparchrist.net</a></div></div>'+
 '<div class="contact-line"><span class="contact-symbol">☎</span><div><small>Téléphone / WhatsApp</small><a href="https://wa.me/22390908767" target="_blank" rel="noopener noreferrer">+223 90 90 87 67</a></div></div>'+
 '<div class="contact-line"><span class="contact-symbol">⌂</span><div><small>Site officiel</small><a href="https://www.delivreparchrist.net" target="_blank" rel="noopener noreferrer">www.delivreparchrist.net</a></div></div>'+
 '<a class="btn btn-primary btn-block" href="https://wa.me/22390908767?text=Bonjour%2C%20je%20contacte%20le%20support%20de%20D%C3%A9livr%C3%A9%20par%20Christ." target="_blank" rel="noopener noreferrer">Contacter le support sur WhatsApp</a>'+
 '<a class="btn btn-ghost btn-block" href="mailto:info@delivreparchrist.net?subject=Assistance%20D%C3%A9livr%C3%A9%20par%20Christ">Envoyer un e-mail</a></section>';
 return infoPageShell('ASSISTANCE','Comment pouvons-nous vous aider ?','L’équipe Délivré par Christ est disponible pour vous accompagner.',body);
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

const ROUTES = {accueil: pageHome, boutique: pageShop, bibliotheque: pageLibrary, panier: pageCart, compte: pageAccount, factures: pageInvoices, apropos: pageAbout, support: pageSupport, mentions: pageLegal, confidentialite: pagePrivacy};
const NAV_FOR = {accueil:'accueil', boutique:'boutique', produit:'boutique', bibliotheque:'bibliotheque', lecteur:'bibliotheque', panier:'panier', compte:'compte', factures:'compte'};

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
    const type=section.dataset.librarySection;
    const items=[...section.querySelectorAll('[data-library-item]')];
    const visible=filter==='all'?(items.length>0):filter===type;
    section.hidden=!visible;if(!visible)return;
    let count=0;
    items.forEach(item=>{const match=!query||(item.dataset.librarySearch||'').includes(query);item.hidden=!match;if(match)count++;});
    const empty=section.querySelector('.library-no-results');if(empty)empty.hidden=!query||count>0;
    const list=section.querySelector('.library-list');if(list)list.hidden=!!query&&count===0;
  });
}
function render(){
  const authenticated = !!window.DPC_USER;
  let {name, id} = currentRoute();
  document.body.classList.toggle('auth-view', !authenticated && name === 'compte');
  // Les visiteurs peuvent découvrir le catalogue et les pages publiques.
  // Les espaces personnels restent strictement réservés aux sessions Supabase valides.
  const publicRoutes = ['accueil','boutique','produit','apropos','support','mentions','confidentialite'];
  if (!authenticated && !publicRoutes.includes(name)) {
    name = 'compte'; id = undefined;
    if (location.hash !== '#compte') location.hash = '#compte';
  }
  document.body.classList.toggle('home-view', name === 'accueil');
  const mobileNav = document.querySelector('.mobile-nav');
  mobileNav.hidden = false;
  mobileNav.querySelectorAll('[data-route]').forEach(link => {
    const visitorCanSee = ['accueil','boutique','compte'].includes(link.dataset.route);
    const visible = authenticated || visitorCanSee;
    link.hidden = !visible;
    link.style.display = visible ? '' : 'none';
  });
  mobileNav.style.gridTemplateColumns = authenticated ? '' : 'repeat(3,minmax(0,1fr))';
  let html;
  if (name === 'produit') html = pageDetail(id);
  else if (name === 'lecteur') html = pagePlayer(id);
  else html = (ROUTES[name] || pageHome)();
  $('#app').innerHTML = html;
  if(name==='bibliotheque') updateLibraryView('all');
  if(dpcQueue.length)updatePersistentPlayer();
  if(window.DPC_CLEAR_ERROR) window.DPC_CLEAR_ERROR();
  const key = NAV_FOR[name] || 'accueil';
  document.querySelectorAll('.mobile-nav [data-route]').forEach(a => {
    a.toggleAttribute('aria-current', false);
    if (a.dataset.route === key) a.setAttribute('aria-current', 'page');
  });
  updateCartBadge();
  window.scrollTo({top:0, behavior:'auto'});
  $('#app').focus({preventScroll:true});
  if(name==='produit' && DPC) loadProductReviews(id);
  if(name==='lecteur' && DPC && window.DPC_USER) loadPlayerTracks(id);
  if(name==='compte' && window.DPC_USER) setupPushNotifications();
  if(name==='factures' && DPC && window.DPC_USER) loadDpcInvoices();
}

function updateCartBadge(){
  const b = $('#cartCount');
  b.textContent = state.cart.length;
  b.hidden = state.cart.length === 0;
}


const DPC_VAPID_PUBLIC_KEY='BBu73o35F1qfbn0nJXTtbNYJ92KpRHsFlt8_f-UNy7eAIK5GEhYYyx3YnpTLVLt_fL9nxabevaBF-QFdFlq7dig';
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
async function loadDpcNotifications(){
 const host=$('#dpcNotificationList');
 if(!host||!DPC||!window.DPC_USER)return;
 host.innerHTML='<p class="notification-status">Chargement…</p>';
 const {data,error}=await DPC.from('dpc_notifications')
  .select('id,title,body,notification_type,created_at,read_at,data')
  .eq('user_id',window.DPC_USER.id).order('created_at',{ascending:false}).limit(30);
 if(!host.isConnected)return;
 if(error){host.innerHTML='<p class="notification-status">Historique momentanément indisponible.</p>';console.warn('DPC notifications:',error.message);return;}
 if(!data?.length){host.innerHTML='<div class="dpc-notification-empty">Aucune notification pour le moment.</div>';return;}
 host.innerHTML=data.map(n=>'<article class="dpc-notification-item '+(n.read_at?'is-read':'is-unread')+'"><div class="dpc-notification-copy"><strong>'+esc(n.title)+'</strong><p>'+esc(n.body)+'</p><small>'+new Date(n.created_at).toLocaleString('fr-FR')+'</small></div>'+(n.read_at?'':'<button type="button" class="dpc-notification-read" data-notification-read="'+esc(n.id)+'">Marquer comme lue</button>')+'</article>').join('');
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-notification-read]');
 if(!button||!DPC||!window.DPC_USER)return;
 button.disabled=true;
 const {error}=await DPC.from('dpc_notifications').update({read_at:new Date().toISOString()}).eq('id',button.dataset.notificationRead).eq('user_id',window.DPC_USER.id);
 if(error){button.disabled=false;toast('Impossible de mettre à jour cette notification.');return;}
 await loadDpcNotifications();
});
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

async function claimFreeProduct(id,button){
  if(!DPC||!window.DPC_USER)return toast('Connectez-vous pour obtenir ce titre gratuitement.');
  if(isOwned(id))return toast('Ce titre est déjà dans votre bibliothèque.');
  if(button){button.disabled=true;button.textContent='Ajout…';}
  const {data,error}=await DPC.functions.invoke('dpc-free-claim',{body:{product_id:String(id)}});
  if(error||data?.error){if(button){button.disabled=false;button.textContent='Obtenir gratuitement';}return toast(data?.error||error?.message||'Impossible d’obtenir ce titre.');}
  await syncDpcSession();await loadDpcCatalog();toast(data?.already_owned?'Ce titre est déjà dans votre bibliothèque.':'Titre ajouté gratuitement à votre bibliothèque.');render();
}
function addToCart(id){
  if(!window.DPC_USER){authMode='signup';location.hash='#compte';toast('Créez un compte ou connectez-vous pour continuer votre achat.');return;}
  id = String(id);
  if(pid(id)?.isFree)return toast('Ce titre est gratuit : utilisez « Obtenir gratuitement ».');
  if (isOwned(id)) return toast('Vous possédez déjà ce contenu.');
  if (state.cart.includes(id)) return toast('Déjà dans votre panier.');
  state.cart.push(id); persist();
  toast('Ajouté au panier.');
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

document.addEventListener('click', async e => {
  const libraryFilter=e.target.closest('[data-library-filter]');
  if(libraryFilter){document.querySelectorAll('[data-library-filter]').forEach(b=>b.setAttribute('aria-pressed',b===libraryFilter?'true':'false'));updateLibraryView(libraryFilter.dataset.libraryFilter);return;}
  const t = e.target.closest('[data-add],[data-free-claim],[data-remove],[data-clear-cart],[data-saspay-pay],[data-invoice-print],[data-favorite],[data-filter],[data-artist],[data-pay],[data-clear],[data-offline],[data-toggle],[data-prev],[data-next],[data-track],[data-player-track],[data-player-prev],[data-player-next],[data-player-repeat],[data-player-shuffle],[data-player-open],[data-player-menu-toggle],[data-player-menu-close],[data-player-collapse],[data-player-minimize],[data-player-restore],[data-player-close],[data-player-play]');
  if (!t) return;
  if (t.dataset.freeClaim !== undefined) return claimFreeProduct(t.dataset.freeClaim,t);
  if (t.dataset.add !== undefined) return addToCart(t.dataset.add);
  if (t.dataset.remove !== undefined){ state.cart = state.cart.filter(id => String(id) !== String(t.dataset.remove) && !isOwned(id)); persist(); return render(); }
  if (t.dataset.clearCart !== undefined){ state.cart=[]; persist(); toast('Panier vidé.'); return render(); }
  if (t.dataset.invoicePrint !== undefined){ return printDpcInvoice(t.dataset.invoicePrint); }
  function dpcPaymentCountryHint(){
  try{
    const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';
    const byZone={
      'Africa/Bamako':'ML','Africa/Abidjan':'CI','Africa/Dakar':'SN','Africa/Ouagadougou':'BF',
      'Africa/Niamey':'NE','Africa/Lome':'TG','Africa/Porto-Novo':'BJ','Africa/Conakry':'GN',
      'Africa/Monrovia':'LR','Africa/Freetown':'SL','Africa/Accra':'GH','Africa/Lagos':'NG',
      'Africa/Douala':'CM','Africa/Kinshasa':'CD','Africa/Nairobi':'KE','Africa/Kampala':'UG',
      'Africa/Dar_es_Salaam':'TZ','Africa/Maputo':'MZ','Africa/Cairo':'EG','Africa/Casablanca':'MA',
      'Africa/Tunis':'TN','Africa/Algiers':'DZ','Africa/Tripoli':'LY','Africa/Khartoum':'SD',
      'Africa/Johannesburg':'ZA','Europe/Paris':'FR','Europe/Brussels':'BE','Europe/London':'GB',
      'America/New_York':'US','America/Los_Angeles':'US','America/Toronto':'CA'
    };
    if(byZone[tz])return byZone[tz];
    const locale=Intl.DateTimeFormat().resolvedOptions().locale||navigator.language||'';
    const match=locale.match(/[-_]([A-Z]{2})(?:$|[-_])/);
    return match?match[1]:'';
  }catch{return '';}
}

if (t.dataset.saspayPay !== undefined) {
    if(dpcPaymentCountryHint()==='ML'){
      if(!DPC||!window.DPC_USER)return toast('Connectez-vous pour effectuer un paiement.');
      const manualProducts=state.cart.filter(id=>!isOwned(id)).map(pid).filter(Boolean);
      if(!manualProducts.length)return toast('Votre panier est vide.');
      const validManual=manualProducts.every(p=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(p.id)));
      if(!validManual)return toast('Un article du panier est invalide. Actualisez la boutique.');
      t.disabled=true;const oldText=t.textContent;t.textContent='Chargement des paiements…';
      try{await openDpcManualPaymentModal(manualProducts)}catch(err){toast(err.message||'Paiement manuel indisponible.')}
      finally{t.disabled=false;t.textContent=oldText}
      return;
    }
    if (!DPC || !window.DPC_USER) return toast('Connectez-vous pour effectuer un paiement.');
    const products=state.cart.filter(id=>!isOwned(id)).map(pid).filter(Boolean);
    if(!products.length)return toast('Votre panier est vide.');
    const valid=products.every(p=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(p.id)));
    if(!valid)return toast('Un article du panier est invalide. Actualisez la boutique.');
    t.disabled=true;const original=t.textContent;t.textContent='Préparation du paiement…';
    try{
      const country_code=dpcPaymentCountryHint();
      const {data,error}=await DPC.functions.invoke('dpc-saspay-checkout',{body:{product_ids:products.map(p=>p.id),country_code}});
      if(error||!data?.checkout_url)throw new Error(data?.error||error?.message||'Impossible de préparer le paiement.');
      location.assign(data.checkout_url);
    }catch(err){t.disabled=false;t.textContent=original;toast(err.message||'Paiement indisponible.');}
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
  if(t.dataset.playerMenuToggle!==undefined){const drawer=$('#fullPlayerLibraryMenu'),backdrop=$('.full-player-drawer-backdrop'),open=drawer?.classList.contains('is-open');if(!drawer||!backdrop)return;drawer.classList.toggle('is-open',!open);drawer.setAttribute('aria-hidden',String(open));drawer.inert=open;backdrop.hidden=open;t.setAttribute('aria-expanded',String(!open));return;}
  if(t.dataset.playerMenuClose!==undefined){const drawer=$('#fullPlayerLibraryMenu'),backdrop=$('.full-player-drawer-backdrop'),toggle=$('[data-player-menu-toggle]');if(drawer){drawer.classList.remove('is-open');drawer.setAttribute('aria-hidden','true');drawer.inert=true;}if(backdrop)backdrop.hidden=true;if(toggle){toggle.setAttribute('aria-expanded','false');toggle.focus?.();}return;}

  if(t.dataset.playerShuffle!==undefined)return toggleDpcShuffle();
  if(t.dataset.playerCollapse!==undefined){location.hash='#bibliotheque';return;}
  if(t.dataset.playerMinimize!==undefined){dpcPlayerMinimized=true;updatePersistentPlayer();return;}
  if(t.dataset.playerRestore!==undefined){dpcPlayerMinimized=false;updatePersistentPlayer();return;}
  if(t.dataset.playerClose!==undefined){clearPersistentPlayer();toast('Lecteur fermé.');return;}
  if(t.dataset.playerPlay!==undefined){const audio=$('#dpcAudio');if(audio?.paused)audio.play().catch(()=>{});else audio?.pause();return;}
  if (t.dataset.playerTrack !== undefined){const drawer=$('#fullPlayerLibraryMenu'),backdrop=$('.full-player-drawer-backdrop'),toggle=$('[data-player-menu-toggle]');if(drawer){drawer.classList.remove('is-open');drawer.setAttribute('aria-hidden','true');drawer.inert=true;}if(backdrop)backdrop.hidden=true;if(toggle)toggle.setAttribute('aria-expanded','false');return playDpcTrack(Number(t.dataset.playerTrack),true);}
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

window.addEventListener('hashchange', render);

// Navigation par onglets dans la page Compte.
document.addEventListener('click',e=>{
 const tab=e.target.closest('[data-account-tab]');if(!tab)return;
 const page=tab.closest('.account-page-tabs');if(!page)return;
 const selected=tab.dataset.accountTab;
 page.querySelectorAll('[data-account-tab]').forEach(b=>{const active=b===tab;b.classList.toggle('is-active',active);b.setAttribute('aria-selected',active?'true':'false');});
 page.querySelectorAll('[data-account-panel]').forEach(p=>{const active=p.dataset.accountPanel===selected;p.hidden=!active;p.classList.toggle('is-active',active);});
 if(selected==='notifications')loadDpcNotifications();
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
document.addEventListener('click',async e=>{const b=e.target.closest('#logoutBtn');if(!b)return;e.preventDefault();b.disabled=true;b.textContent='Déconnexion…';const uid=window.DPC_USER?.id;if(uid)try{localStorage.removeItem('dpc_playback_'+uid);}catch{}++dpcSessionSyncVersion;window.DPC_USER=null;dpcAuthReady=true;clearPersistentPlayer();dpcAutoPlayerKey=null;state.profile=null;state.favorites=[];state.owned=[];state.loyaltyPoints=0;state.cart=[];persist();authMode='login';location.hash='#compte';render();try{localStorage.setItem('dpc_signout_origin','bouton-deconnexion');const {error}=await DPC.auth.signOut({scope:'local'});if(error)throw error;toast('Vous êtes déconnecté.');}catch(err){toast(err.message||'Déconnexion impossible.');syncDpcSession();}});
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
   const normalizedAvatar=await dpcNormalizeImage(file,512,512),ext=normalizedAvatar.type==='image/webp'?'webp':'png',path=window.DPC_USER.id+'/profile-'+crypto.randomUUID()+'.'+ext;
   // Nouveau chemin à chaque photo : évite l'écrasement Storage (upsert) qui déclenche des droits supplémentaires.
   const up=await DPC.storage.from('dpc-avatars').upload(path,normalizedAvatar,{upsert:false,contentType:normalizedAvatar.type,cacheControl:'3600'});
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
/* ---------- Installation PWA : invitation à chaque visite ---------- */
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = ['standalone','fullscreen','minimal-ui'].some(mode => window.matchMedia(`(display-mode: ${mode})`).matches) || navigator.standalone === true || new URLSearchParams(window.location.search).get('source') === 'pwa';
let installPromptAvailable = false;

function setupInstall(){
  const modal = $('#installBox');
  const title = $('#installTitle');
  const text = $('#installText');
  const action = $('#installBtn');
  const later = $('#installClose');
  const laterText = $('#installCloseText');
  const help = $('#installHelp');
  if (isStandalone) localStorage.setItem('dpc_pwa_installed','1');
  if (!modal || isStandalone || localStorage.getItem('dpc_pwa_installed') === '1') return;

  const show = () => { modal.hidden = false; document.body.classList.add('install-modal-open'); };
  const hide = () => { modal.hidden = true; document.body.classList.remove('install-modal-open'); };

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
        if (choice && choice.outcome === 'accepted') { hide(); localStorage.setItem('dpc_pwa_installed','1'); }
      } else {
        help.hidden = false;
      }
    });
  }

  later.addEventListener('click', hide);
  laterText.addEventListener('click', hide);
  modal.addEventListener('click', e => { if (e.target === modal) hide(); });
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstall = e;
    installPromptAvailable = true;
    action.textContent = 'Installer maintenant';
    action.hidden = false;
    help.hidden = true;
    show();
  });
  window.addEventListener('appinstalled', () => { hide(); localStorage.setItem('dpc_pwa_installed','1'); if(window.DPC_USER)setTimeout(maybePromptPushOnboarding,800); });
  if (isIOS) show();
}

/* ---------- Supabase : authentification et catalogue ---------- */
// Stockage d'authentification tolérant aux restrictions de certains PWA/navigateurs.
const dpcAuthMemoryStorage=new Map();
const dpcSafeStorage={
  get:(storage,key)=>{try{return storage.getItem(key);}catch(error){console.warn('Stockage DPC inaccessible:',error);return null;}},
  set:(storage,key,value)=>{try{storage.setItem(key,value);return true;}catch(error){console.warn('Écriture stockage DPC refusée:',error);return false;}},
  remove:(storage,key)=>{try{storage.removeItem(key);}catch(error){console.warn('Suppression stockage DPC refusée:',error);}}
};
const dpcAuthStorage={
  getItem:async key=>{
    const remember=dpcSafeStorage.get(localStorage,'dpc_remember_session')!=='false';
    const stored=remember?(dpcSafeStorage.get(localStorage,key)??dpcSafeStorage.get(sessionStorage,key)):dpcSafeStorage.get(sessionStorage,key);
    return stored??dpcAuthMemoryStorage.get(key)??null;
  },
  setItem:async(key,value)=>{
    dpcAuthMemoryStorage.set(key,value);
    if(dpcSafeStorage.get(localStorage,'dpc_remember_session')==='false'){
      dpcSafeStorage.set(sessionStorage,key,value);
      dpcSafeStorage.remove(localStorage,key);
    }else dpcSafeStorage.set(localStorage,key,value);
  },
  removeItem:async key=>{
    dpcAuthMemoryStorage.delete(key);
    dpcSafeStorage.remove(localStorage,key);
    dpcSafeStorage.remove(sessionStorage,key);
  }
};
const DPC = window.supabase && window.DPC_SUPABASE_URL && window.DPC_SUPABASE_KEY
  ? window.supabase.createClient(window.DPC_SUPABASE_URL, window.DPC_SUPABASE_KEY,{auth:{storage:dpcAuthStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}) : null;
// Diagnostic temporaire : identifie l'origine d'un signOut côté application.
if(DPC){const dpcOriginalSignOut=DPC.auth.signOut.bind(DPC.auth);DPC.auth.signOut=async(...args)=>{try{const stack=String(new Error().stack||'');const source=localStorage.getItem('dpc_signout_origin')||'appel-externe-ou-indirect';localStorage.removeItem('dpc_signout_origin');localStorage.setItem('dpc_signout_diag',source+'|'+new Date().toISOString());localStorage.setItem('dpc_signout_stack',stack);console.warn('[DPC AUTH DIAGNOSTIC] signOut déclenché:',source,stack);}catch{}return dpcOriginalSignOut(...args);};}
window.DPC_USER = null;
let dpcAuthReady = !DPC;
// Évite qu'une lecture de session au démarrage efface l'écran pendant la connexion.
let dpcLoginInProgress = false;
async function queueOwnedPlayer(){
  if(!DPC||!window.DPC_USER||!state.owned.length||!CATALOG.length||dpcAutoPlayerLoading)return;
  const ids=state.owned.map(String).sort(),key=window.DPC_USER.id+':'+ids.join(',');
  if(dpcAutoPlayerKey===key&&dpcQueue.length)return;
  dpcAutoPlayerLoading=true;
  try{await loadPlayerTracks(ids[0],true);if(dpcQueue.length)dpcAutoPlayerKey=key;}
  finally{dpcAutoPlayerLoading=false;}
}
async function dpcPresencePing(){
  if(!DPC||!window.DPC_USER)return true;
  try{
    const {error}=await DPC.rpc('dpc_touch_last_seen');
    if(!error)return true;
    if(/Compte suspendu/i.test(error.message||'')){
      window.DPC_USER=null;
      localStorage.setItem('dpc_signout_origin','compte-suspendu-presence');
      await DPC.auth.signOut({scope:'local'});
      dpcAuthReady=true;
      location.hash='#compte';
      toast('Votre compte a été suspendu. Contactez le support DELIVREPARCHRIST.');
      render();
      return false;
    }
    // Une erreur réseau ou technique de présence ne doit pas bloquer une
    // authentification déjà validée par Supabase. Les règles RLS restent actives.
    console.warn('Vérification de présence DPC indisponible :',error.message);
    return true;
  }catch(error){
    console.warn('Vérification de présence DPC interrompue :',error);
    return true;
  }
}
async function syncDpcSession(){
  // Une synchronisation de démarrage ne doit jamais concurrencer une connexion manuelle.
  if(dpcLoginInProgress)return;
  if(!DPC){dpcAuthReady=true;return;}
  const syncVersion=++dpcSessionSyncVersion;
  try{
    const {data:{session}}=await DPC.auth.getSession();
    if(syncVersion!==dpcSessionSyncVersion)return;
    if(dpcLoginInProgress&&!session?.user){dpcAuthReady=true;return;}
    // Ne jamais effacer un utilisateur déjà authentifié à cause d'une lecture de session
    // momentanément vide (stockage mobile/sessionStorage encore en cours de synchronisation).
    if(session?.user){
      window.DPC_USER=session.user;
      // Le premier rendu peut afficher Connexion avant la fin de getSession() sur PWA.
      // Si la session existe, rétablir Accueil une seule fois au démarrage.
      if(dpcStartupRoutePending){dpcStartupRoutePending=false;if(location.hash==='#compte')location.hash='#accueil';}
    }
    else if(window.DPC_USER){dpcAuthReady=true;console.warn('Session DPC temporairement indisponible : utilisateur connecté conservé.');return;}
    else window.DPC_USER=null;
    dpcAuthReady=true;
    if(!window.DPC_USER){
      clearPersistentPlayer();dpcAutoPlayerKey=null;
      state.profile=null;state.owned=[];state.favorites=[];state.loyaltyPoints=0;state.cart=[];persist();
      // Une session absente ne doit pas renvoyer les visiteurs vers Connexion
      // lorsqu'ils consultent une page publique (Accueil, Boutique, fiche produit…).
      const publicRoutes=['accueil','boutique','produit','apropos','support','mentions','confidentialite'];
      const currentName=currentRoute().name;
      if(!publicRoutes.includes(currentName))location.hash='#compte';
      const pf=document.getElementById('profileForm');
      const authForm=document.getElementById('loginForm')||document.getElementById('signupForm');
      if(publicRoutes.includes(currentName)||(!authForm&&(!pf||pf.hidden)))render();
      return;
    }
    const uid=window.DPC_USER.id;
    if(!await dpcPresencePing()||syncVersion!==dpcSessionSyncVersion)return;
    const [pr,pu,fa,ll]=await Promise.all([DPC.from('profiles').select('full_name,phone,avatar_url').eq('id',uid).maybeSingle(),DPC.from('purchases').select('product_id').eq('user_id',uid),DPC.from('favorite_products').select('product_id').eq('user_id',uid),DPC.from('dpc_loyalty_ledger').select('points').eq('user_id',uid)]);
    if(syncVersion!==dpcSessionSyncVersion||window.DPC_USER?.id!==uid)return;
    state.profile=pr.data||null;state.loyaltyPoints=ll.error?state.loyaltyPoints:(ll.data||[]).reduce((sum,row)=>sum+Number(row.points||0),0);state.owned=pu.error?store.get('dpc_owned',state.owned):(pu.data||[]).map(x=>x.product_id);state.cart=state.cart.filter(id=>!isOwned(id));persist();state.favorites=fa.error?store.get('dpc_favorites',state.favorites):[...new Set([...(fa.data||[]).map(x=>String(x.product_id)),...store.get('dpc_favorites',[]).map(String)])];
    await refreshDpcOfflineProducts();if(syncVersion!==dpcSessionSyncVersion||window.DPC_USER?.id!==uid)return;
    if(!state.owned.length){clearPersistentPlayer();dpcAutoPlayerKey=null;}else queueOwnedPlayer();const pf=document.getElementById('profileForm');if(!pf||pf.hidden)render();setTimeout(()=>{if(window.DPC_USER?.id===uid)maybePromptPushOnboarding();},900);
  }catch(error){console.error('Synchronisation de session DPC:',error);if(syncVersion===dpcSessionSyncVersion)dpcAuthReady=true;}
}
async function loadDpcCatalog(){
  if(!DPC) return;
  const [catalogResult,promoResult,adsResult]=await Promise.all([DPC.from('products').select('id,product_type,title,artist_name,description,price_xof,is_free,cover_path,is_published,sales_count,created_at').eq('is_published',true).order('created_at',{ascending:false}),DPC.from('promotions').select('id,product_id,title,discount_type,discount_value,starts_at,ends_at,popup_enabled,popup_message,popup_frequency').eq('is_active',true).lte('starts_at',new Date().toISOString()).gt('ends_at',new Date().toISOString()),DPC.from('dpc_advertisements').select('id,title,subtitle,image_path,target_url,sort_order').eq('is_active',true).or('starts_at.is.null,starts_at.lte.'+new Date().toISOString()).or('ends_at.is.null,ends_at.gt.'+new Date().toISOString()).order('sort_order',{ascending:true})]);
  const {data,error}=catalogResult;
  if(error){console.warn('Catalogue Supabase:',error.message);const cached=store.get('dpc_catalog_cache',[]);if(cached.length){CATALOG=cached;if(state.owned.length)queueOwnedPlayer();if(['accueil','boutique','bibliotheque','lecteur'].includes(currentRoute().name))render();}return;}window.DPC_ADVERTISEMENTS=(adsResult.data||[]).map(a=>{const target=String(a.target_url||'').trim();let safe='';if(target){try{const u=new URL(target);if(['https:','http:'].includes(u.protocol))safe=u.href;}catch{}}return {...a,target_url:safe,image_url:DPC.storage.from('dpc-ads').getPublicUrl(a.image_path).data.publicUrl};});
  if(data){
    const promoByProduct=new Map((promoResult.data||[]).map(x=>[String(x.product_id),x]));
    const trackResult=data.length?await DPC.from('tracks').select('product_id,title,track_number').in('product_id',data.map(x=>x.id)).order('track_number',{ascending:true}):{data:[]};
    const tracksByProduct=new Map();(trackResult.data||[]).forEach(t=>{const key=String(t.product_id);if(!tracksByProduct.has(key))tracksByProduct.set(key,[]);tracksByProduct.get(key).push({title:t.title,number:t.track_number});});
    const next=data.map(p=>{const base=Number(p.price_xof)||0,pr=promoByProduct.get(String(p.id));let discounted=base;if(pr){discounted=pr.discount_type==='percentage'?Math.max(1,Math.round(base*(100-Number(pr.discount_value))/100)):Math.max(1,base-Number(pr.discount_value));}const trackList=tracksByProduct.get(String(p.id))||[];return {id:p.id,type:p.product_type,title:p.title,artist:p.artist_name,isFree:p.is_free===true,price:discounted,basePrice:base,promoPrice:discounted<base?discounted:null,promoTitle:pr?.title||'',tracks:trackList.length||1,trackList,art:p.cover_path||'cover-adoration.jpg',desc:p.description||'',salesCount:p.sales_count||0,remote:true};});
    window.DPC_ACTIVE_POPUPS=(promoResult.data||[]).filter(x=>x.popup_enabled);maybeShowDpcPopup();
    const changed=JSON.stringify(next)!==JSON.stringify(CATALOG),adsChanged=JSON.stringify(window.DPC_ADVERTISEMENTS)!==window.DPC_ADVERTISEMENTS_SNAPSHOT;window.DPC_ADVERTISEMENTS_SNAPSHOT=JSON.stringify(window.DPC_ADVERTISEMENTS);
    CATALOG=next;
    const previousCartLength=state.cart.length;
    state.cart=state.cart.filter(id=>!pid(id)?.isFree);
    if(state.cart.length!==previousCartLength)persist();
    store.set('dpc_catalog_cache',next);
    if(state.owned.length)queueOwnedPlayer();
    if((changed||adsChanged) && ['accueil','boutique','bibliotheque','lecteur'].includes(currentRoute().name)){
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

function setupHomeCarousel(){
  const root=$('.home-carousel');
  if(!root || root.dataset.ready) return;
  root.dataset.ready='1';
  const slides=[...root.querySelectorAll('.hero-slide')];
  const dots=[...root.querySelectorAll('.carousel-dot')];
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
  document.querySelectorAll('[data-auth-mode]').forEach(btn=>btn.addEventListener('click',()=>{authMode=btn.dataset.authMode;render();}));
  document.querySelectorAll('[data-oauth]').forEach(btn=>btn.addEventListener('click',async()=>{
    const provider=btn.dataset.oauth;
    if(!DPC_OAUTH_READY[provider]) return toast('Connexion '+(provider==='google'?'Google':'Facebook')+' pas encore activée. Utilisez votre e-mail en attendant.');
    if(!DPC) return toast('Connexion serveur indisponible.');
    btn.disabled=true;
    const {error}=await DPC.auth.signInWithOAuth({provider,options:{redirectTo:`${location.origin}/#accueil`}});
    if(error){btn.disabled=false;toast(error.message);}
  }));
  const sf=$('#signupForm'); if(sf) sf.addEventListener('submit',async e=>{
    e.preventDefault(); if(!DPC) return toast('Connexion serveur indisponible.');
    const submit=sf.querySelector('[type=submit]'); submit.disabled=true;
    const f=new FormData(sf), full_name=String(f.get('full_name')).trim(), phone=String(f.get('phone')).trim(), email=String(f.get('email')).trim(), password=String(f.get('password'));
    const {data,error}=await DPC.auth.signUp({email,password,options:{data:{full_name,phone},emailRedirectTo:`${location.origin}/#accueil`}});
    submit.disabled=false;
    if(error) return toast(error.message);
    if(data.session){window.DPC_USER=data.user;location.hash='#accueil';toast('Compte créé avec succès.');render();}
    else toast('Compte créé. Vérifiez votre e-mail pour confirmer votre adresse.');
  });

}
// Gestion déléguée : le formulaire peut être recréé par un rendu PWA sans perdre son submit.
document.addEventListener('submit',async e=>{
 const form=e.target;
 if(!(form instanceof HTMLFormElement)||form.id!=='loginForm')return;
 e.preventDefault();
 if(!DPC)return toast('Connexion serveur indisponible.');
 const submit=form.querySelector('[type="submit"]');if(!submit||submit.disabled)return;
 submit.disabled=true;const originalLabel=submit.textContent;submit.textContent='Connexion…';
 ++dpcSessionSyncVersion;dpcLoginInProgress=true;
 try{
  const f=new FormData(form),email=String(f.get('email')||'').trim(),password=String(f.get('password')||'');
  try{localStorage.setItem('dpc_remember_session',f.get('remember')==='on'?'true':'false');}catch(storageError){console.warn('Préférence de session non enregistrée:',storageError);}
  const {data,error}=await DPC.auth.signInWithPassword({email,password});
  if(error){dpcLoginInProgress=false;toast(error.message);return;}
  if(!data?.user||!data?.session){dpcLoginInProgress=false;toast('Connexion non confirmée par le serveur. Réessayez.');return;}
  window.DPC_USER=data.session.user||data.user;dpcAuthReady=true;dpcStartupRoutePending=false;
  location.hash='#accueil';render();toast('Connexion réussie. Bienvenue dans votre espace.');dpcLoginInProgress=false;
  syncDpcSession().then(()=>{if(window.DPC_USER?.id===data.user.id)render();}).catch(error=>console.warn('Données du compte non synchronisées :',error));
 }catch(error){dpcLoginInProgress=false;console.error('Connexion DPC :',error);toast(error?.message||'Connexion impossible. Vérifiez votre réseau puis réessayez.');}
 finally{if(submit.isConnected){submit.disabled=false;submit.textContent=originalLabel;}}
});
const originalRender=render;
render=function(){originalRender();bindDpcForms();setupHomeCarousel();};
if(DPC){
  const dpcSignOutDiag=localStorage.getItem('dpc_signout_diag');if(dpcSignOutDiag){localStorage.removeItem('dpc_signout_diag');setTimeout(()=>toast('Diagnostic déconnexion : '+dpcSignOutDiag.split('|')[0]+' (origine exacte enregistrée)'),1800);}
  DPC.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){++dpcSessionSyncVersion;window.DPC_USER=null;dpcAuthReady=true;clearPersistentPlayer();dpcAutoPlayerKey=null;state.profile=null;state.owned=[];state.favorites=[];state.loyaltyPoints=0;state.cart=[];persist();location.hash='#compte';render();return;}if(session?.user&&(event==='SIGNED_IN'||event==='INITIAL_SESSION'||event==='TOKEN_REFRESHED')){window.DPC_USER=session.user;dpcAuthReady=true;}if(event==='SIGNED_IN'&&(dpcLoginInProgress||window.DPC_USER?.id===session?.user?.id))return;setTimeout(syncDpcSession,0);});
  let dpcFocusRefreshAt=0;
  const refreshAfterReturn=()=>{if(document.visibilityState==='hidden'||!window.DPC_USER)return;const profileForm=document.getElementById('profileForm'),avatarInput=document.getElementById('avatarFile');if((profileForm&&!profileForm.hidden)||(avatarInput&&avatarInput.files&&avatarInput.files.length))return;const now=Date.now();if(now-dpcFocusRefreshAt<4000)return;dpcFocusRefreshAt=now;syncDpcSession();};
  window.addEventListener('focus',refreshAfterReturn);
  document.addEventListener('visibilitychange',refreshAfterReturn);
}

/* Conserve la position même si le navigateur ferme/recharge brutalement l'onglet. */
window.addEventListener('pagehide',()=>saveDpcPlayback(true));
window.addEventListener('beforeunload',()=>saveDpcPlayback(true));

/* ---------- Démarrage ---------- */

$('#year').textContent = new Date().getFullYear();
// À chaque lancement du PWA, repartir de l'accueil plutôt que de restaurer l'onglet Profil.
location.hash = '#accueil';
setupInstall();
setupPersistentPlayer();
render();
if(DPC){syncDpcSession();loadDpcCatalog();setInterval(loadDpcCatalog,60000);setInterval(()=>{if(window.DPC_USER)dpcPresencePing();},120000);}

/* Mises à jour PWA : téléchargement silencieux, aucune recharge forcée.
   La nouvelle version est mise en attente et sera activée à la prochaine ouverture complète. */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  let dpcUpdateRegistration = null;
  let dpcUpdateCheckInFlight = false;

  const checkDpcUpdates = async () => {
    if (dpcUpdateCheckInFlight || document.visibilityState !== 'visible') return;
    dpcUpdateCheckInFlight = true;
    try {
      if (!dpcUpdateRegistration) {
        dpcUpdateRegistration = await navigator.serviceWorker.register('./service-worker.js', {
          updateViaCache: 'none'
        });
      }
      // Le navigateur télécharge la nouvelle version en arrière-plan.
      // Ne pas envoyer SKIP_WAITING : cela évite controllerchange et location.reload().
      await dpcUpdateRegistration.update();
    } catch (error) {
      console.warn('DELIVREPARCHRIST : vérification des mises à jour indisponible.', error);
    } finally {
      dpcUpdateCheckInFlight = false;
    }
  };

  // Première vérification après 15 secondes, puis contrôle silencieux périodique.
  setInterval(checkDpcUpdates, 3 * 1000);
}
