/*
============================================================
 AI SHOPPING ASSISTANT  ·  assistant.js   (v1.0)
============================================================
 A chat assistant that lives inside the mini app and sells for you.

 - Floating button  ->  full-screen chat sheet
 - Finds kits by club / league / kit type / budget / "new" / "hot"
 - Rich cards in the chat: product carousel (size chips, Add to cart,
   Customize, Details), kit comparison, size finder, cart summary,
   order list, contact, fan profile, invite-a-friend
 - English + Amharic (auto-detects Amharic text), voice input
 - Works instantly with NO backend (built-in local brain)
 - Optional: plug in a real LLM through your Cloudflare Worker
   (see worker-ai.js). The AI can only suggest - it never changes
   the cart by itself; the customer always taps to confirm.
 - Adopts your theme colours automatically (reads --accent etc.)

 INSTALL: upload next to index.html and add, just before </body>:
   <script src="assistant.js"></script>

 OPTIONAL SETTINGS (admin config / DEFAULT_CONFIG), all optional:
   cfg.assistant = {
     name:'Vee',                       // assistant name
     useAI:true,                       // false = never call the Worker
     endpoint:'https://.../ai/chat',   // default: BOT_WORKER_URL + '/ai/chat'
     faqs:[ {k:['return','refund'], a:'Exchanges within 7 days with receipt.'} ]
   }
============================================================
*/
(function(){
'use strict';
if(window.__vaInit) return; window.__vaInit=true;

/* ================= helpers ================= */
var el=function(tag,cls,html){var e=document.createElement(tag); if(cls) e.className=cls; if(html!=null) e.innerHTML=html; return e;};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
var norm=function(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9\u1200-\u137f\s]/g,' ').replace(/\s+/g,' ').trim();};
var isAm=function(s){return /[\u1200-\u137f]/.test(s||'');};
var sleep=function(ms){return new Promise(function(r){setTimeout(r,ms);});};
var pick=function(a){return a[Math.floor(Math.random()*a.length)];};
var hasAny=function(s,arr){for(var i=0;i<arr.length;i++){ if(s.indexOf(arr[i])>-1) return true; } return false;};
function acfg(){ try{ return (cfg&&cfg.assistant)||{}; }catch(e){ return {}; } }
function NAME(){ return acfg().name||'Vee'; }
function BRAND(){ try{ return cfg.storeName||'our store'; }catch(e){ return 'our store'; } }
function money(n){ try{ return fmt(n); }catch(e){ return String(n); } }
function toast(m){ try{ showToast(m); }catch(e){} }

/* ================= state ================= */
var S={open:false,lang:'en',msgs:[],ctx:{last:[],pendingAdd:null},compare:[],busy:false,aiFailUntil:0,booted:false,chips:null};
function uid(){ try{ return (tgUser&&tgUser.id)?String(tgUser.id):'anon'; }catch(e){ return 'anon'; } }
function K(n){ return 'va_'+n+'_'+uid(); }
function loadState(){
  try{ var j=JSON.parse(localStorage.getItem(K('state'))||'null'); if(j){ S.msgs=j.msgs||[]; if(j.lang) S.lang=j.lang; else autoLang(); } else autoLang(); }catch(e){ autoLang(); }
}
function autoLang(){ try{ if(tgUser&&tgUser.language_code==='am') S.lang='am'; }catch(e){} }
function saveState(){ try{ localStorage.setItem(K('state'),JSON.stringify({msgs:S.msgs.slice(-40),lang:S.lang})); }catch(e){} }
function getProfile(){ try{ return JSON.parse(localStorage.getItem(K('profile'))||'{}')||{}; }catch(e){ return {}; } }
function setProfile(p){ try{ localStorage.setItem(K('profile'),JSON.stringify(Object.assign(getProfile(),p))); }catch(e){} }

/* ================= catalog ================= */
function cat(){ try{ return getAllProductsFlat(); }catch(e){ return []; } }
function byId(id){ var a=cat(); for(var i=0;i<a.length;i++){ if(a[i].id===id) return a[i]; } return null; }
function sizes(){ try{ return (cfg.sizes&&cfg.sizes.length)?cfg.sizes:['S','M','L','XL']; }catch(e){ return ['S','M','L','XL']; } }
function defaultSize(){ var p=getProfile(); var s=sizes(); return (p.size&&s.indexOf(p.size)>-1)?p.size:null; }
var KIT_ORDER=['home','away','third','goalkeeper','training','shorts','ucl'];
function kitRank(k){ k=norm(k); for(var i=0;i<KIT_ORDER.length;i++){ if(k.indexOf(KIT_ORDER[i])>-1) return i; } return 9; }

/* ================= i18n ================= */
var TXT={
en:{
 online:'online', ph:'Ask about kits, sizes, delivery…',
 hello:function(n){return 'Hey'+(n?' '+n:'')+'! I\'m **'+NAME()+'**, the '+BRAND()+' shopping assistant. Tell me your club, budget or size and I\'ll find the right kit — or tap an option below.';},
 bday:'🎂 Happy birthday! Treat yourself to a new kit today?',
 found:function(n){return pick(['Here are '+n+' that match:','Found '+n+' for you:','These '+n+' look right:']);},
 foundOne:'This is the one I\'d go with:',
 none:'I couldn\'t find a kit for that. Try another club, a higher budget, or ask for "new arrivals".',
 pickSize:'Which size should I add?',
 added:function(n,s){return '**'+n+'** (size '+s+') is in your cart ✅';},
 cartEmpty:'Your cart is empty. Want me to find a kit?',
 shipTitle:'Here are the delivery options:',
 pay:function(a){return 'You can pay by **CBE transfer** or **Telebirr**.\n'+a+'\nAfter paying, paste your transaction link at checkout — you\'ll get exact steps there.';},
 custom:function(f){return 'You can print your **name & number** on any kit for **+'+f+'**. Pick a kit and tap 🎨 Customize.';},
 where:function(a,h,p){return '📍 '+a+'\n⏰ '+h+'\n📞 '+p;},
 human:'Of course — here\'s how to reach the team:',
 orderNone:'I don\'t see any orders on this account yet.',
 orderTitle:'Your recent orders:',
 sizeIntro:'Let\'s find your size. Slide to your height & weight:',
 sizeRes:function(s){return 'Your estimated size is **'+s+'**. Between two sizes? Go up one.';},
 sizeNote:'This is a general adult-fit guide — kits can run slim, so check the store if you\'re unsure.',
 thanks:function(){return pick(['Anytime! Anything else?','Happy to help! Need anything else?']);},
 bye:'See you soon — good luck to your team! 👋',
 deals:'Here are the best deals right now:',
 noDeals:'There are no marked-down kits right now. Here are the best-value ones:',
 stock:'I can\'t see live stock counts. Everything shown is listed in the shop — the team confirms availability when you order.',
 fallback:'I didn\'t quite get that. Try a club, a budget or a size — or I can connect you with the team.',
 askClub:'Which club do you support?',
 cmpAsk:'Which two kits should I compare? e.g. "Arsenal home vs Chelsea home".',
 saved:function(n){return 'Saved! I\'ll remember '+(n||'that')+' for next time. ✔';},
 refer:'Invite a friend — share the shop with one tap:',
 ambiguous:'A few clubs match that — here are the kits:',
 emptyAdd:'Tell me which kit — for example "add Arsenal home in L".',
 offline:'Hmm, the smart brain is resting — here\'s what I can tell you:'
},
am:{
 online:'መስመር ላይ', ph:'ስለ ማልያ፣ መጠን ወይም ማድረስ ይጠይቁ…',
 hello:function(n){return 'ሰላም'+(n?' '+n:'')+'! እኔ **'+NAME()+'** ነኝ፣ የ'+BRAND()+' የግዢ ረዳት። ክለብዎን፣ በጀትዎን ወይም መጠንዎን ይንገሩኝ፤ ትክክለኛውን ማልያ አገኝልዎታለሁ።';},
 bday:'🎂 መልካም ልደት! ዛሬ አዲስ ማልያ ይሸልሙ?',
 found:function(n){return 'ለእርስዎ '+n+' ማልያ አገኘሁ፦';},
 foundOne:'ይህን እመክራለሁ፦',
 none:'ለዚህ ፍለጋ ማልያ አላገኘሁም። ሌላ ክለብ ወይም ከፍ ያለ በጀት ይሞክሩ።',
 pickSize:'የትኛውን መጠን ልጨምር?',
 added:function(n,s){return '**'+n+'** (መጠን '+s+') ወደ ቅርጫት ተጨምሯል ✅';},
 cartEmpty:'ቅርጫትዎ ባዶ ነው። ማልያ ላፈላልግ?',
 shipTitle:'የማድረሻ አማራጮች፦',
 pay:function(a){return 'በ**CBE** ወይም በ**ቴሌብር** መክፈል ይችላሉ።\n'+a+'\nከከፈሉ በኋላ የግብይት ማረጋገጫ ሊንኩን በቼክአውት ያስገቡ።';},
 custom:function(f){return 'በማልያዎ ላይ **ስምዎን እና ቁጥርዎን** ማተም ይችላሉ — ተጨማሪ **'+f+'**። ማልያ ይምረጡና 🎨 ያብጁ ይንኩ።';},
 where:function(a,h,p){return '📍 '+a+'\n⏰ '+h+'\n📞 '+p;},
 human:'በእርግጥ! ቡድናችንን እዚህ ማግኘት ይችላሉ፦',
 orderNone:'በዚህ አካውንት እስካሁን ምንም ትዕዛዝ አላገኘሁም።',
 orderTitle:'የቅርብ ጊዜ ትዕዛዞችዎ፦',
 sizeIntro:'መጠንዎን እንፈልግ። ቁመትዎንና ክብደትዎን ያስተካክሉ፦',
 sizeRes:function(s){return 'የእርስዎ ግምታዊ መጠን **'+s+'** ነው። በሁለት መጠን መካከል ከሆኑ ትልቁን ይምረጡ።';},
 sizeNote:'ይህ አጠቃላይ የአዋቂ መጠን መመሪያ ነው። እርግጠኛ ካልሆኑ መደብሩን ይጠይቁ።',
 thanks:function(){return 'ምንም አይደል! ሌላ ነገር ልርዳዎት?';},
 bye:'ደህና ይሁኑ! ቡድንዎ ያሸንፍ 👋',
 deals:'አሁን ያሉ ምርጥ ቅናሾች፦',
 noDeals:'አሁን ቅናሽ ያላቸው ማልያዎች የሉም። ዋጋቸው ተመጣጣኝ የሆኑ እነሆ፦',
 stock:'የአሁኑን የክምችት ብዛት ማየት አልችልም። ሲያዙ ቡድኑ መኖሩን ያረጋግጣል።',
 fallback:'በትክክል አልገባኝም። ክለብ፣ በጀት ወይም መጠን ይሞክሩ፤ ወይም ከቡድናችን ጋር ላገናኝዎ።',
 askClub:'የትኛውን ክለብ ይደግፋሉ?',
 cmpAsk:'የትኞቹን ሁለት ማልያዎች ላወዳድር? ለምሳሌ "Arsenal home vs Chelsea home"።',
 saved:function(n){return 'ተቀምጧል! ለሚቀጥለው ጊዜ አስታውሳለሁ ✔';},
 refer:'ጓደኛዎን ይጋብዙ — በአንድ ንክኪ ያጋሩ፦',
 ambiguous:'ብዙ ክለቦች ተመሳሰሉ — ማልያዎቹ እነሆ፦',
 emptyAdd:'የትኛውን ማልያ? ለምሳሌ "add Arsenal home in L"',
 offline:'ይቅርታ፣ ብልሁ አንጎል ዕረፍት ላይ ነው — የማውቀውን ልንገርዎ፦'
}};
function T(k){ var d=TXT[S.lang]||TXT.en; var v=(d[k]!=null)?d[k]:TXT.en[k]; if(typeof v==='function'){ return v.apply(null,Array.prototype.slice.call(arguments,1)); } return v; }
function tiles(){
  return S.lang==='am'
  ? [['🔥','አዳዲስ ማልያዎች','new arrivals'],['🎯','በበጀቴ ፈልግ','kits under 2000'],['📏','መጠኔን ፈልግ','find my size'],['⚖️','አወዳድር','compare'],['🚚','ማድረስ','delivery options'],['🙋','ሰው አነጋግር','talk to a human']]
  : [['🔥','New arrivals','new arrivals'],['🎯','Kits by budget','kits under 2000'],['📏','Find my size','find my size'],['⚖️','Compare kits','compare'],['🚚','Delivery & pay','delivery options'],['🙋','Talk to a human','talk to a human']];
}
function defaultChips(){
  return S.lang==='am'
  ? ['🔥 አዳዲስ','📏 መጠኔን ፈልግ','🚚 ማድረስ','💳 እንዴት እከፍላለሁ','🎨 ስም እና ቁጥር']
  : ['🔥 New arrivals','Hot right now','📏 Find my size','🚚 Delivery','💳 How to pay','🎨 Name & number'];
}

