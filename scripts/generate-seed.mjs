import { mkdirSync, writeFileSync } from "node:fs";

const categories = [
  ["textiles","Textiles y lana","Abrigo hecho a mano","#e7c7a7"],
  ["plateria","Platería mapuche","Orfebrería en plata","#e5d8b9"],
  ["ceramica","Cerámica","Tierra que toma forma","#edcab5"],
  ["madera","Madera","Diseño de origen local","#d5dfc8"],
  ["cuero","Cuero","Costuras y terminaciones a mano","#efe0b0"],
  ["cesteria","Cestería","Fibras y tramas del sur","#dedbc9"],
  ["instrumentos","Instrumentos","Música y oficio","#e9c6ac"],
  ["recuerdos","Recuerdos","Pequeñas piezas de la región","#d9e1d1"]
].map(([slug,name,description,color], i) => ({ id: id(1,i+1), slug,name,description,color }));
const profiles = [
  [1,"Cliente Demo","cliente@vitrina.example","cliente"],
  [2,"Equipo Hebra del Bosque","vendedor@vitrina.example","vendedor"],
  [3,"Administración Demo","admin@vitrina.example","admin"],
  ...Array.from({length: 11},(_,i)=>[i+4,"Equipo local de muestra "+(i+2),"artesano"+(i+2)+"@vitrina.example","vendedor"]),
  ...Array.from({length: 24},(_,i)=>[i+20,"Cliente de muestra "+(i+2),"cliente"+(i+2)+"@vitrina.example","cliente"])
].map(([n,name,email,role])=>({id:id(2,n),name,email,role}));
const artisanRows = [
  ["Hebra del Bosque","Temuco","Este local de Temuco empezó con un telar familiar. Su vitrina reúne tejidos en pequeñas series y tonos inspirados en el bosque después de la lluvia.",0, "Lana de oveja",["Manta Pewén","Bufanda Bruma","Gorro Nalca","Cuello Bosque","Chal Alerce"]],
  ["Arcilla del Lago","Villarrica","El equipo trabaja la arcilla en un taller cerca del lago. Sus formas y esmaltes recuerdan la orilla húmeda y la arena volcánica.",2,"Gres",["Jarrón Volcán","Tazón Calafate","Cuenco Orilla","Plato Trumao","Florero Laguna"]],
  ["Plata de la Lluvia","Nueva Imperial","La orfebrería del local nace de aprendizajes de taller en Nueva Imperial. Sus piezas de plata se dibujan antes de tomar forma a mano.",1,"Plata 950",["Aros Gota de Lluvia","Colgante Canelo","Anillo Río","Pulsera Lucero","Aros Rocío"]],
  ["Sur en Veta","Pucón","El taller selecciona madera recuperada y sigue la veta para dar forma a cada objeto. Sus piezas se pulen y terminan a mano en Pucón.",3,"Raulí recuperado",["Tabla Veta Sur","Bandeja Trancura","Cuchara Larga","Cuenco Anfibio","Posavasos Coihue"]],
  ["Costura del Sur","Curarrehue","Patrones de corte sencillo y costuras a la vista distinguen sus piezas. El taller confecciona en series pequeñas para aprovechar cada retazo.",4,"Cuero vacuno",["Billetera Trancura","Monedero Cordillera","Funda Canelo","Cinturón de Taller","Estuche de Cuero"]],
  ["Trama del Valle","Angol","Este local volvió a las tramas abiertas y los tonos de la tierra en sus piezas para el hogar. Combina fibras vegetales con terminaciones a mano.",5,"Junquillo",["Cesta Budi","Canasto Maitén","Individual Valle","Cesto Frutal","Canasto Nido"]],
  ["Telar de Altura","Lonquimay","El taller teje en las tardes frías de la cordillera. El relieve de cada pieza refleja el ritmo con que se preparan y combinan las hebras.",0,"Lana merino",["Chal Malalcahuello","Manta Lonquimay","Mitones Nieve","Gorro Cordillera","Bufanda Llaima"]],
  ["Barro y Río","Padre Las Casas","Cada hornada sirve para probar mezclas de arcilla y esmaltes. Las piezas conservan pequeñas marcas del trabajo a mano.",2,"Arcilla",["Vasija Río Cautín","Taza Ribera","Botella Piedra","Plato de Greda","Cuenco Volcánico"]],
  ["Raíz de Plata","Carahue","En este taller se martilla, repuja y pule la plata. Algunos relieves se inspiran en los bordes del río Imperial.",1,"Plata 950",["Aros Raíz","Dije Huella","Anillo Marea","Brazalete Duna","Aros Plata Viva"]],
  ["Manos del Toltén","Pitrufquén","El taller trabaja con recortes de madera de la zona. Transforma esa materia prima en utensilios, tallados y objetos para la mesa.",3,"Roble recuperado",["Mortero Toltén","Tabla Desayuno","Cuenco Lento","Bandeja Oval","Set de Cucharas"]],
  ["Sonidos de Vilcún","Vilcún","El equipo talla y ensambla instrumentos pequeños. Cada pieza se prueba en el taller para ajustar su sonido.",6,"Madera y semillas",["Sonajero Canelo","Silbato de Madera","Maraca del Bosque","Par de Claves","Sonajero de Viaje"]],
  ["Recuerdos del Lago","Saavedra","Este local crea recuerdos en series cortas. Sus motivos nacen de recorridos por la costa, el lago y las ferias de la región.",7,"Madera pintada",["Imán Araucaria","Colgante del Lago","Miniatura del Sur","Dúo de Recuerdos","Marcador de Madera"]]
];
const historicalStalls = [34,18,22,57,71,43];
const historicalYears = [1985,1992,1978,1998,2003,1989];
const sellers = artisanRows.map(([name,commune,story,category],i)=>{
  const historical_stall = historicalStalls[i] ?? null;
  return {id:id(3,i+1),user_id:profiles[i===0?1:i+2].id,name,artisan:"Equipo del local",commune,
    story: historical_stall ? "En este relato ficticio, el local abrió en "+historicalYears[i]+" en el puesto "+historical_stall+" del Mercado de Temuco. "+story : story,
    image:"/art/taller-"+(i+1)+".svg",featured:i<6,
    origen:historical_stall ? "ex_locatario_mercado" : "artesano_regional",
    local_number:historical_stall ?? 101+i,historical_stall,sector:categories[category].name,is_demo:true};
});
const phrases = [
  "Tejido a mano en series pequeñas. Su textura suave y su trama visible traen el ritmo del telar a lo cotidiano.",
  "Trabajada y terminada a mano. Las leves variaciones de tono y textura son parte de cada pieza.",
  "Modelado a mano y cocido en el taller. El esmalte deja ver variaciones de la arcilla y del fuego.",
  "La veta de la madera da carácter a cada pieza. Lijado a mano para un tacto suave.",
  "Cortada y cosida en series pequeñas. Cada pieza conserva variaciones naturales en la textura del cuero.",
  "Hecho a mano con fibras vegetales. Su trama suma textura natural a los espacios de todos los días.",
  "Instrumento hecho y probado en el taller. Su forma y terminación conservan el carácter del material.",
  "Pieza pequeña hecha a mano con motivos de La Araucanía. Sus tonalidades pueden variar entre partidas."
];
const products = artisanRows.flatMap(([, , , cat, material, names], s) => names.map((name,j)=>{
  const n=s*5+j+1;
  const price=[32900,18900,14900,21900,42900,26900,13900,11900,15900,24900,15900,27900,19900,35900,17900,21900,28900,6900,17900,10900,5900,4500,6500,10900,7990,18900,25900,7900,14900,21900][(n-1)%30];
  return { id:id(4,n),seller_id:sellers[s].id,category_id:categories[cat].id,
    slug:name.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g,"-"),
    name,description:phrases[cat],material,price,reference_price:n===6 ? 29900 : n%7===0 ? price+Math.round(price*.15/1000)*1000 : null,
    stock:j===0?3:6+(n*7)%16,image:"/art/pieza-"+n+".svg",active:true,
    model_url:n===6 ? "/modelos/jarron-volcan.glb" : null,
    images:["/art/pieza-"+n+".svg","/art/pieza-"+n+"-detalle.svg"] };
}));
const days = (n)=>new Date(Date.UTC(2026,0,1)-n*86400000).toISOString();
const interactions=[], events=[], orders=[], reviews=[];
const jar = products[5];
const ceramicPairs = products.slice(6, 8);
let jarOrders = 0;
const customers=profiles.filter(p=>p.role==="cliente");
for(let i=0;i<customers.length;i++){
  const user=customers[i];
  const groups=i===0?[0,6,5]:[i%6,(i%6)+6,(i+5)%6];
  for(let j=0;j<4;j++){
    const session=id(5,i*4+j+1);
    const favorite=products[groups[j%3]*5+(i+j)%4];
    const age = favorite === jar ? 4 + (i+j)%3 : (i*3+j*4)%27;
    const event=(kind,product=null)=>events.push({session_id:session,user_id:user.id,product_id:product?.id??null,kind,created_at:days(age)});
    event("visit");
    for(let k=0;k<5;k++){
      const product=products[groups[(j+k)%3]*5+(j*k+k+i)%5];
      event("view",product); event("rec_impression",product);
      interactions.push({user_id:user.id,product_id:product.id,kind:"view",created_at:days(age)});
      if((i+j+k)%5===0)event("rec_click",product);
    }
    if((i+j)%3!==0){
      event("add_to_cart",favorite);
      interactions.push({user_id:user.id,product_id:favorite.id,kind:"add_to_cart",created_at:days(age)});
    }
    if((i+j)%4===0||(j===0&&i%3===0)){
      const quantity=1+(i%3===0?1:0);
      const pieces = favorite === jar ? [favorite, ceramicPairs[jarOrders++ % ceramicPairs.length]] : [favorite];
      const items = pieces.map((piece, index) => (
        {product_id:piece.id,name:piece.name,quantity:index === 0 ? quantity : 1,unit_price:piece.price}
      ));
      const subtotal = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
      const shipping_fee=j%2===1&&subtotal<45000?3990:0;
      orders.push({id:id(6,orders.length+1),user_id:user.id,seller_id:favorite.seller_id,session_id:session,delivery:j%2===0?"pickup":"shipping",shipping_address:j%2===0?null:"Dirección ficticia, Temuco",subtotal,shipping_fee,total:subtotal+shipping_fee,commission:Math.floor(subtotal/10),status:j===0?"completed":j===1?"preparing":"paid",created_at:days(age),items});
      for (const piece of pieces) {
        event("purchase",piece);
        interactions.push({user_id:user.id,product_id:piece.id,kind:"purchase",created_at:days(age)});
      }
      if(!reviews.some(r=>r.user_id===user.id&&r.product_id===favorite.id))reviews.push({user_id:user.id,product_id:favorite.id,rating:4+(i+j)%2,created_at:days(age)});
    }
  }
}
const interests=customers.slice(0,3).map((p,i)=>({user_id:p.id,category_id:categories[i].id}));
const priceHistory=products.filter(p=>p.reference_price).map(p=>({product_id:p.id,price:p.reference_price,changed_at:days(12)}));
const data={categories,sellers,products,profiles,interactions,events,orders,reviews,interests,priceHistory};
mkdirSync("data",{recursive:true});
mkdirSync("public/art",{recursive:true});
writeFileSync("data/demo.json",JSON.stringify(data,null,2)+"\n");

