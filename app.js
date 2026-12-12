/* DELIVREPARCHRIST · Application PWA (préversion).
   Catalogue de démonstration. Les données (achats, panier) sont dans localStorage
   en attendant la base de données. Aucun lecteur n'est accessible sans achat. */

let CATALOG = [
  {id:1,type:'album',title:'Adoration Sans Limite',artist:'Various Artists',price:2000,tracks:12,art:'cover-adoration.jpg',desc:'Album de démonstration. Les informations officielles seront ajoutées par l’équipe.'},
  {id:2,type:'album',title:'Louange et Gloire',artist:'Frère Moïse',price:3000,tracks:10,art:'cover-louange.jpg',desc:'Album de démonstration. Les informations officielles seront ajoutées par l’équipe.'},
  {id:3,type:'album',title:'Dieu est Fidèle',artist:'Artiste invité',price:2000,tracks:8,art:'cover-fidele.jpg',desc:'Album de démonstration. Les informations officielles seront ajoutées par l’équipe.'},
  {id:4,type:'album',title:'Ma Foi en Toi',artist:'Groupe de louange',price:2500,tracks:9,art:'cover-mafoi.jpg',desc:'Album de démonstration. Les informations officielles seront ajoutées par l’équipe.'},
  {id:5,type:'single',title:'Dieu est Amour',artist:'Groupe Adoration',price:1000,tracks:1,art:'cover-adoration.jpg',desc:'Single de démonstration.'},
  {id:6,type:'single',title:'Ta Grâce me suffit',artist:'Chorale de la Foi',price:1000,tracks:1,art:'cover-louange.jpg',desc:'Single de démonstration.'},
  {id:7,type:'single',title:'Je te louerai',artist:'Voix de Sion',price:1000,tracks:1,art:'cover-fidele.jpg',desc:'Single de démonstration.'}
];
const DEMO_DURATION = 212; // secondes, aperçu simulé

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('fr-FR').format(n).replace(/\u202f/g,' ') + ' FCFA';
const mmss = s => `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const pid = id => CATALOG.find(p => String(p.id) === String(id));

const store = {
  get(key, fallback){ try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } },
  set(key, value){ try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage indisponible */ } }
};
let state = {
  cart: store.get('dpc_cart', []),
  owned: store.get('dpc_owned', []),
  offline: store.get('dpc_offline', [])
};
const persist = () => { store.set('dpc_cart', state.cart); store.set('dpc_owned', state.owned); store.set('dpc_offline', state.offline); };
const isOwned = id => state.owned.some(x => String(x) === String(id));
const cartTotal = () => state.cart.map(pid).filter(Boolean).reduce((s, p) => s + p.price, 0);

let filter = 'all', query = '', timer = null, pos = 0, playing = false, trackIdx = 0, deferredInstall = null;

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
  if (isOwned(p.id)) return `<a class="chip" href="#lecteur/${p.id}">Écouter</a>`;
  if (state.cart.includes(p.id)) return `<a class="chip" href="#panier">Dans le panier</a>`;
  return `<button class="add-button" data-add="${p.id}" aria-label="Ajouter ${esc(p.title)} au panier">${ICON_CART}</button>`;
}

function card(p){
  return `<article class="product">
    <a class="product-link" href="#produit/${p.id}" aria-label="Voir la fiche de ${esc(p.title)}">${cover(p)}</a>
    <div class="product-meta">
      <a class="product-title" href="#produit/${p.id}">${esc(p.title)}</a>
      <div class="product-artist">${esc(p.artist)}</div>
      <div class="product-foot"><span class="price">${money(p.price)}</span>${actionFor(p)}</div>
    </div>
  </article>`;
}

function notFound(){
  return `<div class="empty"><div class="ico">○</div><h2>Contenu introuvable</h2><p>Ce titre n’existe plus ou n’est pas encore publié.</p><a class="btn btn-primary" href="#boutique">Voir la boutique</a></div>`;
}

/* ---------- Pages ---------- */

function pageHome(){
  const albums = CATALOG.filter(p => p.type === 'album');
  const singles = CATALOG.filter(p => p.type === 'single');
  return `
    <section class="page-top" aria-label="Accueil">
      <span class="kicker">L’évangélisation par la musique</span>
      <h1>Adorez Dieu, en musique.</h1>
      <p class="lead">Écoutez, achetez et emportez la Parole de Dieu.</p>
    </section>
    <a class="hero" href="#boutique" aria-label="Découvrir la boutique"><img src="./assets/hero-worship.jpg" alt="Scène de louange devant une croix au coucher du soleil" width="1280" height="768"></a>
    <section class="section">
      <div class="head"><h2>Albums</h2><a class="link" href="#boutique">Voir tout</a></div>
      <div class="shelf">${albums.map(card).join('')}</div>
    </section>
    <section class="section">
      <div class="head"><h2>Singles</h2><a class="link" href="#boutique">Voir tout</a></div>
      <div class="shelf">${singles.map(card).join('')}</div>
    </section>`;
}

function filteredList(){
  return CATALOG.filter(p =>
    (filter === 'all' || p.type === filter) &&
    (!query || `${p.title} ${p.artist}`.toLowerCase().includes(query)));
}
function gridHTML(){
  const list = filteredList();
  if (!list.length) return `<div class="empty"><div class="ico">⌕</div><h2>Aucun résultat</h2><p>Essayez un autre titre ou un autre nom d’artiste.</p><button class="btn btn-ghost" data-clear>Effacer la recherche</button></div>`;
  return `<div class="grid">${list.map(card).join('')}</div>`;
}
function pageShop(){
  const f = [['all','Tout'],['album','Albums'],['single','Singles']]
    .map(([k,l]) => `<button class="filter" data-filter="${k}" aria-pressed="${filter===k}">${l}</button>`).join('');
  return `
    <section class="page-top">
      <span class="kicker">Le catalogue</span>
      <h1>Boutique</h1>
      <p class="lead">Albums et singles. Touchez un titre pour voir son contenu.</p>
    </section>
    <div class="filters" role="group" aria-label="Filtrer">${f}</div>
    <div id="grid">${gridHTML()}</div>
    <div class="notice">Catalogue de démonstration : artistes, pochettes et titres sont fictifs.</div>`;
}

function pageLibrary(){
  const owned = CATALOG.filter(p => isOwned(p.id));
  const head = `<section class="page-top"><span class="kicker">Votre espace</span><h1>Bibliothèque</h1><p class="lead">Les musiques que vous avez achetées.</p></section>`;
  if (!owned.length) return head + `<div class="empty"><div class="ico">♫</div><h2>Aucune musique pour l’instant</h2><p>Les albums et singles que vous achetez apparaîtront ici, prêts à être écoutés.</p><a class="btn btn-primary" href="#boutique">Explorer la boutique</a></div>`;
  return head + `<div class="list">${owned.map(p => `
    <a class="row" href="#lecteur/${p.id}">
      ${thumb(p)}
      <div class="info"><b>${esc(p.title)}</b><span>${esc(p.artist)}${state.offline.some(x => String(x) === String(p.id)) ? ' · Hors ligne' : ''}</span></div>
      <span class="chev" aria-hidden="true">›</span>
    </a>`).join('')}</div>`;
}

function pageDetail(id){
  const p = pid(id); if (!p) return notFound();
  const owned = isOwned(p.id);
  const actions = owned
    ? `<a class="btn btn-primary" href="#lecteur/${p.id}">Écouter</a>`
    : state.cart.includes(p.id)
      ? `<a class="btn btn-ghost" href="#panier">Voir le panier</a>`
      : `<button class="btn btn-primary" data-add="${p.id}">Ajouter au panier</button>`;
  const tracks = Array.from({length: p.tracks}, (_, i) =>
    `<div class="track"><span class="n">${i+1}</span><span>${p.tracks === 1 ? esc(p.title) : 'Titre ' + (i+1)}</span></div>`).join('');
  return `
    <section class="detail">
      <div>${cover(p)}</div>
      <div>
        <span class="kicker">${p.type === 'album' ? 'Album' : 'Single'} · ${p.tracks} ${p.tracks > 1 ? 'titres' : 'titre'}</span>
        <h1>${esc(p.title)}</h1>
        <div class="meta-line">${esc(p.artist)}</div>
        <div class="price-big">${money(p.price)}</div>
        <div class="actions">${actions}<a class="btn btn-ghost" href="#boutique">Retour</a></div>
        <p class="desc">${esc(p.desc)}</p>
      </div>
    </section>
    <section class="tracks-section" aria-label="Contenu">
      <div class="tracks" style="margin-top:28px">${tracks}</div>
      <p class="sim-note">L’écoute est disponible après l’achat.</p>
    </section>`;
}

function pagePlayer(id){
  const p = pid(id);
  if (!p) return notFound();
  if (!isOwned(p.id)) return `<div class="empty"><div class="ico">🔒</div><h2>Réservé aux acheteurs</h2><p>Achetez ce contenu pour le retrouver dans votre bibliothèque.</p><a class="btn btn-primary" href="#produit/${p.id}">Voir la fiche</a></div>`;
  return `<section class="empty"><div class="ico">♫</div><h2>${esc(p.title)}</h2><p>Votre achat est associé à votre compte. Le lecteur sera activé dès que les fichiers audio sécurisés auront été ajoutés par l’administration.</p><a class="btn btn-ghost" href="#bibliotheque">Retour à la bibliothèque</a></section>`;
}

function pageCart(){
  const items = state.cart.map(pid).filter(Boolean);
  if (!items.length) return `<section class="page-top"><span class="kicker">Votre sélection</span><h1>Panier</h1></section><div class="empty"><div class="ico">＋</div><h2>Votre panier est vide</h2><p>Ajoutez un album ou un single pour le retrouver ici.</p><a class="btn btn-primary" href="#boutique">Voir la boutique</a></div>`;
  return `
    <section class="page-top"><span class="kicker">Votre sélection</span><h1>Panier</h1></section>
    <div class="list">${items.map(p => `
      <div class="row">${thumb(p)}
        <div class="info"><b>${esc(p.title)}</b><span>${money(p.price)}</span></div>
        <button class="remove" data-remove="${p.id}">Retirer</button>
      </div>`).join('')}</div>
    <div class="total"><span>Total</span><span>${money(cartTotal())}</span></div>
    <button class="btn btn-ghost btn-block" type="button" data-clear-cart>Vider complètement le panier</button>
    <fieldset class="pay" style="border:0;padding:0;margin:0">
      <legend class="kicker" style="margin-bottom:10px">Moyen de paiement</legend>
      <label><input type="radio" name="pay" value="orange" checked> Orange Money</label>
      <label><input type="radio" name="pay" value="moov"> Moov Money</label>
      <label><input type="radio" name="pay" value="wave"> Wave</label>
      <label><input type="radio" name="pay" value="card"> Carte bancaire</label>
    </fieldset>
    <button class="btn btn-primary btn-block" type="button" disabled>Paiement bientôt disponible</button>
    <div class="notice">Le paiement Mobile Money et carte sera activé après raccordement du prestataire. Aucun débit ni achat fictif ne sera effectué.</div>`;
}

let authMode = 'login';
function pageAccount(){
  const user = window.DPC_USER;
  if (!user) return `
    <section class="auth-shell" aria-label="Accès à votre compte">
      <div class="auth-intro">
        <span class="kicker">Bienvenue</span>
        <h1>La musique qui nourrit votre foi.</h1>
        <p class="lead">Connectez-vous pour retrouver vos achats et votre bibliothèque musicale.</p>
      </div>
      <div class="auth-card">
        <div class="auth-tabs" role="tablist" aria-label="Accès au compte">
          <button class="auth-tab ${authMode==='login'?'active':''}" type="button" data-auth-mode="login" role="tab" aria-selected="${authMode==='login'}">Se connecter</button>
          <button class="auth-tab ${authMode==='signup'?'active':''}" type="button" data-auth-mode="signup" role="tab" aria-selected="${authMode==='signup'}">Créer un compte</button>
        </div>
        ${authMode==='login' ? `
          <form id="loginForm" class="auth-form">
            <label>Adresse e-mail<input name="email" type="email" required placeholder="vous@exemple.com" autocomplete="email"></label>
            <label>Mot de passe<input name="password" type="password" required placeholder="Votre mot de passe" autocomplete="current-password"></label>
            <button class="btn btn-primary btn-block" type="submit">Se connecter</button>
          </form>` : `
          <form id="signupForm" class="auth-form">
            <label>Nom complet<input name="full_name" required minlength="2" placeholder="Votre nom" autocomplete="name"></label>
            <label>Téléphone<input name="phone" required placeholder="+223 …" autocomplete="tel"></label>
            <label>Adresse e-mail<input name="email" type="email" required placeholder="vous@exemple.com" autocomplete="email"></label>
            <label>Mot de passe<input name="password" type="password" required minlength="8" placeholder="8 caractères minimum" autocomplete="new-password"></label>
            <button class="btn btn-primary btn-block" type="submit">Créer mon compte</button>
          </form>`}
        <div class="auth-divider"><span>ou continuer avec</span></div>
        <div class="social-auth">
          <button class="social-btn" type="button" data-oauth="google"><span class="google-mark" aria-hidden="true">G</span> Google</button>
          <button class="social-btn" type="button" data-oauth="facebook"><span class="facebook-mark" aria-hidden="true">f</span> Facebook</button>
        </div>
        <p class="auth-note">En continuant, vous pourrez accéder à votre espace personnel sur vos appareils.</p>
      </div>
      <p class="auth-foot">© DELIVREPARCHRIST</p>
    </section>`;
  return `
    <section class="page-top"><span class="kicker">Espace personnel</span><h1>Bonjour ${esc(user.user_metadata?.full_name || user.email || '')}</h1><p class="lead">Votre compte DELIVREPARCHRIST.</p></section>
    <div class="list"><div class="row"><div class="info"><b>${esc(user.email || '')}</b><span>${esc(user.user_metadata?.phone || '')}</span></div></div>
    <div class="row"><div class="info"><b>Bibliothèque synchronisée</b><span>Vos achats liés à votre compte apparaîtront ici.</span></div></div></div>
    <button class="btn btn-ghost btn-block" id="logoutBtn">Se déconnecter</button>`;
}

const ROUTES = {accueil: pageHome, boutique: pageShop, bibliotheque: pageLibrary, panier: pageCart, compte: pageAccount};
const NAV_FOR = {accueil:'accueil', boutique:'boutique', produit:'boutique', bibliotheque:'bibliotheque', lecteur:'bibliotheque', panier:'panier', compte:'compte'};

function currentRoute(){
  const [r, id] = decodeURIComponent(location.hash.slice(1)).split('/');
  return {name: r || 'accueil', id};
}

function stopPlayer(){ clearInterval(timer); timer = null; playing = false; }

function render(){
  document.body.classList.toggle('auth-view', !window.DPC_USER);
  let {name, id} = currentRoute();
  if (!window.DPC_USER && name !== 'compte') { location.hash = '#compte'; name = 'compte'; id = undefined; }
  document.querySelector('.mobile-nav').hidden = !window.DPC_USER;
  stopPlayer();
  let html;
  if (name === 'produit') html = pageDetail(id);
  else if (name === 'lecteur') html = pagePlayer(id);
  else html = (ROUTES[name] || pageHome)();
  if (name !== 'lecteur'){ trackIdx = 0; pos = 0; }
  $('#app').innerHTML = html;
  const key = NAV_FOR[name] || 'accueil';
  document.querySelectorAll('.mobile-nav [data-route]').forEach(a => {
    a.toggleAttribute('aria-current', false);
    if (a.dataset.route === key) a.setAttribute('aria-current', 'page');
  });
  updateCartBadge();
  window.scrollTo({top:0, behavior:'auto'});
  $('#app').focus({preventScroll:true});
}

function updateCartBadge(){
  const b = $('#cartCount');
  b.textContent = state.cart.length;
  b.hidden = state.cart.length === 0;
}

/* ---------- Actions ---------- */

function toast(msg){
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

function addToCart(id){
  id = String(id);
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

document.addEventListener('click', e => {
  const t = e.target.closest('[data-add],[data-remove],[data-clear-cart],[data-filter],[data-pay],[data-clear],[data-offline],[data-toggle],[data-prev],[data-next],[data-track]');
  if (!t) return;
  if (t.dataset.add !== undefined) return addToCart(t.dataset.add);
  if (t.dataset.remove !== undefined){ state.cart = state.cart.filter(id => String(id) !== String(t.dataset.remove)); persist(); return render(); }
  if (t.dataset.clearCart !== undefined){ state.cart=[]; persist(); toast('Panier vidé.'); return render(); }
  if (t.dataset.filter !== undefined){ filter = t.dataset.filter; return render(); }
  if (t.dataset.pay !== undefined) return toast('Le paiement sécurisé sera activé après intégration du prestataire. Aucun débit effectué.');
  if (t.dataset.clear !== undefined){ query = ''; $('#q').value = ''; return render(); }
  if (t.dataset.offline !== undefined){
    const id = String(t.dataset.offline);
    state.offline = state.offline.some(x => String(x) === String(id)) ? state.offline.filter(x => String(x) !== String(id)) : [...state.offline, id];
    persist(); toast(state.offline.includes(id) ? 'Disponible hors ligne.' : 'Retiré du hors ligne.');
    return render();
  }
  if (t.dataset.toggle !== undefined) return togglePlay();
  if (t.dataset.prev !== undefined || t.dataset.next !== undefined){
    const p = pid(currentRoute().id); const n = p ? p.tracks : 1;
    trackIdx = (trackIdx + (t.dataset.next !== undefined ? 1 : n - 1)) % n;
    pos = 0; return render();
  }
  if (t.dataset.track !== undefined){ trackIdx = Number(t.dataset.track); pos = 0; return render(); }
});

$('#searchBtn').addEventListener('click', () => {
  const bar = $('#searchBar');
  const open = bar.hidden;
  bar.hidden = !open;
  $('#searchBtn').setAttribute('aria-expanded', String(open));
  if (open){ $('#q').focus(); if (currentRoute().name !== 'boutique') location.hash = '#boutique'; }
  else { query = ''; $('#q').value = ''; if (currentRoute().name === 'boutique') render(); }
});
$('#q').addEventListener('input', e => {
  query = e.target.value.trim().toLowerCase();
  if (currentRoute().name !== 'boutique'){ location.hash = '#boutique'; return; }
  $('#grid').innerHTML = gridHTML();
});

window.addEventListener('hashchange', render);

/* ---------- Installation (PWA) ---------- */

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function setupInstall(){
  const box = $('#installBox');
  if (isStandalone || store.get('dpc_install_dismissed', false)) return;
  const text = $('#installText');
  if (isIOS){
    text.textContent = 'Installer : touchez Partager, puis « Sur l’écran d’accueil ».';
    box.hidden = false;
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredInstall = e;
    text.textContent = 'Installez DELIVREPARCHRIST sur votre téléphone.';
    $('#installBtn').hidden = false; box.hidden = false;
  });
  $('#installBtn').addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null; box.hidden = true;
  });
  $('#installClose').addEventListener('click', () => { box.hidden = true; store.set('dpc_install_dismissed', true); });
}

/* ---------- Supabase : authentification et catalogue ---------- */
const DPC = window.supabase && window.DPC_SUPABASE_URL && window.DPC_SUPABASE_KEY
  ? window.supabase.createClient(window.DPC_SUPABASE_URL, window.DPC_SUPABASE_KEY) : null;
window.DPC_USER = null;
async function syncDpcSession(){
  if(!DPC) return;
  const {data:{session}} = await DPC.auth.getSession();
  window.DPC_USER = session?.user || null;
  if(window.DPC_USER && currentRoute().name === 'compte') location.hash = '#accueil';
  if(window.DPC_USER){
    const {data} = await DPC.from('purchases').select('product_id').eq('user_id',window.DPC_USER.id);
    if(data) state.owned = data.map(x=>x.product_id);
  } else state.owned=[];
  render();
}
async function loadDpcCatalog(){
  if(!DPC) return;
  const {data,error}=await DPC.from('products').select('id,product_type,title,artist_name,description,price_xof,cover_path,is_published,sales_count').eq('is_published',true).order('sales_count',{ascending:false});
  if(error){console.warn('Catalogue Supabase:',error.message);return;}
  if(data && data.length){
    CATALOG=data.map(p=>({id:p.id,type:p.product_type,title:p.title,artist:p.artist_name,price:p.price_xof,tracks:1,art:p.cover_path||'cover-adoration.jpg',desc:p.description||'',remote:true}));
    render();
  }
}
function bindDpcForms(){
  document.querySelectorAll('[data-auth-mode]').forEach(btn=>btn.addEventListener('click',()=>{authMode=btn.dataset.authMode;render();}));
  document.querySelectorAll('[data-oauth]').forEach(btn=>btn.addEventListener('click',async()=>{
    if(!DPC) return toast('Connexion serveur indisponible.');
    const provider=btn.dataset.oauth;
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
  const lf=$('#loginForm'); if(lf) lf.addEventListener('submit',async e=>{
    e.preventDefault(); if(!DPC) return toast('Connexion serveur indisponible.');
    const submit=lf.querySelector('[type=submit]'); submit.disabled=true;
    const f=new FormData(lf); const {data,error}=await DPC.auth.signInWithPassword({email:String(f.get('email')).trim(),password:String(f.get('password'))});
    submit.disabled=false;
    if(error) return toast(error.message); window.DPC_USER=data.user; location.hash='#accueil'; await syncDpcSession(); toast('Connexion réussie.');
  });
  const lo=$('#logoutBtn'); if(lo) lo.addEventListener('click',async()=>{
    if(!DPC) return toast('Service de compte indisponible. Réessayez plus tard.');
    lo.disabled=true; lo.textContent='Déconnexion…';
    try{
      const {error}=await DPC.auth.signOut({scope:'local'});
      if(error) throw error;
      window.DPC_USER=null; state.owned=[]; authMode='login';
      location.hash='#compte'; render(); toast('Déconnexion effectuée.');
    }catch(error){lo.disabled=false;lo.textContent='Se déconnecter';toast(error?.message||'Impossible de vous déconnecter. Réessayez.');}
  });
}
const originalRender=render;
render=function(){originalRender();bindDpcForms();};
if(DPC){DPC.auth.onAuthStateChange(()=>{setTimeout(syncDpcSession,0)});}

/* ---------- Démarrage ---------- */

$('#year').textContent = new Date().getFullYear();
if (!location.hash) location.hash = '#compte';
setupInstall();
render();
if(DPC){syncDpcSession();loadDpcCatalog();}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')){
  window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
}