/* ================= natural-language understanding ================= */
var ALIAS={'man utd':'manchester united','man united':'manchester united','manu':'manchester united','mufc':'manchester united','red devils':'manchester united','man city':'manchester city','mancity':'manchester city','mcfc':'manchester city','citizens':'manchester city','gunners':'arsenal','reds':'liverpool','lfc':'liverpool','blues':'chelsea','spurs':'tottenham hotspur','tottenham':'tottenham hotspur','magpies':'newcastle united','villa':'aston villa','hammers':'west ham united','west ham':'west ham united','barca':'barcelona','fcb':'barcelona','atletico':'atletico madrid','atleti':'atletico madrid','bayern':'bayern munich','dortmund':'borussia dortmund','bvb':'borussia dortmund','leverkusen':'bayer leverkusen','gladbach':'borussia m gladbach','marseille':'olympique marseille','lyon':'olympique lyon','monaco':'as monaco','lille':'losc lille','juve':'juventus','ac milan':'ac milan','inter':'inter milan','roma':'as roma','lazio':'ss lazio','walia':'ethiopia','walias':'ethiopia','ዋሊያ':'ethiopia','ኢትዮጵያ':'ethiopia','አርሰናል':'arsenal','ቼልሲ':'chelsea','ሊቨርፑል':'liverpool','ማን ዩናይትድ':'manchester united','ማንቸስተር ዩናይትድ':'manchester united','ማን ሲቲ':'manchester city','ማንቸስተር ሲቲ':'manchester city','ባርሴሎና':'barcelona','ሪያል ማድሪድ':'real madrid','ባየርን':'bayern munich','ፒኤስጂ':'psg','ዩቬንቱስ':'juventus','ብራዚል':'brazil','አርጀንቲና':'argentina','ፈረንሳይ':'france','እንግሊዝ':'england','ጀርመን':'germany','ስፔን':'spain','ፖርቱጋል':'portugal'};
var STOP={};'united city kits kit home away third shirt shirts jersey jerseys shorts what with have show that this from size price cheap good best under below your mine need want give some more other another like looking find please thanks hello deal deals offer sale training goalkeeper keeper edition league'.split(' ').forEach(function(w){STOP[w]=1;});
var LEAGUE_PAT=[[/\b(premier league|epl|english premier|english league)\b/,'premier'],[/\b(la ?liga|spanish league)\b/,'laliga'],[/\b(bundesliga|german league)\b/,'bundesliga'],[/\b(ligue ?1|french league)\b/,'ligue1'],[/\bserie ?a\b|\bitalian league\b/,'serie_a'],[/\b(champions league|ucl)\b/,'ucl'],[/\b(national teams?|countries|country kits|world cup)\b/,'national']];
var KIT_PAT=[['home',/\bhome\b/],['away',/\baway\b/],['third',/\b(third|3rd)\b/],['goalkeeper',/\b(goalkeeper|gk|keeper)\b/],['training',/\b(training|warm ?up)\b/],['shorts',/\bshorts?\b/],['ucl',/ucl edition|champions league edition/]];