const literal=v=>v===null?"null":typeof v==="number"||typeof v==="boolean"?String(v):"'"+v.replaceAll("'","''")+"'";
const insert=(table,cols,rows)=>"insert into "+table+" ("+cols.join(", ")+") values\n"+rows.map(row=>"  ("+cols.map(c=>literal(row[c])).join(", ")+")").join(",\n")+" on conflict do nothing;\n";
const dated=s=>s.replace(/'2025-\d{2}-\d{2}T00:00:00\.000Z'|'2026-01-01T00:00:00\.000Z'/g,value=>"now() - interval '"+Math.round((Date.UTC(2026,0,1)-Date.parse(value.slice(1,-1)))/86400000)+" days'");
const users=profiles.map(p=>"  ('00000000-0000-0000-0000-000000000000', "+literal(p.id)+", 'authenticated', 'authenticated', "+literal(p.email)+", extensions.crypt('AraucaniaDemo26!', extensions.gen_salt('bf', 10)), now(), '{\"provider\":\"email\",\"providers\":[\"email\"]}'::jsonb, "+literal(JSON.stringify({name:p.name}))+"::jsonb, now(), now(), '', '', '', '')").join(",\n");
let sql="-- Generado por npm run seed:generate. Incluye cuentas y actividad ficticias.\nbegin;\n";
sql+="insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change) values\n"+users+" on conflict do nothing;\n";
sql+="insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at) select id::text,id,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),'email',now(),now(),now() from auth.users where email like '%@vitrina.example' on conflict do nothing;\n";
sql+=profiles.filter(p=>p.role!=="cliente").map(p=>"update public.profiles set role = "+literal(p.role)+" where id = "+literal(p.id)+";").join("\n")+"\n";
sql+=insert("public.categories",Object.keys(categories[0]),categories);
sql+=insert("public.sellers",Object.keys(sellers[0]),sellers);
sql+=insert("public.products",Object.keys(products[0]).filter(k=>!["images","reference_price"].includes(k)),products);
sql+=products.filter(p=>p.model_url).map(p=>"update public.products set model_url = "+literal(p.model_url)+" where id = "+literal(p.id)+" and model_url is null;\n").join("");
sql+=dated(insert("public.product_price_history",Object.keys(priceHistory[0]),priceHistory));
sql+=insert("public.product_images",["product_id","url","position"],products.flatMap(p=>p.images.map((url,position)=>({product_id:p.id,url,position}))));
sql+=dated(insert("public.orders",Object.keys(orders[0]).filter(k=>k!=="items"),orders));
sql+=insert("public.order_items",["order_id","product_id","name","quantity","unit_price"],orders.flatMap(o=>o.items.map(it=>({...it,order_id:o.id}))));
sql+=dated(insert("public.interactions",Object.keys(interactions[0]),interactions));
sql+=dated(insert("public.events",Object.keys(events[0]),events));
sql+=dated(insert("public.reviews",Object.keys(reviews[0]),reviews));
sql+=insert("public.interests",Object.keys(interests[0]),interests);
writeFileSync("supabase/seed.sql",sql+"commit;\n");

