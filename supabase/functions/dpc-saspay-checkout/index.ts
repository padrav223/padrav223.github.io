import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set(["https://app.delivreparchrist.net", "https://padrav223.github.io"]);
const corsFor = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "https://app.delivreparchrist.net",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "600",
  "Vary": "Origin",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
});
const reply = (body: unknown, status=200, origin: string | null=null) => new Response(JSON.stringify(body), {status, headers:corsFor(origin)});
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) return reply({error:"Origine non autorisée."},403,origin);
  if (req.method === "OPTIONS") return new Response("ok", {headers:corsFor(origin)});
  if (req.method !== "POST") return reply({error:"Méthode non autorisée."},405,origin);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const secret = Deno.env.get("SASPAY_SECRET_KEY") || "";
  if (!url || !anon || !serviceKey || !secret) return reply({error:"Configuration serveur de paiement incomplète."},503,origin);
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return reply({error:"Connexion requise."},401,origin);
  const token = authHeader.slice(7);
  const authClient = createClient(url, anon, {auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
  const {data:{user},error:authError} = await authClient.auth.getUser();
  if (authError || !user) return reply({error:"Session invalide. Reconnectez-vous."},401,origin);
  const admin = createClient(url, serviceKey, {auth:{persistSession:false,autoRefreshToken:false}});
  const {data:account,error:accountError}=await admin.from("profiles").select("is_suspended").eq("id",user.id).maybeSingle();
  if(accountError)return reply({error:"Vérification du compte impossible."},500,origin);
  if(account?.is_suspended===true)return reply({error:"Compte suspendu. Contactez le support DPC."},403,origin);

  let body: any;
  try { body = await req.json(); } catch { return reply({error:"Requête invalide."},400,origin); }
  const ids = Array.isArray(body?.product_ids) ? [...new Set(body.product_ids.filter(uuid))] : [];
  const purchaseType = body?.purchase_type === undefined ? "normal" : body.purchase_type;
  if (!["normal","vip"].includes(purchaseType)) return reply({error:"Option d’achat invalide."},400,origin);
  if (!ids.length || ids.length > 20 || ids.length !== body.product_ids.length) return reply({error:"Sélection de produits invalide."},400,origin);
  if (purchaseType === "vip" && ids.length !== 1) return reply({error:"L’achat VIP concerne un seul contenu à la fois."},400,origin);

  const {data:profile} = await admin.from("profiles").select("full_name,phone").eq("id",user.id).maybeSingle();
  const countryHeaders = [
    req.headers.get("cf-ipcountry"),
    req.headers.get("x-vercel-ip-country"),
    req.headers.get("cloudfront-viewer-country"),
    req.headers.get("x-country-code"),
    req.headers.get("x-appengine-country")
  ];
  const validCountry = (value: unknown) => typeof value === "string" && /^[A-Za-z]{2}$/.test(value.trim()) && !["XX","T1","A1","A2"].includes(value.trim().toUpperCase());
  const ipCountry = countryHeaders.find(validCountry);
  const requestedCountry = validCountry(body?.country_code) ? String(body.country_code).trim().toUpperCase() : "";
  const detectedCountry = String(ipCountry || requestedCountry || "").trim().toUpperCase();

  // Read only the columns required for checkout. Keep database errors distinct
  // from a genuinely unavailable product so schema/API errors are not disguised as HTTP 409.
  const normalizedIds = ids.map((id:string)=>id.toLowerCase());
  const {data:products,error:productsError} = await admin.from("products")
    .select("id,title,price_xof,is_published,is_free").in("id",normalizedIds);
  if (productsError) {
    console.error("DPC checkout product lookup failed", {code:productsError.code, message:productsError.message});
    return reply({error:"Vérification du catalogue impossible. Réessayez dans un instant.", code:"PRODUCT_LOOKUP_FAILED"},500,origin);
  }
  const foundIds = new Set((products||[]).map((p:any)=>String(p.id).toLowerCase()));
  const missingIds = normalizedIds.filter((id:string)=>!foundIds.has(id));
  const unpublishedIds = (products||[]).filter((p:any)=>p.is_published !== true).map((p:any)=>String(p.id).toLowerCase());
  const freeIds = (products||[]).filter((p:any)=>p.is_free === true).map((p:any)=>String(p.id).toLowerCase());
  if (missingIds.length || unpublishedIds.length || freeIds.length) {
    console.warn("DPC checkout product unavailable", {requestedCount:normalizedIds.length, foundCount:foundIds.size, missingIds, unpublishedIds, freeIds});
    return reply({error:freeIds.length ? "Un titre gratuit ne peut pas être payé. Actualisez votre panier." : "Un ou plusieurs titres ne sont plus disponibles. Actualisez la boutique.",code:freeIds.length ? "FREE_PRODUCT_IN_CHECKOUT" : "PRODUCT_UNAVAILABLE"},409,origin);
  }
  const {data:owned,error:ownedError} = await admin.from("purchases").select("product_id").eq("user_id",user.id).in("product_id",ids);
  if (ownedError) return reply({error:"Impossible de vérifier vos achats."},500,origin);
  if ((owned||[]).length) return reply({error:"Vous possédez déjà un ou plusieurs titres de cette sélection. Actualisez votre panier."},409,origin);

  const now = new Date();
  const {data:promos} = purchaseType === "normal"
    ? await admin.from("promotions").select("product_id,discount_type,discount_value")
      .eq("is_active",true).lte("starts_at",now.toISOString()).gt("ends_at",now.toISOString()).in("product_id",ids)
    : {data:[]};
  const promoMap = new Map((promos||[]).map(p=>[p.product_id,p]));
  const priced = products.map(p=>{
    const base=Number(p.price_xof), promo=promoMap.get(p.id);
    let price=purchaseType === "vip" ? 10000 : base;
    if(purchaseType === "normal" && promo) price=promo.discount_type==="percentage" ? Math.max(1,Math.round(base*(100-Number(promo.discount_value))/100)) : Math.max(1,base-Number(promo.discount_value));
    return {product_id:p.id,unit_price_xof:price};
  });
  const total = priced.reduce((sum,p)=>sum+p.unit_price_xof,0);
  if (!Number.isSafeInteger(total) || total <= 0) return reply({error:"Montant de commande invalide."},400,origin);

  // Short server-side duplicate guard for repeated taps/retries.
  const {data:recent} = await admin.from("orders").select("id,purchase_type,saspay_checkout_session_id,saspay_checkout_url,created_at")
    .eq("user_id",user.id).eq("payment_provider","saspay").eq("status","pending")
    .not("saspay_checkout_session_id","is",null).gte("created_at",new Date(Date.now()-90000).toISOString())
    .order("created_at",{ascending:false}).limit(5);
  for (const candidate of recent||[]) {
    const {data:lines} = await admin.from("order_items").select("product_id").eq("order_id",candidate.id);
    const existing=(lines||[]).map(x=>x.product_id).sort();
    if (candidate.purchase_type===purchaseType && existing.length===ids.length && existing.every((id,i)=>id===[...ids].sort()[i]) && candidate.saspay_checkout_url)
      return reply({checkout_url:candidate.saspay_checkout_url,order_id:candidate.id,reused:true});
  }

  const {data:order,error:orderError} = await admin.from("orders").insert({
    user_id:user.id,total_xof:total,currency:"XOF",payment_provider:"saspay",status:"pending",purchase_type:purchaseType
  }).select("id").single();
  if(orderError || !order) return reply({error:"Impossible de créer la commande."},500,origin);
  const {error:itemsError}=await admin.from("order_items").insert(priced.map(p=>({...p,order_id:order.id})));
  if(itemsError){await admin.from("orders").update({status:"failed"}).eq("id",order.id);return reply({error:"Impossible d'enregistrer les articles de la commande."},500,origin);}

  const production=Deno.env.get("SASPAY_ENV")==="production";
  const baseUrl=production?"https://api.saspay.me/api/v1":"https://sandbox-api.saspay.me/api/v1";
  const customerName=String(profile?.full_name||user.user_metadata?.full_name||user.email||"Client DELIVREPARCHRIST").slice(0,100);
  const payload={
    amount:total.toFixed(2),currency:"XOF",...(detectedCountry?{country:detectedCountry}:{}),customer_email:user.email,
    customer_name:customerName,customer_phone:profile?.phone||undefined,
    description:`DELIVREPARCHRIST — commande ${order.id.slice(0,8)}`,
    return_url:"https://app.delivreparchrist.net/#bibliotheque",
    metadata:{dpc_order_id:order.id,user_id:user.id,purchase_type:purchaseType},
    expires_at:new Date(Date.now()+30*60*1000).toISOString()
  };
  try{
    const response=await fetch(`${baseUrl}/checkout-sessions/`,{
      method:"POST",headers:{"Authorization":`Bearer ${secret}`,"Content-Type":"application/json","Accept":"application/json"},
      body:JSON.stringify(payload)
    });
    const rawResponse=await response.text();
    let data:any={};
    try { data=rawResponse?JSON.parse(rawResponse):{}; } catch { data={raw_response:rawResponse.slice(0,1200)}; }
    // SASPay responds with an envelope: {success:true,data:{id,checkout_url},code:201}.
    const session = data?.data && typeof data.data === "object" ? data.data : data;
    if(!response.ok || data?.success === false || !session?.checkout_url || !uuid(session?.id)){
      console.error("DPC SASPay checkout rejected", {http_status:response.status,response_body:JSON.stringify(data).slice(0,1800),environment:production?"production":"sandbox",amount:payload.amount,currency:payload.currency});
      await admin.from("orders").update({status:"failed"}).eq("id",order.id);
      return reply({error:"SASPay n'a pas pu créer la session de paiement.",details:data?.detail||data?.message||data?.error||undefined,provider_status:response.status},502,origin);
    }
    const {error:updateError}=await admin.from("orders").update({
      saspay_checkout_session_id:session.id,saspay_checkout_url:session.checkout_url
    }).eq("id",order.id);
    if(updateError){
      await admin.from("orders").update({status:"failed"}).eq("id",order.id);
      return reply({error:"La session a été créée mais son enregistrement a échoué. Contactez le support avant de réessayer."},500,origin);
    }
    return reply({checkout_url:session.checkout_url,order_id:order.id},200,origin);
  }catch(e){
    console.error("DPC SASPay checkout network exception", {name:e?.name||"Error",message:String(e?.message||e).slice(0,500),environment:production?"production":"sandbox"});
    await admin.from("orders").update({status:"failed"}).eq("id",order.id);
    return reply({error:"Connexion à SASPay impossible. Réessayez dans un instant."},502,origin);
  }
});