function teamIndex(){
  var m={}; try{ cfg.leagues.forEach(function(lg){ (lg.teams||[]).forEach(function(t){ var n=norm(t.name); if(!m[n]) m[n]={name:t.name,ids:{}}; m[n].ids[t.id]=1; }); }); }catch(e){}
  return m;
}
function findEntities(q){
  var n=' '+norm(q)+' ', idx=teamIndex(), teams={}, key;
  for(key in ALIAS){ if(n.indexOf(' '+norm(key)+' ')>-1){ var c=norm(ALIAS[key]); if(idx[c]) teams[c]=1; } }
  for(key in idx){ if(n.indexOf(' '+key+' ')>-1) teams[key]=1; }
  if(!Object.keys(teams).length){
    n.trim().split(' ').forEach(function(w){
      if(w.length<4||STOP[w]) return;
      var hit=Object.keys(idx).filter(function(k){ return (' '+k+' ').indexOf(' '+w+' ')>-1; });
      if(hit.length&&hit.length<=2) hit.forEach(function(h){ teams[h]=1; });
    });
  }
  var E={teams:Object.keys(teams),league:null,kit:null,min:null,max:null,badge:null,asc:false,desc:false};
  var hasUclEd=/ucl edition|champions league edition/.test(n);
  if(!hasUclEd) LEAGUE_PAT.some(function(p){ if(p[0].test(n)){ E.league=p[1]; return true; } return false; });
  KIT_PAT.some(function(p){ if(p[1].test(n)){ E.kit=p[0]; return true; } return false; });
  var raw=String(q).toLowerCase().replace(/,/g,'');
  var mm=raw.match(/(?:under|below|less than|max(?:imum)?|up to|within|not more than|<=?)\s*(?:etb|birr)?\s*(\d+(?:\.\d+)?)\s*(k)?/);
  var mb=raw.match(/(\d+(?:\.\d+)?)\s*(k)?\s*(?:birr|etb|ብር)?\s*በታች/);
  var bt=raw.match(/between\s*(\d+(?:\.\d+)?)\s*(k)?\s*(?:and|to|-)\s*(\d+(?:\.\d+)?)\s*(k)?/);
  var num=function(v,k){ v=parseFloat(v); return k?v*1000:v; };
  if(bt){ E.min=num(bt[1],bt[2]); E.max=num(bt[3],bt[4]); }
  else if(mm){ E.max=num(mm[1],mm[2]); }
  else if(mb){ E.max=num(mb[1],mb[2]); }
  else { var mc=raw.match(/(\d{3,6})\s*(?:birr|etb|ብር)/); if(mc) E.max=parseFloat(mc[1]); }
  if(/\b(new|latest|just in|arrivals?)\b|አዲስ/.test(n)) E.badge='new';
  else if(/\b(hot|popular|trending|best ?sellers?)\b/.test(n)) E.badge='hot';
  else if(/\b(sale|discount\w*|offers?|deals?|marked down)\b|ቅናሽ/.test(n)) E.badge='sale';
  if(/\b(cheap\w*|budget|affordable|lowest|low price)\b|ርካሽ/.test(n)) E.asc=true;
  if(/\b(premium|expensive|luxury|highest)\b/.test(n)) E.desc=true;
  E.any=!!(E.teams.length||E.league||E.kit||E.max!=null||E.min!=null||E.badge||E.asc||E.desc);
  return E;
}
function badgeRank(b){ return b==='hot'?0:b==='new'?1:b==='sale'?2:3; }
function search(q,opt){
  opt=opt||{}; var E=opt.E||findEntities(q), list=cat(), idx=teamIndex();
  if(E.teams.length){ var ids={}; E.teams.forEach(function(n){ if(idx[n]) Object.keys(idx[n].ids).forEach(function(i){ ids[i]=1; }); }); list=list.filter(function(p){ return ids[p.teamId]; }); }
  if(E.league) list=list.filter(function(p){ return p.leagueId===E.league; });
  if(E.kit) list=list.filter(function(p){ return norm(p.kitType).indexOf(E.kit)>-1; });
  if(E.max!=null) list=list.filter(function(p){ return p.price<=E.max; });
  if(E.min!=null) list=list.filter(function(p){ return p.price>=E.min; });
  if(E.badge){ var b=list.filter(function(p){ return p.badge===E.badge; }); if(b.length||opt.strictBadge) list=b; }
  var seen={}; list=list.filter(function(p){ var k=p.teamName+'|'+p.kitType; if(seen[k]) return false; seen[k]=1; return true; });
  list.sort(function(a,b){
    if(E.asc) return a.price-b.price; if(E.desc) return b.price-a.price;
    if(E.teams.length) return kitRank(a.kitType)-kitRank(b.kitType)||a.price-b.price;
    return badgeRank(a.badge)-badgeRank(b.badge)||a.price-b.price;
  });
  return {items:list.slice(0,opt.limit||8),total:list.length,E:E};
}
function parseSize(q,bare){
  var s=String(q), m=s.match(/\b(?:size|sz|in)\s*[:\-]?\s*(xxxl|xxl|xl|xs|s|m|l|small|medium|large)\b/i)||s.match(/\b(xxl|xl|xs|s|m|l)\s+size\b/i)||s.match(/ሳይዝ\s*(xxl|xl|xs|s|m|l)\b/i)||s.match(/መጠን\s*(xxl|xl|xs|s|m|l)\b/i);
  if(!m&&bare) m=s.trim().match(/^(xxxl|xxl|xl|xs|s|m|l|small|medium|large)\.?$/i);
  if(!m) return null;
  var v=m[1].toUpperCase(); v=({SMALL:'S',MEDIUM:'M',LARGE:'L'})[v]||v;
  return sizes().indexOf(v)>-1?v:null;
}
var CANON=['XS','S','M','L','XL','XXL'];
function suggestSize(h,w,loose){
  var hi=[160,168,176,184,192].filter(function(x){return h>=x;}).length;
  var wi=[55,65,75,86,98].filter(function(x){return w>=x;}).length;
  var base=Math.round((hi+wi)/2+(Math.abs(hi-wi)>=2?0.5:0)); if(loose) base+=1;
  base=Math.max(0,Math.min(5,base));
  var s=sizes(), name=CANON[base];
  if(s.indexOf(name)>-1) return name;
  return s[Math.min(s.length-1,Math.round(base/5*(s.length-1)))];
}
function parseBody(q){
  var s=String(q).toLowerCase(), h=null, w=null, m;
  if((m=s.match(/(\d{3})\s*cm/))) h=+m[1];
  else if((m=s.match(/\b([12])[.,](\d{2})\s*m\b/))) h=+(m[1]+m[2]);
  else if((m=s.match(/\b(\d)\s*(?:'|ft|foot)\s*(\d{1,2})?/))) h=Math.round((+m[1]*12+(+m[2]||0))*2.54);
  if((m=s.match(/(\d{2,3})\s*kg/))) w=+m[1];
  else if((m=s.match(/(\d{2,3})\s*(?:kilo|kgs)/))) w=+m[1];
  return (h&&w)?{h:h,w:w}:null;
}

/* ================= the local brain ================= */
function cartTotal(){ try{ return cart.reduce(function(a,i){ return a+i.price*i.qty; },0); }catch(e){ return 0; } }
function cartCount(){ try{ return cart.reduce(function(a,i){ return a+i.qty; },0); }catch(e){ return 0; } }
function addToCartLocal(pid,size){
  try{
    var f=findProduct(pid); if(!f) return false;
    var p=f.p, team=f.team, name=team.name+' '+p.kitType;
    var item=Object.assign({},p,{name:name,teamName:team.name,size:size,qty:1});
    var ex=cart.find(function(i){ return i.id===p.id&&i.size===size&&!i.custom&&!i.player; });
    if(ex) ex.qty++; else cart.push(item);
    saveCart(); updateBadge(); refreshCartBar(); toast(name+' added! 🛒');
    return name;
  }catch(e){ return false; }
}
function showProducts(items,intro,note){
  S.ctx.last=items.map(function(p){return p.id;});
  var out=[]; if(intro) out.push({k:'text',t:intro});
  out.push({k:'products',ids:S.ctx.last.slice()});
  if(note) out.push({k:'text',t:note});
  return out;
}
function productChips(E){
  var c=S.lang==='am'?['ሌላ አሳየኝ','ርካሹን','አወዳድር','ቅርጫቴ']:['Show away kits','Cheapest first','⚖️ Compare','🛒 My cart'];
  return c;
}
function resolveRef(q){
  var n=' '+norm(q)+' ', L=S.ctx.last; if(!L.length) return null;
  var i=-1;
  if(/ first | 1st |ፊርስት|የመጀመሪያ/.test(n)) i=0; else if(/ second | 2nd |ሁለተኛ/.test(n)) i=1; else if(/ third | 3rd |ሶስተኛ/.test(n)&&L.length>2) i=2;
  else if(/ last |መጨረሻ/.test(n)) i=L.length-1;
  else if(/ (cheaper|cheapest) /.test(n)){ var arr=L.map(byId).filter(Boolean).sort(function(a,b){return a.price-b.price;}); return arr[0]||null; }
  else if(/ (it|that|this|that one|this one) /.test(n)) i=0;
  return i>-1?byId(L[i]):null;
}
function addFlow(q){
  var verb=/\b(add|buy|get|order|take|put|purchase|i want|i ll take|i will take)\b|ጨምር|እፈልጋለሁ|ግዛ/.test(' '+norm(q)+' ')||hasAny(q,['ጨምር','እገዛለሁ','ልግዛ']);
  if(!verb) return null;
  var size=parseSize(q)||null, prod=resolveRef(q), E=findEntities(q);
  if(!prod){
    if(!E.any) return null;
    var r=search(q,{E:E}); if(!r.items.length) return null;
    var oneTeam=E.teams.length===1;
    if(r.items.length===1) prod=r.items[0];
    else if(oneTeam&&E.kit) prod=r.items[0];
    else return {out:showProducts(r.items,T('found',r.items.length),null),chips:productChips(E),conf:0.9};
  }
  size=size||defaultSize();
  if(!size){ S.ctx.pendingAdd=prod.id; return {out:[{k:'text',t:T('pickSize')},{k:'sizes',id:prod.id}],chips:sizes(),conf:0.95}; }
  var nm=addToCartLocal(prod.id,size); if(!nm) return null;
  S.ctx.pendingAdd=null;
  return {out:[{k:'text',t:T('added',nm,size)},{k:'cart'}],chips:S.lang==='am'?['ወደ ክፍያ','ሌላ ማልያ']:['Checkout','Find another kit'],conf:0.98};
}
function parseCompare(q){
  var s=String(q).replace(/compare|difference between|which is better|ማወዳደር|አወዳድር/ig,' ');
  var parts=s.split(/\bvs\.?\b|\bversus\b|\bor\b|\band\b|\bwith\b|፣|,/i).map(function(x){return x.trim();}).filter(Boolean);
  var ids=[];
  parts.slice(0,2).forEach(function(part){
    var E=findEntities(part); if(!E.any) return;
    if(!E.kit&&E.teams.length) E.kit='home';
    var r=search(part,{E:E,limit:1}); if(r.items[0]) ids.push(r.items[0].id);
  });
  return ids.filter(function(v,i,a){return a.indexOf(v)===i;});
}
function intentOf(raw){
  var n=' '+norm(raw)+' ', words=norm(raw).split(' ').filter(Boolean).length;
  var T_=function(re){ return re.test(n); };
  if(words<=4&&(T_(/ (hi|hello|hey|yo|selam|hola|howdy) /)||hasAny(raw,['ሰላም','ታዲያስ','ሄሎ'])||T_(/ good (morning|afternoon|evening) /))) return 'greet';
  if(T_(/ (thanks|thank you|thx|ty|cheers) /)||hasAny(raw,['አመሰግናለሁ','እናመሰግናለን','አመሰግን'])) return 'thanks';
  if(T_(/ (bye|goodbye|see you|cya) /)||hasAny(raw,['ደህና ሁን','ቻው'])) return 'bye';
  if(faqMatch(n)) return 'faq';
  if(T_(/ (i support|i follow|i love|im a fan of|i am a fan of|my club is|my team is) /)||hasAny(raw,['እደግፋለሁ','ደጋፊ ነኝ'])) return 'support';
  if(T_(/ (human|agent|real person|staff|customer support|support team|representative|talk to|speak to|complain\w*|manager|someone) /)||hasAny(raw,['ሰው አነጋግር','አስተናጋጅ','ሰራተኛ'])) return 'human';
  if(T_(/ (track\w*|order status|status of|where( is|s) my|my orders?|order history|did my order) /)||hasAny(raw,['ትዕዛዜ','ኦርደሬ','ትእዛዜ'])) return 'orders';
  if(T_(/ (my cart|show cart|view cart|open cart|open my cart|go to cart|whats in my cart|what is in my cart|basket) /)||hasAny(raw,['ቅርጫት'])) return 'cart';
  if(T_(/ (check ?out|place my order|place order|pay now|buy now|complete my order|proceed) /)||hasAny(raw,['ልክፈል','ክፈል'])) return 'checkout';
  if(T_(/ (compare|versus|vs|difference between|which is better) /)||hasAny(raw,['አወዳድር','ማወዳደር'])) return 'compare';
  if(T_(/ (invite|refer\w*|share (the )?(app|bot|shop|store)|tell a friend) /)||hasAny(raw,['ጋብዝ','ጓደኛ'])) return 'refer';
  if(T_(/ (my profile|fan profile|fan card|favou?rite (club|team)|birthday|remember me|my details) /)||hasAny(raw,['ተወዳጅ ክለብ','ልደት'])) return 'profile';
  if(T_(/ (i support|i follow|i love|im a fan of|i am a fan of|my club is|my team is) /)||hasAny(raw,['እደግፋለሁ','ደጋፊ ነኝ'])) return 'support';
  if(T_(/ (deal|deals|offers?|discount\w*|sale|promo\w*|coupon|bargain|marked down) /)||hasAny(raw,['ቅናሽ','ሽያጭ'])) return 'deals';
  if(T_(/ (in stock|available|availability|stock|do you have) /)&&!findEntities(raw).any||hasAny(raw,['ይገኛል'])) return 'stock';
  if(T_(/ (help|what can you do|menu|options|how does this work) /)||hasAny(raw,['እርዳታ','ምን ማድረግ'])) return 'help';
  if(T_(/ (size|sizing|fit|fits|measure|measurements|height|weight|tall|kg|cm) /)||hasAny(raw,['መጠን','ሳይዝ','ቁመት','ክብደት'])) return 'size';
  if(T_(/ (deliver\w*|shipping|ship|pick ?up|collect|how long|arrive|courier|send) /)||hasAny(raw,['ማድረስ','ዴሊቨሪ','ማስረከብ'])) return 'ship';
  if(T_(/ (pay|payment|paying|cbe|telebirr|tele birr|bank|transfer|cash|card) /)||hasAny(raw,['ክፍያ','ቴሌብር','ባንክ','መክፈል'])) return 'pay';
  if(T_(/ (custom\w*|personali[sz]\w*|name and number|name number|print\w*|flock\w*|my name) /)||hasAny(raw,['ስም እና ቁጥር','ስም','ቁጥር','ማተም'])) return 'custom';
  if(T_(/ (where|address|location|hours|opening|closing|contact|phone|call|map|directions|open) /)||hasAny(raw,['አድራሻ','የት ነው','ሰዓት','ስልክ','ቦታ'])) return 'where';
  return 'search';
}
function faqMatch(n){
  var f=acfg().faqs; if(!f||!f.length) return null;
  for(var i=0;i<f.length;i++){ var ks=f[i].k||[]; for(var j=0;j<ks.length;j++){ if(n.indexOf(' '+norm(ks[j])+' ')>-1||n.indexOf(norm(ks[j]))>-1) return f[i]; } }
  return null;
}
function contactMsgs(lead){
  var out=[]; if(lead) out.push({k:'text',t:lead});
  try{ out.push({k:'text',t:T('where',cfg.address||'—',cfg.hours||'—',cfg.phone||'—')}); }catch(e){}
  out.push({k:'buttons',b:[{l:'📞 Call',a:'call'},{l:'🏪 Store info',a:'info'}]});
  return out;
}
function localBrain(raw){
  var text=String(raw).trim(); var P=getProfile();
  if(isAm(text)&&S.lang!=='am'){ S.lang='am'; refreshLangBtn(); }
  else if(!isAm(text)&&S.lang==='am'&&/[a-z]{3,}/i.test(text)&&!/^[a-z0-9\s]{1,3}$/i.test(text)){ /* stay in current language for templates */ }
  // pending size answer
  if(S.ctx.pendingAdd){
    var ps=parseSize(text,true);
    if(ps){ var id=S.ctx.pendingAdd; S.ctx.pendingAdd=null; var nm=addToCartLocal(id,ps); if(nm) return {out:[{k:'text',t:T('added',nm,ps)},{k:'cart'}],chips:S.lang==='am'?['ወደ ክፍያ','ሌላ ማልያ']:['Checkout','Find another kit'],conf:1}; }
    else S.ctx.pendingAdd=null;
  }
  var af=addFlow(text); if(af) return af;
  var it=intentOf(text), n=' '+norm(text)+' ', E, r;
  switch(it){
    case 'greet': return {out:[{k:'text',t:T('hello',P.name)}],chips:defaultChips(),conf:1,welcome:true};
    case 'thanks': return {out:[{k:'text',t:T('thanks')}],chips:defaultChips(),conf:1};
    case 'bye': return {out:[{k:'text',t:T('bye')}],conf:1};
    case 'help': return {out:[{k:'text',t:T('hello',P.name)},{k:'tiles'}],chips:defaultChips(),conf:1};
    case 'faq': { var f=faqMatch(n); return {out:[{k:'text',t:f.a}],chips:defaultChips(),conf:1}; }
    case 'human': return {out:contactMsgs(T('human')),conf:1};
    case 'where': return {out:contactMsgs(null),conf:1};
    case 'orders': return {out:[{k:'orders'}],conf:1};
    case 'cart': return {out:cartCount()?[{k:'cart'}]:[{k:'text',t:T('cartEmpty')}],chips:defaultChips(),conf:1};
    case 'checkout': if(!cartCount()) return {out:[{k:'text',t:T('cartEmpty')}],conf:1}; return {out:[{k:'cart'},{k:'buttons',b:[{l:S.lang==='am'?'ወደ ክፍያ ሂድ':'Go to checkout',a:'checkout'}]}],conf:1};
    case 'ship': {
      var ship=''; try{ ship=(cfg.shipping||[]).map(function(s){ return (s.icon||'•')+' **'+s.name+'** — '+(s.desc||'')+' · '+(s.price?money(s.price):(S.lang==='am'?'ነፃ':'Free')); }).join('\n'); }catch(e){}
      return {out:[{k:'text',t:T('shipTitle')+'\n'+ship}],chips:defaultChips(),conf:1};
    }
    case 'pay': {
      var acc=''; try{ var pm=cfg.payment||{}; acc='🏦 CBE: **'+(pm.cbeNum||'—')+'** ('+(pm.cbeName||'')+')\n📱 Telebirr: **'+(pm.telebirrNum||'—')+'** ('+(pm.telebirrName||'')+')'; }catch(e){}
      return {out:[{k:'text',t:T('pay',acc)}],chips:defaultChips(),conf:1};
    }
    case 'custom': {
      var fee=0; try{ fee=cfg.customFee||0; }catch(e){}
      return {out:[{k:'text',t:T('custom',money(fee))},{k:'buttons',b:[{l:'🎨 '+(S.lang==='am'?'ማልያ አብጅ':'Open customizer'),a:'custom'}]}],chips:defaultChips(),conf:1};
    }
    case 'size': {
      var body=parseBody(text);
      if(body){ var sz=suggestSize(body.h,body.w,/loose|relaxed|baggy|ሰፋ/.test(n)); setProfile({size:sz,h:body.h,w:body.w}); return {out:[{k:'text',t:T('sizeRes',sz)+'\n'+T('sizeNote')},{k:'buttons',b:[{l:(S.lang==='am'?'በመጠን '+sz+' አሳየኝ':'Show kits in '+sz),a:'kits'}]}],chips:defaultChips(),conf:1}; }
      return {out:[{k:'text',t:T('sizeIntro')},{k:'sizefinder'}],conf:1};
    }
    case 'compare': {
      var ids=parseCompare(text);
      if(ids.length<2&&S.compare.length===2) ids=S.compare.slice();
      var bare=/^ ?(compare|compare them|compare these|compare both|compare kits|አወዳድር|ማወዳደር) ?$/.test(n);
      if(ids.length<2&&bare&&S.ctx.last.length>=2) ids=S.ctx.last.slice(0,2);
      if(ids.length>=2) return {out:[{k:'compare',ids:ids}],chips:defaultChips(),conf:1};
      if(bare||findEntities(text).any) return {out:[{k:'text',t:T('cmpAsk')}],chips:['Arsenal home vs Chelsea home','Real Madrid vs Barcelona'],conf:1};
      break; // an open question like "difference between player and fan version" -> let the AI answer
    }
    case 'refer': return {out:[{k:'text',t:T('refer')},{k:'refer'}],conf:1};
    case 'profile': return {out:[{k:'profile'}],conf:1};
    case 'stock': return {out:[{k:'text',t:T('stock')}],chips:defaultChips(),conf:1};
    case 'support': {
      E=findEntities(text);
      if(E.teams.length){ var nm2=teamIndex()[E.teams[0]].name; setProfile({club:nm2}); r=search(text,{E:E});
        return {out:[{k:'text',t:(S.lang==='am'?'ጥሩ ምርጫ! '+nm2+' ተቀምጧል ✔ — ማልያዎቹ፦':'Great choice — **'+nm2+'** saved ✔ Here are the kits:')}].concat(showProducts(r.items,null,null)),chips:productChips(E),conf:1}; }
      return {out:[{k:'text',t:T('askClub')},{k:'profile'}],conf:0.6};
    }
    case 'deals': {
      E=findEntities(text); E.badge='sale'; r=search(text,{E:E,strictBadge:true});
      if(r.items.length) return {out:showProducts(r.items,T('deals'),null),chips:productChips(E),conf:1};
      var E2={teams:[],league:null,kit:null,min:null,max:null,badge:null,asc:true,desc:false,any:true};
      r=search(text,{E:E2,limit:6}); return {out:showProducts(r.items,T('noDeals'),null),chips:productChips(E),conf:1};
    }
  }
  // default: product search
  E=findEntities(text);
  if(E.any){
    r=search(text,{E:E});
    if(!r.items.length) return {out:[{k:'text',t:T('none')}],chips:defaultChips(),conf:0.8};
    var intro=r.items.length===1?T('foundOne'):(E.teams.length>1?T('ambiguous'):T('found',r.total>r.items.length?r.items.length+'+':r.items.length));
    return {out:showProducts(r.items,intro,null),chips:productChips(E),conf:E.teams.length||E.kit||E.league?0.92:0.8};
  }
  return {out:[{k:'text',t:T('fallback')},{k:'buttons',b:[{l:'🙋 '+(S.lang==='am'?'ሰው አነጋግር':'Talk to the team'),a:'human'}]}],chips:defaultChips(),conf:0.1};
}

/* ================= optional LLM (via your Worker) ================= */
function aiEndpoint(){
  var a=acfg(); if(a.useAI===false) return '';
  if(a.endpoint) return a.endpoint;
  try{ if(typeof BOT_WORKER_URL==='string'&&BOT_WORKER_URL) return BOT_WORKER_URL.replace(/\/+$/,'')+'/ai/chat'; }catch(e){}
  return '';
}
function compact(p){ return {id:p.id,team:p.teamName,league:p.leagueLabel,kit:p.kitType,price:p.price,badge:p.badge||'',desc:(p.desc||'').slice(0,90)}; }
function historyForAI(){
  var out=[]; S.msgs.forEach(function(m){ if(m.d&&m.d.k==='text'&&m.d.t) out.push({role:m.r==='u'?'user':'assistant',content:String(m.d.t).slice(0,600)}); });
  return out.slice(-10);
}
async function askAI(text){
  var url=aiEndpoint(); if(!url||Date.now()<S.aiFailUntil) return null;
  var ctrl=new AbortController(), to=setTimeout(function(){ctrl.abort();},14000);
  try{
    var r=search(text,{limit:24}), cands=r.items;
    if(cands.length<8){ var more=search('new hot',{limit:12}).items; more.forEach(function(p){ if(cands.length<16&&!cands.some(function(c){return c.id===p.id;})) cands.push(p); }); }
    var P=getProfile();
    var body={v:1,lang:S.lang,brand:BRAND(),assistant:NAME(),
      initData:(function(){ try{ return tgInitData||''; }catch(e){ return ''; } })(),
      messages:historyForAI(),
      context:{
        store:{address:cfg.address,hours:cfg.hours,phone:cfg.phone,currency:cfg.currency,customFee:cfg.customFee,sizes:sizes(),
               shipping:(cfg.shipping||[]).map(function(s){return {name:s.name,desc:s.desc,price:s.price};}),
               payment:['CBE transfer','Telebirr']},
        candidates:cands.map(compact),
        teams:Object.keys(teamIndex()).map(function(k){return teamIndex()[k].name;}),
        cart:cart.map(function(i){return {name:i.name,size:i.size,qty:i.qty,price:i.price};}),
        profile:{name:P.name||'',club:P.club||'',size:P.size||''}
      }};
    var res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:ctrl.signal});
    if(!res.ok) throw new Error('HTTP '+res.status);
    var j=await res.json(); return fromAI(j);
  }catch(e){ S.aiFailUntil=Date.now()+5*60*1000; return null; }
  finally{ clearTimeout(to); }
}
function fromAI(j){
  if(!j||(!j.reply&&!(j.actions&&j.actions.length))) return null;
  var out=[], chips=null;
  if(j.reply) out.push({k:'text',t:String(j.reply).slice(0,1200)});
  (j.actions||[]).forEach(function(a){
    if(!a) return;
    if(a.type==='show_products'&&a.ids){ var ids=a.ids.map(Number).filter(function(id){return byId(id);}).slice(0,8); if(ids.length){ S.ctx.last=ids; out.push({k:'products',ids:ids,pre:a.size||null}); } }
    else if(a.type==='compare'&&a.ids&&a.ids.length>=2){ var c=a.ids.map(Number).filter(function(id){return byId(id);}).slice(0,2); if(c.length===2) out.push({k:'compare',ids:c}); }
    else if(a.type==='open'){
      var map={cart:{l:'🛒 '+(S.lang==='am'?'ቅርጫት':'Open cart'),a:'cart'},checkout:{l:S.lang==='am'?'ወደ ክፍያ':'Go to checkout',a:'checkout'},custom:{l:'🎨 '+(S.lang==='am'?'አብጅ':'Customizer'),a:'custom'},human:{l:'🙋 '+(S.lang==='am'?'ሰው አነጋግር':'Talk to the team'),a:'human'},info:{l:'🏪 Store info',a:'info'}};
      if(a.target==='size_finder') out.push({k:'sizefinder'}); else if(a.target==='orders') out.push({k:'orders'}); else if(map[a.target]) out.push({k:'buttons',b:[map[a.target]]});
    }
  });
  if(j.suggestions&&j.suggestions.length) chips=j.suggestions.slice(0,5).map(String);
  return out.length?{out:out,chips:chips,conf:1}:null;
}

/* ================= UI ================= */
var UI={};
function luminance(hex){ var m=String(hex).trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i); if(!m) return 0; var h=m[1]; if(h.length===3) h=h.split('').map(function(c){return c+c;}).join(''); var v=[0,2,4].map(function(i){ var c=parseInt(h.substr(i,2),16)/255; return c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4); }); return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2]; }
function applyOnColor(){
  try{ var a=getComputedStyle(document.documentElement).getPropertyValue('--accent'); UI.root.style.setProperty('--va-on',luminance(a)>0.4?'#111':'#fff'); }catch(e){}
}
function injectCSS(){
  var css='\
#va-fab{position:fixed;right:14px;bottom:calc(78px + env(safe-area-inset-bottom,0px));z-index:300;width:56px;height:56px;border-radius:50%;border:none;cursor:pointer;background:var(--accent,#EAB010);color:var(--va-on,#111);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(0,0,0,.45);transition:transform .2s,opacity .2s}\
#va-fab:active{transform:scale(.92)}#va-fab.hide{opacity:0;pointer-events:none;transform:scale(.6)}\
#va-fab::before{content:"";position:absolute;inset:-5px;border-radius:50%;border:2px solid var(--accent,#EAB010);opacity:.55;animation:vaPulse 2.4s infinite}\
@keyframes vaPulse{0%{transform:scale(.9);opacity:.6}100%{transform:scale(1.35);opacity:0}}\
#va-fab svg{width:26px;height:26px}\
#va-tip{position:fixed;right:78px;bottom:calc(90px + env(safe-area-inset-bottom,0px));z-index:300;background:var(--card,#232323);color:var(--white,#fff);border:1px solid var(--accent,#EAB010);padding:8px 12px;border-radius:14px 14px 4px 14px;font-size:12px;font-weight:600;max-width:190px;box-shadow:0 6px 18px rgba(0,0,0,.4);opacity:0;transform:translateY(6px);transition:all .3s;pointer-events:none}\
#va-tip.on{opacity:1;transform:none}\
#va-sheet{position:fixed;left:0;right:0;top:0;height:100%;z-index:900;display:flex;flex-direction:column;background:var(--bg,#191919);color:var(--white,#fff);font-family:var(--font,system-ui);transform:translateY(100%);transition:transform .32s cubic-bezier(.2,.8,.2,1);visibility:hidden}\
#va-sheet.on{transform:none;visibility:visible}\
.va-top{display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:linear-gradient(180deg,var(--dark,#0e0e0e),var(--bg,#191919));border-bottom:1px solid var(--border,#383838)}\
.va-ib{width:34px;height:34px;border-radius:10px;border:1px solid var(--border,#383838);background:var(--card,#232323);color:var(--white,#fff);font-size:15px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0}\
.va-orb{width:38px;height:38px;border-radius:50%;flex-shrink:0;background:conic-gradient(from 0deg,var(--accent,#EAB010),#fff,var(--accent,#EAB010));animation:vaSpin 6s linear infinite;position:relative}\
.va-orb::after{content:"";position:absolute;inset:3px;border-radius:50%;background:var(--dark,#0e0e0e)}\
.va-orb i{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:16px;animation:vaSpin 6s linear infinite reverse}\
.va-orb.think{animation-duration:1.1s}.va-orb.think i{animation-duration:1.1s}\
@keyframes vaSpin{to{transform:rotate(360deg)}}\
.va-ttl{flex:1;min-width:0}.va-ttl b{display:block;font-size:15px}.va-ttl span{font-size:11px;color:var(--gray,#a3a3a3)}.va-ttl span::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--success,#4cd980);margin-right:5px}\
.va-lang{font-size:11px;font-weight:700;width:auto;padding:0 10px}\
.va-menu{position:absolute;right:12px;top:calc(56px + env(safe-area-inset-top,0px));background:var(--card2,#2c2c2c);border:1px solid var(--border,#383838);border-radius:12px;padding:6px;display:none;z-index:5;min-width:170px;box-shadow:0 10px 28px rgba(0,0,0,.5)}\
.va-menu.on{display:block}.va-menu button{display:block;width:100%;text-align:left;background:none;border:none;color:var(--white,#fff);padding:10px 12px;font-size:13px;border-radius:8px;cursor:pointer}.va-menu button:active{background:var(--card,#232323)}\
.va-msgs{flex:1;overflow-y:auto;padding:14px 12px 8px;display:flex;flex-direction:column;gap:10px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}\
.va-msgs>*{flex-shrink:0}\
.va-m{max-width:86%;padding:10px 13px;border-radius:16px;font-size:14px;line-height:1.5;animation:vaIn .25s ease;word-wrap:break-word}\
.va-m.b{align-self:flex-start;background:var(--card,#232323);border:1px solid var(--border,#383838);border-bottom-left-radius:5px}\
.va-m.u{align-self:flex-end;background:var(--accent,#EAB010);color:var(--va-on,#111);border-bottom-right-radius:5px;font-weight:600}\
.va-m b{font-weight:800}\
@keyframes vaIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}\
.va-typing{align-self:flex-start;display:flex;gap:4px;padding:12px 14px;background:var(--card,#232323);border:1px solid var(--border,#383838);border-radius:16px;border-bottom-left-radius:5px}\
.va-typing i{width:7px;height:7px;border-radius:50%;background:var(--accent,#EAB010);animation:vaDot 1.1s infinite}.va-typing i:nth-child(2){animation-delay:.18s}.va-typing i:nth-child(3){animation-delay:.36s}\
@keyframes vaDot{0%,60%,100%{transform:translateY(0);opacity:.35}30%{transform:translateY(-5px);opacity:1}}\
.va-tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;animation:vaIn .3s ease}\
.va-tile{background:var(--card,#232323);border:1px solid var(--border,#383838);border-radius:14px;padding:12px;text-align:left;color:var(--white,#fff);cursor:pointer;font-size:13px;font-weight:700;display:flex;flex-direction:column;gap:6px}\
.va-tile span{font-size:20px}.va-tile:active{border-color:var(--accent,#EAB010)}\
.va-pcs{display:flex;gap:10px;overflow-x:auto;padding:2px 2px 8px;margin:0 -12px;padding-left:12px;padding-right:12px;scroll-snap-type:x mandatory;scroll-padding-left:12px;-webkit-overflow-scrolling:touch}\
.va-pc{flex:0 0 172px;scroll-snap-align:start;background:var(--card,#232323);border:1px solid var(--border,#383838);border-radius:16px;overflow:hidden;display:flex;flex-direction:column}\
.va-pm{height:104px;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,var(--card2,#2c2c2c),var(--dark,#0e0e0e));position:relative}\
.va-pm img{width:100%;height:100%;object-fit:cover}.va-pe{font-size:52px}\
.va-pb{position:absolute;top:8px;left:8px;font-size:9px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;padding:3px 7px;border-radius:7px;background:var(--accent,#EAB010);color:var(--va-on,#111)}\
.va-pcr{position:absolute;bottom:6px;right:6px;width:26px;height:26px;border-radius:50%;background:#fff;padding:2px;object-fit:contain}\
.va-pi{padding:10px;display:flex;flex-direction:column;gap:7px;flex:1}\
.va-pn{font-size:13px;font-weight:700;line-height:1.25}.va-pp{font-size:14px;font-weight:800;color:var(--accent,#EAB010)}\
.va-sz{display:flex;flex-wrap:wrap;gap:4px}.va-sz button{min-width:28px;height:26px;padding:0 6px;border-radius:7px;border:1px solid var(--border,#383838);background:transparent;color:var(--white,#fff);font-size:11px;font-weight:700;cursor:pointer}\
.va-sz button.on{background:var(--accent,#EAB010);color:var(--va-on,#111);border-color:var(--accent,#EAB010)}\
.va-pa{display:flex;gap:5px;margin-top:auto}.va-pa button{height:32px;border-radius:9px;border:1px solid var(--border,#383838);background:var(--card2,#2c2c2c);color:var(--white,#fff);font-size:13px;cursor:pointer;padding:0 9px}\
.va-pa .add{flex:1;white-space:nowrap;background:var(--accent,#EAB010);color:var(--va-on,#111);border-color:var(--accent,#EAB010);font-weight:800;font-size:12px}.va-pa .add.ok{background:var(--success,#4cd980);border-color:var(--success,#4cd980);color:#111}.va-pa button.cmp.on{border-color:var(--accent,#EAB010);color:var(--accent,#EAB010)}\
.va-card{width:100%;background:var(--card,#232323);border:1px solid var(--border,#383838);border-radius:16px;padding:12px;animation:vaIn .25s ease}\
.va-card h4{font-size:13px;margin-bottom:8px;color:var(--accent,#EAB010);letter-spacing:.3px}\
.va-row{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:5px 0;border-bottom:1px dashed var(--border,#383838)}.va-row:last-child{border:none}.va-row span:last-child{font-weight:700;text-align:right}\
.va-btn{height:36px;border-radius:10px;border:1px solid var(--accent,#EAB010);background:var(--accent,#EAB010);color:var(--va-on,#111);font-weight:800;font-size:13px;padding:0 14px;cursor:pointer}\
.va-btn.ghost{background:transparent;color:var(--accent,#EAB010)}\
.va-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}\
.va-sl{margin:10px 0}.va-sl label{display:flex;justify-content:space-between;font-size:12px;color:var(--gray,#a3a3a3);margin-bottom:4px}.va-sl label b{color:var(--white,#fff)}.va-sl input[type=range]{width:100%;accent-color:var(--accent,#EAB010)}\
.va-fit{display:flex;gap:6px;margin:6px 0}.va-fit button{flex:1;height:32px;border-radius:9px;border:1px solid var(--border,#383838);background:transparent;color:var(--white,#fff);font-size:12px;font-weight:700;cursor:pointer}.va-fit button.on{border-color:var(--accent,#EAB010);color:var(--accent,#EAB010)}\
.va-in{width:100%;height:38px;border-radius:10px;border:1px solid var(--border,#383838);background:var(--bg,#191919);color:var(--white,#fff);padding:0 11px;font-size:13px;margin-bottom:8px;outline:none}.va-in:focus{border-color:var(--accent,#EAB010)}\
.va-cmp{width:100%;border-collapse:collapse;font-size:12px}.va-cmp td{padding:7px 5px;border-bottom:1px solid var(--border,#383838);vertical-align:top}.va-cmp td:first-child{color:var(--gray,#a3a3a3);width:26%}.va-cmp tr:last-child td{border:none}\
.va-verdict{margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--card2,#2c2c2c);font-size:12px;line-height:1.45}\
.va-cartbar{display:none;margin:0 12px 6px;padding:9px 12px;border-radius:12px;background:var(--card2,#2c2c2c);border:1px solid var(--accent,#EAB010);font-size:12px;align-items:center;justify-content:space-between;gap:8px}.va-cartbar.on{display:flex}.va-cartbar b{color:var(--accent,#EAB010)}\
.va-chips{display:flex;gap:7px;overflow-x:auto;padding:4px 12px 8px;scrollbar-width:none}.va-chips::-webkit-scrollbar{display:none}\
.va-chip{flex-shrink:0;padding:8px 13px;border-radius:18px;border:1px solid var(--border,#383838);background:var(--card,#232323);color:var(--white,#fff);font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}.va-chip:active{border-color:var(--accent,#EAB010)}\
.va-comp{display:flex;align-items:center;gap:8px;padding:8px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--border,#383838);background:var(--dark,#0e0e0e)}\
.va-comp input{flex:1;height:42px;border-radius:21px;border:1px solid var(--border,#383838);background:var(--card,#232323);color:var(--white,#fff);padding:0 16px;font-size:14px;outline:none}.va-comp input:focus{border-color:var(--accent,#EAB010)}\
.va-send,.va-mic{width:42px;height:42px;border-radius:50%;border:none;cursor:pointer;flex-shrink:0;font-size:17px;display:flex;align-items:center;justify-content:center}\
.va-send{background:var(--accent,#EAB010);color:var(--va-on,#111)}.va-mic{background:var(--card,#232323);color:var(--white,#fff);border:1px solid var(--border,#383838)}.va-mic.rec{background:var(--danger,#ff6b5e);border-color:var(--danger,#ff6b5e);animation:vaPulse 1s infinite}\
.va-toast{position:absolute;left:50%;bottom:130px;transform:translateX(-50%);background:var(--accent,#EAB010);color:var(--va-on,#111);font-size:12px;font-weight:800;padding:8px 14px;border-radius:18px;opacity:0;pointer-events:none;transition:opacity .25s;z-index:6}.va-toast.on{opacity:1}\
';
  var s=document.createElement('style'); s.id='va-css'; s.textContent=css; document.head.appendChild(s);
}
function build(){
  injectCSS();
  var root=el('div'); root.id='va-root'; UI.root=root;
  var fab=el('button'); fab.id='va-fab'; fab.setAttribute('aria-label','AI assistant');
  fab.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9l-5.6 1.9L12 16.5l-1.9-5.6L4.5 9l5.6-1.4L12 2zm7 11l.9 2.6L22.5 16l-2.6.9L19 19.5l-.9-2.6L15.5 16l2.6-.4L19 13zM6 14l.8 2.2L9 17l-2.2.8L6 20l-.8-2.2L3 17l2.2-.8L6 14z"/></svg>';
  fab.onclick=function(){ openSheet(); };
  var tip=el('div'); tip.id='va-tip';
  var sheet=el('div'); sheet.id='va-sheet';
  sheet.innerHTML='\
<div class="va-top"><button class="va-ib va-x" aria-label="Close">‹</button><div class="va-orb" id="va-orb"><i>✦</i></div><div class="va-ttl"><b id="va-name"></b><span id="va-sub"></span></div><button class="va-ib va-lang" id="va-lang">EN</button><button class="va-ib va-dots" aria-label="Menu">⋯</button></div>\
<div class="va-menu" id="va-menu"><button data-m="profile"></button><button data-m="clear"></button></div>\
<div class="va-msgs" id="va-msgs"></div>\
<div class="va-cartbar" id="va-cartbar"></div>\
<div class="va-chips" id="va-chips"></div>\
<div class="va-comp"><button class="va-mic" id="va-mic" aria-label="Voice">🎙</button><input id="va-input" type="text" autocomplete="off" enterkeyhint="send"><button class="va-send" id="va-send" aria-label="Send">➤</button></div>\
<div class="va-toast" id="va-toast"></div>';
  root.appendChild(fab); root.appendChild(tip); root.appendChild(sheet); document.body.appendChild(root);
  UI.fab=fab; UI.tip=tip; UI.sheet=sheet; UI.msgs=sheet.querySelector('#va-msgs'); UI.chips=sheet.querySelector('#va-chips'); UI.input=sheet.querySelector('#va-input'); UI.cartbar=sheet.querySelector('#va-cartbar'); UI.orb=sheet.querySelector('#va-orb'); UI.menu=sheet.querySelector('#va-menu'); UI.toast=sheet.querySelector('#va-toast');
  sheet.querySelector('.va-x').onclick=closeSheet;
  sheet.querySelector('.va-dots').onclick=function(e){ e.stopPropagation(); UI.menu.classList.toggle('on'); };
  sheet.addEventListener('click',function(){ UI.menu.classList.remove('on'); });
  sheet.querySelector('#va-lang').onclick=function(){ S.lang=S.lang==='am'?'en':'am'; saveState(); refreshLangBtn(); renderChips(defaultChips()); toastIn(S.lang==='am'?'አማርኛ':'English'); };
  UI.menu.querySelector('[data-m=profile]').onclick=function(){ UI.menu.classList.remove('on'); emit([{k:'profile'}]); };
  UI.menu.querySelector('[data-m=clear]').onclick=function(){ UI.menu.classList.remove('on'); S.msgs=[]; S.ctx={last:[],pendingAdd:null}; S.compare=[]; saveState(); UI.msgs.innerHTML=''; welcome(); };
  sheet.querySelector('#va-send').onclick=submit;
  UI.input.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); submit(); } });
  setupVoice();
  refreshLangBtn();
  if(window.visualViewport){ var fit=function(){ if(!S.open) return; var v=window.visualViewport; sheet.style.height=v.height+'px'; sheet.style.top=v.offsetTop+'px'; scrollEnd(); }; window.visualViewport.addEventListener('resize',fit); window.visualViewport.addEventListener('scroll',fit); }
}
function refreshLangBtn(){
  if(!UI.sheet) return;
  UI.sheet.querySelector('#va-lang').textContent=S.lang==='am'?'አማ':'EN';
  UI.sheet.querySelector('#va-name').textContent=NAME();
  UI.sheet.querySelector('#va-sub').textContent=T('online')+' · '+BRAND();
  UI.input.placeholder=T('ph');
  UI.menu.querySelector('[data-m=profile]').textContent=S.lang==='am'?'👤 የደጋፊ መገለጫ':'👤 Fan profile';
  UI.menu.querySelector('[data-m=clear]').textContent=S.lang==='am'?'🗑 ውይይት አጽዳ':'🗑 Clear chat';
}
function toastIn(m){ UI.toast.textContent=m; UI.toast.classList.add('on'); clearTimeout(UI.toast._t); UI.toast._t=setTimeout(function(){ UI.toast.classList.remove('on'); },1600); }
function scrollEnd(){ setTimeout(function(){ UI.msgs.scrollTo({top:UI.msgs.scrollHeight,behavior:'smooth'}); },30); setTimeout(function(){ UI.msgs.scrollTop=UI.msgs.scrollHeight; },380); }
function renderChips(list){
  S.chips=list; UI.chips.innerHTML='';
  (list||[]).forEach(function(c){ var b=el('button','va-chip',esc(c)); b.onclick=function(){ UI.input.value=''; ask(c.replace(/^[^A-Za-z\u1200-\u137f0-9]+\s*/,'')||c); }; UI.chips.appendChild(b); });
}
function refreshCartBar(){
  if(!UI.cartbar) return; var n=cartCount();
  if(!n){ UI.cartbar.classList.remove('on'); return; }
  UI.cartbar.innerHTML='<span>🛒 <b>'+n+'</b> '+(S.lang==='am'?'እቃ':'item'+(n>1?'s':''))+' · <b>'+esc(money(cartTotal()))+'</b></span>';
  var b=el('button','va-btn',S.lang==='am'?'ቅርጫት':'View cart'); b.style.height='30px'; b.onclick=function(){ goTo('cart'); };
  UI.cartbar.appendChild(b); UI.cartbar.classList.add('on');
}
function goTo(where,arg){
  closeSheet();
  setTimeout(function(){
    try{
      if(where==='cart'||where==='checkout') showCart();
      else if(where==='info') showInfo();
      else if(where==='custom') goCustom(arg);
      else if(where==='detail') openDetail(arg);
      else if(where==='shop') goShop();
    }catch(e){}
  },200);
}
function openSheet(){
  if(!S.booted){ S.booted=true; if(!S.msgs.length) welcome(); else{ S.msgs.forEach(function(m){ renderMsg(m,true); }); renderChips(defaultChips()); } }
  applyOnColor(); refreshLangBtn(); refreshCartBar();
  UI.sheet.classList.add('on'); S.open=true; UI.fab.classList.add('hide'); UI.tip.classList.remove('on');
  document.body.style.overflow='hidden';
  if(window.visualViewport){ UI.sheet.style.height=window.visualViewport.height+'px'; UI.sheet.style.top=window.visualViewport.offsetTop+'px'; }
  scrollEnd();
}
function closeSheet(){
  if(!S.open) return; UI.sheet.classList.remove('on'); S.open=false; document.body.style.overflow=''; UI.fab.classList.remove('hide'); UI.menu.classList.remove('on');
  try{ if(window.speechSynthesis) window.speechSynthesis.cancel(); }catch(e){}
}