function id(namespace,n){return "00000000-0000-4"+String(namespace).padStart(3,"0")+"-8000-"+String(n).padStart(12,"0");}
const palette=[["#e3b68d","#813c2d","#492d2a","#f1cc9c"],["#c7d3be","#55705e","#293c37","#c6a266"],["#ded3b6","#9d7139","#62472d","#f3de9f"],["#deae9a","#ab6045","#643225","#ecc5a3"],["#e5ca88","#9d5d29","#623b20","#f5d694"],["#d6cdb7","#887950","#5f4b32","#e6ce9b"]];
for(const [i,p] of products.entries()){
  const cat=categories.findIndex(c=>c.id===p.category_id);
  const colors=palette[(cat+(i%5===2?1:0))%palette.length];
  for(const detail of [false,true]) writeFileSync(p.images[+detail].replace(/^\//,"public/"),art(cat,colors,i,detail));
}
for(const [i,seller] of sellers.entries()){
  const c=palette[i%palette.length];
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><defs><pattern id="p" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12 12 0" stroke="#fff" opacity=".12"/></pattern></defs><rect width="640" height="480" fill="'+c[0]+'"/><circle cx="496" cy="106" r="58" fill="'+c[3]+'"/><path d="M0 296 145 165 255 256 398 123 640 288V480H0" fill="'+c[1]+'"/><path d="M0 350Q180 254 360 348T640 330V480H0" fill="'+c[2]+'"/><path d="M0 350Q180 254 360 348T640 330V480H0" fill="url(#p)"/><path d="M100 408v-88h141v88m-159-83 87-71 91 71" fill="'+c[3]+'" stroke="'+c[2]+'" stroke-width="8"/><path d="M155 408v-56h30v56m32-49h-19v22h19" fill="'+c[2]+'"/><path d="M535 408V261m0 18-48 68h96Zm0 25-63 69h126Z" fill="'+c[2]+'" stroke="'+c[3]+'" stroke-width="3"/></svg>';
  const market = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><defs><pattern id="cloth" width="42" height="42" patternUnits="userSpaceOnUse"><path d="M21 4 38 21 21 38 4 21Z" fill="none" stroke="'+c[3]+'" stroke-width="2"/></pattern></defs><path d="M0 0h640v480H0z" fill="'+c[0]+'"/><path d="M0 384h640v96H0z" fill="'+c[2]+'" opacity=".31"/><path d="M115 109h410v297H115z" fill="'+c[1]+'" stroke="'+c[2]+'" stroke-width="9"/><path d="M133 171h374v165H133z" fill="'+c[2]+'"/><path d="M95 165h450l-27-72H122z" fill="'+c[2]+'"/><path d="M122 93h61l-16 72H95zm137 0h57v72h-67zm124 0h62l16 72h-69zm117 0h18l27 72h-31z" fill="'+c[3]+'"/><rect x="213" y="145" width="214" height="55" rx="8" fill="'+c[2]+'"/><text x="320" y="182" fill="'+c[3]+'" font-family="Georgia,serif" font-size="33" font-weight="bold" text-anchor="middle">LOCAL '+seller.local_number+'</text><path d="M145 333h350v73H145z" fill="'+c[1]+'"/><path d="M145 333h350v73H145z" fill="url(#cloth)"/><path d="M242 318q-31-24 0-50l13-20-4-14h43l-3 14 15 20q33 28 0 50zm101-14 12-48h75l8 48q-41 18-95 0Z" fill="'+c[3]+'"/><path d="M354 256q37-17 76 0" fill="none" stroke="'+c[1]+'" stroke-width="6"/></svg>';
  writeFileSync("public"+seller.image,seller.origen==="ex_locatario_mercado"?market:svg);
}
function art(cat,[bg,main,dark,light],i,detail){
  const n=i%5;
  const stripes=Array.from({length:10},(_,k)=>'<path d="M175 '+(151+k*21)+'h296" stroke="'+(k%3===0?light:dark)+'" opacity="'+(k%3===0?.64:.29)+'" stroke-width="'+(k%3===0?7:3)+'"/>').join("");
  const circles=Array.from({length:5},(_,k)=>'<ellipse cx="319" cy="'+(237+k*19)+'" rx="'+(113-k*7)+'" ry="16" fill="none" stroke="'+dark+'" stroke-width="2" opacity=".36"/>').join("");
  const vessel=n===0||n===2||n===4?'M268 117Q313 106 358 117L350 171Q364 194 397 226Q440 272 415 331Q390 371 318 372Q247 370 222 332Q194 268 242 224Q276 191 276 168Z':'M207 214Q320 179 434 214Q419 335 367 350Q315 370 266 347Q218 323 207 214Z';
  const textile=n===0||n===3||n===4?'<path d="M209 105 472 155 426 378 162 337Z" fill="url(#object)"/><path d="M215 108 178 329m262-171-39 213" stroke="'+light+'" stroke-width="8"/><g transform="rotate(11 320 240)">'+stripes+'</g><path d="M236 210l26 27 24-27 26 27 26-27 25 27 26-27 26 27m-185 5 26 27 24-27 26 27 26-27 25 27 26-27 26 27" fill="none" stroke="'+light+'" stroke-width="5"/><path d="M169 336l-8 27m27-23-8 28m29-24-8 28m28-25-9 29m30-25-8 28m27-25-8 28m29-24-8 28m31-24-8 28m28-25-8 28m28-25-8 28m28-24-8 28m29-24-8 27" stroke="'+main+'" stroke-width="5"/>':'<path d="M230 308v-71q13-90 89-90t91 90v71z" fill="url(#object)"/><rect x="222" y="272" width="196" height="62" rx="16" fill="'+main+'"/><path d="M235 284h168m-163 14h159m-156 16h150" stroke="'+light+'" opacity=".74" stroke-width="4"/><circle cx="320" cy="134" r="30" fill="'+main+'"/>';
  const jewelry='<g transform="rotate(-13 319 230)" stroke="'+dark+'" stroke-width="3"><path d="M243 152C205 129 208 81 249 91Q275 99 263 130m93 22C318 129 321 81 362 91Q388 99 376 130" fill="none" stroke="'+light+'" stroke-width="7"/><path d="M247 145 292 252 247 354 202 252Zm114 0 45 107-45 102-45-102Z" fill="url(#object)"/><path d="M247 183 273 252 247 321 221 252Zm114 0 26 69-26 69-26-69Z" fill="none" stroke="'+light+'" stroke-width="6"/><circle cx="247" cy="252" r="9" fill="'+bg+'"/><circle cx="361" cy="252" r="9" fill="'+bg+'"/></g>';
  const ceramic='<path d="'+vessel+'" fill="url(#object)" stroke="'+dark+'" stroke-width="2"/><g clip-path="url(#v)">'+circles+'<path d="M181 303q74-34 141-4t122-1v80H181Z" fill="'+dark+'" opacity=".3"/><path d="M260 144q-20 66-35 104t21 85" fill="none" stroke="'+light+'" stroke-width="15" opacity=".24"/></g><ellipse cx="317" cy="'+(n===0||n===2||n===4?116:214)+'" rx="'+(n===0||n===2||n===4?45:113)+'" ry="12" fill="'+dark+'"/><ellipse cx="317" cy="'+(n===0||n===2||n===4?113:209)+'" rx="'+(n===0||n===2||n===4?40:103)+'" ry="7" fill="'+light+'" opacity=".49"/>';
  const wood='<g transform="rotate(-24 320 245)"><path d="M283 125V91q37-34 74 0v34l54 28q31 15 31 46v125q0 38-38 38H235q-38 0-38-38V199q0-31 31-46Z" fill="url(#object)" stroke="'+dark+'" stroke-width="4"/><circle cx="320" cy="92" r="10" fill="'+bg+'"/><path d="M228 185q110-60 196 0M214 215q119-61 216 4M216 249q100-17 132-33t80 6M215 280q138-11 146-37t64-6M220 310q114-4 144-33t67-15M247 339q109-13 149-41" fill="none" stroke="'+dark+'" opacity=".4" stroke-width="3"/></g>';
  const leather='<g transform="rotate(-12 320 250)"><rect x="165" y="156" width="310" height="192" rx="28" fill="url(#object)" stroke="'+dark+'" stroke-width="6"/><rect x="180" y="172" width="280" height="162" rx="22" fill="none" stroke="'+light+'" stroke-width="3" stroke-dasharray="8 5"/><path d="M321 161v182m-99-52q49-32 98-31h147" fill="none" stroke="'+dark+'" stroke-width="5"/><path d="M419 228h52v65h-52q-25 0-25-31t25-34Z" fill="'+main+'" stroke="'+dark+'" stroke-width="3"/><circle cx="420" cy="259" r="7" fill="'+light+'"/></g>';
  const instrument='<g transform="rotate(-28 320 246)"><ellipse cx="278" cy="188" rx="70" ry="91" fill="url(#object)" stroke="'+dark+'" stroke-width="4"/><path d="M269 267h20v108q-10 18-20 0z" fill="'+main+'" stroke="'+dark+'" stroke-width="4"/><path d="M217 190h122m-113 18h103" stroke="'+light+'" stroke-width="6"/><ellipse cx="372" cy="195" rx="56" ry="78" fill="url(#object)" stroke="'+dark+'" stroke-width="4"/><path d="M364 267h17v104q-8 21-17 0z" fill="'+main+'" stroke="'+dark+'" stroke-width="4"/><path d="M322 195h98m-90 16h82" stroke="'+light+'" stroke-width="5"/></g>';
  const souvenir='<g transform="rotate(-10 320 250)"><rect x="212" y="117" width="216" height="244" rx="38" fill="url(#object)" stroke="'+dark+'" stroke-width="5"/><rect x="226" y="132" width="188" height="214" rx="28" fill="'+light+'"/><circle cx="357" cy="174" r="28" fill="'+bg+'"/><path d="M234 286 316 203l92 83v45H234z" fill="'+main+'"/><path d="M318 179q-11 43-32 51h17q-13 23-40 32h28q-12 21-42 29h62v27h14v-27h64q-31-8-44-29h27q-27-9-40-32h16q-21-8-30-51Z" fill="'+dark+'"/></g>';
  const basket='<path d="M253 221v-48a66 66 0 0 1 132 0v48" stroke="'+dark+'" stroke-width="15" fill="none"/><path d="M190 211q131-31 260 0l-30 108q-12 34-54 36h-95q-42-2-54-36Z" fill="url(#object)" stroke="'+dark+'" stroke-width="3"/><ellipse cx="320" cy="212" rx="130" ry="24" fill="'+dark+'"/><ellipse cx="320" cy="213" rx="120" ry="17" fill="'+light+'" opacity=".54"/><path d="M194 239q132 36 250 0m-243 22q116 35 235 0m-230 20q114 34 224 0m-219 21q112 33 213 0m-200 21q95 29 186 0m-175 17q85 20 167 0" fill="none" stroke="'+dark+'" opacity=".59" stroke-width="4"/><path d="M226 232l22 111m12-105 21 115m12-112 18 116m16-116 14 116m17-118 14 114m17-119 12 114m18-119 5 96" stroke="'+light+'" opacity=".42" stroke-width="5"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+(detail?'145 94 345 280':'0 0 640 480')+'"><defs><linearGradient id="bg" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="'+light+'"/><stop offset="1" stop-color="'+bg+'"/></linearGradient><linearGradient id="object" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="'+light+'"/><stop offset=".48" stop-color="'+main+'"/><stop offset="1" stop-color="'+dark+'"/></linearGradient><pattern id="texture" width="11" height="11" patternUnits="userSpaceOnUse"><path d="m0 2 11 2m-9 4 7 1" stroke="'+dark+'" opacity=".14" stroke-width=".5"/></pattern><clipPath id="v"><path d="'+vessel+'"/></clipPath><filter id="shadow"><feGaussianBlur stdDeviation="14"/></filter></defs><rect width="640" height="480" fill="url(#bg)"/><path d="M0 390 640 329v151H0Z" fill="'+bg+'"/><ellipse cx="323" cy="370" rx="180" ry="21" opacity=".24" fill="'+dark+'" filter="url(#shadow)"/><circle cx="530" cy="90" r="138" fill="'+light+'" opacity=".19"/>'+[textile,jewelry,ceramic,wood,leather,basket,instrument,souvenir][cat]+'<rect width="640" height="480" fill="url(#texture)" opacity=".7"/></svg>';
}
