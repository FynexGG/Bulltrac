import{initializeApp as A}from"https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import{initializeFirestore as F,persistentLocalCache as P,persistentMultipleTabManager as M,doc as D,onSnapshot as O,setDoc as S,runTransaction as TX}from"https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
const app=A({apiKey:"AIzaSyDNGw6RYdIOFwlFTZyGm1tNNZ5ToS4zq-E",authDomain:"bulltrac-acfb4.firebaseapp.com",projectId:"bulltrac-acfb4",storageBucket:"bulltrac-acfb4.firebasestorage.app",messagingSenderId:"723011892458",appId:"1:723011892458:web:7810898bd04b939968d393"});
let db;
try{db=F(app,{localCache:P({tabManager:M()}),experimentalAutoDetectLongPolling:true})}catch(e){db=F(app,{experimentalAutoDetectLongPolling:true})}
const ref=D(db,"control_vehicular","datos"),yo=Math.random().toString(36).slice(2);
let listo=false,ultimo="",colaW=Promise.resolve(),colaR=Promise.resolve();
let visto="";// último contenido de la nube que este equipo conoce
window.NUBE={get listo(){return listo},subir(d){
  if(!listo)return Promise.resolve();
  const j=JSON.stringify(d);
  if(j===ultimo){window.__nubeEstado&&window.__nubeEstado("ok");return Promise.resolve();}
  colaW=colaW.catch(()=>{}).then(async()=>{
    // Transacción: lee lo que hay AHORA en el servidor, combina y escribe (no se encola a ciegas sin conexión)
    let final=d,cambio=false;
    await TX(db,async tx=>{
      const s=await tx.get(ref);
      final=d;cambio=false;
      if(s.exists()){
        const rj=await window.__dec(s.data().datos);
        if(rj!==visto&&rj!==j&&window.__combinarDatos){
          const r=window.__combinarDatos(d,JSON.parse(rj));
          if(r.cambio||JSON.stringify(r.datos)!==j){final=r.datos;cambio=true;}
        }
      }
      tx.set(ref,{datos:await window.__enc(JSON.stringify(final)),actualizado:Date.now(),cliente:yo});
    });
    ultimo=visto=JSON.stringify(final);
    window.__syncBaseGuardar&&window.__syncBaseGuardar(final);
    if(cambio)window.nubeAplicarRemoto&&window.nubeAplicarRemoto(JSON.parse(ultimo),true);
    window.__nubeEstado&&window.__nubeEstado("ok");
  });
  return colaW;
}};
O(ref,{includeMetadataChanges:true},s=>{
  if(s.metadata.hasPendingWrites)return;
  const primera=!listo;listo=true;
  if(!s.exists()){
    if(!s.metadata.fromCache)window.nubeVacia&&window.nubeVacia();
    return;
  }
  const x=s.data(),srv=!s.metadata.fromCache;
  if(x.cliente===yo&&!primera){srv&&window.__nubeListaServidor&&window.__nubeListaServidor();return;}
  colaR=colaR.then(async()=>{
    try{
      const j=await window.__dec(x.datos);
      visto=j;
      if(j!==ultimo&&!(x.cliente===yo)){
        ultimo=j;
        window.nubeAplicarRemoto&&window.nubeAplicarRemoto(JSON.parse(j));
      }
    }catch(e){console.warn("Datos remotos inválidos",e)}
    // Recién con datos confirmados por el servidor se permite subir
    srv&&window.__nubeListaServidor&&window.__nubeListaServidor();
  });
},e=>{listo=true;window.nubeError&&window.nubeError(e)});
// Respaldo: si en 12 s no hubo confirmación del servidor, se vuelve a pedir el documento
setTimeout(async()=>{
  if(window.__nubeOK)return;
  try{
    const{getDocFromServer:G}=await import("https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js");
    const s=await G(ref);
    if(window.__nubeOK)return;
    if(!s.exists()){window.nubeVacia&&window.nubeVacia();return;}
    const j=await window.__dec(s.data().datos);
    visto=j;
    if(j!==ultimo){ultimo=j;window.nubeAplicarRemoto&&window.nubeAplicarRemoto(JSON.parse(j));}
    window.__nubeListaServidor&&window.__nubeListaServidor();
  }catch(e){console.warn("Sin confirmación del servidor",e)}
},12000);