/* ---------- rendering of messages & cards ---------- */
function mdLite(s){ return esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>'); }
function push(role,d,silent){ var m={r:role,d:d}; S.msgs.push(m); saveState(); return renderMsg(m,silent); }
function renderMsg(m,silent){
  var d=m.d, node=null;
  if(m.r==='u'){ node=el('div','va-m u',esc(d.t)); }
  else if(d.k==='text'){ node=el('div','va-m b',mdLite(d.t)); }
  else if(d.k==='tiles'){ node=el('div','va-tiles'); tiles().forEach(function(t){ var b=el('button','va-tile','<span>'+t[0]+'</span>'+esc(t[1])); b.onclick=function(){ ask(t[2]); }; node.appendChild(b); }); }
  else if(d.k==='products'){ node=cardProducts(d); }
  else if(d.k==='sizes'){ node=cardSizes(d); }
  else if(d.k==='cart'){ node=cardCart(); }
  else if(d.k==='orders'){ node=cardOrders(); }
  else if(d.k==='sizefinder'){ node=cardSizeFinder(); }
  else if(d.k==='compare'){ node=cardCompare(d); }
  else if(d.k==='profile'){ node=cardProfile(); }
  else if(d.k==='refer'){ node=cardRefer(); }
  else if(d.k==='buttons'){ node=cardButtons(d); }
  if(!node) return null;
  UI.msgs.appendChild(node); scrollEnd(); return node;
}
function cardButtons(d){
  var w=el('div','va-btns');
  d.b.forEach(function(x){ var b=el('button','va-btn ghost',esc(x.l)); b.onclick=function(){ doAction(x.a); }; w.appendChild(b); });
  return w;
}
function doAction(a){
  if(a==='call'){ try{ var tel=String(cfg.phone||'').replace(/[^\d+]/g,''); if(tel) window.location.href='tel:'+tel; }catch(e){} }
  else if(a==='info') goTo('info');
  else if(a==='checkout'||a==='cart') goTo('cart');
  else if(a==='custom') goTo('custom');
  else if(a==='human') ask(S.lang==='am'?'ሰው አነጋግር':'talk to a human');
  else if(a==='kits'){ var p=getProfile(); ask('new arrivals size '+(p.size||'')); }
}
function cardProducts(d){
  var wrap=el('div','va-pcs'), s=sizes();
  (d.ids||[]).forEach(function(id){
    var p=byId(id); if(!p) return;
    var sel=d.pre&&s.indexOf(d.pre)>-1?d.pre:(defaultSize()||s[Math.min(2,s.length-1)]);
    var c=el('div','va-pc');
    var media=p.imgUrl?'<img loading="lazy" src="'+esc(p.imgUrl)+'" alt="" onerror="this.outerHTML=\'<div class=va-pe>'+esc(p.emoji||'👕')+'</div>\'">':'<div class="va-pe">'+esc(p.emoji||'👕')+'</div>';
    c.innerHTML='<div class="va-pm">'+media+(p.badge?'<span class="va-pb">'+esc(p.badge)+'</span>':'')+(p.teamCrest?'<img class="va-pcr" src="'+esc(p.teamCrest)+'" alt="" onerror="this.remove()">':'')+'</div><div class="va-pi"><div class="va-pn">'+esc(p.name)+'</div><div class="va-pp">'+esc(money(p.price))+'</div><div class="va-sz"></div><div class="va-pa"></div></div>';
    var szw=c.querySelector('.va-sz');
    s.forEach(function(x){ var b=el('button',x===sel?'on':'',esc(x)); b.onclick=function(){ sel=x; szw.querySelectorAll('button').forEach(function(y){y.classList.remove('on');}); b.classList.add('on'); }; szw.appendChild(b); });
    var pa=c.querySelector('.va-pa');
    var addLbl=S.lang==='am'?'＋ ጨምር':'＋ Add'; var add=el('button','add',addLbl);
    add.onclick=function(){ var nm=addToCartLocal(p.id,sel); if(nm){ add.classList.add('ok'); add.textContent='✓ '+sel; toastIn(nm+' ✓'); setTimeout(function(){ add.classList.remove('ok'); add.textContent=addLbl; },1800); } };
    var cu=el('button','', '🎨'); cu.title='Customize'; cu.onclick=function(){ goTo('custom',p.id); };
    var de=el('button','', 'ⓘ'); de.title='Details'; de.onclick=function(){ goTo('detail',p.id); };
    var cm=el('button','cmp'+(S.compare.indexOf(p.id)>-1?' on':''),'⚖'); cm.title='Compare';
    cm.onclick=function(){
      var i=S.compare.indexOf(p.id);
      if(i>-1){ S.compare.splice(i,1); cm.classList.remove('on'); }
      else{ S.compare.push(p.id); cm.classList.add('on'); if(S.compare.length>2) S.compare.shift(); }
      if(S.compare.length===2){ var ids=S.compare.slice(); S.compare=[]; UI.msgs.querySelectorAll('.cmp.on').forEach(function(b){b.classList.remove('on');}); emit([{k:'compare',ids:ids}]); }
      else toastIn(S.lang==='am'?'ሌላ ማልያ ይምረጡ':'Pick one more to compare');
    };
    pa.appendChild(add); pa.appendChild(cu); pa.appendChild(de); pa.appendChild(cm);
    wrap.appendChild(c);
  });
  return wrap;
}
function cardSizes(d){
  var w=el('div','va-chips'); w.style.padding='0';
  sizes().forEach(function(x){ var b=el('button','va-chip',esc(x)); b.onclick=function(){ ask(x); }; w.appendChild(b); });
  return w;
}
function cardCart(){
  var c=el('div','va-card'), h=el('h4','',S.lang==='am'?'🛒 ቅርጫትዎ':'🛒 Your cart'); c.appendChild(h);
  try{
    cart.forEach(function(i){ var r=el('div','va-row'); r.innerHTML='<span>'+esc(itemFullName(i))+' · '+esc(i.size)+' ×'+i.qty+'</span><span>'+esc(money(i.price*i.qty))+'</span>'; c.appendChild(r); });
  }catch(e){}
  var t=el('div','va-row','<span><b>'+(S.lang==='am'?'ድምር':'Subtotal')+'</b></span><span>'+esc(money(cartTotal()))+'</span>'); c.appendChild(t);
  var b=el('div','va-btns'); var go=el('button','va-btn',S.lang==='am'?'ወደ ክፍያ':'Checkout'); go.onclick=function(){ goTo('cart'); }; b.appendChild(go); c.appendChild(b);
  return c;
}
function cardOrders(){
  var c=el('div','va-card'), list=[];
  try{ list=orderHistory.filter(function(o){ return String(o.userId)===uid(); }).slice(-3).reverse(); }catch(e){}
  if(!list.length){ c.innerHTML='<h4>📦 '+(S.lang==='am'?'ትዕዛዞች':'Orders')+'</h4><div style="font-size:13px">'+esc(T('orderNone'))+'</div>'; return c; }
  c.innerHTML='<h4>📦 '+esc(T('orderTitle'))+'</h4>';
  list.forEach(function(o){ var r=el('div','va-row'); r.innerHTML='<span><b>#'+esc(o.id)+'</b> · '+esc(o.date||'')+'<br><span style="color:var(--gray);font-weight:400">'+esc((o.items||[]).map(function(i){return i.name;}).join(', ').slice(0,70))+'<br>'+esc(o.methodIcon||'')+' '+esc(o.methodName||'')+'</span></span><span>'+esc(money(o.total))+'</span>'; c.appendChild(r); });
  c.appendChild(el('div','va-verdict',S.lang==='am'?'ሱቁ ትዕዛዝዎን በTelegram ያረጋግጥልዎታል።':'The store confirms each order with you on Telegram.'));
  return c;
}
function cardSizeFinder(){
  var P=getProfile(), h=P.h||175, w=P.w||72, loose=false;
  var c=el('div','va-card');
  c.innerHTML='<h4>📏 '+(S.lang==='am'?'የመጠን መፈለጊያ':'Size finder')+'</h4>'+
   '<div class="va-sl"><label><span>'+(S.lang==='am'?'ቁመት':'Height')+'</span><b id="vh">'+h+' cm</b></label><input type="range" min="140" max="210" value="'+h+'" id="vhr"></div>'+
   '<div class="va-sl"><label><span>'+(S.lang==='am'?'ክብደት':'Weight')+'</span><b id="vw">'+w+' kg</b></label><input type="range" min="35" max="130" value="'+w+'" id="vwr"></div>'+
   '<div class="va-fit"><button class="on" data-f="0">'+(S.lang==='am'?'መደበኛ':'Regular fit')+'</button><button data-f="1">'+(S.lang==='am'?'ሰፋ ያለ':'Loose fit')+'</button></div>'+
   '<div class="va-btns"><button class="va-btn" id="vgo">'+(S.lang==='am'?'መጠኔን አሳይ':'Find my size')+'</button></div>';
  var hr=c.querySelector('#vhr'), wr=c.querySelector('#vwr');
  hr.oninput=function(){ h=+hr.value; c.querySelector('#vh').textContent=h+' cm'; };
  wr.oninput=function(){ w=+wr.value; c.querySelector('#vw').textContent=w+' kg'; };
  c.querySelectorAll('.va-fit button').forEach(function(b){ b.onclick=function(){ c.querySelectorAll('.va-fit button').forEach(function(x){x.classList.remove('on');}); b.classList.add('on'); loose=b.getAttribute('data-f')==='1'; }; });
  c.querySelector('#vgo').onclick=function(){
    var sz=suggestSize(h,w,loose); setProfile({size:sz,h:h,w:w});
    emit([{k:'text',t:T('sizeRes',sz)+'\n'+T('sizeNote')},{k:'buttons',b:[{l:(S.lang==='am'?'በመጠን '+sz+' አሳየኝ':'Show kits in '+sz),a:'kits'}]}]);
  };
  return c;
}
function cardCompare(d){
  var a=byId(d.ids[0]), b=byId(d.ids[1]); var c=el('div','va-card');
  if(!a||!b){ c.textContent='—'; return c; }
  var rows=[[S.lang==='am'?'ማልያ':'Kit',a.name,b.name],[S.lang==='am'?'ሊግ':'League',a.leagueLabel||'-',b.leagueLabel||'-'],[S.lang==='am'?'ዋጋ':'Price',money(a.price),money(b.price)],[S.lang==='am'?'ምልክት':'Tag',a.badge||'—',b.badge||'—'],[S.lang==='am'?'መግለጫ':'Notes',a.desc||'—',b.desc||'—']];
  var t='<h4>⚖️ '+(S.lang==='am'?'ንጽጽር':'Side by side')+'</h4><table class="va-cmp"><tr><td></td><td><b>'+esc(a.emoji||'')+'</b></td><td><b>'+esc(b.emoji||'')+'</b></td></tr>';
  rows.forEach(function(r){ t+='<tr><td>'+esc(r[0])+'</td><td>'+esc(r[1])+'</td><td>'+esc(r[2])+'</td></tr>'; });
  t+='</table>'; c.innerHTML=t;
  var diff=Math.abs(a.price-b.price), cheap=a.price<=b.price?a:b, pricey=cheap===a?b:a, v;
  if(diff===0) v=S.lang==='am'?'ሁለቱም ተመሳሳይ ዋጋ አላቸው።':'Same price — pick the club you love more.';
  else v=S.lang==='am'?('**'+cheap.name+'** በ'+money(diff)+' ርካሽ ነው።'):('**'+cheap.name+'** is '+money(diff)+' cheaper. '+(pricey.badge==='new'||pricey.badge==='hot'?'**'+pricey.name+'** is the '+pricey.badge+' one right now.':''));
  c.appendChild(el('div','va-verdict',mdLite(v)));
  var bt=el('div','va-btns'); [a,b].forEach(function(p){ var x=el('button','va-btn ghost','＋ '+esc(p.teamName)); x.onclick=function(){ var sz=defaultSize(); if(sz){ var nm=addToCartLocal(p.id,sz); if(nm) toastIn(nm+' ✓'); } else { emit([{k:'text',t:T('pickSize')},{k:'products',ids:[p.id]}]); } }; bt.appendChild(x); }); c.appendChild(bt);
  S.ctx.last=[a.id,b.id];
  return c;
}
function cardProfile(){
  var P=getProfile(), c=el('div','va-card');
  var teams=Object.keys(teamIndex()).map(function(k){return teamIndex()[k].name;}).sort();
  c.innerHTML='<h4>👤 '+(S.lang==='am'?'የደጋፊ መገለጫ':'Fan profile')+'</h4>'+
   '<input class="va-in" id="pn" placeholder="'+(S.lang==='am'?'ስምዎ':'Your name')+'" value="'+esc(P.name||(function(){try{return tgUser&&tgUser.first_name&&tgUser.first_name!=='Guest'?tgUser.first_name:'';}catch(e){return '';}})())+'">'+
   '<select class="va-in" id="pc"><option value="">'+(S.lang==='am'?'ተወዳጅ ክለብ':'Favourite club')+'</option>'+teams.map(function(n){return '<option'+(P.club===n?' selected':'')+'>'+esc(n)+'</option>';}).join('')+'</select>'+
   '<input class="va-in" id="pb" type="date" value="'+esc(P.bday||'')+'">'+
   '<div class="va-btns"><button class="va-btn" id="ps">'+(S.lang==='am'?'አስቀምጥ':'Save')+'</button></div>'+
   '<div style="font-size:11px;color:var(--gray);margin-top:8px">'+(S.lang==='am'?'መረጃው በስልክዎ ላይ ብቻ ይቀመጣል።':'Stored on this device only. I use it to personalise suggestions.')+'</div>';
  c.querySelector('#ps').onclick=function(){
    var n=c.querySelector('#pn').value.trim(), cl=c.querySelector('#pc').value, b=c.querySelector('#pb').value;
    setProfile({name:n,club:cl,bday:b});
    var out=[{k:'text',t:T('saved',cl||n)}];
    if(cl){ var r=search(cl,{limit:6}); if(r.items.length) out=out.concat(showProducts(r.items,null,null)); }
    emit(out);
  };
  return c;
}
function botLink(){
  try{ var m=document.documentElement.innerHTML.match(/https:\/\/t\.me\/([A-Za-z0-9_]{4,})/); if(m) return 'https://t.me/'+m[1]; }catch(e){}
  return '';
}
function cardRefer(){
  var c=el('div','va-card'), link=botLink();
  var msg=(S.lang==='am'?'ምርጥ የእግር ኳስ ማልያዎች በ':'Original football kits at ')+BRAND()+' ⚽';
  c.innerHTML='<h4>🤝 '+(S.lang==='am'?'ጓደኛ ይጋብዙ':'Invite a friend')+'</h4><div style="font-size:13px;line-height:1.5">'+esc(msg)+(link?'<br><span style="color:var(--gray)">'+esc(link)+'</span>':'')+'</div>';
  var b=el('div','va-btns'), go=el('button','va-btn',S.lang==='am'?'አጋራ':'Share on Telegram');
  go.onclick=function(){
    var u='https://t.me/share/url?url='+encodeURIComponent(link||location.href)+'&text='+encodeURIComponent(msg);
    try{ if(window.Telegram&&Telegram.WebApp&&Telegram.WebApp.openTelegramLink) Telegram.WebApp.openTelegramLink(u); else window.open(u,'_blank'); }catch(e){ window.open(u,'_blank'); }
  };
  b.appendChild(go); c.appendChild(b); return c;
}

/* ---------- conversation flow ---------- */
function typing(on){
  var t=UI.msgs.querySelector('.va-typing');
  if(on&&!t){ t=el('div','va-typing','<i></i><i></i><i></i>'); UI.msgs.appendChild(t); scrollEnd(); UI.orb.classList.add('think'); }
  if(!on&&t){ t.remove(); UI.orb.classList.remove('think'); }
}
async function emit(descs,chips){
  for(var i=0;i<descs.length;i++){
    var d=descs[i];
    if(d.k==='text'){ typing(true); await sleep(Math.min(900,300+d.t.length*5)); typing(false); }
    else await sleep(160);
    push('b',d);
  }
  if(chips) renderChips(chips);
}
function submit(){ var v=UI.input.value.trim(); if(!v) return; UI.input.value=''; ask(v); }
async function ask(text){
  if(S.busy) return; S.busy=true;
  try{
    push('u',{t:text});
    var res=localBrain(text);
    var useAI=res.conf<0.85&&!!aiEndpoint()&&Date.now()>=S.aiFailUntil;
    if(useAI){
      typing(true);
      var ai=await askAI(text);
      typing(false);
      if(ai){ res=ai; if(!res.chips) res.chips=productChipsGeneric(); }
    }
    await emit(res.out,res.chips||defaultChips());
  }catch(e){
    typing(false); try{ console.error(e); }catch(_){}
    push('b',{k:'text',t:T('fallback')});
  }finally{ S.busy=false; }
}
function productChipsGeneric(){ return S.lang==='am'?['ሌላ አሳየኝ','ቅርጫቴ','ሰው አነጋግር']:['Show more','🛒 My cart','Talk to the team']; }
async function welcome(){
  var P=getProfile(), out=[{k:'text',t:T('hello',P.name)}];
  try{ if(P.bday){ var d=new Date(); var md=('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2); if(P.bday.slice(5)===md) out.push({k:'text',t:T('bday')}); } }catch(e){}
  out.push({k:'tiles'});
  if(P.club){ var r=search(P.club,{limit:6}); if(r.items.length){ out.push({k:'text',t:S.lang==='am'?'ለ'+P.club+' ደጋፊዎች፦':'For your '+P.club+' fans:'}); S.ctx.last=r.items.map(function(p){return p.id;}); out.push({k:'products',ids:S.ctx.last.slice()}); } }
  await emit(out,defaultChips());
}

/* ---------- voice ---------- */
function setupVoice(){
  var SR=window.SpeechRecognition||window.webkitSpeechRecognition, mic=UI.sheet.querySelector('#va-mic');
  if(!SR){ mic.style.display='none'; return; }
  var rec=null, on=false;
  mic.onclick=function(){
    if(on&&rec){ rec.stop(); return; }
    try{
      rec=new SR(); rec.lang=S.lang==='am'?'am-ET':'en-US'; rec.interimResults=true; rec.maxAlternatives=1;
      rec.onstart=function(){ on=true; mic.classList.add('rec'); };
      rec.onresult=function(e){ var t=''; for(var i=e.resultIndex;i<e.results.length;i++) t+=e.results[i][0].transcript; UI.input.value=t; if(e.results[e.results.length-1].isFinal){ setTimeout(submit,150); } };
      rec.onerror=function(){ toastIn(S.lang==='am'?'ድምጽ አልተሰማም':'Mic not available'); };
      rec.onend=function(){ on=false; mic.classList.remove('rec'); };
      rec.start();
    }catch(e){ toastIn('Mic not available'); }
  };
}

/* ---------- show/hide the floating button per page ---------- */
function hookPages(){
  var orig=window.showPage; if(typeof orig!=='function') return;
  window.showPage=function(p){ var r=orig.apply(this,arguments); try{ var hide=['checkout','success','lockers'].indexOf(p)>-1; UI.fab.style.display=hide?'none':''; if(hide) closeSheet(); }catch(e){} return r; };
  var ub=window.updateBadge; if(typeof ub==='function'){ window.updateBadge=function(){ var r=ub.apply(this,arguments); try{ refreshCartBar(); }catch(e){} return r; }; }
}
function hintOnce(){
  try{ if(sessionStorage.getItem('va_tip')) return; sessionStorage.setItem('va_tip','1'); }catch(e){}
  setTimeout(function(){ if(S.open) return; UI.tip.textContent=(S.lang==='am'?'ጥያቄ አለዎት? '+NAME()+'ን ይጠይቁ ✨':'Need help finding a kit? Ask '+NAME()+' ✨'); UI.tip.classList.add('on'); setTimeout(function(){ UI.tip.classList.remove('on'); },5200); },4500);
}

/* ================= boot ================= */
function boot(){
  if(typeof cfg==='undefined'||!document.getElementById('page-shop')){ return setTimeout(boot,400); }
  loadState(); build(); applyOnColor(); hookPages(); hintOnce();
  window.VisionAssistant={open:openSheet,close:closeSheet,ask:function(t){ openSheet(); return ask(t); },version:'1.0'};
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
