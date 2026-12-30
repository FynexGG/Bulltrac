window.__APP_VERSION = "79";
/* ================================================================
   SINCRONIZACIÓN SEGURA: combinación de 3 vías por sección
   base = cómo estaba cada sección la última vez que este equipo estuvo igual a la nube
   ================================================================ */
window.__SECCIONES = ["obs", "tracto", "carreta", "equipos", "manoObra", "tallerTercero", "mPrev10"];
window.__hashSec = function (v) {
  const str = JSON.stringify(v === undefined ? null : v);
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return h + ":" + str.length;
};
window.__syncBaseGuardar = function (d) {
  try {
    const b = {};
    window.__SECCIONES.forEach((k) => (b[k] = window.__hashSec(d[k])));
    localStorage.setItem("sync_base", JSON.stringify(b));
    localStorage.setItem("sync_base_datos", JSON.stringify({ tracto: d.tracto, carreta: d.carreta, mPrev10: d.mPrev10 }));
  } catch (e) {}
};
window.__combinarDatos = function (L, Rm) {
  // Devuelve {datos, cambio}: la nube (Rm) + los cambios locales (L) que la nube aún no tiene
  let base = null;
  try { base = JSON.parse(localStorage.getItem("sync_base") || "null"); } catch (e) {}
  const H = window.__hashSec, K = window.__obsClave;
  const out = JSON.parse(JSON.stringify(Rm || {}));
  let cambio = false;
  const unirObs = () => {
    const ks = new Set((out.obs || []).map(K)), extra = (L.obs || []).filter((o) => !ks.has(K(o)));
    if (extra.length) { let id = Math.max(0, ...(out.obs || []).map((o) => o.id || 0)) + 1; out.obs = (out.obs || []).concat(extra.map((o) => ({ ...o, id: id++ }))); cambio = true; }
    // levantes hechos localmente sobre pendientes que siguen en la nube
    const lev = new Map((L.obs || []).filter((o) => o.fechaLevante).map((o) => [K(o), o.fechaLevante]));
    (out.obs || []).forEach((o) => { if (!o.fechaLevante && lev.has(K(o))) { o.fechaLevante = lev.get(K(o)); cambio = true; } });
  };
  const unirTT = () => {
    const kt = (r) => r.id || [r.placa, r.ingreso, r.motivo].join("|");
    const ks = new Map((out.tallerTercero || []).map((r, i) => [kt(r), i]));
    (L.tallerTercero || []).forEach((r) => {
      if (!ks.has(kt(r))) { (out.tallerTercero = out.tallerTercero || []).push(r); cambio = true; }
      else { const x = out.tallerTercero[ks.get(kt(r))]; if (!x.salida && r.salida) { out.tallerTercero[ks.get(kt(r))] = r; cambio = true; } }
    });
  };
  let BD = {};
  try { BD = JSON.parse(localStorage.getItem("sync_base_datos") || "{}") || {}; } catch (e) {}
  const S = JSON.stringify;
  // Mantenimiento: por placa; gana la fila que cambió este equipo, el resto viene de la nube
  const unirFilas = (k) => {
    const pk = (r) => String((r && r[1]) || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const bm = new Map((BD[k] || []).map((r) => [pk(r), S(r)])), om = new Map((out[k] || []).map((r, i) => [pk(r), i]));
    (L[k] || []).forEach((r) => {
      const p = pk(r);
      if (bm.get(p) === S(r)) return; // esta fila no la toqué
      if (om.has(p)) { if (S(out[k][om.get(p)]) !== S(r)) { out[k][om.get(p)] = r; cambio = true; } }
      else if (!bm.has(p)) { out[k].push(r); cambio = true; } // fila nueva mía
    });
  };
  // M. Preventivo: vehículos por placa (gana el que cambié) e histórico unido por id
  const unirMP = () => {
    const lm = L.mPrev10, om = out.mPrev10, bm0 = BD.mPrev10;
    if (!lm || !om) return;
    const bv = new Map(((bm0 && bm0.vehicles) || []).map((v) => [v.placa, S(v)]));
    const oi = new Map((om.vehicles || []).map((v, i) => [v.placa, i]));
    (lm.vehicles || []).forEach((v) => {
      if (bv.get(v.placa) === S(v)) return;
      if (oi.has(v.placa)) { if (S(om.vehicles[oi.get(v.placa)]) !== S(v)) { om.vehicles[oi.get(v.placa)] = v; cambio = true; } }
      else if (!bv.has(v.placa)) { om.vehicles.push(v); cambio = true; }
    });
    const ids = new Set((om.history || []).map((h) => h.id)), bids = new Set(((bm0 && bm0.history) || []).map((h) => h.id));
    (lm.history || []).forEach((h) => { if (!ids.has(h.id) && !bids.has(h.id)) { om.history.push(h); cambio = true; } });
  };
  window.__SECCIONES.forEach((k) => {
    if (!(k in L)) return;
    const lh = H(L[k]), rh = H(out[k]), bh = base ? base[k] : null;
    if (lh === rh) return;
    if (base && lh === bh) return; // no lo cambié: gana la nube
    if (base && (rh === bh || out[k] === undefined || out[k] === null)) { out[k] = L[k]; cambio = true; return; } // solo lo cambié yo
    if (k === "obs") unirObs();
    else if (k === "tallerTercero") unirTT();
    else if (k === "tracto" || k === "carreta") unirFilas(k);
    else if (k === "mPrev10") unirMP();
    else if (out[k] === undefined || out[k] === null) { out[k] = L[k]; cambio = true; }
    // resto con cambios de ambos: gana la nube (la versión local queda en la copia automática)
  });
  const imp = Array.from(new Set([...(out.importes || []), ...(L.importes || [])]));
  if (imp.length !== (out.importes || []).length) { out.importes = imp; cambio = true; }
  return { datos: out, cambio };
};
window.__combinar3 = function (t) {
  let base = null;
  try { base = JSON.parse(localStorage.getItem("sync_base") || "null"); } catch (e) {}
  const br = {};
  window.__SECCIONES.forEach((k) => (br[k] = window.__hashSec(t[k])));
  Object.defineProperty(t, "__baseRemota", { value: br, enumerable: false });
  Object.defineProperty(t, "__baseDatos", { value: JSON.stringify({ tracto: t.tracto, carreta: t.carreta, mPrev10: t.mPrev10 }), enumerable: false });
  const L = window.__payloadNube ? window.__payloadNube() : null;
  if (!L) return;
  if (!base) { t.__primeraSync = true; return; }
  const r = window.__combinarDatos(L, t);
  if (!r.cambio) return;
  Object.keys(r.datos).forEach((k) => (t[k] = r.datos[k]));
  window.__subirPend = true;
  window.__nubeOK && setTimeout(() => window.__subir && window.__subir(), 50);
};
/* === Respaldo de Pendientes: si la nube trae menos pendientes que este equipo, se guardan para recuperarlos === */
window.__obsClave = (o) => [String(o.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), String(o.motivo || "").trim().toUpperCase(), o.fechaObs || ""].join("|");
window.__obsRespaldar = function (remoto) {
  try {
    const loc = (window.__obsGet && window.__obsGet()) || [];
    const ks = new Set((remoto || []).map(window.__obsClave));
    const falt = loc.filter((o) => o && !ks.has(window.__obsClave(o)));
    if (!falt.length) return;
    const R = JSON.parse(localStorage.getItem("obs_respaldo") || "[]");
    const ya = new Set(R.map(window.__obsClave));
    falt.forEach((o) => ya.has(window.__obsClave(o)) || R.push(o));
    localStorage.setItem("obs_respaldo", JSON.stringify(R));
  } catch (e) {}
};
window.__obsRecuperables = function () {
  try {
    const R = JSON.parse(localStorage.getItem("obs_respaldo") || "[]");
    const ks = new Set(((window.__obsGet && window.__obsGet()) || []).map(window.__obsClave));
    return R.filter((o) => !ks.has(window.__obsClave(o)));
  } catch (e) { return []; }
};
/* === Enlaces Tracto → Carreta (base de enlaces de la flota) === */
window.__ENLACES = {"TFK945": ["TOL976"], "TET901": ["TOC987"], "TET893": ["TOL982"], "BRK842": ["AUY978"], "TFK841": ["TOL989"], "TBA881": ["ANG990"], "TET935": ["TOC992"], "TFM875": ["TMV996"], "CFQ949": ["TOF974"], "TFK946": ["ASW989"], "BNT746": ["TNI971"], "BRK717": ["AUX974"], "TET892": ["TQJ983"], "TEJ870": ["TOC982"], "TFJ946": ["TMV997"], "TET886": ["TLF973"], "TET927": ["TOC979"], "BNT825": ["AUY975"], "BTR812": ["AUY994"], "TFK810": ["TOM971"], "TET887": ["TNI986"], "TEU940": ["TNP977"], "TET944": ["TLE998"], "TFL904": ["TMV995"], "BRK751": ["TNI974"], "T3I796": ["TQI974"], "TFK882": ["ASW992"], "T3I775": ["TQJ986"], "T3J713": ["TQI980"], "T3I715": ["TQJ989"], "T3I776": ["TQI973"], "T3H703": ["TQJ984"], "TEU945": ["TMV993"], "TBA817": ["ANI989"], "T3G754": ["TQJ971"], "TFK884": ["TOL974"], "T3I716": ["TQJ988"], "T3I718": ["TQI992"], "T3I717": ["ASW993"], "BNY841": ["TPI982"], "BNU748": ["TPH981"], "T3G745": ["TNP975"], "TFK883": ["TOL989"], "TEK867": ["TOC976"], "C0T930": ["TNI974"], "D5J763": ["ASW992"], "CAU930": ["TOL974"], "BWZ850": ["TNK995"], "ANW818": ["TJQ980"], "CAU877": ["TJQ982"], "CAU785": ["TJQ983"]};
window.__tractosDeCarreta = (() => {
  const m = {};
  Object.entries(window.__ENLACES).forEach(([t, cs]) => cs.forEach((c) => (m[c] = m[c] || []).push(t)));
  return m;
})();
window.__carEnl = null;
window.__enlOff = false;
/* === Cruce Mantenimiento·Tracto → Pendientes (placas resaltadas en amarillo) === */
window.__normPl = (p) => String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
window.__cruceTracto = null;
window.__esCruce = (p) => !!(window.__cruceTracto && window.__cruceTracto.has(window.__normPl(p)));
window.__pfOpen = new Set();
window.__pfToggle = function (k, p) {
  const id = k + "|" + p;
  window.__pfOpen.has(id)
    ? window.__pfOpen.delete(id)
    : window.__pfOpen.add(id);
  window.__pfRender && window.__pfRender(k);
  if (window.__pfOpen.has(id))
    setTimeout(() => {
      const x = document.querySelector('.pf-in[data-id="' + id + '"]');
      x && (x.focus(), x.select());
    }, 30);
};
window.__pfSave = function (k, p, inp) {
  let v = String(inp.value).trim();
  if (v === "") {
    v = null;
  } else {
    v = Math.round(Number(v));
    if (isNaN(v) || v < 0 || v > 100) {
      window.__toast &&
        window.__toast("⚠ Ingresa un valor entre 0 y 100", "warn");
      return;
    }
  }
  window.__pfOpen.delete(k + "|" + p);
  window.__pfSet && window.__pfSet(k, p, v);
  window.__toast &&
    window.__toast(
      "🔒 " + p + " · frenos " + (v == null ? "sin dato" : v + "%"),
      "success",
      1600,
    );
};
window.__pctFreno = function (u, k) {
  const id = k + "|" + u.placa,
    op = window.__pfOpen.has(id),
    p = u.pf,
    has = p != null && p !== "",
    c = !has
      ? "#94a3b8"
      : p >= 50
        ? "#16a34a"
        : p >= 20
          ? "#f59e0b"
          : "#e11d48",
    lb = !has
      ? "sin dato"
      : p >= 50
        ? "Bueno"
        : p >= 20
          ? "Revisar"
          : "Cambiar",
    pl = String(u.placa).replace(/'/g, "");
  if (op)
    return `<div class="pctf" onclick="event.stopPropagation()"><div class="pctf-edit"><input class="pf-in" data-id="${id}" type="number" min="0" max="100" step="1" value="${has ? p : ""}" placeholder="%" onkeydown="if(event.key==='Enter')window.__pfSave('${k}','${pl}',this);if(event.key==='Escape')window.__pfToggle('${k}','${pl}')"><button class="pf-ok" title="Guardar y bloquear" onclick="window.__pfSave('${k}','${pl}',this.previousElementSibling)">✔</button><button class="pf-lock open" title="Cancelar y bloquear" onclick="window.__pfToggle('${k}','${pl}')">🔓</button></div></div>`;
  return `<div class="pctf"><div class="pctf-top"><b style="color:${c}">${has ? p + "%" : "—"}</b><button class="pf-lock" title="Desbloquear para cambiar el %" onclick="event.stopPropagation();window.__pfToggle('${k}','${pl}')">🔒</button></div><div class="pctf-bar"><i style="width:${has ? p : 0}%;background:${c}"></i></div></div>`;
};
function hoyISO() {
  const e = new Date(),
    t = (e) => String(e).padStart(2, "0");
  return `${e.getFullYear()}-${t(e.getMonth() + 1)}-${t(e.getDate())}`;
}
let toastTimer = null;
function showToast(e, t, a) {
  const n = document.getElementById("toast");
  n &&
    ((n.textContent = e),
    (n.className = "toast show" + (t && "success" !== t ? " " + t : "")),
    clearTimeout(toastTimer),
    (toastTimer = setTimeout(() => n.classList.remove("show"), a || 2800)));
}
function getFechaCorteHoy() {
  const e = new Date(),
    t = (e) => String(e).padStart(2, "0");
  return `${e.getFullYear()}-${t(e.getMonth() + 1)}-${t(e.getDate())}`;
}
function setCorteToToday() {
  const e = document.getElementById("corte");
  e &&
    ((e.value = getFechaCorteHoy()),
    (e.disabled = !0),
    (e.title = "Fecha actual · no editable"));
}
function normalizeView(e) {
  if (!e) return null;
  if (e === "obs-resumen") return "obs-detalle"; // el Resumen ahora está dentro de Detalle
  if (e === "mant-general" || e === "general") return "mant-tracto"; // Resumen general eliminado
  if (e === "tt-historico") return "tt-activos"; // Histórico ahora va debajo de Activos
  if (
    e.startsWith("obs-") ||
    e.startsWith("mant-") ||
    e.startsWith("mp-") ||
    e.startsWith("eq-") ||
    e.startsWith("mo-") ||
    e.startsWith("tt-")
  )
    return e;
  return (
    { general: "mant-general", tracto: "mant-tracto", carreta: "mant-carreta" }[
      e
    ] || null
  );
}
function getActiveModule() {
  const v =
    (document.querySelector(".sidebar .tab.active") || {}).dataset?.view ||
    "obs-detalle";
  return v.startsWith("obs-")
    ? "obs"
    : v.startsWith("mp-")
      ? "mp"
      : v.startsWith("eq-") || v.startsWith("mo-") || v.startsWith("tt-")
        ? "taller"
        : "mant";
}
function getActiveAPI() {
  const m = getActiveModule();
  return "obs" === m
    ? window.__obsAPI
    : "mp" === m || "taller" === m
      ? null
      : window.__mantAPI;
}
function switchView(e) {
  if (!(e = normalizeView(e))) return;
  const c = e.startsWith("mp-");
  document
    .querySelectorAll(".panel")
    .forEach((e) => e.classList.remove("active"));
  const t = document.getElementById("panel-" + (c ? "mp" : e));
  (t && t.classList.add("active"),
    document
      .querySelectorAll(".sidebar .tab")
      .forEach((t) => t.classList.toggle("active", t.dataset.view === e)));
  const a = e.startsWith("obs-");
  setCorteToToday();
  const n = document.getElementById("fabAgregar");
  n && (n.style.display = a ? "flex" : "none");
  const fM = document.getElementById("fabMant");
  fM &&
    (fM.style.display =
      "mant-tracto" === e || "mant-carreta" === e ? "flex" : "none");
  const mA = document.getElementById("mainActions"),
    kA = null,
    fG = document.getElementById("footGen");
  const fT = document.getElementById("fabTT");
  fT && (fT.style.display = e.startsWith("tt-") ? "flex" : "none");
  const tl = e.startsWith("eq-") || e.startsWith("mo-") || e.startsWith("tt-");
  e.startsWith("tt-") && window.__ttOnView && window.__ttOnView(e);
  (mA && (mA.style.display = c || tl ? "none" : ""),
    kA && (kA.style.display = c ? "flex" : "none"),
    fG && (fG.style.display = c || tl ? "none" : ""),
    document.querySelectorAll(".sb-group").forEach((g) => {
      const h = !!g.querySelector('.tab[data-view="' + e + '"]');
      (g.classList.toggle("has-active", h), g.classList.toggle("open", h));
    }),
    document.querySelector(".wrap").classList.toggle("wrap-mp", c),
    c && window.__mpOnView && window.__mpOnView(e));
  const o = getActiveAPI();
  o && o.updateButtons && o.updateButtons();
}
document.addEventListener("click", (ev) => {
  const bo = ev.target.closest("#btnExportObs"),
    bm = ev.target.closest("[data-mant-excel]");
  if (!bo && !bm) return;
  const api = bo ? window.__obsAPI : window.__mantAPI;
  (window.__cargarXLSX ? window.__cargarXLSX() : Promise.resolve()).then(() => {
    if (typeof XLSX === "undefined")
      return showToast("No se pudo cargar la librería de Excel. Revisa tu conexión.", "error");
    api && api.exportExcel && api.exportExcel(bm ? bm.dataset.mantExcel : undefined);
  });
});
((window.switchView = switchView),
  document.querySelectorAll(".sb-head").forEach((h) =>
    h.addEventListener("click", () => {
      const g = h.parentElement,
        o = g.classList.contains("open");
      (document
        .querySelectorAll(".sb-group")
        .forEach((x) => x.classList.remove("open")),
        o || g.classList.add("open"));
    }),
  ),
  document.querySelectorAll(".sidebar .tab").forEach((e) => {
    e.addEventListener("click", () => switchView(e.dataset.view));
  }),
  (function () {
    const e = { Alta: 3, Media: 7, Baja: 15 },
      t = ["Alta", "Media", "Baja"],
      a = "obs_vehiculares_master_data";
    function n(e) {
      const t = (e) => String(e).padStart(2, "0");
      return `${e.getFullYear()}-${t(e.getMonth() + 1)}-${t(e.getDate())}`;
    }
    function o(e) {
      const [t, a, n] = e.split("-").map(Number);
      return new Date(t, a - 1, n);
    }
    function s(e, t) {
      const a = o(e);
      return (a.setDate(a.getDate() + t), n(a));
    }
    function r(e) {
      if (!e) return "—";
      const t = o(e),
        a = (e) => String(e).padStart(2, "0");
      return `${a(t.getDate())}/${a(t.getMonth() + 1)}/${t.getFullYear()}`;
    }
    function c(e, t) {
      return Math.round((o(e) - o(t)) / 864e5);
    }
    function i(e) {
      if (null == e || "" === e) return null;
      if (e instanceof Date) return isNaN(e) ? null : n(e);
      if ("number" == typeof e) {
        const t = new Date(Math.round(86400 * (e - 25569) * 1e3));
        return isNaN(t) ? null : n(t);
      }
      if ("string" == typeof e) {
        const t = e.trim();
        if (!t) return null;
        if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
        const a = t.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        if (a) {
          let [e, t, n, o] = a;
          return (
            2 === o.length && (o = "20" + o),
            `${o}-${n.padStart(2, "0")}-${t.padStart(2, "0")}`
          );
        }
        const o = new Date(t);
        if (!isNaN(o)) return n(o);
      }
      return null;
    }
    function l(e) {
      return String(e).replace(
        /[&<>"']/g,
        (e) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[e],
      );
    }
    let d = 1;
    let u = [],
      m = [],
      p = -1,
      h = null,
      v = new Set();
    function g() {
      const e = JSON.stringify(u);
      m[p] !== e &&
        ((m = m.slice(0, p + 1)),
        m.push(e),
        m.length > 60 && m.shift(),
        (p = m.length - 1),
        f());
    }
    function f() {
      (
        document.querySelector(".sidebar .tab.active")?.dataset?.view || ""
      ).startsWith("obs-") &&
        ((document.getElementById("btnUndo").disabled = p <= 0),
        (document.getElementById("btnRedo").disabled = p >= m.length - 1));
    }
    let E = null;
    function b(e) {
      try {
        (localStorage.setItem(a, JSON.stringify(u)),
          e && window.__subir && window.__subir(),
          "auto" === e
            ? showToast("💾 Guardado", "success", 1300)
            : "manual" === e &&
              showToast("💾 Datos guardados", "success", 2e3));
      } catch (e) {
        console.error("Error al guardar", e);
      }
    }
    function y() {
      (clearTimeout(E), (E = setTimeout(() => b("auto"), 150)));
    }
    function A() {
      const a = u.filter((e) => !!e.fechaLevante),
        n = [...a].sort((e, t) => t.fechaLevante.localeCompare(e.fechaLevante));
      const cAlta = a.filter((t) => "Alta" === t.importancia).length,
        cMedia = a.filter((t) => "Media" === t.importancia).length,
        cBaja = a.filter((t) => "Baja" === t.importancia).length;
      const d = a.length > 0 && a.every((e) => v.has(e.id));
      document.getElementById("toolbarHistorial").innerHTML =
        `\n      <span><b>${a.length}</b> cerradas</span><span>·</span>\n      <span><b style="color:var(--alta)">${cAlta}</b> alta</span><span>·</span>\n      <span><b style="color:#c07c00">${cMedia}</b> media</span><span>·</span>\n      <span><b style="color:var(--baja)">${cBaja}</b> baja</span>\n      <span class="toolbar-right">\n        <span class="toolbar-hint">💡 Clic en fila para ver detalle</span>\n        ${a.length > 0 ? `\n          <button class="btn-export-hist" id="btnExportHistorial">📊 Exportar historial</button>\n          <button class="btn-batch ${d ? "" : "locked"}" id="btnVaciarHistorial">\n            ${d ? "🗑 Vaciar historial" : "🔒 Vaciar historial"}\n          </button>` : ""}\n      </span>\n    `;
      const m = document.getElementById("btnExportHistorial");
      m && m.addEventListener("click", () => window.__cargarXLSX().then(S));
      const p = document.getElementById("btnVaciarHistorial");
      p &&
        p.addEventListener("click", () => {
          d
            ? (function () {
                const e = u.filter((e) => !!e.fechaLevante);
                if (0 === e.length)
                  return void showToast("No hay historial para vaciar", "warn");
                const a = t
                    .map((t) => ({
                      imp: t,
                      items: e.filter((e) => e.importancia === t),
                    }))
                    .filter((e) => e.items.length > 0),
                  n = a
                    .map(
                      (e) =>
                        `<span class="cri ${e.imp.toLowerCase()}">${e.imp}: ${e.items.length}</span>`,
                    )
                    .join(""),
                  o = e
                    .sort((e, t) =>
                      t.fechaLevante.localeCompare(e.fechaLevante),
                    )
                    .map(
                      (e) =>
                        `<div class="conf-lista-item"><span class="cli-placa">${e.placa}</span><span class="cli-pill ${e.importancia.toLowerCase()}">${e.importancia}</span></div>`,
                    )
                    .join("");
                ((document.getElementById("confTitle").innerHTML =
                  "🗑 Vaciar historial"),
                  (document.getElementById("confBody").innerHTML =
                    `\n      <div class="conf-icon">🗑</div>\n      <div class="conf-title">¿Vaciar todo el historial?</div>\n      <div class="conf-sub">Se eliminarán <b>las ${e.length} observaciones cerradas</b>.<br>Ya cuentas con un respaldo exportado en Excel.</div>\n      <div class="conf-resumen-imp">${n}</div>\n      <div class="conf-lista">${o}</div>\n      <div class="conf-aviso ok">✅ Ya exportaste este historial a Excel · El respaldo está a salvo.<br>💡 Puedes deshacer esta acción con <b>Ctrl+Z</b>.</div>\n    `),
                  (document.getElementById("btnCancelarConfirm").textContent =
                    "Cancelar"));
                const s = document.getElementById("btnConfirmarEliminar");
                ((s.textContent = "🗑 Sí, vaciar historial"),
                  (s.className = "btn-danger"),
                  (h = () => {
                    const t = e.length;
                    ((u = u.filter((e) => !e.fechaLevante)),
                      g(),
                      T(),
                      y(),
                      showToast(
                        `🗑 Historial vaciado · ${t} registros`,
                        "success",
                      ));
                  }),
                  document
                    .getElementById("modalConfirmar")
                    .classList.add("show"));
              })()
            : (function () {
                ((document.getElementById("confTitle").innerHTML =
                  "🔒 Exporta primero"),
                  (document.getElementById("confBody").innerHTML =
                    '\n      <div class="conf-icon info">🔒</div>\n      <div class="conf-title">Primero debes exportar el historial</div>\n      <div class="conf-sub">Para poder <b>vaciar el historial</b>, primero debes <b>exportarlo a Excel</b> como respaldo.</div>\n      <div class="conf-aviso">💡 Una vez exportado, el botón "Vaciar historial" se habilitará.</div>\n    '),
                  (document.getElementById("btnCancelarConfirm").textContent =
                    "Cancelar"));
                const e = document.getElementById("btnConfirmarEliminar");
                ((e.textContent = "📊 Exportar ahora"),
                  (e.className = "btn-primary"),
                  (h = () => {
                    S();
                  }),
                  document
                    .getElementById("modalConfirmar")
                    .classList.add("show"));
              })();
        });
      const f = document.getElementById("tbodyHistorial");
      0 === n.length
        ? (f.innerHTML =
            '<tr><td colspan="6"><div class="empty-state">\n        <div class="big-icon">📜</div>\n        <div class="empty-title">Historial vacío</div>\n        <div class="empty-sub">Cuando cierres una observación pendiente, aparecerá aquí.</div>\n      </div></td></tr>')
        : (f.innerHTML = n
            .map((t) => {
              return `<tr data-hist-id="${t.id}">\n          <td class="placa">${t.placa}</td>\n          <td>${l(t.motivo)}</td>\n          <td><span class="pill ${t.importancia.toLowerCase()}">${t.importancia}</span></td>\n          <td>${r(t.fechaObs)}</td>\n          <td>${r(t.fechaLevante)}</td>\n          <td><span class="estado ok">✓ Atendida</span></td>\n        </tr>`;
            })
            .join(""));
    }
    function T() {
      (!(function () {
        const a = hoyISO(),
          n = t.map((e) => {
            const t = u.filter((t) => t.importancia === e),
              a = t.filter((e) => e.fechaLevante).length,
              n = t.filter((e) => !e.fechaLevante);
            return { imp: e, total: t.length, atendidas: a, pendientes: n };
          }),
          o = Math.max(
            1,
            ...n.flatMap((e) => [e.atendidas, e.pendientes.length]),
          );
        document.getElementById("cards").innerHTML = n
          .map((t) => {
            const n = t.atendidas
                ? Math.max(8, Math.round((t.atendidas / o) * 100))
                : 0,
              c = t.pendientes.length
                ? Math.max(8, Math.round((t.pendientes.length / o) * 100))
                : 0,
              i = t.total ? Math.round((t.atendidas / t.total) * 100) : 0,
              d = [...t.pendientes].sort((e, t) => {
                const a = t.fechaObs.localeCompare(e.fechaObs);
                return 0 !== a ? a : e.placa.localeCompare(t.placa);
              }),
              u = d.length
                ? `<ul>${d
                    .map((n) => {
                      return `<li data-id="${n.id}" class="${window.__esCruce(n.placa) ? "cruce" : ""}" title="Clic para ver detalle">\n              <span class="pl-hint">Ver →</span>\n              <div class="pl-row">\n                <span class="pl-placa">${n.placa}</span>\n              </div>\n              <div class="pl-motivo">${l(n.motivo)}</div>\n              <div class="pl-fechas"><span>📅 ${r(n.fechaObs)}</span></div>\n            </li>`;
                    })
                    .join("")}</ul>`
                : '<div class="pendientes-empty">✓ Sin pendientes</div>';
            return `\n      <article class="rcard ${t.imp.toLowerCase()}">\n        <div class="rcard-head">\n          <span class="dot"></span>\n          <h2>Importancia ${t.imp}</h2>\n        </div>\n        <div class="chart">\n          <div class="bar-col">\n            <div class="bar-value">${t.atendidas}</div>\n            <div class="vbar" style="height:${n}px"></div>\n            <div class="bar-label">Atendidas</div>\n          </div>\n          <div class="bar-col">\n            <div class="bar-value">${t.pendientes.length}</div>\n            <div class="vbar pend" style="height:${c}px"></div>\n            <div class="bar-label">Pendientes</div>\n          </div>\n        </div>\n        <div class="stats">\n          <div><strong>${t.total}</strong><span>Total</span></div>\n          <div><strong class="verde">${t.atendidas}</strong><span>Atendidas</span></div>\n          <div><strong>${t.pendientes.length}</strong><span>Pendientes</span></div>\n        </div>\n        <div class="progress"><div class="fill" style="width:${i}%"></div></div>\n        <div class="pct">${i}% atendido</div>\n        <div class="pendientes-lista">\n          <div class="pendientes-title">\n            <span>⏳ Pendientes</span><span class="badge">${d.length}</span>\n          </div>\n          ${u}\n        </div>\n      </article>`;
          })
          .join("");
      })(),
        (function () {
          const a = hoyISO(),
            n = u.filter((e) => !e.fechaLevante),
            o = [...n].sort((e, a) => {
              const n = t.indexOf(e.importancia),
                o = t.indexOf(a.importancia);
              return n !== o ? n - o : e.fechaObs.localeCompare(a.fechaObs);
            }),
            c = t.map((e) => ({
              imp: e,
              count: n.filter((t) => t.importancia === e).length,
            }));
          document.getElementById("toolbar").innerHTML =
            `\n      <span><b>${n.length}</b> pendientes</span><span>·</span>\n      <span><b style="color:var(--alta)">${c[0].count}</b> alta</span><span>·</span>\n      <span><b style="color:#c07c00">${c[1].count}</b> media</span><span>·</span>\n      <span><b style="color:var(--baja)">${c[2].count}</b> baja</span>\n      ${window.__obsRecuperables().length ? `<button type="button" class="recup-btn" title="Pendientes que estaban en este equipo y ya no están en la nube">♻️ Recuperar ${window.__obsRecuperables().length} pendiente(s) de este equipo</button>` : ""}
      ${window.__cruceTracto ? `<span class="cruce-chip">🟡 Cruce con Mantenimiento · Tracto: <b>${n.filter((z) => window.__esCruce(z.placa)).length}</b> de ${n.length} pendientes <button type="button" class="cruce-quitar" title="Quitar filtro de Mantenimiento · Tracto">✕ Quitar</button></span>` : ""}\n      <span class="toolbar-right"><span class="toolbar-hint">💡 Clic en fila para ver detalle</span><button class="btn-export-hist" id="btnExportObs">📊 Exportar Excel</button></span>\n    `;
          const i = document.getElementById("tbody");
          0 === o.length
            ? (i.innerHTML =
                '<tr><td colspan="7"><div class="empty-state">\n        <div class="big-icon">🎉</div>\n        <div class="empty-title">¡No hay pendientes!</div>\n        <div class="empty-sub">Todas las observaciones han sido atendidas.<br>Presiona el botón <b>+</b> para agregar una nueva.</div>\n      </div></td></tr>')
            : (i.innerHTML = o
                .map((t) => {
                  return `<tr data-row-id="${t.id}" class="${window.__esCruce(t.placa) ? "cruce" : ""}">\n          <td class="placa">${t.placa}${window.__esCruce(t.placa) ? ' <span class="cruce-tag" title="Coincide con el filtro de Mantenimiento · Tracto">🚚 Mant.</span>' : ""}</td>\n          <td>${l(t.motivo)}</td>\n          <td><span class="pill ${t.importancia.toLowerCase()}">${t.importancia}</span></td>\n          <td>${r(t.fechaObs)}</td>\n          <td>—</td>\n          <td><span class="estado pend">Pendiente</span></td>\n          <td><div class="acciones-row">\n            <button class="btn-cerrar" data-id="${t.id}">Cerrar</button>\n            <button class="btn-borrar" data-id="${t.id}" title="Eliminar">🗑</button>\n          </div></td>\n        </tr>`;
                })
                .join(""));
        })(),
        A(),
        (function () {
          const e = u.filter((e) => !e.fechaLevante).length;
          document.getElementById("badgePendientes").textContent = e;
        })(),
        f());
    }
    window.__pendRender = () => T();
    function S() {
      if ("undefined" == typeof XLSX)
        return void showToast("Librería Excel no disponible", "error");
      const t = u.filter((e) => !!e.fechaLevante);
      if (0 !== t.length)
        try {
          const a = t
              .sort((e, t) => t.fechaLevante.localeCompare(e.fechaLevante))
              .map((t) => {
                return {
                  Placa: t.placa,
                  Motivo: t.motivo,
                  Descripción: t.descripcion || "",
                  Importancia: t.importancia,
                  "Fecha Observación": r(t.fechaObs),
                  "Fecha Levante Real": r(t.fechaLevante),
                  Estado: "Atendida",
                };
              }),
            n = XLSX.utils.json_to_sheet(a);
          n["!cols"] = [
            { wch: 13 },
            { wch: 32 },
            { wch: 60 },
            { wch: 14 },
            { wch: 18 },
            { wch: 18 },
            { wch: 22 },
          ];
          const o = XLSX.utils.book_new();
          (XLSX.utils.book_append_sheet(o, n, "Historial"),
            XLSX.writeFile(o, `historial_${hoyISO()}.xlsx`),
            (v = new Set(t.map((e) => e.id))),
            A(),
            showToast(
              `📊 Historial exportado (${t.length} registros)`,
              "success",
            ));
        } catch (e) {
          showToast("Error: " + e.message, "error");
        }
      else showToast("No hay historial para exportar", "warn");
    }
    function $(t) {
      const a = u.find((e) => e.id === t);
      if (!a) return;
      const d = !!a.fechaLevante;
      document.getElementById("detTitle").innerHTML =
        `🔍 Detalle de observación <span class="pill ${a.importancia.toLowerCase()}" style="margin-left:auto">${a.importancia}</span>`;
      let v = "";
      v = d
        ? `<div class="det-estado-box ok"><span class="big">✓</span> Atendida el ${r(a.fechaLevante)}</div>`
        : `<div class="det-estado-box pend"><span class="big">⏳</span> Pendiente</div>`;
      const g =
        a.descripcion && a.descripcion.trim()
          ? `<div class="det-desc">${l(a.descripcion)}</div>`
          : '<div class="det-desc empty">Sin descripción adicional</div>';
      document.getElementById("detBody").innerHTML =
        `\n      <div class="det-placa">${a.placa}</div>\n      <div class="det-section"><div class="det-lbl">📌 Motivo</div><div class="det-motivo">${l(a.motivo)}</div></div>\n      <div class="det-section"><div class="det-lbl">📝 Descripción</div>${g}</div>\n      <div class="det-grid">\n        <div class="det-item"><div class="lbl">Importancia</div><div class="val">${a.importancia}</div></div>\n        <div class="det-item"><div class="lbl">Fecha observación</div><div class="val">${r(a.fechaObs)}</div></div>\n        <div class="det-item"><div class="lbl">Levante real</div><div class="val">${d ? r(a.fechaLevante) : "Pendiente"}</div></div>\n      </div>\n      ${v}\n    `;
      const f = document.getElementById("detFooter");
      ((f.innerHTML = d
        ? '<button class="btn-secondary" style="margin-right:auto" onclick="closeDetalleModal()">Cerrar</button>'
        : `\n        <button class="btn-danger" style="margin-right:auto" onclick="pedirEliminar(${a.id}, true)">🗑 Eliminar</button>\n        <button class="btn-secondary" onclick="closeDetalleModal()">Cerrar</button>\n        <button class="btn-primary" onclick="cerrarDesdeModal(${a.id})">✓ Marcar como atendida</button>`),
        document.getElementById("modalDetalle").classList.add("show"));
    }
    function w() {
      document.getElementById("modalDetalle").classList.remove("show");
    }
    function L(e, t) {
      const a = u.find((t) => t.id === e);
      if (!a) return;
      if (a.fechaLevante)
        return void showToast(
          "Las observaciones cerradas no se pueden eliminar",
          "warn",
        );
      ((document.getElementById("confTitle").innerHTML =
        "🗑 Confirmar eliminación"),
        (document.getElementById("confBody").innerHTML =
          `\n      <div class="conf-icon">🗑</div>\n      <div class="conf-title">¿Eliminar esta observación?</div>\n      <div class="conf-sub">Esta acción quitará el registro del sistema.</div>\n      <div class="conf-item">\n        <div class="ci-placa">${a.placa}</div>\n        <div class="ci-motivo">${l(a.motivo)}</div>\n        <div class="ci-meta">${a.importancia} · Pendiente · ${r(a.fechaObs)}</div>\n      </div>\n      <div class="conf-aviso">💡 Puedes deshacer esta acción con <b>Ctrl+Z</b>.</div>\n    `),
        (document.getElementById("btnCancelarConfirm").textContent =
          "Cancelar"));
      const n = document.getElementById("btnConfirmarEliminar");
      ((n.textContent = "🗑 Eliminar"),
        (n.className = "btn-danger"),
        (h = () => {
          const a = u.find((t) => t.id === e);
          a &&
            ((u = u.filter((t) => t.id !== e)),
            g(),
            T(),
            y(),
            t && w(),
            showToast(`🗑 ${a.placa} eliminada · Ctrl+Z para deshacer`));
        }),
        document.getElementById("modalConfirmar").classList.add("show"));
    }
    function C() {
      document.getElementById("modalAgregar").classList.remove("show");
    }
    function N() {
      (document.getElementById("modalConfirmar").classList.remove("show"),
        (h = null));
    }
    function M(e, ...t) {
      const a = Object.keys(e);
      for (const n of t) {
        const t = n.toLowerCase(),
          o = a.find((e) => e.toLowerCase().trim() === t);
        if (o && void 0 !== e[o] && null !== e[o] && "" !== e[o]) return e[o];
      }
    }
    (window.addEventListener("beforeunload", () => {
      (clearTimeout(E), b(null));
    }),
      (window.closeDetalleModal = w),
      (window.cerrarDesdeModal = function (e) {
        const t = u.find((t) => t.id === e);
        t &&
          !t.fechaLevante &&
          ((t.fechaLevante = hoyISO()),
          g(),
          T(),
          y(),
          w(),
          showToast(`✓ ${t.placa} movida al historial`));
      }),
      (window.pedirEliminar = L),
      document
        .getElementById("fabAgregar")
        .addEventListener("click", function () {
          (document.getElementById("formAgregar").reset(),
            (document.getElementById("addFechaObs").value = hoyISO()),
            (document.getElementById("addImportancia").value = "Media"),
            document.getElementById("modalAgregar").classList.add("show"),
            setTimeout(() => document.getElementById("addPlaca").focus(), 100));
        }),
      document.getElementById("btnCloseAgregar").addEventListener("click", C),
      document
        .getElementById("btnCancelarAgregar")
        .addEventListener("click", C),
      document
        .getElementById("btnGuardarNueva")
        .addEventListener("click", () => {
          let e = document
              .getElementById("addPlaca")
              .value.trim()
              .toUpperCase(),
            t = document.getElementById("addMotivo").value.trim(),
            a = document.getElementById("addDescripcion").value.trim(),
            n = document.getElementById("addImportancia").value,
            o = document.getElementById("addFechaObs").value;
          if (e && window.__placaCat && !window.__placaCat(e))
            return (
              showToast(`⚠ La placa ${e} no existe en la lista. Elige una placa de la lista.`, "warn"),
              void document.getElementById("addPlaca").focus()
            );
          e && window.__placaCat && (e = window.__placaCat(e));
          return e
            ? t
              ? void (o
                  ? (u.push({
                      id: d++,
                      placa: e,
                      motivo: t,
                      descripcion: a,
                      importancia: n,
                      fechaObs: o,
                      fechaLevante: null,
                    }),
                    g(),
                    T(),
                    y(),
                    C(),
                    switchView("obs-detalle"),
                    showToast(`✓ Pendiente agregado: ${e}`))
                  : showToast("⚠ Selecciona la fecha", "warn"))
              : (showToast("⚠ Ingresa el motivo", "warn"),
                void document.getElementById("addMotivo").focus())
            : (showToast("⚠ Ingresa la placa", "warn"),
              void document.getElementById("addPlaca").focus());
        }),
      document.getElementById("btnCloseConfirmar").addEventListener("click", N),
      document
        .getElementById("btnCancelarConfirm")
        .addEventListener("click", N),
      document
        .getElementById("btnConfirmarEliminar")
        .addEventListener("click", () => {
          if (h) {
            const e = h;
            ((h = null), e());
          }
          N();
        }),
      document
        .getElementById("modalConfirmar")
        .addEventListener("click", (e) => {
          "modalConfirmar" === e.target.id && N();
        }),
      document.getElementById("cards").addEventListener("click", (e) => {
        const t = e.target.closest(".pendientes-lista li[data-id]");
        if (!t) return;
        const a = Number(t.dataset.id);
        (switchView("obs-detalle"),
          setTimeout(() => {
            const e = document.querySelector(`tr[data-row-id="${a}"]`);
            (e &&
              (e.scrollIntoView({ behavior: "smooth", block: "center" }),
              e.classList.remove("highlight-row"),
              e.offsetWidth,
              e.classList.add("highlight-row"),
              setTimeout(() => e.classList.remove("highlight-row"), 2500)),
              setTimeout(() => $(a), 250));
          }, 60));
      }),
      document.getElementById("tbody").addEventListener("click", (e) => {
        const t = e.target.closest(".btn-cerrar");
        if (t) {
          const e = Number(t.dataset.id),
            a = u.find((t) => t.id === e);
          if (!a || a.fechaLevante) return;
          return (
            (a.fechaLevante = hoyISO()),
            g(),
            T(),
            y(),
            void showToast(`✓ ${a.placa} movida al historial`)
          );
        }
        const a = e.target.closest(".btn-borrar");
        if (a) return void L(Number(a.dataset.id), !1);
        const n = e.target.closest("tr[data-row-id]");
        n && $(Number(n.dataset.rowId));
      }),
      document
        .getElementById("tbodyHistorial")
        .addEventListener("click", (e) => {
          const t = e.target.closest("tr[data-hist-id]");
          t && $(Number(t.dataset.histId));
        }),
      document.getElementById("btnCloseDetalle").addEventListener("click", w),
      document.getElementById("modalDetalle").addEventListener("click", (e) => {
        "modalDetalle" === e.target.id && w();
      }),
      document.getElementById("modalAgregar").addEventListener("click", (e) => {
        "modalAgregar" === e.target.id && C();
      }));
    ((function () {
      try {
        let e = localStorage.getItem(a);
        if (!e) {
          const t = [
            "obs_vehiculares_v9",
            "obs_vehiculares_v8",
            "obs_vehiculares_v7",
            "obs_vehiculares_v6",
            "obs_vehiculares_v5",
            "obs_vehiculares_v4",
            "obs_vehiculares_v3",
          ];
          for (const n of t) {
            const t = localStorage.getItem(n);
            if (t) {
              ((e = t), localStorage.setItem(a, t));
              break;
            }
          }
        }
        if (!e) return !1;
        const t = JSON.parse(e);
        return (
          !(!Array.isArray(t) || !t.length) &&
          ((u = t.map((e) => ({ ...e, descripcion: e.descripcion || "" }))),
          (d = Math.max(0, ...t.map((e) => e.id || 0)) + 1),
          !0)
        );
      } catch (e) {
        return (console.error("Error al cargar", e), !1);
      }
    })() ||
      (u = (function () {
        const e = hoyISO();
        return [
          {
            placa: "VAB-421",
            motivo: "Fuga de aceite en el motor",
            descripcion:
              "Se observa goteo constante de aceite bajo el vehículo cuando está estacionado.",
            importancia: "Alta",
            fechaObs: s(e, -12),
            fechaLevante: s(e, -9),
          },
          {
            placa: "VCD-908",
            motivo: "Frenos delanteros desgastados",
            descripcion:
              "Pastillas de freno delanteras al límite con espesor inferior a 3 mm.",
            importancia: "Alta",
            fechaObs: s(e, -6),
            fechaLevante: null,
          },
          {
            placa: "VEF-233",
            motivo: "Luces traseras inoperativas",
            descripcion:
              "No enciende la luz de freno del lado derecho ni las luces de posición.",
            importancia: "Alta",
            fechaObs: s(e, -2),
            fechaLevante: null,
          },
          {
            placa: "VGH-115",
            motivo: "Neumático con desgaste irregular",
            descripcion: "Neumático delantero derecho con desgaste irregular.",
            importancia: "Media",
            fechaObs: s(e, -20),
            fechaLevante: s(e, -14),
          },
          {
            placa: "VIJ-770",
            motivo: "Limpiaparabrisas deteriorado",
            descripcion: "Plumilla del conductor deja marcas en el parabrisas.",
            importancia: "Media",
            fechaObs: s(e, -15),
            fechaLevante: s(e, -10),
          },
          {
            placa: "VKL-304",
            motivo: "Aire acondicionado sin funcionar",
            descripcion: "El sistema no enfría. Compresor no se activa.",
            importancia: "Media",
            fechaObs: s(e, -9),
            fechaLevante: null,
          },
          {
            placa: "VMN-562",
            motivo: "Golpe leve en puerta derecha",
            descripcion:
              "Abolladura de aproximadamente 10 cm en la puerta delantera derecha.",
            importancia: "Media",
            fechaObs: s(e, -3),
            fechaLevante: null,
          },
          {
            placa: "VOP-881",
            motivo: "Rayón en parachoque trasero",
            descripcion: "Rayón superficial en la esquina posterior izquierda.",
            importancia: "Baja",
            fechaObs: s(e, -25),
            fechaLevante: s(e, -12),
          },
          {
            placa: "VQR-149",
            motivo: "Falta tapizado en asiento",
            descripcion:
              "Falta tapizado del asiento trasero izquierdo por desgaste.",
            importancia: "Baja",
            fechaObs: s(e, -10),
            fechaLevante: null,
          },
          {
            placa: "VST-627",
            motivo: "Ruido leve en la suspensión",
            descripcion: "Ruido tipo golpeteo en la suspensión delantera.",
            importancia: "Baja",
            fechaObs: s(e, -5),
            fechaLevante: null,
          },
        ].map((e) => ({ ...e, id: d++ }));
      })()),
      (m = [JSON.stringify(u)]),
      (p = 0),
      T(),
      (window.__toast = showToast),
      (window.__obsGet = () => u),
      (window.__obsApplyRemote = (e) => {
        ((u = e.map((e) => ({ ...e, descripcion: e.descripcion || "" }))),
          (d = Math.max(0, ...u.map((e) => e.id || 0)) + 1));
        try {
          localStorage.setItem(a, JSON.stringify(u));
        } catch (e) {}
        ((m = [JSON.stringify(u)]), (p = 0), T());
      }),
      (window.__obsAPI = {
        undo: function () {
          p <= 0 ||
            (p--, (u = JSON.parse(m[p])), T(), y(), showToast("Deshacer ✓"));
        },
        redo: function () {
          p >= m.length - 1 ||
            (p++, (u = JSON.parse(m[p])), T(), y(), showToast("Rehacer ✓"));
        },
        save: () => (clearTimeout(E), void b("manual")),
        exportExcel: function () {
          if ("undefined" != typeof XLSX)
            try {
              const t = u.map((t) => ({
                  Placa: t.placa,
                  Motivo: t.motivo,
                  Descripción: t.descripcion || "",
                  Importancia: t.importancia,
                  "Fecha Observación": r(t.fechaObs),
                  "Fecha Levante Real": t.fechaLevante
                    ? r(t.fechaLevante)
                    : "—",
                  Estado: t.fechaLevante ? "Atendida" : "Pendiente",
                })),
                a = XLSX.utils.json_to_sheet(t);
              a["!cols"] = [
                { wch: 13 },
                { wch: 32 },
                { wch: 60 },
                { wch: 14 },
                { wch: 18 },
                { wch: 18 },
                { wch: 12 },
              ];
              const n = XLSX.utils.book_new();
              (XLSX.utils.book_append_sheet(n, a, "Observaciones"),
                XLSX.writeFile(n, `observaciones_${hoyISO()}.xlsx`),
                showToast("📊 Excel exportado correctamente"));
            } catch (e) {
              showToast("Error al exportar: " + e.message, "error");
            }
          else showToast("Librería Excel no disponible", "error");
        },
        exportJSON: function () {
          try {
            const t = u.map((t) => ({
                placa: t.placa,
                motivo: t.motivo,
                descripcion: t.descripcion || "",
                importancia: t.importancia,
                fechaObs: t.fechaObs,
                fechaLevante: t.fechaLevante,
                estado: t.fechaLevante ? "Atendida" : "Pendiente",
              })),
              a = new Blob([JSON.stringify(t, null, 2)], {
                type: "application/json",
              }),
              n = URL.createObjectURL(a),
              o = document.createElement("a");
            ((o.href = n),
              (o.download = `observaciones_${hoyISO()}.json`),
              document.body.appendChild(o),
              o.click(),
              document.body.removeChild(o),
              URL.revokeObjectURL(n),
              showToast("📄 JSON exportado correctamente"));
          } catch (e) {
            showToast("Error al exportar: " + e.message, "error");
          }
        },
        openFile: async (e) => {
          try {
            const t = await e.text(),
              a = JSON.parse(t),
              n = Array.isArray(a) ? a : a.observaciones || [a],
              o = [];
            if (
              (n.forEach((e) => {
                const t = (function (e) {
                  if (!e || "object" != typeof e) return null;
                  const t = String(
                    M(e, "placa", "vehiculo", "patente", "matricula") || "",
                  )
                    .trim()
                    .toUpperCase();
                  if (!t) return null;
                  const a = String(
                      M(e, "motivo", "observacion") || "Sin motivo",
                    ).trim(),
                    n = String(
                      M(
                        e,
                        "descripcion",
                        "descripción",
                        "detalle",
                        "observaciones",
                      ) || "",
                    ).trim();
                  let o = String(
                    M(e, "importancia", "prioridad", "nivel", "criticidad") ||
                      "Media",
                  ).trim();
                  ((o = o.charAt(0).toUpperCase() + o.slice(1).toLowerCase()),
                    ["Alta", "Media", "Baja"].includes(o) || (o = "Media"));
                  const s =
                      i(
                        M(
                          e,
                          "fecha observación",
                          "fecha observacion",
                          "fecha_obs",
                          "fechaobs",
                          "fecha obs",
                          "fechaObs",
                        ),
                      ) || hoyISO(),
                    r =
                      i(
                        M(
                          e,
                          "fecha levante",
                          "fecha levante real",
                          "fecha_levante",
                          "fechalevante",
                          "fecha cierre",
                          "fechacierre",
                          "fechaLevante",
                        ),
                      ) || null;
                  return {
                    id: d++,
                    placa: t,
                    motivo: a,
                    descripcion: n,
                    importancia: o,
                    fechaObs: s,
                    fechaLevante: r,
                  };
                })(e);
                t && o.push(t);
              }),
              !o.length)
            )
              return void showToast(
                "El JSON no contiene datos válidos",
                "warn",
              );
            ((u = o),
              g(),
              T(),
              y(),
              showToast(`📂 ${o.length} observaciones cargadas`, "success"));
          } catch (e) {
            showToast("Error al leer JSON: " + e.message, "error");
          }
        },
        updateButtons: f,
      }));
  })(),
  (function () {
    const e = [
        [
          1,
          "AJF810",
          "KENWORTH",
          "T800",
          "2026-09-30",
          "2026-08-16",
          "2026-07-20",
        ],
        [
          2,
          "C0T930",
          "FREIGHTLINER",
          "M2 112",
          "2026-08-20",
          "2026-02-26",
          "2026-02-24",
        ],
        [3, "D5J763", "FREIGHTLINER", "M2 112", "2026-09-22", "", ""],
        [4, "ANW724", "FREIGHTLINER", "M2 112", "2026-08-25", "2026-08-05", ""],
        [5, "ANW818", "FREIGHTLINER", "M2 112", "2026-10-19", "2026-07-07", ""],
        [
          6,
          "TBA817",
          "MERCEDES BENZ",
          "NEW ACTROS 1845 LS",
          "2026-07-25",
          "2026-03-17",
          "",
        ],
        [
          7,
          "TBA881",
          "MERCEDES BENZ",
          "ACTROS 1845 LS 4X2",
          "2026-10-26",
          "2026-10-13",
          "",
        ],
        [
          8,
          "BNT825",
          "FOTON",
          "BJ4269SNFKB-A4",
          "2026-10-22",
          "",
          "2026-01-06",
        ],
        [
          9,
          "BNT746",
          "FOTON",
          "BJ4269SNFKB-A4",
          "2026-10-12",
          "2026-10-12",
          "2026-05-11",
        ],
        [
          10,
          "BNU748",
          "FOTON",
          "BJ4269SNFKB-A4",
          "2026-10-02",
          "2026-07-31",
          "2026-02-19",
        ],
        [
          11,
          "BNV854",
          "FOTON",
          "BJ4269SNFKB-A4",
          "2026-10-05",
          "",
          "2026-02-10",
        ],
        [
          12,
          "BNY841",
          "FOTON",
          "BJ4269SNFKB-A4",
          "2026-10-24",
          "2026-10-24",
          "2026-07-02",
        ],
        [13, "BRK751", "FOTON", "BJ4269SNFKB-A4", "2026-10-15", "", ""],
        [
          14,
          "BRK717",
          "FOTON",
          "BJ4269SNFKB-A4",
          "2026-10-02",
          "2026-06-01",
          "",
        ],
        [15, "BRK842", "FOTON", "BJ4269SNFKB-A4", "2026-04-22", "", ""],
        [16, "BXA858", "SHACMAN", "SX42594X404T", "2026-03-13", "", ""],
        [
          17,
          "BXA867",
          "SHACMAN",
          "SX42594X404T",
          "2026-01-07",
          "2026-02-03",
          "",
        ],
        [18, "BWZ850", "SHACMAN", "SX42594X404T", "", "", "2026-01-17"],
        [19, "BWZ915", "SHACMAN", "SX42594X404T", "", "2026-10-07", ""],
        [
          20,
          "BTR812",
          "SHACMAN",
          "SX42584Y344C",
          "2026-09-16",
          "2026-06-12",
          "",
        ],
        [
          21,
          "BZV789",
          "SHACMAN",
          "SX42594X4O4T",
          "2026-10-16",
          "2026-03-30",
          "2026-03-06",
        ],
        [
          22,
          "BTA856",
          "FOTON",
          "BJ4269SNFKB-A4",
          "2026-09-17",
          "2026-05-15",
          "2026-09-05",
        ],
        [
          23,
          "CAU930",
          "SHACMAN",
          "SX42594X404T",
          "2026-10-05",
          "2026-10-20",
          "2026-09-14",
        ],
        [
          24,
          "CAU899",
          "SHACMAN",
          "SX42594X404T",
          "2026-10-05",
          "2026-03-13",
          "2026-10-01",
        ],
        [
          25,
          "CAU877",
          "SHACMAN",
          "SX42594X404T",
          "2026-09-04",
          "2026-10-19",
          "2026-06-11",
        ],
        [
          26,
          "CAU868",
          "SHACMAN",
          "SX42594X404T",
          "2026-07-10",
          "",
          "2026-08-19",
        ],
        [
          27,
          "CAU842",
          "SHACMAN",
          "SX42594X404T",
          "2026-09-11",
          "",
          "2026-08-31",
        ],
        [
          28,
          "CAU854",
          "SHACMAN",
          "SX42594X404T",
          "2026-08-31",
          "",
          "2026-09-14",
        ],
        [
          29,
          "CAU785",
          "SHACMAN",
          "SX42594X404T",
          "2026-10-09",
          "",
          "2026-04-27",
        ],
        [
          30,
          "TEJ870",
          "MERCEDES BENZ",
          "NEW ACTROS 2612LS",
          "2026-09-11",
          "2026-06-24",
          "2026-10-06",
        ],
        [
          31,
          "TEK867",
          "MERCEDES BENZ",
          "NEW ACTROS 2651LS",
          "2026-10-26",
          "",
          "2026-09-07",
        ],
        [
          32,
          "TET892",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-10-09",
          "",
          "2026-08-21",
        ],
        [
          33,
          "TET893",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-10-22",
          "2026-09-18",
          "2026-07-04",
        ],
        [
          34,
          "TET886",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-10-07",
          "2026-10-07",
          "2026-01-22",
        ],
        [
          35,
          "TET887",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-04-29",
          "2026-03-27",
          "2026-10-01",
        ],
        [
          36,
          "TET901",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-10-21",
          "2026-08-17",
          "2026-09-18",
        ],
        [
          37,
          "TET927",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-09-05",
          "",
          "2026-04-23",
        ],
        [
          38,
          "TET935",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-09-04",
          "",
          "",
        ],
        [
          39,
          "TET944",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-08-10",
          "",
          "2026-10-13",
        ],
        [
          40,
          "TEU940",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-05-18",
          "2026-04-10",
          "2026-08-03",
        ],
        [
          41,
          "TEU945",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-05-11",
          "",
          "2026-07-01",
        ],
        [
          42,
          "TFK841",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-09-08",
          "2026-06-03",
          "",
        ],
        [
          43,
          "TFK946",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-09-26",
          "",
          "2026-05-12",
        ],
        [
          44,
          "TFK882",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-05-29",
          "2026-02-25",
          "",
        ],
        [
          45,
          "TFK884",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-08-10",
          "",
          "",
        ],
        [
          46,
          "TFK810",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-08-10",
          "",
          "",
        ],
        [
          47,
          "TFJ946",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-09-18",
          "",
          "",
        ],
        [
          48,
          "TFK945",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-09-10",
          "",
          "2026-06-11",
        ],
        [
          49,
          "TFL904",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-06-17",
          "2026-06-17",
          "",
        ],
        [
          50,
          "TFM875",
          "MERCEDES BENZ",
          "NEW ACTROS 2645LS",
          "2026-10-15",
          "",
          "2026-10-16",
        ],
        [51, "CFQ949", "KENWORTH", "T680", "2026-10-26", "", ""],
        [52, "B1L832", "KENWORTH", "T800", "", "", ""],
        [53, "CNM850", "FOTON", "BJ4269SNFCB-49", "2026-09-16", "", ""],
        [54, "T3G745", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [55, "T3G754", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [56, "T3H703", "MERCEDES BENZ", "NEW ACTROS 2651LS", "", "", ""],
        [57, "T3I715", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [58, "T3I716", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [59, "T3I717", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [60, "T3I718", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [61, "T3I775", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [62, "T3I776", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [
          63,
          "T3I796",
          "MERCEDES BENZ",
          "NEW ACTROS 2651LS",
          "2026-10-01",
          "",
          "",
        ],
        [64, "T3J713", "MERCEDES BENZ", "NEW ACTROS 2645LS", "", "", ""],
        [65, "CDF846", "", "", "2026-09-09", "", ""],
        [66, "T9Z957", "MAXUS", "V80", "", "2026-08-29", "2026-02-10"],
        [67, "BFB868", "KIA", "K2500", "", "", "2026-08-31"],
        [68, "BRO718", "FORD", "MAVERICK", "", "", ""],
        [69, "B4M116", "VOLVO", "240GLE", "", "", ""],
        [70, "CMG008", "FORD", "TERRITORY", "", "", ""],
        [71, "BUX756", "FOTON", "BJ2037Y3MDV", "", "2026-03-04", ""],
        [72, "CBP863", "FORD", "F-150", "", "", "2026-01-01"],
        [73, "CNN176", "JEEP", "GRAND CHEROKEE", "", "", ""],
        [74, "TFS942", "MAXUS", "T90", "", "", "2026-05-09"],
        [75, "CME602", "MERCEDES BENZ", "", "", "", ""],
        [76, "CNT295", "MERCEDES BENZ", "", "", "", ""],
        [77, "CTV241", "FORD", "BRONCO", "", "", ""],
        [78, "CUR085", "", "", "", "", ""],
      ],
      t = [
        [1, "TES985", "FAMECA", "STANDARD", "", ""],
        [2, "ANG990", "FAMECA", "STANDARD", "2026-09-05", "2026-10-26"],
        [3, "ANI989", "FAMECA", "STANDARD", "", "2026-10-09"],
        [4, "ASW989", "FAMECA", "STANDARD", "2026-04-21", ""],
        [5, "ASW992", "FAMECA", "STANDARD", "2026-09-18", "2026-09-18"],
        [6, "ASW993", "FAMECA", "STANDARD", "2026-07-07", ""],
        [7, "TLE998", "FAMECA", "STANDARD", "2026-02-19", "2026-02-19"],
        [8, "TLF973", "FAMECA", "STANDARD", "2026-10-07", "2026-10-07"],
        [9, "TMV993", "FAMECA", "STANDARD", "2026-10-07", "2026-06-24"],
        [10, "TMV995", "FAMECA", "STANDARD", "2026-06-17", "2026-06-17"],
        [11, "TMV996", "FAMECA", "STANDARD", "2026-06-11", "2026-06-11"],
        [12, "TMV997", "FAMECA", "STANDARD", "", "2026-07-24"],
        [13, "AUX974", "FAMECA", "STANDARD", "2026-06-04", "2026-06-01"],
        [14, "AUY971", "FAMECA", "STANDARD", "2026-06-04", "2026-01-30"],
        [15, "AUY975", "FAMECA", "STANDARD", "2026-01-05", ""],
        [16, "AUY978", "FAMECA", "STANDARD", "2026-04-14", ""],
        [17, "AUY982", "FAMECA", "STANDARD", "2026-07-31", "2026-07-31"],
        [18, "AUY994", "FAMECA", "STANDARD", "2026-06-04", "2026-03-21"],
        [19, "TLG984", "FAMECA", "STANDARD", "2026-04-10", "2026-07-01"],
        [20, "TMH973", "FAMECA", "STANDARD", "", ""],
        [21, "ATX978", "FAMECA", "STANDARD", "2026-02-19", ""],
        [22, "TJQ982", "FAMECA", "STANDARD", "", ""],
        [23, "TJQ980", "FAMECA", "STANDARD", "2026-10-19", ""],
        [24, "TNI971", "L&S NASSI", "CORTINERO", "2026-09-16", "2026-04-11"],
        [25, "TNI974", "L&S NASSI", "CORTINERO", "", ""],
        [26, "TNI988", "FAMECA", "STANDARD", "", ""],
        [27, "TNI986", "FAMECA", "STANDARD", "", ""],
        [28, "TNP975", "FAMECA", "STANDARD", "2026-04-29", ""],
        [29, "TNP977", "FAMECA", "STANDARD", "2026-06-20", "2026-06-20"],
        [30, "TOC976", "FAMECA", "STANDARD", "2026-10-26", "2026-10-26"],
        [31, "TOC979", "FAMECA", "STANDARD", "2026-09-30", ""],
        [32, "TOC982", "FAMECA", "STANDARD", "2026-04-09", "2026-03-18"],
        [33, "TOC987", "FAMECA", "STANDARD", "2026-10-22", "2026-08-18"],
        [34, "TOC992", "FAMECA", "STANDARD", "2026-10-19", "2026-07-07"],
        [35, "TOL974", "FAMECA", "STANDARD", "2026-01-22", ""],
        [36, "TOL976", "FAMECA", "STANDARD", "2026-09-10", ""],
        [37, "TOL982", "FAMECA", "STANDARD", "2026-09-08", "2026-10-09"],
        [38, "TOL989", "FAMECA", "STANDARD", "2026-05-08", "2026-06-22"],
        [39, "TOM971", "FAMECA", "STANDARD", "2026-06-23", "2026-06-23"],
        [40, "TOF974", "FAMECA", "STANDARD", "2026-02-12", "2026-06-04"],
        [41, "TQI980", "FAMECA", "STANDARD", "", ""],
        [42, "TQJ986", "FAMECA", "STANDARD", "", ""],
        [43, "TQJ988", "FAMECA", "STANDARD", "", ""],
        [44, "TQJ983", "FAMECA", "STANDARD", "", ""],
        [45, "TQI973", "FAMECA", "STANDARD", "", ""],
        [46, "TQJ984", "FAMECA", "STANDARD", "", ""],
        [47, "TQJ989", "FAMECA", "STANDARD", "", ""],
        [48, "TQJ971", "FAMECA", "STANDARD", "", ""],
        [49, "TQI992", "FAMECA", "STANDARD", "", ""],
        [50, "TQI974", "FAMECA", "STANDARD", "2026-10-01", ""],
      ],
      a = {
        engrase: {
          label: "Engrase",
          color: "#f59e0b",
          soft: "#fef3c7",
          regla: "cada 15 días",
          dias: 15,
        },
        frenos: {
          label: "Frenos",
          color: "#e11d48",
          soft: "#ffe4e6",
          regla: "cada 10 meses · color por % de vida",
          meses: 10,
        },
        alineacion: {
          label: "Alineamiento",
          color: "#6366f1",
          soft: "#e0e7ff",
          regla: "cada 60 000 km",
          meses: 8,
          km: 6e4,
        },
      },
      n = {
        vencido: { label: "Vencido" },
        ahora: { label: "Programar ahora" },
        proximo: { label: "Por vencer" },
        aldia: { label: "Al día" },
      },
      o = {
        tracto: ["engrase", "frenos", "alineacion"],
        carreta: ["engrase", "frenos"],
      },
      s = "mantenimiento_tracto_carreta_v1",
      r = [
        "enero",
        "febrero",
        "marzo",
        "abril",
        "mayo",
        "junio",
        "julio",
        "agosto",
        "septiembre",
        "octubre",
        "noviembre",
        "diciembre",
      ];
    function c(e) {
      if (!e) return null;
      const t = e.split("-").map(Number);
      return new Date(t[0], t[1] - 1, t[2]);
    }
    function i(e) {
      const t = (e) => String(e).padStart(2, "0");
      return e.getFullYear() + "-" + t(e.getMonth() + 1) + "-" + t(e.getDate());
    }
    function l(e) {
      if (!e) return "—";
      const t = (e) => String(e).padStart(2, "0");
      return (
        t(e.getDate()) +
        "/" +
        t(e.getMonth() + 1) +
        "/" +
        String(e.getFullYear()).slice(2)
      );
    }
    function d(e, t) {
      const a = e.replace("#", "");
      return `rgba(${parseInt(a.substring(0, 2), 16)},${parseInt(a.substring(2, 4), 16)},${parseInt(a.substring(4, 6), 16)},${t})`;
    }
    function u(e) {
      return String(e).replace(
        /[&<>"']/g,
        (e) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[e],
      );
    }
    const m = {
      hoy: (() => { const _h = new Date(); return new Date(_h.getFullYear(), _h.getMonth(), _h.getDate()); })(),
      tracto: [],
      carreta: [],
      chartTipo: "all",
      filters: {
        tracto: { placa: [], marca: [], estado: [] },
        carreta: { placa: [], marca: [], estado: [] },
      },
      cal: {
        tracto: { tipo: "engrase", y: 0, m: 0, sel: null, row: null },
        carreta: { tipo: "engrase", y: 0, m: 0, sel: null, row: null },
      },
    };
    function p() {
      const _h = new Date();
      m.hoy = new Date(_h.getFullYear(), _h.getMonth(), _h.getDate());
    }
    let h = [],
      v = -1;
    function g() {
      return {
        tracto: JSON.parse(JSON.stringify(e)),
        carreta: JSON.parse(JSON.stringify(t)),
      };
    }
    function f(a) {
      ((e.length = 0),
        a.tracto.forEach((t) => e.push(t)),
        (t.length = 0),
        a.carreta.forEach((e) => t.push(e)),
        p(),
        J());
    }
    function E() {
      (v < h.length - 1 && (h = h.slice(0, v + 1)),
        h.push(g()),
        h.length > 60 ? h.shift() : v++,
        b());
    }
    function b() {
      if (
        !(
          document.querySelector(".sidebar .tab.active")?.dataset?.view || ""
        ).startsWith("mant-")
      )
        return;
      const e = document.getElementById("btnUndo"),
        t = document.getElementById("btnRedo");
      (e && (e.disabled = v <= 0), t && (t.disabled = v >= h.length - 1));
    }
    function y() {
      const a =
        (document.querySelector(".sidebar .tab.active") || {}).dataset?.view ||
        "obs-detalle";
      return {
        version: 1,
        savedAt: new Date().toISOString(),
        corte: i(new Date()),
        tracto: e,
        carreta: t,
        chartTipo: m.chartTipo,
        cal: {
          tracto: {
            tipo: m.cal.tracto.tipo,
            y: m.cal.tracto.y,
            m: m.cal.tracto.m,
          },
          carreta: {
            tipo: m.cal.carreta.tipo,
            y: m.cal.carreta.y,
            m: m.cal.carreta.m,
          },
        },
        activeTab: a,
      };
    }
    let A = null;
    function T(e) {
      try {
        const t = y();
        return (
          localStorage.setItem(s, JSON.stringify(t)),
          e && window.__subir && window.__subir(),
          "auto" === e
            ? showToast("💾 Guardado", "success", 1300)
            : "manual" === e && showToast("💾 Datos guardados", "success", 2e3),
          !0
        );
      } catch (e) {
        return (console.error("Error al guardar:", e), !1);
      }
    }
    function S() {
      (clearTimeout(A), (A = setTimeout(() => T("auto"), 150)));
    }
    function $(e, t) {
      const n = a[t];
      return n.dias
        ? (function (e, t) {
            const a = new Date(e.getTime());
            return (a.setDate(a.getDate() + t), a);
          })(e, n.dias)
        : (function (e, t) {
            const a = new Date(e.getFullYear(), e.getMonth() + t, 1),
              n = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
            return new Date(
              a.getFullYear(),
              a.getMonth(),
              Math.min(e.getDate(), n),
            );
          })(e, n.meses);
    }
    function w(e, t) {
      p();
      const a = o[t];
      return e.map((e) => {
        const n = {
          n: e[0],
          placa: e[1],
          marca: e[2],
          modelo: e[3],
          kind: t,
          mant: {},
          pf: e[4 + a.length],
          ex: e[5 + a.length] && "object" == typeof e[5 + a.length] ? e[5 + a.length] : {},
        };
        return (
          a.forEach((t, a) => {
            const o = c(e[4 + a]);
            n.mant[t] = o
              ? { last: o, next: $(o, t), sinRegistro: !1 }
              : {
                  last: null,
                  next: new Date(m.hoy.getTime()),
                  sinRegistro: !0,
                };
          }),
          KX(n),
          n
        );
      });
    }
    function NK(v) {
      if (v == null || "" === v) return null;
      const r = Math.round(Number(v));
      return isNaN(r) ? null : r;
    }
    function FK(v) {
      return null == v ? "—" : Number(v).toLocaleString("es-PE");
    }
    function KX(n) {
      const x = n.ex || {};
      if (n.mant.frenos) {
        const f = n.mant.frenos;
        ((f.pf = NK(n.pf)), (f.fi = x.fi ? c(x.fi) : null));
      }
      if (n.mant.alineacion) {
        const kb = NK(x.kb),
          ka = NK(x.ka),
          al = n.mant.alineacion;
        Object.assign(al, {
          km: !0,
          kb: kb,
          ka: ka,
          nextKm: null == kb ? null : kb + a.alineacion.km,
          rest: null == kb ? null : kb + a.alineacion.km - (null == ka ? kb : ka),
          next: null,
          sinRegistro: null == kb,
        });
      }
    }
    function XR(h, k) {
      const ix = 5 + o[k].length;
      for (; h.length < ix; ) h.push(h.length === 4 + o[k].length ? null : "");
      return ((h[ix] && "object" == typeof h[ix]) || (h[ix] = {}), h[ix]);
    }
    function L(e) {
      if (e.km)
        return null == e.kb
          ? { key: "ahora", d: 0, km: null }
          : {
              key: e.rest < 0 ? "vencido" : e.rest <= 5e3 ? "proximo" : "aldia",
              d: 0,
              km: e.rest,
            };
      if (null != e.pf)
        return {
          key: e.pf >= 50 ? "aldia" : e.pf >= 20 ? "proximo" : "vencido",
          d: e.next && !e.sinRegistro ? Math.round((e.next - m.hoy) / 864e5) : 0,
          pct: e.pf,
        };
      if (!e.next) return { key: "sin", d: 0 };
      if (e.sinRegistro) return { key: "ahora", d: 0 };
      const t = ((a = m.hoy), (n = e.next), Math.round((n - a) / 864e5));
      var a, n;
      return t < 0
        ? { key: "vencido", d: t }
        : t <= 2
          ? { key: "proximo", d: t }
          : { key: "aldia", d: t };
    }
    function C(e) {
      if (void 0 !== e.km)
        return null == e.km
          ? "sin km base"
          : e.km < 0
            ? "excedido " + FK(-e.km) + " km"
            : "faltan " + FK(e.km) + " km";
      if (null != e.pct) return e.pct + "% de vida";
      return "ahora" === e.key
        ? "programar ya"
        : "sin" === e.key
          ? "sin registro"
          : 0 === e.d
            ? "hoy"
            : e.d < 0
              ? "hace " + -e.d + " d"
              : "en " + e.d + " d";
    }
    function N() {
      ["tracto", "carreta"].forEach((e) => {
        const t = "tracto" === e ? m.tracto : m.carreta,
          n = o[e],
          s = m.chartTipo;
        let r;
        r = "all" === s ? n : -1 !== n.indexOf(s) ? [s] : [];
        let c = 0;
        const i = { aldia: 0, proximo: 0, vencido: 0, ahora: 0 };
        t.forEach((e) => {
          r.forEach((t) => {
            const a = e.mant[t];
            a && (c++, i[L(a).key]++);
          });
        });
        const l = "tracto" === e ? "🚚" : "🚛",
          d = "tracto" === e ? "Tracto" : "Carreta",
          u = "all" === s ? "" : ` · ${a[s].label}`;
        if (0 === c) {
          const t =
            "all" === s
              ? "Sin servicios registrados."
              : `Sin servicios de ${a[s].label.toLowerCase()}.`;
          return void (document.getElementById("chart-" + e).innerHTML =
            `\n          <div class="chart-head"><span class="chart-icon">${l}</span><h3>${d}${u}</h3><span class="chart-total">0 servicios</span></div>\n          <div class="chart-body" style="justify-content:center"><p class="chart-empty">📭 ${t}</p></div>\n        `);
        }
        let p = 0;
        if ("all" === s) {
          let e = 0,
            a = 0;
          (r.forEach((n) => {
            let o = 0,
              s = 0;
            (t.forEach((e) => {
              const t = e.mant[n];
              if (!t) return;
              o++;
              const a = L(t).key;
              ("aldia" !== a && "proximo" !== a) || s++;
            }),
              o > 0 && ((e += (100 * s) / o), a++));
          }),
            (p = a > 0 ? Math.round(e / a) : 0));
        } else {
          const e = i.aldia + i.proximo;
          p = c > 0 ? Math.round((100 * e) / c) : 0;
        }
        let h = 0;
        const v = [];
        [
          { k: "aldia", color: "#16a34a" },
          { k: "proximo", color: "#f59e0b" },
          { k: "vencido", color: "#e11d48" },
          { k: "ahora", color: "#fb7185" },
        ].forEach((e) => {
          const t = i[e.k] || 0,
            a = c ? (t / c) * 360 : 0;
          (a > 0 && v.push(`${e.color} ${h}deg ${h + a}deg`), (h += a));
        });
        const g = `conic-gradient(${v.join(",")})`;
        document.getElementById("chart-" + e).innerHTML =
          `\n        <div class="chart-head"><span class="chart-icon">${l}</span><h3>${d}${u}</h3><span class="chart-total">${c} servicios</span></div>\n        <div class="chart-body">\n          <div class="donut-wrap">\n            <div class="donut" style="background:${g}">\n              <span class="pct">${p}%</span>\n            </div>\n            <div class="donut-label">Cumplimiento</div>\n          </div>\n          <ul class="legend-list">\n            <li><i style="background:#16a34a"></i>Al día <b>${i.aldia}</b></li>\n            <li><i style="background:#f59e0b"></i>Por vencer <b>${i.proximo}</b></li>\n            <li><i style="background:#e11d48"></i>Vencido <b>${i.vencido}</b></li>\n            <li><i style="background:#fb7185"></i>Programar ahora <b>${i.ahora}</b></li>\n          </ul>\n        </div>\n      `;
      });
    }
    function M(e) {
      const t = "tracto" === e ? m.tracto : m.carreta,
        n = m.cal[e].tipo,
        s = document.getElementById("tiposResumen-" + e);
      if (!s) return;
      if (!a[n] || -1 === o[e].indexOf(n)) return void (s.innerHTML = "");
      const r = { vencido: 0, ahora: 0, proximo: 0, aldia: 0 };
      t.forEach((e) => {
        const t = e.mant[n];
        t && r[L(t).key]++;
      });
      const c = a[n],
        i = r.vencido + r.ahora + r.proximo + r.aldia,
        l = (e) => (i ? (r[e] / i) * 100 : 0);
      s.innerHTML = `\n      <div class="card tipo-card">\n        <div class="tipo-head">\n          <div class="tipo-head-left">\n            <span class="dot" style="background:${c.color}"></span>\n            <h3>${c.label} · ${"tracto" === e ? "Tracto" : "Carreta"}</h3>\n          </div>\n          <span class="regla" style="--c:${c.color};--s:${c.soft}">${c.regla}</span>\n        </div>\n        <div class="tipo-nums">\n          <div><b style="color:#be123c">${r.vencido}</b><span>Vencidos</span></div>\n          <div><b style="color:#9f1239">${r.ahora}</b><span>Programar</span></div>\n          <div><b style="color:#b45309">${r.proximo}</b><span>Por vencer</span></div>\n          <div><b style="color:#15803d">${r.aldia}</b><span>Al día</span></div>\n        </div>\n        <div class="hbar">\n          <i style="width:${l("vencido")}%;background:#e11d48"></i>\n          <i style="width:${l("ahora")}%;background:#fb7185"></i>\n          <i style="width:${l("proximo")}%;background:#f59e0b"></i>\n          <i style="width:${l("aldia")}%;background:#16a34a"></i>\n        </div>\n      </div>`;
    }
    function B(e) {
      const t = a[e.tipo];
      return `<div class="alerta-item" data-placa="${e.placa}" data-kind="${e.kind}" data-tipo="${e.tipo}" title="Ver en calendario">\n      <span class="placa">${e.placa}</span>\n      <span class="kind-tag ${e.kind}">${"tracto" === e.kind ? "Tracto" : "Carreta"}</span>\n      <span class="tipo" style="background:${t.soft};color:${t.color}">${t.label}</span>\n      <span class="fecha">${e.m.km ? (null == e.m.kb ? "—" : FK(e.m.nextKm) + " km") : l(e.m.next)}</span>\n      <span class="dias ${e.est.key}">${C(e.est)}</span>\n      <button class="btn-edit" data-placa="${e.placa}" data-kind="${e.kind}" data-tipo="${e.tipo}" title="Actualizar">✏️</button>\n    </div>`;
    }
    function D() {
      p();
      const e = m.tracto.concat(m.carreta),
        t = { vencido: 0, ahora: 0, proximo: 0, aldia: 0 };
      (e.forEach((e) => {
        Object.keys(e.mant).forEach((a) => {
          t[L(e.mant[a]).key]++;
        });
      }),
        (document.getElementById("notaGeneral").innerHTML =
          `⚠ <b>${t.ahora}</b> mantenimiento(s) sin registro previo fueron programados para la fecha de corte (<b>${l(m.hoy)}</b>) y requieren atención inmediata.`));
      const a = [
        { v: e.length, l: "Unidades totales", c: "#2563eb" },
        { v: m.tracto.length, l: "Tractos", c: "#0ea5e9" },
        { v: m.carreta.length, l: "Carretas", c: "#14b8a6" },
        { v: t.vencido, l: "Vencidos", c: "#e11d48" },
        { v: t.ahora, l: "Programar ahora", c: "#9f1239" },
        { v: t.proximo, l: "Por vencer", c: "#f59e0b" },
        { v: t.aldia, l: "Al día", c: "#16a34a" },
      ];
      ((document.getElementById("kpis").innerHTML = a
        .map(
          (e) =>
            `\n      <div class="kpi" style="--c:${e.c}"><div class="val">${e.v}</div><div class="lbl">${e.l}</div></div>`,
        )
        .join("")),
        N(),
        (function () {
          const e = [];
          ["tracto", "carreta"].forEach((t) => {
            ("tracto" === t ? m.tracto : m.carreta).forEach((a) => {
              Object.keys(a.mant).forEach((n) => {
                const o = a.mant[n],
                  s = L(o);
                ("vencido" !== s.key &&
                  "proximo" !== s.key &&
                  "ahora" !== s.key) ||
                  e.push({ kind: t, placa: a.placa, tipo: n, m: o, est: s });
              });
            });
          });
          const t = e.filter(
              (e) => "vencido" === e.est.key || "ahora" === e.est.key,
            ),
            a = e.filter((e) => "proximo" === e.est.key);
          (t.sort((e, t) =>
            "ahora" === e.est.key && "ahora" !== t.est.key
              ? -1
              : "ahora" !== e.est.key && "ahora" === t.est.key
                ? 1
                : e.m.next - t.m.next,
          ),
            a.sort((e, t) => e.m.next - t.m.next),
            (document.getElementById("alertasSub").innerHTML =
              `<b style="color:#be123c">${t.length}</b> urgente(s) · <b style="color:#b45309">${a.length}</b> por vencer`),
            (document.getElementById("alertasGrid").innerHTML =
              `\n      <div class="alerta-col vencidos">\n        <h3>🔴 Vencidos y programar ahora <span class="count">${t.length}</span></h3>\n        ${t.length ? `<div class="alerta-list">${t.map(B).join("")}</div>` : '<p class="alerta-empty">✅ Ningún mantenimiento vencido</p>'}\n      </div>\n      <div class="alerta-col proximos">\n        <h3>🟡 Por vencer <span class="count">${a.length}</span></h3>\n        ${a.length ? `<div class="alerta-list">${a.map(B).join("")}</div>` : '<p class="alerta-empty">✅ Sin vencimientos próximos</p>'}\n      </div>\n    `));
        })());
    }
    function R(e) {
      const t = o[e],
        n = m.cal[e],
        s = document.getElementById("subtabs-" + e);
      ((s.innerHTML = t
        .map((t) => {
          const o = (function (e, t) {
            const a = "tracto" === e ? m.tracto : m.carreta;
            let n = 0;
            return (
              a.forEach((e) => {
                const a = e.mant[t];
                if (!a) return;
                const o = L(a).key;
                ("vencido" !== o && "ahora" !== o && "proximo" !== o) || n++;
              }),
              n
            );
          })(e, t);
          return `<button class="subtab ${n.tipo === t ? "active" : ""}" data-tipo="${t}" style="--c:${a[t].color}">\n        <i></i>${a[t].label}<span class="cnt">${o}</span>\n      </button>`;
        })
        .join("")),
        s.querySelectorAll(".subtab").forEach((t) => {
          t.addEventListener("click", () => {
            const a = t.dataset.tipo;
            n.tipo !== a &&
              ((n.tipo = a),
              (n.sel = null),
              (n.row = null),
              M(e),
              R(e),
              x(e),
              F(e),
              S());
          });
        }));
    }
    window.addEventListener("beforeunload", () => {
      (clearTimeout(A), T(null));
    });
    let I = null;
    function O() {
      I && (I.remove(), (I = null));
    }
    /* --- Lista desplegable escribible de placas (Mantenimiento · Tracto) --- */
    (function () {
      const inp = document.getElementById("buscaPlacaTracto"),
        box = document.getElementById("comboTracto");
      if (!inp || !box) return;
      const lst = box.querySelector(".pc-list");
      let idx = -1;
      const aplicar = () => {
        m.filters.tracto.txt = inp.value;
        x("tracto");
        S();
      };
      const tokens = () => inp.value.split(/[,;\s]+/);
      const pintar = () => {
        const tk = tokens(),
          ult = window.__normPl(tk[tk.length - 1]),
          ya = new Set(tk.slice(0, -1).map(window.__normPl).filter(Boolean)),
          placas = [...new Set((m.tracto || []).map((z) => z.placa))]
            .filter((p) => !ya.has(window.__normPl(p)) && (!ult || window.__normPl(p).includes(ult)))
            .sort((a, b) => String(a).localeCompare(String(b), "es"));
        idx = placas.length ? 0 : -1;
        lst.innerHTML = placas.length
          ? placas.map((p, i) => `<div class="pc-op${i === idx ? " on" : ""}" data-p="${String(p).replace(/"/g, "&quot;")}">${p}</div>`).join("")
          : '<div class="pc-vacio">Sin coincidencias</div>';
        box.classList.add("abierto");
      };
      const elegir = (p) => {
        const tk = tokens();
        tk[tk.length - 1] = p;
        inp.value = tk.filter(Boolean).join(", ") + ", ";
        aplicar();
        pintar();
        inp.focus();
      };
      const cerrar = () => box.classList.remove("abierto");
      inp.addEventListener("focus", pintar);
      inp.addEventListener("input", () => { pintar(); aplicar(); });
      inp.addEventListener("keydown", (ev) => {
        const ops = [...lst.querySelectorAll(".pc-op")];
        if ("ArrowDown" === ev.key || "ArrowUp" === ev.key) {
          if (!box.classList.contains("abierto")) pintar();
          if (!ops.length) return;
          ev.preventDefault();
          idx = (idx + ("ArrowDown" === ev.key ? 1 : -1) + ops.length) % ops.length;
          ops.forEach((o, i) => o.classList.toggle("on", i === idx));
          ops[idx].scrollIntoView({ block: "nearest" });
        } else if ("Enter" === ev.key) {
          ev.preventDefault();
          box.classList.contains("abierto") && ops[idx] ? elegir(ops[idx].dataset.p) : cerrar();
        } else if ("Escape" === ev.key) cerrar();
      });
      lst.addEventListener("mousedown", (ev) => {
        const o = ev.target.closest(".pc-op");
        o && (ev.preventDefault(), elegir(o.dataset.p));
      });
      box.querySelector(".pc-x").addEventListener("click", () => {
        inp.value = "";
        aplicar();
        cerrar();
      });
      document.addEventListener("mousedown", (ev) => {
        box.contains(ev.target) || cerrar();
      });
      // "Ver todas" en Carreta: deja de filtrar por carretas enlazadas
      document.addEventListener("click", (ev) => {
        if (!ev.target.closest(".enl-quitar")) return;
        window.__enlOff = true;
        x("carreta");
      });
      // "Quitar" desde Pendientes: limpia todos los filtros de Mantenimiento · Tracto
      document.addEventListener("click", (ev) => {
        if (!ev.target.closest(".cruce-quitar")) return;
        m.filters.tracto = { placa: [], marca: [], estado: [] };
        inp.value = "";
        x("tracto");
        S();
      });
    })();
    function k(e, t, a) {
      O();
      const o = "tracto" === e ? m.tracto : m.carreta,
        s = m.cal[e].tipo,
        r = (function (e, t) {
          const a = new Set();
          e.forEach((e) => {
            "placa" === t
              ? a.add(e.u.placa)
              : "marca" === t
                ? a.add(e.u.marca || "—")
                : "estado" === t && a.add(e.est.key);
          });
          let n = [...a];
          if ("estado" === t) {
            const e = { aldia: 0, proximo: 1, vencido: 2, ahora: 3 };
            n.sort((t, a) => (e[t] ?? 9) - (e[a] ?? 9));
          } else n.sort((e, t) => String(e).localeCompare(String(t), "es"));
          return n;
        })(
          o.map((e) => ({ u: e, m: e.mant[s], est: L(e.mant[s]) })),
          t,
        ),
        c = m.filters[e][t] || [],
        i = new Set(c.length ? c : r),
        l = document.createElement("div");
      ((l.className = "filter-pop"),
        (l.innerHTML = `\n      <input type="text" class="filter-search" placeholder="Buscar...">\n      <label class="filter-all"><input type="checkbox" class="chk-all" ${i.size === r.length ? "checked" : ""}>(Seleccionar todo)</label>\n      <div class="filter-list">\n        ${r
          .map((e) => {
            const a = ("estado" === t && n[e]?.label) || e;
            return `<label class="filter-item"><input type="checkbox" value="${u(e)}" ${i.has(e) ? "checked" : ""}><span>${u(a)}</span></label>`;
          })
          .join(
            "",
          )}\n      </div>\n      <div class="filter-actions"><button class="filter-clear">Limpiar</button><button class="filter-apply">Aplicar</button></div>\n    `),
        document.body.appendChild(l));
      const d = a.getBoundingClientRect();
      l.style.width = "250px";
      const p = l.offsetHeight;
      let h = Math.min(d.left, window.innerWidth - 250 - 12);
      h < 8 && (h = 8);
      let v = d.bottom + 6;
      (v + p > window.innerHeight - 12 && (v = Math.max(12, d.top - p - 6)),
        (l.style.left = h + "px"),
        (l.style.top = v + "px"));
      const g = l.querySelector(".filter-search");
      (setTimeout(() => g.focus(), 30),
        g.addEventListener("input", () => {
          const e = g.value.toLowerCase();
          l.querySelectorAll(".filter-item").forEach((t) => {
            const a = t.querySelector("span").textContent.toLowerCase();
            t.style.display = a.includes(e) ? "" : "none";
          });
        }));
      const f = l.querySelector(".chk-all"),
        E = [...l.querySelectorAll(".filter-item input[type=checkbox]")];
      (f.addEventListener("change", () => {
        E.forEach((e) => (e.checked = f.checked));
      }),
        E.forEach((e) => {
          e.addEventListener("change", () => {
            f.checked = E.every((e) => e.checked);
          });
        }),
        l.querySelector(".filter-clear").addEventListener("click", () => {
          ((m.filters[e][t] = []), O(), x(e), S());
        }),
        l.querySelector(".filter-apply").addEventListener("click", () => {
          const a = E.filter((e) => e.checked).map((e) => e.value);
          (a.length === r.length || 0 === a.length
            ? (m.filters[e][t] = [])
            : (m.filters[e][t] = a),
            O(),
            x(e),
            S());
        }),
        (I = l));
    }
    function x(e) {
      const t = "tracto" === e ? m.tracto : m.carreta,
        o = m.cal[e],
        s = o.tipo,
        r = a[s],
        c = document.getElementById("tabla-" + e),
        i = document.getElementById("title-" + e),
        d = document.getElementById("sub-" + e),
        u = m.filters[e];
      i.textContent = r.label + " · " + ("tracto" === e ? "Tracto" : "Carreta");
      const p = t.map((e) => ({ u: e, m: e.mant[s], est: L(e.mant[s]) })),
        isA = "alineacion" === s,
        isF = "frenos" === s,
        kf = (z) => (null == z.m.rest ? -1e12 : z.m.rest),
        pff = (z) => (null == z.m.pf ? 1e9 : z.m.pf);
      p.sort((e, t) =>
        isA
          ? kf(e) - kf(t)
          : isF && pff(e) !== pff(t)
            ? pff(e) - pff(t)
            : e.m.sinRegistro && !t.m.sinRegistro
          ? -1
          : !e.m.sinRegistro && t.m.sinRegistro
            ? 1
            : e.m.next - t.m.next,
      );
      let h = 0,
        v = 0,
        g = 0;
      p.forEach((e) => {
        "vencido" === e.est.key
          ? h++
          : "ahora" === e.est.key
            ? v++
            : "proximo" === e.est.key && g++;
      });
      const txtTok = "tracto" === e
          ? String(u.txt || "").split(/[,;\s]+/).map(window.__normPl).filter(Boolean)
          : [],
        f = u.placa.length + u.marca.length + u.estado.length + (txtTok.length ? 1 : 0);
      if ("tracto" === e) {
        const bx = document.getElementById("buscaPlacaTracto");
        bx && document.activeElement !== bx && (bx.value = u.txt || "");
        const cb = document.getElementById("comboTracto");
        cb && cb.classList.toggle("activo", txtTok.length > 0);
      }
      let E = f
        ? `<span class="filtros-chip">· ${f} filtro(s) <button class="clear-all-filters" data-kind="${e}">Limpiar</button></span>`
        : "";
      d.innerHTML = `${t.length} unidades · <b style="color:#be123c">${h}</b> vencidos · <b style="color:#9f1239">${v}</b> programar ahora · <b style="color:#b45309">${g}</b> por vencer ${E}`;
      let b = p;
      (u.placa.length && (b = b.filter((e) => u.placa.includes(e.u.placa))),
        u.marca.length &&
          (b = b.filter((e) => u.marca.includes(e.u.marca || "—"))),
        u.estado.length && (b = b.filter((e) => u.estado.includes(e.est.key))),
        txtTok.length &&
          (b = b.filter((z) => {
            const np = window.__normPl(z.u.placa);
            return txtTok.some((tk) => np.includes(tk));
          })));
      if ("tracto" === e) {
        const prev = window.__cruceTracto ? [...window.__cruceTracto].sort().join(",") : "",
          nuevo = f ? new Set(b.map((z) => window.__normPl(z.u.placa))) : null,
          sig = nuevo ? [...nuevo].sort().join(",") : "";
        (prev !== sig || !!window.__cruceTracto !== !!nuevo) &&
          ((window.__cruceTracto = nuevo), window.__pendRender && window.__pendRender());
        // Carretas enlazadas al tracto seleccionado (clic en fila) o a los tractos filtrados
        const selT = o.row ? [o.row] : f ? b.map((z) => z.u.placa) : null,
          carSet = selT
            ? new Set(selT.flatMap((p) => window.__ENLACES[window.__normPl(p)] || []))
            : null,
          sigE = selT ? selT.map(window.__normPl).sort().join(",") : "",
          prevE = window.__carEnl ? window.__carEnl.sig : "";
        if (sigE !== prevE) {
          window.__carEnl = selT ? { sig: sigE, tractos: selT, carretas: carSet } : null;
          window.__enlOff = false;
          document.getElementById("tabla-carreta") && x("carreta");
        }
      }
      let enlChip = "";
      if ("carreta" === e && window.__carEnl && !window.__enlOff) {
        const ce = window.__carEnl,
          enBase = new Set(t.map((z) => window.__normPl(z.placa))),
          faltan = [...ce.carretas].filter((c) => !enBase.has(c)),
          lt = ce.tractos.length <= 4 ? ce.tractos.join(", ") : ce.tractos.length + " tractos";
        b = b.filter((z) => ce.carretas.has(window.__normPl(z.u.placa)));
        enlChip = `<span class="enl-chip">🔗 Enlazadas a ${lt}: <b>${ce.carretas.size}</b> carreta(s)${faltan.length ? ` · <span class="enl-falta" title="Están en la base de enlaces pero no en la lista de Carreta">no registradas: ${faltan.join(", ")}</span>` : ""} <button type="button" class="enl-quitar">Ver todas</button></span>`;
        d.insertAdjacentHTML("beforeend", enlChip);
      }
      const y = u.placa.length ? " active" : "",
        A = u.marca.length ? " active" : "",
        T = u.estado.length ? " active" : "";
      let S = `<table class="mtab">\n      <thead><tr>\n        <th>#</th>\n        <th>Placa <button class="filter-btn${y}" data-field="placa" title="Filtrar">▾</button></th>\n        <th>Marca / Modelo <button class="filter-btn${A}" data-field="marca" title="Filtrar">▾</button></th>\n        ${isA ? `<th class="th-tipo" style="--c:${r.color}">Km base<small>último alineamiento</small></th><th class="th-tipo" style="--c:${r.color}">Km actual 🔒<small>viene de M. Preventivo</small></th><th class="th-tipo" style="--c:${r.color}">Próximo a<small>${r.regla}</small></th><th>Estado <button class="filter-btn${T}" data-field="estado" title="Filtrar">▾</button></th>` : isF ? `<th class="th-tipo" style="--c:${r.color}">Cambio de pastillas<small>cada 10 meses</small></th><th class="th-tipo" style="--c:${r.color}">Próximo cambio</th><th>Estado · % de vida <button class="filter-btn${T}" data-field="estado" title="Filtrar">▾</button></th><th class="th-tipo" style="--c:${r.color}">Inspección</th>` : `<th class="th-tipo" style="--c:${r.color}">Último ${r.label}<small>${r.regla}</small></th><th class="th-tipo" style="--c:${r.color}">Próximo ${r.label}</th><th>Estado <button class="filter-btn${T}" data-field="estado" title="Filtrar">▾</button></th>`}\n        <th class="th-accion">Acción</th>\n      </tr></thead><tbody>`;
      (b.length
        ? b.forEach((t) => {
            const a = t.u,
              r = t.m,
              c = t.est;
            let i = "";
            ("ahora" === c.key
              ? (i = "row-ahora")
              : "vencido" === c.key && (i = "row-vencido"),
              o.row === a.placa && (i += " row-sel"));
            const d = r.sinRegistro
                ? '<span class="td-fecha sin">sin registro</span>'
                : `<span class="td-fecha">${l(r.last)}</span>`,
              u = `<span class="td-prox prox-${c.key}">${l(r.next)}<small>${C(c)}</small></span>`;
            S += `<tr class="${i}" data-placa="${a.placa}" data-tipo="${s}">\n          <td class="td-n">${a.n}</td>\n          <td class="td-placa">${a.placa}${(() => {
            const L = "tracto" === e ? window.__ENLACES[window.__normPl(a.placa)] : window.__tractosDeCarreta[window.__normPl(a.placa)];
            return L && L.length ? `<small class="enl-tag" title="${"tracto" === e ? "Carreta enlazada" : "Tracto enlazado"}">🔗 ${L.join(", ")}</small>` : "";
          })()}</td>\n          <td class="td-marca"><b>${a.marca || "—"}</b><span>${a.modelo || ""}</span></td>\n          ${isA ? `<td>${null == r.kb ? '<span class="td-fecha sin">sin km base</span>' : `<span class="td-fecha">${FK(r.kb)} km</span>`}${r.last ? `<small class="km-sub">alineado ${l(r.last)}</small>` : ""}</td><td>${(function(){const mp=window.__mpKmDe&&window.__mpKmDe(a.placa);return mp?`<span class="km-mp" title="Viene de M. Preventivo. Para cambiarlo, edita el Km Último en M. Preventivo.">🔒 ${FK(mp.km)} km</span><small class="km-sub">M. Prev. ${mp.fecha||""}</small>`:`<span class="km-mp sin" title="Esta placa no está en M. Preventivo">${null == r.ka ? "—" : "🔒 " + FK(r.ka) + " km"}</span><small class="km-sub">no está en M. Prev.</small>`})()}</td><td><span class="td-prox prox-${c.key}">${null == r.kb ? "—" : FK(r.nextKm) + " km"}<small>${C(c)}</small></span></td><td><span class="st ${c.key}">${n[c.key].label}</span></td>` : isF ? `<td>${d}</td><td><span class="td-prox">${l(r.next)}<small>${r.sinRegistro ? "programar ya" : C({ key: "x", d: Math.round((r.next - m.hoy) / 864e5) })}</small></span></td><td><div class="fr-est">${window.__pctFreno(a, e)}<span class="st ${c.key}">${null == c.pct ? n[c.key].label : c.pct >= 50 ? "Bueno" : c.pct >= 20 ? "Revisar" : "Cambiar"}</span></div></td><td>${r.fi ? `<span class="td-fecha">${l(r.fi)}</span>` : '<span class="td-fecha sin">—</span>'}</td>` : `<td>${d}</td>\n          <td>${u}</td>\n          <td><span class="st ${c.key}">${n[c.key].label}</span></td>`}\n          <td class="td-accion"><button class="btn-edit" data-placa="${a.placa}" data-kind="${e}" data-tipo="${s}" title="Actualizar">✏️</button><button class="btn-del" data-placa="${a.placa}" data-kind="${e}" title="Eliminar unidad">🗑</button></td>\n        </tr>`;
          })
        : (S += `<tr><td colspan="${isA || isF ? 8 : 7}" class="empty-row">${enlChip ? "🔗 Este tracto no tiene carreta enlazada registrada en Carreta." : f ? `🔍 Sin coincidencias. <button class="clear-all-filters" data-kind="${e}">Limpiar filtros</button>` : "Sin registros"}</td></tr>`),
        (S += "</tbody></table>"),
        (c.innerHTML = S));
    }
    function F(e) {
      const t = m.cal[e],
        n = t.tipo,
        o = a[n],
        s = document.getElementById("cal-" + e),
        u = document.getElementById("caldet-" + e),
        p = document.getElementById("calsub-" + e),
        h = "tracto" === e ? m.tracto : m.carreta,
        v = (function (e, t) {
          const a = "tracto" === e ? m.tracto : m.carreta,
            n = [];
          return (
            a.forEach((e) => {
              const a = e.mant[t];
              a &&
                a.next &&
                n.push({
                  date: a.next,
                  placa: e.placa,
                  est: L(a),
                  sinRegistro: a.sinRegistro,
                });
            }),
            n
          );
        })(e, n);
      p.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px"><span class="dot" style="background:${o.color};width:8px;height:8px"></span><b>${o.label}</b> · ${o.regla}</span>`;
      const cdK = s.closest(".card"),
        spK = s.closest(".split");
      (cdK && (cdK.style.display = "none"),
        spK && spK.classList.add("no-cal"));
      if (!0)
        return (
          (s.innerHTML =
            '<p class="det-hint" style="padding:28px 12px;text-align:center">🛞 El alineamiento se controla por <b>kilometraje</b> (cada 60 000 km desde el km base), no por fecha.<br>Revisa la tabla: actualiza el km actual cada 15 días y cambia el km base solo cuando se haga un nuevo alineamiento.</p>'),
          void (u.innerHTML = "")
        );
      let g = null,
        f = null,
        E = null;
      t.row &&
        ((g = h.find((e) => e.placa === t.row) || null),
        g && ((f = g.mant[n]), f ? (E = L(f)) : (g = null)),
        (g && f) || ((t.row = null), (g = null), (f = null), (E = null)));
      let b = null,
        y = null;
      f &&
        (f.next >= m.hoy
          ? ((b = m.hoy), (y = f.next))
          : ((b = f.next), (y = m.hoy)));
      const A = {};
      v.forEach((e) => {
        const t = i(e.date);
        (A[t] = A[t] || []).push(e);
      });
      const T = t.y,
        S = t.m,
        $ = v.filter(
          (e) => e.date.getFullYear() === T && e.date.getMonth() === S,
        ).length,
        w = v.filter(
          (e) =>
            e.date.getFullYear() === T &&
            e.date.getMonth() === S &&
            e.sinRegistro,
        ).length,
        N = (new Date(T, S, 1).getDay() + 6) % 7,
        M = new Date(T, S + 1, 0).getDate(),
        B = new Date(T, S, 0).getDate(),
        D = [];
      for (let e = N; e > 0; e--)
        D.push({
          day: B - e + 1,
          out: !0,
          date: new Date(T, S - 1, B - e + 1),
        });
      for (let e = 1; e <= M; e++)
        D.push({ day: e, out: !1, date: new Date(T, S, e) });
      let R = 1;
      for (; D.length % 7 != 0; )
        D.push({ day: R, out: !0, date: new Date(T, S + 1, R++) });
      const I = i(m.hoy),
        O = D.map((e) => {
          const a = i(e.date),
            n = A[a] || [],
            s = n.length > 0,
            r = n.some((e) => e.sinRegistro),
            c = ["cal-day"],
            l = [];
          (e.out && c.push("out"),
            a === I && c.push("today"),
            s && c.push("has"),
            r && c.push("urgente"),
            t.sel === a && c.push("sel"));
          let u = !1,
            m = !1;
          if (f && !e.out) {
            const t = new Date(
              e.date.getFullYear(),
              e.date.getMonth(),
              e.date.getDate(),
            );
            (t >= b && t <= y && (u = !0),
              (p = t),
              (h = f.next),
              p &&
                h &&
                p.getFullYear() === h.getFullYear() &&
                p.getMonth() === h.getMonth() &&
                p.getDate() === h.getDate() &&
                (m = !0));
          }
          var p, h;
          if (
            (u &&
              (c.push("range"),
              l.push(`background:${d(o.color, 0.13)}`),
              l.push(`border-color:${d(o.color, 0.38)}`)),
            m)
          ) {
            c.push("target");
            const e = l.filter(
              (e) =>
                !e.startsWith("background") && !e.startsWith("border-color"),
            );
            (e.push(`background:${o.color}`),
              e.push(`border-color:${o.color}`),
              e.push(
                `box-shadow:0 0 0 2px #fff, 0 0 0 4px ${d(o.color, 0.45)}`,
              ),
              (l.length = 0),
              l.push(...e));
          }
          const v = l.length ? ` style="${l.join(";")}"` : "",
            g = m ? "#fff" : o.color;
          return `<div class="${c.join(" ")}"${v} data-date="${a}" title="${n.length} servicio(s)">\n        <span class="dn">${e.day}</span>\n        <div class="dots">${s ? `<i style="background:${g}"></i>` : ""}</div>\n      </div>`;
        }).join("");
      let k = "";
      g &&
        f &&
        (k = `<div class="rango-info">\n        <span class="dot" style="background:${o.color}"></span>\n        <span><b>${g.placa}</b> · ${o.label} · rango <b>${l(b)} → ${l(y)}</b></span>\n        <span class="det-est ${E.key}" style="margin-left:4px">${C(E)}</span>\n        <button class="x" data-clear-row="1" title="Quitar selección">×</button>\n      </div>`);
      let x = `<span class="cc" style="--c:${o.color}"><i></i>${o.label} este mes <b>${$}</b></span>`;
      if (
        (w &&
          (x += `<span class="cc" style="background:#fff1f2;border-color:#fecdd3;color:#9f1239"><i style="background:#fb7185"></i>Programar ahora <b>${w}</b></span>`),
        (s.innerHTML = `\n      <div class="cal-head">\n        <button class="cal-nav" data-nav="-1" aria-label="Mes anterior">‹</button>\n        <div class="cal-title">${r[S]} ${T}</div>\n        <button class="cal-nav" data-nav="1" aria-label="Mes siguiente">›</button>\n      </div>\n      ${k}\n      <div class="cal-counts">${x}</div>\n      <div class="cal-grid">${["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((e) => `<div class="cal-dow">${e}</div>`).join("")}</div>\n      <div class="cal-grid" style="margin-top:4px">${O}</div>\n    `),
        t.sel)
      ) {
        const e = (A[t.sel] || []).slice(),
          a = c(t.sel);
        let n = `<div class="det-head">${a.getDate()} de ${r[a.getMonth()]} · ${e.length} servicio(s)</div>`;
        (e.length
          ? (n += e
              .map(
                (e) =>
                  `<div class="det-item"><i style="background:${o.color}"></i><span class="det-placa">${e.placa}</span><span class="det-tipo">${e.sinRegistro ? "sin registro" : "programado"}</span><span class="det-est ${e.est.key}">${C(e.est)}</span></div>`,
              )
              .join(""))
          : (n += `<p class="det-hint">Sin mantenimientos de ${o.label.toLowerCase()} para este día.</p>`),
          (u.innerHTML = n));
      } else if (g && f) {
        const e = f.sinRegistro ? "sin registro previo" : "último " + l(f.last);
        u.innerHTML = `<div class="det-head">${g.placa} · ${o.label}</div><div class="det-item"><i style="background:${o.color}"></i><span class="det-placa">${l(f.next)}</span><span class="det-tipo">${e}</span><span class="det-est ${E.key}">${C(E)}</span></div>`;
      } else
        u.innerHTML =
          '<p class="det-hint">Haz clic en un día para ver el detalle.</p>';
    }
    let _ = { kind: null, placa: null, tipo: null },
      x_ = null;
    function H(e, t, n) {
      _ = { kind: e, placa: t, tipo: n };
      const o = ("tracto" === e ? m.tracto : m.carreta).find(
        (e) => e.placa === t,
      );
      if (!o) return;
      const s = o.mant[n];
      if (!s) return;
      const r = a[n];
      document.getElementById("modal-placa").textContent = t;
      const c = document.getElementById("modal-kind");
      ((c.textContent = "tracto" === e ? "Tracto" : "Carreta"),
        (c.className = "modal-kind" + ("carreta" === e ? " carreta" : "")));
      const d = document.getElementById("modal-tipo");
      ((d.textContent = r.label),
        (d.style.background = r.soft),
        (d.style.color = r.color));
      const u = document.getElementById("modal-current");
      s.sinRegistro
        ? (u.innerHTML = `Último registro: <b style="color:#9f1239">sin registro previo</b> · Próximo programado: <b>${l(s.next)}</b>`)
        : (u.innerHTML = `Último registro: <b>${l(s.last)}</b> · Próximo programado: <b>${l(s.next)}</b>`);
      const p = document.getElementById("modal-fecha");
      p.value = s.last ? i(s.last) : i(m.hoy);
      const h = document.getElementById("modal-hint");
      (s.sinRegistro
        ? ((h.className = "modal-hint warn"),
          (h.innerHTML =
            "⚠ Esta unidad no tiene registro previo. Al guardar, se registrará como su primer mantenimiento."))
        : ((h.className = "modal-hint"),
          (h.innerHTML = `Al guardar, el próximo ${r.label.toLowerCase()} se recalculará automáticamente (${r.regla}).`)),
        document.getElementById("modalActualizar").classList.add("show"),
        setTimeout(() => p.focus(), 120));
      const qA = "alineacion" === n,
        qF = "frenos" === n,
        q = (z) => document.getElementById(z);
      ((q("modal-km").style.display = qA ? "" : "none"),
        (q("modal-insp").style.display = qF ? "" : "none"),
        (q("modal-fecha-lbl").textContent = qA
          ? "Fecha del último alineamiento (opcional)"
          : qF
            ? "Fecha de cambio de pastillas"
            : "Nueva fecha del último mantenimiento"),
        qF && (q("modal-fi").value = s.fi ? i(s.fi) : ""),
        qA &&
          ((q("modal-kb").value = null == s.kb ? "" : s.kb),
          (q("modal-ka").value = null == s.ka ? "" : s.ka),(q("modal-ka").readOnly = true),(q("modal-ka").title = "Viene de M. Preventivo. Se cambia editando el Km Último en M. Preventivo."),
          (p.value = s.last ? i(s.last) : ""),
          (u.innerHTML = `Km base: <b>${null == s.kb ? "sin registro" : FK(s.kb) + " km"}</b> · Km actual: <b>${FK(s.ka)}</b> · Próximo a: <b>${null == s.kb ? "—" : FK(s.nextKm) + " km"}</b>`),
          (h.className = "modal-hint"),
          (h.innerHTML =
            "El próximo alineamiento = km base + 60 000 km. Actualizar el km actual <b>no</b> cambia la base: cambia el km base solo cuando se haga un nuevo alineamiento."),
          setTimeout(() => q("modal-kb").focus(), 130)));
    }
    function P() {
      (document.getElementById("modalActualizar").classList.remove("show"),
        (_ = { kind: null, placa: null, tipo: null }));
    }
    function X() {
      const { kind: n, placa: s, tipo: r } = _;
      if (!n || !s || !r) return;
      const i = document.getElementById("modal-fecha").value;
      if ("alineacion" === r) {
        const kb = NK(document.getElementById("modal-kb").value),
          ka = NK(document.getElementById("modal-ka").value);
        if (null != kb && null != ka && ka < kb && !confirm("El km base es mayor que el km actual que viene de M. Preventivo. ¿Guardar igual?")) return;
      }
      ("alineacion" === r ||
        i ||
        confirm(
          'La fecha está vacía. Se marcará como "Sin registro" (Programar ahora). ¿Continuar?',
        )) &&
        (!(function (n, s, r, i) {
          const d = "tracto" === n ? e : t,
            u = o[n],
            p = u.indexOf(r);
          if (p < 0) return;
          const h = d.find((e) => e[1] === s);
          if (!h) return;
          ((h[4 + p] = i),
            (function (h, n, r) {
              const x = XR(h, n),
                q = (z) => document.getElementById(z);
              ("alineacion" === r &&
                (x.kb = NK(q("modal-kb").value)),
                "frenos" === r && (x.fi = q("modal-fi").value || ""));
            })(h, n, r),
            "tracto" === n
              ? (m.tracto = w(e, "tracto"))
              : (m.carreta = w(t, "carreta")));
          const v = m.cal[n];
          if (v.row === s) {
            const e = ("tracto" === n ? m.tracto : m.carreta).find(
              (e) => e.placa === s,
            );
            e &&
              e.mant[r] &&
              e.mant[r].next &&
              ((v.y = e.mant[r].next.getFullYear()),
              (v.m = e.mant[r].next.getMonth()));
          }
          (D(),
            M(n),
            R(n),
            x(n),
            F(n),
            E(),
            S(),
            "alineacion" === r
              ? showToast(`✅ ${s} · Alineamiento guardado`)
              : i
              ? showToast(`✅ ${s} · ${a[r].label} actualizado a ${l(c(i))}`)
              : showToast(
                  `✅ ${s} · ${a[r].label} borrado (sin registro)`,
                  "warn",
                ));
        })(n, s, r, i),
        P());
    }
    function J() {
      (p(),
        (m.tracto = w(e, "tracto")),
        (m.carreta = w(t, "carreta")),
        D(),
        ["tracto", "carreta"].forEach((e) => {
          (M(e), R(e), x(e), F(e));
        }));
    }
    (document
      .getElementById("chartTipoSelect")
      .addEventListener("change", function () {
        ((m.chartTipo = this.value), N(), S());
      }),
      ["tracto", "carreta"].forEach((e) => {
        document.getElementById("tabla-" + e).addEventListener("click", (t) => {
          const a = t.target.closest(".filter-btn");
          if (a)
            return (
              t.stopPropagation(),
              t.preventDefault(),
              void k(e, a.dataset.field, a)
            );
          const dl = t.target.closest(".btn-del");
          if (dl)
            return (
              t.stopPropagation(),
              void window.__mantDel(dl.dataset.kind, dl.dataset.placa)
            );
          const n = t.target.closest(".btn-edit");
          if (n)
            return (
              t.stopPropagation(),
              void H(n.dataset.kind, n.dataset.placa, n.dataset.tipo)
            );
          const o = t.target.closest("tr[data-placa]");
          if (!o) return;
          const s = o.dataset.placa,
            r = m.cal[e],
            c = ("tracto" === e ? m.tracto : m.carreta).find(
              (e) => e.placa === s,
            );
          if (c) {
            if (r.row === s) r.row = null;
            else {
              r.row = s;
              const e = c.mant[r.tipo];
              (e &&
                e.next &&
                ((r.y = e.next.getFullYear()), (r.m = e.next.getMonth())),
                (r.sel = null));
            }
            (x(e), F(e), S());
          }
        });
      }),
      document.addEventListener("click", (e) => {
        I &&
          (e.target.closest(".filter-pop") ||
            e.target.closest(".filter-btn") ||
            O());
      }),
      document.addEventListener("click", (e) => {
        const t = e.target.closest(".clear-all-filters");
        if (!t) return;
        const a = t.dataset.kind;
        ((m.filters[a] = { placa: [], marca: [], estado: [] }), x(a), S());
      }),
      window.addEventListener(
        "scroll",
        () => {
          I && O();
        },
        !0,
      ),
      window.addEventListener("resize", () => {
        I && O();
      }),
      ["tracto", "carreta"].forEach((e) => {
        const t = document.getElementById("cal-" + e),
          a = m.cal[e];
        t.addEventListener("click", (t) => {
          if (t.target.closest("[data-clear-row]"))
            return ((a.row = null), x(e), F(e), void S());
          const n = t.target.closest("[data-nav]");
          if (n)
            return (
              (a.m += Number(n.dataset.nav)),
              a.m < 0 && ((a.m = 11), a.y--),
              a.m > 11 && ((a.m = 0), a.y++),
              (a.sel = null),
              (a.row = null),
              x(e),
              F(e),
              void S()
            );
          const o = t.target.closest(".cal-day");
          o &&
            !o.classList.contains("out") &&
            ((a.sel = a.sel === o.dataset.date ? null : o.dataset.date), F(e));
        });
      }),
      document.getElementById("alertasGrid").addEventListener("click", (e) => {
        const t = e.target.closest(".btn-edit");
        if (t)
          return (
            e.stopPropagation(),
            void H(t.dataset.kind, t.dataset.placa, t.dataset.tipo)
          );
        const a = e.target.closest(".alerta-item");
        a &&
          (function (e, t, a) {
            switchView("mant-" + e);
            const n = m.cal[e];
            ((n.tipo = a),
              (n.row = t),
              (n.sel = null),
              (m.filters[e] = { placa: [], marca: [], estado: [] }));
            const o = ("tracto" === e ? m.tracto : m.carreta).find(
              (e) => e.placa === t,
            );
            (o &&
              o.mant[a] &&
              o.mant[a].next &&
              ((n.y = o.mant[a].next.getFullYear()),
              (n.m = o.mant[a].next.getMonth())),
              M(e),
              R(e),
              x(e),
              F(e),
              S());
          })(a.dataset.kind, a.dataset.placa, a.dataset.tipo);
      }),
      document
        .getElementById("modalActualizar")
        .addEventListener("click", function (e) {
          e.target === this && P();
        }),
      document.addEventListener("keydown", (e) => {
        ("Escape" === e.key && (P(), O()),
          "Enter" === e.key &&
            document
              .getElementById("modalActualizar")
              .classList.contains("show") &&
            X());
      }),
      (window.closeModal = P),
      (window.setFechaHoy = function () {
        ((document.getElementById("modal-fecha").value = i(m.hoy)),
          (document.getElementById("modal-hint").className = "modal-hint"),
          (document.getElementById("modal-hint").innerHTML =
            "Al guardar, el próximo mantenimiento se recalculará automáticamente."));
      }),
      (window.borrarFechaModal = function () {
        ((document.getElementById("modal-fecha").value = ""),
          (document.getElementById("modal-hint").className = "modal-hint warn"),
          (document.getElementById("modal-hint").innerHTML =
            '⚠ La fecha se ha borrado. Al guardar, la unidad quedará como "Sin registro".'));
      }),
      (window.guardarModal = X));
    (function () {
      const $ = (i) => document.getElementById(i),
        nP = (v) =>
          String(v || "")
            .toUpperCase()
            .replace(/[\s-]/g, "");
      let del = null;
      $("btnConfirmarEliminar").addEventListener(
        "click",
        (ev) => {
          if (!del) return;
          ev.stopImmediatePropagation();
          const f = del;
          del = null;
          $("modalConfirmar").classList.remove("show");
          f();
        },
        !0,
      );
      ["btnCancelarConfirm", "btnCloseConfirmar"].forEach(
        (i) =>
          $(i) &&
          $(i).addEventListener(
            "click",
            () => {
              del = null;
            },
            !0,
          ),
      );
      window.__mantDel = function (k, pl) {
        const arr = "tracto" === k ? e : t,
          ix = arr.findIndex((r) => r[1] === pl);
        if (ix < 0) return;
        const r = arr[ix];
        $("confTitle").textContent = "🗑 Eliminar unidad";
        $("confBody").innerHTML =
          `<p>¿Eliminar la ${"tracto" === k ? "unidad tracto" : "carreta"} <b>${u(pl)}</b> (${u(r[2] || "")} ${u(r[3] || "")}) y todos sus registros de mantenimiento?</p><div class="conf-aviso ok">💡 Puedes deshacer esta acción con <b>Ctrl+Z</b>.</div>`;
        $("btnCancelarConfirm").textContent = "Cancelar";
        const b = $("btnConfirmarEliminar");
        b.textContent = "🗑 Sí, eliminar";
        b.className = "btn-danger";
        del = () => {
          const j = arr.findIndex((x) => x[1] === pl);
          if (j < 0) return;
          arr.splice(j, 1);
          const c = m.cal[k];
          c.row === pl && (c.row = null);
          (J(), E(), S(), showToast(`🗑 ${pl} eliminada`, "success"));
        };
        $("modalConfirmar").classList.add("show");
      };
      let kAdd = "tracto";
      window.__mantAddOpen = function (k) {
        kAdd = k;
        $("formMant").reset();
        $("mantKind").textContent = "tracto" === k ? "Tracto" : "Carreta";
        $("mantAlinRow").style.display = "tracto" === k ? "" : "none";
        $("modalMant").classList.add("show");
        setTimeout(() => $("mPlaca").focus(), 50);
      };
      const cls = () => $("modalMant").classList.remove("show");
      ["btnCloseMant", "btnCancelarMant"].forEach((i) =>
        $(i).addEventListener("click", cls),
      );
      $("modalMant").addEventListener("click", function (ev) {
        ev.target === this && cls();
      });
      $("btnGuardarMant").addEventListener("click", () => {
        const k = kAdd,
          arr = "tracto" === k ? e : t,
          pl = nP($("mPlaca").value);
        if (!pl)
          return (
            showToast("⚠ Ingresa la placa", "warn"),
            void $("mPlaca").focus()
          );
        if (e.concat(t).some((r) => nP(r[1]) === pl))
          return void showToast(`⚠ La placa ${pl} ya existe`, "warn");
        const row = [
          arr.reduce((a, r) => Math.max(a, +r[0] || 0), 0) + 1,
          pl,
          $("mMarca").value.trim().toUpperCase(),
          $("mModelo").value.trim().toUpperCase(),
          $("mEng").value,
          $("mFre").value,
        ];
        "tracto" === k && row.push($("mAli").value);
        const kb0 = NK($("mAliKb").value),
          ka0 = NK((window.__mpKmDe && window.__mpKmDe(pl) || {}).km),
          fi0 = $("mFi").value;
        row.push(null);
        const x0 = {};
        ("tracto" === k && (null != kb0 && (x0.kb = kb0), null != ka0 && (x0.ka = ka0)),
          fi0 && (x0.fi = fi0),
          row.push(x0));
        arr.push(row);
        (J(),
          E(),
          S(),
          cls(),
          showToast(
            `✅ ${pl} agregada a ${"tracto" === k ? "Tracto" : "Carreta"}`,
            "success",
          ));
      });
    })();
    !(function () {
      try {
        const n = localStorage.getItem(s);
        if (!n) return null;
        const o = JSON.parse(n);
        return o && 1 === o.version
          ? (Array.isArray(o.tracto) &&
              ((e.length = 0), o.tracto.forEach((t) => e.push(t))),
            Array.isArray(o.carreta) &&
              ((t.length = 0), o.carreta.forEach((e) => t.push(e))),
            o.chartTipo &&
              ("all" === o.chartTipo || a[o.chartTipo]) &&
              (m.chartTipo = o.chartTipo),
            o.cal &&
              (o.cal.tracto &&
                (m.cal.tracto.tipo = o.cal.tracto.tipo || "engrase"),
              o.cal.carreta &&
                (m.cal.carreta.tipo = o.cal.carreta.tipo || "engrase")),
            (m.cal.tracto.sel = null),
            (m.cal.tracto.row = null),
            (m.cal.carreta.sel = null),
            (m.cal.carreta.row = null),
            o)
          : null;
      } catch (e) {
        return (console.error("Error al cargar:", e), null);
      }
    })();
    (p(),
      (m.cal.tracto.y = m.hoy.getFullYear()),
      (m.cal.tracto.m = m.hoy.getMonth()),
      (m.cal.carreta.y = m.hoy.getFullYear()),
      (m.cal.carreta.m = m.hoy.getMonth()),
      (function () {
        (p(),
          (m.cal.tracto.y = m.hoy.getFullYear()),
          (m.cal.tracto.m = m.hoy.getMonth()),
          (m.cal.carreta.y = m.hoy.getFullYear()),
          (m.cal.carreta.m = m.hoy.getMonth()));
        const e = document.getElementById("chartTipoSelect");
        (e && (e.value = m.chartTipo), J());
      })(),
      (h = [g()]),
      (v = 0),
      b(),
      (window.__mantGet = () => ({ tracto: e, carreta: t })),
      (window.__pfRender = (k) => x(k)),
      (x_ = (k) => x(k)),
      (window.__pfSet = (k, pl, v) => {
        const d = "tracto" === k ? e : t,
          ix = 4 + o[k].length,
          h = d.find((z) => z[1] === pl);
        if (!h) return;
        for (; h.length < ix; ) h.push("");
        h[ix] = v;
        (J(), E(), S());
      }),
      (window.__kmSet = (k, pl, v) => {
        const d = "tracto" === k ? e : t,
          h = d.find((z) => z[1] === pl);
        if (!h) return;
        const x = XR(h, k),
          ka = NK(v);
        if (null != ka && null != NK(x.kb) && ka < NK(x.kb))
          return (
            showToast("⚠ El km actual no puede ser menor que el km base", "warn"),
            void x_(k)
          );
        ((x.ka = ka), J(), E(), S(), showToast(`🛞 ${pl} · km actual ${FK(ka)}`, "success", 1400));
      }),
      // Enlace: el km que se cambia en M. Preventivo pasa al "Km actual" de Alineamiento del tracto
      (window.__kmSetDesdeMP = (pl, v, silencio) => {
        const np = String(pl || "").toUpperCase().replace(/[^A-Z0-9]/g, ""),
          h = e.find((z) => String(z[1] || "").toUpperCase().replace(/[^A-Z0-9]/g, "") === np);
        if (!h) return;
        const x = XR(h, "tracto"),
          ka = NK(v);
        if (null == ka || ka === NK(x.ka)) return;
        ((x.ka = ka), J(), E(), S());
      }),
      // Pasa TODOS los km de M. Preventivo al "Km actual" de Alineamiento (M. Preventivo manda)
      (window.__aliSyncDesdeMP = () => {
        if (window.__RESCATE) return;
        const mp = window.__mpGet && window.__mpGet();
        if (!mp || !Array.isArray(mp.vehicles)) return;
        const nz = (p) => String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        let cambio = false;
        mp.vehicles.forEach((v) => {
          const ka = NK(v.currentKm);
          if (null == ka) return;
          const h = e.find((z) => nz(z[1]) === nz(v.placa));
          if (!h) return;
          const x = XR(h, "tracto");
          NK(x.ka) !== ka && ((x.ka = ka), (cambio = true));
        });
        cambio ? (J(), E(), S()) : J();
      }),
      (window.__mantApplyRemote = (a) => {
        (Array.isArray(a.tracto) &&
          ((e.length = 0), a.tracto.forEach((t) => e.push(t))),
          Array.isArray(a.carreta) &&
            ((t.length = 0), a.carreta.forEach((e) => t.push(e))),
          (m.cal.tracto.sel = null),
          (m.cal.tracto.row = null),
          (m.cal.carreta.sel = null),
          (m.cal.carreta.row = null));
        try {
          localStorage.setItem(s, JSON.stringify(y()));
        } catch (e) {}
        ((h = [g()]), (v = 0), b(), J());
        setTimeout(() => window.__aliSyncDesdeMP && window.__aliSyncDesdeMP(), 0);
      }),
      (window.__mantAPI = {
        undo: function () {
          v > 0 && (v--, f(h[v]), S(), b());
        },
        redo: function () {
          v < h.length - 1 && (v++, f(h[v]), S(), b());
        },
        save: () => (clearTimeout(A), void T("manual")),
        exportExcel: function (kind) {
          try {
            const e = new Date(),
              t = (e) => String(e).padStart(2, "0"),
              s = `${e.getFullYear()}-${t(e.getMonth() + 1)}-${t(e.getDate())}_${t(e.getHours())}${t(e.getMinutes())}`,
              r = [];
            (kind ? m[kind] : m.tracto.concat(m.carreta)).forEach((e) => {
              const t = {
                Flota: "tracto" === e.kind ? "Tracto" : "Carreta",
                N: e.n,
                Placa: e.placa,
                Marca: e.marca || "",
                Modelo: e.modelo || "",
              };
              (o[e.kind].forEach((o) => {
                const s = e.mant[o],
                  r = a[o];
                s &&
                  ((t[`Últ. ${r.label}`] = s.sinRegistro
                    ? "Sin reg."
                    : l(s.last)),
                  (t[`Próx. ${r.label}`] = s.sinRegistro
                    ? "Programar ahora"
                    : l(s.next)),
                  (t[`Estado ${r.label}`] = n[L(s).key].label),
                  s.km &&
                    (delete t[`Próx. ${r.label}`],
                    (t["Km base alineamiento"] = s.kb ?? ""),
                    (t["Km actual"] = s.ka ?? ""),
                    (t["Próx. alineamiento (km)"] = s.nextKm ?? ""),
                    (t["Km restantes"] = s.rest ?? "")),
                  "frenos" === o &&
                    ((t["% vida frenos"] = s.pf ?? ""),
                    (t["Inspección frenos"] = s.fi ? l(s.fi) : "")));
              }),
                r.push(t));
            });
            const c = XLSX.utils.json_to_sheet(r),
              i = XLSX.utils.book_new();
            (XLSX.utils.book_append_sheet(i, c, "Mantenimiento"),
              XLSX.writeFile(i, `mantenimiento_${kind ? kind + "_" : ""}${s}.xlsx`),
              showToast("📊 Excel de mantenimiento generado", "info"));
          } catch (e) {
            (console.error(e),
              showToast("⚠ Error al generar el Excel", "error"));
          }
        },
        exportJSON: function () {
          try {
            const e = y(),
              t = new Blob([JSON.stringify(e, null, 2)], {
                type: "application/json",
              }),
              a = URL.createObjectURL(t),
              n = document.createElement("a"),
              o = new Date(),
              s = (e) => String(e).padStart(2, "0");
            ((n.href = a),
              (n.download = `mantenimiento_${o.getFullYear()}-${s(o.getMonth() + 1)}-${s(o.getDate())}_${s(o.getHours())}${s(o.getMinutes())}.json`),
              document.body.appendChild(n),
              n.click(),
              document.body.removeChild(n),
              URL.revokeObjectURL(a),
              showToast("📥 Respaldo de mantenimiento descargado", "info"));
          } catch (e) {
            (console.error(e), showToast("⚠ Error al descargar JSON", "error"));
          }
        },
        openFile: (a) =>
          (function (a) {
            const n = new FileReader();
            ((n.onload = (a) => {
              try {
                const n = JSON.parse(a.target.result);
                if (
                  !n ||
                  1 !== n.version ||
                  !Array.isArray(n.tracto) ||
                  !Array.isArray(n.carreta)
                )
                  throw new Error("Formato no esperado");
                if (
                  !confirm(
                    `Se van a cargar ${n.tracto.length + n.carreta.length} unidades.\n\n¿Sobrescribir los datos actuales?`,
                  )
                )
                  return;
                ((e.length = 0),
                  n.tracto.forEach((t) => e.push(t)),
                  (t.length = 0),
                  n.carreta.forEach((e) => t.push(e)),
                  (m.filters = {
                    tracto: { placa: [], marca: [], estado: [] },
                    carreta: { placa: [], marca: [], estado: [] },
                  }),
                  p(),
                  (m.cal.tracto.y = m.hoy.getFullYear()),
                  (m.cal.tracto.m = m.hoy.getMonth()),
                  (m.cal.carreta.y = m.hoy.getFullYear()),
                  (m.cal.carreta.m = m.hoy.getMonth()),
                  E(),
                  S(),
                  J(),
                  showToast("📂 Respaldo de mantenimiento cargado", "info"));
              } catch (e) {
                alert("Error al importar: " + e.message);
              }
            }),
              (n.onerror = () => alert("No se pudo leer el archivo")),
              n.readAsText(a));
          })(a),
        updateButtons: b,
      }));
  })(),
  (function () {
    (document.getElementById("btnUndo").addEventListener("click", () => {
      const e = getActiveAPI();
      e && e.undo && e.undo();
    }),
      document.getElementById("btnRedo").addEventListener("click", () => {
        const e = getActiveAPI();
        e && e.redo && e.redo();
      }),
      document.getElementById("btnGuardar")?.addEventListener("click", () => {
        const e = getActiveAPI();
        e && e.save && e.save();
      }));
    (
      document.getElementById("btnAbrirJson")?.addEventListener("click", () => {
        document.getElementById("fileJson").click();
      }),
      document.getElementById("fileJson").addEventListener("change", (e) => {
        const t = e.target.files[0];
        if (!t) return;
        e.target.value = "";
        const a = getActiveAPI();
        a && a.openFile && a.openFile(t);
      }),
      document.addEventListener("keydown", (e) => {
        if ("taller" === getActiveModule()) return;
        if (
          (!e.ctrlKey && !e.metaKey) ||
          "z" !== e.key.toLowerCase() ||
          e.shiftKey
        ) {
          if (
            (e.ctrlKey || e.metaKey) &&
            ("y" === e.key.toLowerCase() ||
              (e.shiftKey && "z" === e.key.toLowerCase()))
          ) {
            e.preventDefault();
            const t = getActiveAPI();
            t && t.redo && t.redo();
          }
        } else {
          e.preventDefault();
          const t = getActiveAPI();
          t && t.undo && t.undo();
        }
      }),
      document.addEventListener("keydown", (e) => {
        // Esc cierra la ventana abierta (usa su botón Cancelar/Cerrar si lo tiene)
        if ("Escape" !== e.key) return;
        const abiertas = [...document.querySelectorAll(".modal-overlay.show")];
        const m = abiertas[abiertas.length - 1];
        if (!m) return;
        const b = m.querySelector('[data-ttclose], .modal-close, [id^="btnClose"], [id^="btnCancelar"], [id$="Cancel"], [id$="Close"]');
        b ? b.click() : m.classList.remove("show");
      }),
      setInterval(() => {
        setCorteToToday();
      }, 6e4));
  })(),
  setCorteToToday(),
  switchView("obs-detalle"),
  (function () {
    let e = !1,
      t = null,
      a = !1;
    const n = () => ({
      obs: window.__obsGet(),
      tracto: window.__mantGet().tracto,
      carreta: window.__mantGet().carreta,
      mPrev10: window.__mpGet && window.__mpGet(),
      equipos: window.__eqGet && window.__eqGet(),
      manoObra: window.__moGet && window.__moGet(),
      tallerTercero: window.__ttGet && window.__ttGet(),
      importes: window.__importes || [],
    });
    window.__payloadNube = n;
    ((window.__subir = function () {
      if (window.__RESCATE) return;
      // No subir nada hasta haber recibido los datos del SERVIDOR de Firebase:
      // así un equipo con datos viejos nunca pisa lo que está en la nube.
      if (!window.__nubeOK) return void ((window.__subirPend = !0), window.__nubeEstado && window.__nubeEstado("espera"));
      window.__nubeEstado && window.__nubeEstado("subiendo");
      // si en 20 s no se confirmó, se avisa y se reintenta (los cambios no se pierden)
      clearTimeout(window.__vigia);
      window.__vigia = setTimeout(() => {
        const el = document.getElementById("nubeEstado");
        if (el && el.dataset.st === "subiendo") { window.__nubeEstado("error"); window.__subirPend = !0; clearTimeout(window.__reintento); window.__reintento = setTimeout(() => window.__subir(), 8000); }
      }, 20000);
      !e &&
        window.NUBE &&
        (clearTimeout(t),
        (t = setTimeout(() => {
          const pl = n();
          Promise.resolve(window.NUBE.subir(pl)).catch(() => {
            // sin conexión: queda pendiente y se reintenta
            window.__subirPend = !0;
            window.__nubeEstado && window.__nubeEstado("error");
            clearTimeout(window.__reintento);
            window.__reintento = setTimeout(() => window.__subir(), 8000);
          });
        }, 60)));
    }),
      (window.__nubeListaServidor = function () {
        if (window.__nubeOK) return;
        window.__nubeOK = !0;
        window.__nubeEstado && window.__nubeEstado("ok");
        window.__subirPend && ((window.__subirPend = !1), window.__subir());
        window.__correrImportacion && window.__correrImportacion();
        window.__correrCorrecciones && window.__correrCorrecciones();
      }),
      (window.nubeVacia = function () {
        window.__quitarCarga && window.__quitarCarga();
        if (window.__RESCATE) return;
        window.__nubeOK = !0;
        window.__subirPend = !1;
        window.NUBE && window.NUBE.subir(n());
      }),
      (window.nubeError = function (e) {
        window.__quitarCarga && window.__quitarCarga();
        window.__nubeEstado && window.__nubeEstado("error");
        (console.warn("Firebase:", e),
          a ||
            ((a = !0),
            window.__toast &&
              window.__toast(
                "☁️ Sin conexión con la nube: se guarda en este equipo",
                "warn",
                3500,
              )));
      }),
      (window.nubeAplicarRemoto = function (t, crudo) {
        window.__quitarCarga && window.__quitarCarga();
        if (window.__RESCATE) { // en modo rescate no se toca nada local: solo se guarda lo que hay en la nube para combinar
          window.__remotoRescate = t;
          window.__rescateActualizar && window.__rescateActualizar();
          return;
        }
        if (t.__semilla) window.__vieneDeSemilla = true;
        const deSemilla = !t.__semilla && window.__vieneDeSemilla;
        !t.__semilla && (window.__vieneDeSemilla = false);
        !t.__semilla && !crudo && !deSemilla && window.__respaldoTotal && window.__respaldoTotal(t);
        !t.__semilla && !crudo && window.__combinar3 && window.__combinar3(t);
        Array.isArray(t.importes) && (window.__importes = t.importes.slice());
        !t.__semilla && t.__baseRemota && (() => { try { localStorage.setItem("sync_base", JSON.stringify(t.__baseRemota)); t.__baseDatos && localStorage.setItem("sync_base_datos", t.__baseDatos); } catch (e) {} })();
        e = !0;
        try {
          const o = JSON.stringify,
            m = window.__mantGet();
          (Array.isArray(t.obs) &&
            o(t.obs) !== o(window.__obsGet()) &&
            (t.__semilla || deSemilla || !t.__primeraSync || window.__obsRespaldar(t.obs), window.__obsApplyRemote(t.obs)),
            (t.tracto || t.carreta) &&
              (o(t.tracto) !== o(m.tracto) || o(t.carreta) !== o(m.carreta)) &&
              window.__mantApplyRemote(t),
            t.mPrev10 &&
              window.__mpApplyRemote &&
              o(t.mPrev10) !== o(window.__mpGet()) &&
              window.__mpApplyRemote(t.mPrev10),
            t.equipos &&
              window.__eqApplyRemote &&
              o(t.equipos) !== o(window.__eqGet()) &&
              window.__eqApplyRemote(t.equipos),
            t.manoObra &&
              window.__moApplyRemote &&
              o(t.manoObra) !== o(window.__moGet()) &&
              window.__moApplyRemote(t.manoObra));
          Array.isArray(t.tallerTercero) &&
            window.__ttApplyRemote &&
            o(t.tallerTercero) !== o(window.__ttGet()) &&
            window.__ttApplyRemote(t.tallerTercero);
        } finally {
          e = !1;
        }
        // Si la nube aún no tiene datos de Taller tercero pero este equipo sí, se suben.
        !Array.isArray(t.tallerTercero) && window.__ttGet && window.__ttGet().length &&
          window.__subir();
      }));
  })());
/* ================================================================
   TALLER · Equipos entregados a conductores + Mano de obra
   Integrado al sistema Control Vehicular (misma nube y diseño)
   ================================================================ */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const toast = (m, t) => (window.__toast ? window.__toast(m, t) : alert(m));
  const subir = () => window.__subir && window.__subir();
  const leer = (k) => {
    try {
      const r = localStorage.getItem(k);
      return r ? JSON.parse(r) : null;
    } catch (e) {
      return null;
    }
  };
  const grabar = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  };

  /* ---------- Confirmación con el modal del sistema ---------- */
  let confirmCb = null;
  function confirmar(titulo, html, textoBtn, cb) {
    $("tConfTitle").textContent = titulo;
    $("tConfBody").innerHTML = html;
    $("tConfOk").textContent = textoBtn || "🗑 Eliminar";
    confirmCb = cb;
    $("tModalConfirm").classList.add("show");
  }
  const cerrarConf = () => {
    $("tModalConfirm").classList.remove("show");
    confirmCb = null;
  };

  /* ================================================================
     1) EQUIPOS ENTREGADOS A CONDUCTORES (BULLTRAC)
     Estado B/R/D · Firmó · Candado por fila · Constancia Word
     ================================================================ */
  const EQ_KEY = "cv_equipos_v1";
  const EQ_DEFECTO = ["Mallas Plásticos", "Soga", "Carpa", "Palos", "Tripley"];
  const ESTADOS = { B: "Bueno", R: "Regular", D: "Para cambio" };
  const EK = ["B", "R", "D"],
    ELET = { B: "B", R: "R", D: "C" };
  /* Cantidades por estado {B,R,D}; compatible con registros antiguos (num + estado) */
  const qty = (v) => {
    if (!v) return { B: "", R: "", D: "" };
    if (v.q) return Object.assign({ B: "", R: "", D: "" }, v.q);
    const o = { B: "", R: "", D: "" };
    if (v.num !== "" && v.num != null) o[v.estado || "B"] = v.num;
    return o;
  };
  const qdesc = (v) => {
    const q = qty(v),
      W = { B: ["bueno", "buenos"], R: ["regular", "regulares"], D: ["para cambio", "para cambio"] },
      p = EK.filter((k) => parseFloat(q[k]) > 0).map((k) => {
        const n = parseFloat(q[k]);
        return n + " " + W[k][n === 1 ? 0 : 1];
      });
    return p.length ? (p.length > 1 ? p.slice(0, -1).join(", ") + " y " + p[p.length - 1] : p[0]) : "—";
  };
  const qtot = (v) => EK.reduce((s, k) => s + (parseFloat(qty(v)[k]) || 0), 0);
  const qtxt = (v) => {
    const q = qty(v),
      t = EK.filter((k) => parseFloat(q[k]) > 0).map((k) => q[k] + ELET[k]);
    return t.length ? t.join(" ") : "0";
  };
  const nid = () =>
    "it_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const filaVacia = () => ({
    conductor: "",
    tracto: "",
    carreta: "",
    firmado: false,
    locked: false,
    vals: {},
  });
  const eqVacio = () => ({
    items: EQ_DEFECTO.map((n) => ({ id: nid(), name: n })),
    rows: [filaVacia()],
  });
  let eq =
    leer(EQ_KEY) ||
    leer("control-conductores-v5") ||
    leer("control-conductores-v1") ||
    eqVacio();
  if (!Array.isArray(eq.items)) eq = eqVacio();
  if (!Array.isArray(eq.rows)) eq.rows = [];
  let eqFiltro = "";

  let tEq = null;
  function eqGuardar(inmediato) {
    clearTimeout(tEq);
    const f = () => {
      grabar(EQ_KEY, eq);
      subir();
    };
    inmediato ? f() : (tEq = setTimeout(f, 500));
  }

  function eqKpis() {
    let marcados = 0,
      unidades = 0,
      firm = 0,
      lock = 0;
    eq.rows.forEach((r) => {
      if (r.firmado) firm++;
      if (r.locked) lock++;
      eq.items.forEach((it) => {
        const v = r.vals && r.vals[it.id];
        if (v && v.chk) {
          marcados++;
          unidades += qtot(v);
        }
      });
    });
    $("eqKpis").innerHTML = [
      ["👤", eq.rows.length, "Conductores", "#2563eb"],
      ["🧰", eq.items.length, "Elementos", "#6366f1"],
      ["✅", marcados, "Entregas marcadas", "#16a34a"],
      ["📦", unidades, "Unidades entregadas", "#f59e0b"],
      ["✍️", firm + " / " + eq.rows.length, "Firmaron", "#0ea5e9"],
      ["🔒", lock, "Filas bloqueadas", "#d97706"],
    ]
      .map(
        ([i, v, l, c]) =>
          `<div class="kpi" style="--c:${c}"><div class="val">${v}</div><div class="lbl">${i} ${l}</div></div>`,
      )
      .join("");
    const b = $("badgeEquipos");
    if (b) b.textContent = eq.rows.length;
  }

  function eqRender() {
    $("eqHead").innerHTML =
      `<tr><th class="t-idx">#</th><th>Conductor</th><th>Placa tracto</th><th>Placa carreta</th>${eq.items.map((it) => `<th class="t-item"><span>${esc(it.name)}</span><button class="t-delcol" data-delcol="${it.id}" title="Eliminar columna">✕</button></th>`).join("")}<th class="t-firm">Firmó</th><th class="t-acc eq-acc">Acción</th></tr>`;
    const q = eqFiltro.trim().toUpperCase();
    let body = "",
      vis = 0;
    eq.rows.forEach((r, i) => {
      if (
        q &&
        !(r.conductor + " " + r.tracto + " " + r.carreta)
          .toUpperCase()
          .includes(q)
      )
        return;
      vis++;
      const L = !!r.locked,
        ro = L ? "readonly" : "";
      body += `<tr data-i="${i}" class="${L ? "row-locked" : ""}"><td class="t-idx">${i + 1}</td>
        <td><input class="t-in" data-f="conductor" value="${esc(r.conductor)}" placeholder="Nombre del conductor" ${ro}></td>
        <td><input class="t-in t-up" data-f="tracto" value="${esc(r.tracto)}" placeholder="Placa tracto" ${ro}></td>
        <td><input class="t-in t-up" data-f="carreta" value="${esc(r.carreta)}" placeholder="Placa carreta" ${ro}></td>
        ${eq.items
          .map((it) => {
            const v = (r.vals && r.vals[it.id]) || {},
              on = !!v.chk,
              q = qty(v),
              dis = !on || L ? "disabled" : "";
            return `<td class="t-item"><label class="t-chk"><input type="checkbox" data-chk="${it.id}" ${on ? "checked" : ""} ${L ? "disabled" : ""}><span></span></label><span class="t-q">${EK.map((k) => `<label class="t-qb est-${k}" title="${ESTADOS[k]}"><small>${ELET[k]}</small><input type="number" min="0" class="t-num" data-q="${it.id}" data-k="${k}" value="${on ? esc(q[k] ?? "") : ""}" placeholder="0" ${dis}></label>`).join("")}</span><span class="p-only">${on ? "☑ " + esc(qtxt(v)) : "☐"}</span></td>`;
          })
          .join("")}
        <td class="t-firm"><label class="t-chk t-chk-firm"><input type="checkbox" data-firm="1" ${r.firmado ? "checked" : ""} ${L ? "disabled" : ""}><span></span></label><span class="p-only">${r.firmado ? "☑ Sí" : "☐ No"}</span></td>
        <td class="t-acc eq-acc"><button class="eq-word" data-word="${i}" title="Generar constancia de entrega en Word">📄 Word</button><button class="eq-lock ${L ? "locked" : ""}" data-lock="${i}" title="${L ? "Desbloquear" : "Bloquear"} esta fila">${L ? "🔓" : "🔒"}</button>${L ? "" : `<button class="t-delrow" data-delrow="${i}" title="Eliminar fila">🗑</button>`}</td></tr>`;
    });
    if (!vis)
      body = `<tr><td colspan="${6 + eq.items.length}" class="t-empty">${q ? "Sin resultados para la búsqueda." : "Sin conductores registrados. Usa “+ Agregar conductor”."}</td></tr>`;
    $("eqBody").innerHTML = body;
    $("eqSub").innerHTML =
      `<b>${eq.rows.length}</b> conductores · <b>${eq.items.length}</b> elementos`;
    eqKpis();
  }

  function eqInit() {
    $("eqBuscar").addEventListener("input", (e) => {
      eqFiltro = e.target.value;
      eqRender();
    });
    $("eqAddRow").addEventListener("click", () => {
      eq.rows.push(filaVacia());
      eqFiltro = "";
      $("eqBuscar").value = "";
      eqRender();
      eqGuardar(true);
      const ins = $("eqBody").querySelectorAll('input[data-f="conductor"]');
      ins.length && ins[ins.length - 1].focus();
    });
    $("eqAddCol").addEventListener("click", () => {
      $("eqColNombre").value = "";
      $("tModalCol").classList.add("show");
      setTimeout(
        () =>
          $("tModalCol").classList.contains("show") && $("eqColNombre").focus(),
        60,
      );
    });
    const agregarCol = () => {
      const n = $("eqColNombre").value.trim();
      if (!n) {
        toast("Debes escribir un nombre", "error");
        $("eqColNombre").focus();
        return;
      }
      eq.items.push({ id: nid(), name: n });
      $("tModalCol").classList.remove("show");
      eqRender();
      eqGuardar(true);
      toast("Columna agregada: " + n, "info");
    };
    $("eqColOk").addEventListener("click", agregarCol);
    $("eqColNombre").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        agregarCol();
      }
    });
    $("eqGuardar").addEventListener("click", () => {
      eqGuardar(true);
      toast("Datos guardados ✔");
    });
    $("eqCsv").addEventListener("click", eqExcel);
    $("eqPrint").addEventListener("click", () => {
      eqRender();
      document.body.classList.add("print-eq");
      setTimeout(() => {
        window.print();
        document.body.classList.remove("print-eq");
      }, 60);
    });
    $("eqClear").addEventListener("click", () =>
      confirmar(
        "🗑 Limpiar todo",
        "¿Borrar <b>TODOS</b> los conductores, columnas y registros de equipos?<br><br>Esta acción no se puede deshacer.",
        "🗑 Borrar todo",
        () => {
          eq = eqVacio();
          eqRender();
          eqGuardar(true);
          toast("Todo borrado", "error");
        },
      ),
    );

    const tb = $("eqTabla");
    const fila = (t) => {
      const tr = t.closest("tr[data-i]");
      return tr ? [tr, eq.rows[+tr.dataset.i]] : [null, null];
    };
    tb.addEventListener("input", (e) => {
      const t = e.target,
        [tr, r] = fila(t);
      if (!r || r.locked) return;
      if (t.dataset.f) {
        if (t.classList.contains("t-up")) {
          const p = t.selectionStart;
          t.value = t.value.toUpperCase();
          t.setSelectionRange(p, p);
        }
        r[t.dataset.f] = t.value;
      } else if (t.dataset.q) {
        r.vals = r.vals || {};
        const v = (r.vals[t.dataset.q] = r.vals[t.dataset.q] || { chk: true }),
          q = qty(v);
        q[t.dataset.k] = t.value;
        v.q = q;
        v.num = String(qtot(v));
        delete v.estado;
        eqKpis();
      }
      eqGuardar();
    });
    tb.addEventListener("change", (e) => {
      const t = e.target,
        [tr, r] = fila(t);
      if (!r || r.locked) return;
      r.vals = r.vals || {};
      if (t.dataset.chk) {
        const id = t.dataset.chk,
          ins = [...tr.querySelectorAll(`input[data-q="${id}"]`)],
          q = {};
        ins.forEach((n) => {
          n.disabled = !t.checked;
          if (!t.checked) n.value = "";
          q[n.dataset.k] = n.value;
        });
        r.vals[id] = { chk: t.checked, q };
        r.vals[id].num = String(qtot(r.vals[id]));
        if (t.checked && ins[0]) {
          ins[0].focus();
          ins[0].select();
        }
        eqKpis();
      } else if (t.dataset.est) {
        (r.vals[t.dataset.est] = r.vals[t.dataset.est] || {
          chk: true,
          num: "",
        }).estado = t.value;
        t.className = "t-est est-" + t.value;
      } else if (t.dataset.firm) {
        r.firmado = t.checked;
        eqKpis();
      } else return;
      eqGuardar();
    });
    tb.addEventListener("click", (e) => {
      const dr = e.target.closest("[data-delrow]"),
        dc = e.target.closest("[data-delcol]"),
        lk = e.target.closest("[data-lock]"),
        wd = e.target.closest("[data-word]");
      if (lk) {
        const r = eq.rows[+lk.dataset.lock];
        r.locked = !r.locked;
        eqRender();
        eqGuardar(true);
        toast(
          r.locked ? "🔒 Fila bloqueada" : "🔓 Fila desbloqueada",
          r.locked ? "warn" : "info",
        );
      } else if (wd) eqWord(+wd.dataset.word);
      else if (dr) {
        const i = +dr.dataset.delrow,
          r = eq.rows[i];
        if (r.locked) return;
        confirmar(
          "🗑 Eliminar fila",
          `¿Eliminar la fila <b>#${i + 1}</b>${r.conductor ? " de <b>" + esc(r.conductor) + "</b>" : ""}?`,
          "🗑 Eliminar",
          () => {
            eq.rows.splice(i, 1);
            eqRender();
            eqGuardar(true);
            toast("Fila eliminada", "warn");
          },
        );
      } else if (dc) {
        const it = eq.items.find((x) => x.id === dc.dataset.delcol);
        if (!it) return;
        confirmar(
          "🗑 Eliminar columna",
          `¿Eliminar la columna <b>${esc(it.name)}</b> de todos los conductores?`,
          "🗑 Eliminar",
          () => {
            eq.items = eq.items.filter((x) => x.id !== it.id);
            eq.rows.forEach((r) => r.vals && delete r.vals[it.id]);
            eqRender();
            eqGuardar(true);
            toast("Columna eliminada", "warn");
          },
        );
      }
    });
    eqRender();
  }

  async function eqExcel() {
    await (window.__cargarXLSX ? window.__cargarXLSX() : Promise.resolve());
    if (!window.XLSX) return toast("No se pudo cargar la librería de Excel. Revisa tu conexión.", "error");
    const cab = ["#", "Conductor", "Placa Tracto", "Placa Carreta"];
    eq.items.forEach((i) =>
      cab.push(
        i.name + " (Entregado)",
        i.name + " (Bueno)",
        i.name + " (Regular)",
        i.name + " (Para cambio)",
        i.name + " (Total)",
      ),
    );
    cab.push("Firmó");
    const L = [cab];
    eq.rows.forEach((r, i) => {
      const f = [i + 1, r.conductor || "", r.tracto || "", r.carreta || ""];
      eq.items.forEach((it) => {
        const v = (r.vals && r.vals[it.id]) || {};
        f.push(
          v.chk ? "Sí" : "No",
          ...(v.chk
            ? [...EK.map((k) => Number(qty(v)[k]) || 0), Number(qtot(v)) || 0]
            : ["", "", "", ""]),
        );
      });
      f.push(r.firmado ? "Sí" : "No");
      L.push(f);
    });
    const ws = XLSX.utils.aoa_to_sheet(L);
    ws["!cols"] = cab.map((h, i) => ({ wch: i === 0 ? 5 : i === 1 ? 30 : i < 4 ? 14 : Math.max(10, Math.min(28, String(h).length + 2)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Control conductores");
    XLSX.writeFile(wb, "control_conductores_" + new Date().toISOString().slice(0, 10) + ".xlsx");
    toast("Excel descargado 📊", "info");
  }

  /* ---------- Constancia de entrega en Word ---------- */
  function eqWord(i) {
    const r = eq.rows[i];
    if (!r) return;
    const conductor = (r.conductor || "").trim(),
      tracto = (r.tracto || "").trim(),
      carreta = (r.carreta || "").trim();
    if (!conductor) {
      toast("Escribe primero el nombre del conductor", "error");
      const inp = $("eqBody").querySelector(
        `tr[data-i="${i}"] input[data-f="conductor"]`,
      );
      inp && !r.locked && inp.focus();
      return;
    }
    const ent = [];
    eq.items.forEach((it) => {
      const v = r.vals && r.vals[it.id];
      if (v && v.chk)
        ent.push({ nombre: it.name, desc: qdesc(v), tot: qtot(v) });
    });
    const fecha = new Date().toLocaleDateString("es-PE", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
    const filas = ent.length
      ? ent
          .map(
            (it, k) =>
              `<tr><td class="c">${k + 1}</td><td>${esc(it.nombre)}</td><td>${esc(it.desc)}</td><td class="c"><b>${it.tot}</b></td></tr>`,
          )
          .join("")
      : `<tr><td colspan="4" class="c vacio">No se registraron elementos entregados.</td></tr>`;
    const P =
      'style="margin:0; mso-margin-top-alt:0; mso-margin-bottom-alt:0; mso-para-margin-top:0; mso-para-margin-bottom:0; line-height:1.2;"';
    const F = (sz, extra) =>
      `style="margin:0; mso-margin-top-alt:0; mso-margin-bottom-alt:0; mso-para-margin-top:0; mso-para-margin-bottom:0; line-height:1.1; font-size:${sz}; ${extra} font-family:Calibri, sans-serif;"`;
    const doc = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Constancia de Entrega</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>@page{size:21cm 29.7cm;margin:2cm}body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000;margin:0}table{border-collapse:collapse;width:100%}td,th{vertical-align:middle}
.emp{font-size:22pt;font-weight:900;letter-spacing:1px;font-family:Arial,sans-serif}.fecha{text-align:right;font-size:10pt}
.titulo{margin-top:50px;text-align:center;font-size:16pt;font-weight:bold;letter-spacing:1.5px}.subtitulo{text-align:center;font-size:10pt;color:#444;margin-top:5px;margin-bottom:30px}
.intro{font-size:11pt;text-align:justify;line-height:1.5;margin-bottom:25px}.datos-tabla{margin-bottom:15px}.datos-tabla td{border:1px solid #888;padding:8px 10px;font-size:10.5pt}.datos-lbl{background:#f3f4f6;font-weight:bold;width:25%}
.items-tabla th{border:1px solid #888;padding:8px;font-size:9.5pt}.items-header-full{background:#1e293b;color:#fff;text-align:left;font-weight:bold;text-transform:uppercase;letter-spacing:1px}.items-cols{background:#f3f4f6;text-transform:uppercase;text-align:center}.items-tabla td{border:1px solid #888;padding:8px;font-size:10.5pt}.c{text-align:center}.vacio{color:#666;font-style:italic}</style></head><body>
<table><tr><td valign="middle"><div class="emp">BULLTRAC</div></td><td class="fecha" valign="middle">Fecha: ${esc(fecha)}</td></tr></table>
<div class="titulo">CONSTANCIA DE ENTREGA</div><div class="subtitulo">Documento de control de entrega de elementos al conductor</div>
<p class="intro">Por medio de la presente se hace constar que el(la) conductor(a) que se identifica a continuación ha recibido de esta empresa los elementos detallados en el presente documento, los cuales quedan bajo su responsabilidad y custodia durante la prestación del servicio.</p>
<table class="datos-tabla"><tr><td class="datos-lbl"><p ${P}>Conductor</p></td><td><p ${P}>${esc(conductor)}</p></td></tr><tr><td class="datos-lbl"><p ${P}>Placa Tracto</p></td><td><p ${P}>${esc(tracto || "—")}</p></td></tr><tr><td class="datos-lbl"><p ${P}>Placa Carreta</p></td><td><p ${P}>${esc(carreta || "—")}</p></td></tr></table>
<table class="items-tabla"><tr><th colspan="4" class="items-header-full">ELEMENTOS ENTREGADOS</th></tr><tr class="items-cols"><th style="width:7%;">N°</th><th style="width:30%;">ELEMENTO</th><th style="width:48%;">DESCRIPCIÓN (ESTADO)</th><th style="width:15%;">TOTAL</th></tr>${filas}</table>
<br><br><br><br><br>
<table border="0" cellpadding="0" cellspacing="0" style="width:100%;"><tr><td width="50%" align="center" valign="middle"><p ${F("11.0pt", "font-weight:bold;")}>José Lizarzaburu</p><p ${F("8.5pt", "text-transform:uppercase;")}>ENTREGADO POR</p></td><td width="50%" align="center" valign="middle"><p ${F("11.0pt", "font-weight:bold;")}>${esc(conductor)}</p><p ${F("8.5pt", "text-transform:uppercase;")}>RECIBIDO POR (CONDUCTOR)</p></td></tr></table>
</body></html>`;
    const blob = new Blob(["﻿", doc], { type: "application/msword" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download =
      "Constancia_Entrega_" +
      conductor
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-zA-Z0-9]+/g, "_") +
      ".doc";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Constancia Word generada 📄", "info");
  }
  /* ================================================================
     2) MANO DE OBRA (registro de trabajos por mes)
     ================================================================ */
  const MO_KEY = "cv_mano_obra_v1",
    MO_LEGACY = "taller_trabajos_v2";
  const PEOPLE = [
    { id: "jhosmi", name: "Jhosmy Guerra", role: "Divemotor", color: "#6366f1", sueldo: 2600, mon: "USD", igv: true },
    { id: "david", name: "David Zambrano", role: "Lavador", color: "#0ea5e9", sueldo: 1350, mon: "PEN" },
    { id: "chamo", name: "Darvin Martínez", role: "Lavador", color: "#10b981", sueldo: 1353, mon: "PEN" },
    { id: "jcueva", name: "Jhonatan Cueva", role: "Mecánico", color: "#ef4444", sueldo: 2200, mon: "PEN" },
    { id: "jrodriguez", name: "Juan Rodríguez", role: "Mecánico", color: "#8b5cf6", sueldo: 2323, mon: "PEN" },
    { id: "lvalderrama", name: "Luis Valderrama", role: "Mecánico", color: "#14b8a6", sueldo: 1950, mon: "PEN" },
    { id: "mecanicos", name: "Mecánicos (registros anteriores)", role: "Mecánicos", color: "#94a3b8", sueldo: 2353.33, mon: "PEN", legacy: true },
  ];
  /* El grupo "Mecánicos" antiguo solo se muestra si el mes tiene trabajos registrados en él */
  const VIS = () => PEOPLE.filter((p) => {
    if (!p.legacy) return true;
    const per = mo.periods[moKey], d = per && per.people && per.people[p.id];
    return !!(d && d.rows && d.rows.length);
  });
  /* Configuración de costo/hora: horario 8:30–18:00, 1 h de almuerzo */
  const CFG_DEF = { ent: "08:30", sal: "18:00", alm: 1, sab: 1, sEnt: "08:30", sSal: "13:30", tc: 3.39, igv: 18, sueldos: {} };
  const hNum = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return (h || 0) + (m || 0) / 60; };
  function moCfg() {
    mo.cfg = Object.assign({}, CFG_DEF, mo.cfg || {});
    if (mo.cfg.v !== 2) { Object.assign(mo.cfg, { sab: 1, sEnt: "08:30", sSal: "13:30", v: 2 }); delete mo.cfg.dsem; delete mo.cfg.diasOv; }
    mo.cfg.sueldos = mo.cfg.sueldos || {};
    PEOPLE.forEach((p) => { if (typeof mo.cfg.sueldos[p.id] !== "number") mo.cfg.sueldos[p.id] = p.sueldo; });
    return mo.cfg;
  }
  const hDia = () => { const c = moCfg(); return Math.max(0, hNum(c.sal) - hNum(c.ent) - (parseFloat(c.alm) || 0)); };
  const hSab = () => { const c = moCfg(); return c.sab ? Math.max(0, hNum(c.sSal) - hNum(c.sEnt)) : 0; };
  function cuenta(k) {
    const c = moCfg(), [y, m] = k.split("-").map(Number), n = new Date(y, m, 0).getDate(); let lv = 0, sa = 0;
    for (let i = 1; i <= n; i++) { const w = new Date(y, m - 1, i).getDay(); if (w === 6) sa++; else if (w !== 0) lv++; }
    const o = (c.diasOv && c.diasOv[k]) || {};
    return { lv: o.lv != null ? o.lv : lv, sa: c.sab ? (o.sa != null ? o.sa : sa) : 0 };
  }
  const diasMes = (k) => { const d = cuenta(k); return d.lv + d.sa; };
  function sueldoPEN(p) {
    const c = moCfg(); let v = parseFloat(c.sueldos[p.id]) || 0;
    if (p.mon === "USD") { if (p.igv) v = v / (1 + (parseFloat(c.igv) || 0) / 100); v *= parseFloat(c.tc) || 0; }
    return v;
  }
  const horasMes = (k) => { const d = cuenta(k); return d.lv * hDia() + d.sa * hSab(); };
  function moRates(k) {
    const per = forma(mo.periods[k]), H = horasMes(k);
    PEOPLE.forEach((p) => (per.people[p.id].rate = H > 0 ? +(sueldoPEN(p) / H).toFixed(4) : 0));
  }
  function moCfgRender() {
    const c = moCfg(), H = horasMes(moKey);
    const sIn = (p) => `<label class="mo-cf"><span>${esc(p.name)} · sueldo ${p.mon === "USD" ? "US$" + (p.igv ? " (inc. IGV)" : "") : "S/"}</span><input type="number" step="0.01" min="0" data-sueldo="${p.id}" value="${c.sueldos[p.id]}"><small>${p.mon === "USD" ? "Sin IGV: US$ " + nfM.format((c.sueldos[p.id] || 0) / (1 + c.igv / 100)) + " → " : ""}${fM(sueldoPEN(p))}/mes · ${fM(H ? sueldoPEN(p) / H : 0)}/h</small></label>`;
    $("moCfg").innerHTML = `<p class="mo-note" style="padding:0 16px">Costo/hora = sueldo mensual (S/) ÷ horas laborables del mes</p>
      <div class="mo-cfg-g">
        <label class="mo-cf"><span>Entrada</span><input type="time" data-c="ent" value="${c.ent}"></label>
        <label class="mo-cf"><span>Salida</span><input type="time" data-c="sal" value="${c.sal}"></label>
        <label class="mo-cf"><span>Almuerzo (h)</span><input type="number" step="0.25" min="0" data-c="alm" value="${c.alm}"></label>
        <label class="mo-cf"><span>Sábados</span><select data-c="sab"><option value="1" ${c.sab ? "selected" : ""}>Sí trabaja</option><option value="0" ${!c.sab ? "selected" : ""}>No trabaja</option></select></label>
        <label class="mo-cf"><span>Sábado entrada</span><input type="time" data-c="sEnt" value="${c.sEnt}" ${c.sab ? "" : "disabled"}></label>
        <label class="mo-cf"><span>Sábado salida</span><input type="time" data-c="sSal" value="${c.sSal}" ${c.sab ? "" : "disabled"}></label>
        <label class="mo-cf"><span>Días Lun–Vie (${esc(mesLabel(moKey))})</span><input type="number" min="0" max="31" data-c="lv" value="${cuenta(moKey).lv}"></label>
        <label class="mo-cf"><span>Sábados del mes</span><input type="number" min="0" max="5" data-c="sa" value="${cuenta(moKey).sa}" ${c.sab ? "" : "disabled"}></label>
        <label class="mo-cf"><span>Tipo de cambio S/ por US$</span><input type="number" step="0.001" min="0" data-c="tc" value="${c.tc}"></label>
        <label class="mo-cf"><span>IGV %</span><input type="number" step="0.01" min="0" data-c="igv" value="${c.igv}"></label>
        <div class="mo-cf mo-cf-r"><span>Horas del mes</span><b>${cuenta(moKey).lv} × ${fN(hDia())} h${c.sab ? " + " + cuenta(moKey).sa + " × " + fN(hSab()) + " h" : ""} = ${fN(H)} h</b></div>
      </div>
      <div class="mo-cfg-g">${VIS().map(sIn).join("")}</div>`;
  }
  const MESES = [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
  ];
  const nfN = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const nfM = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const fN = (n) => nfN.format(n || 0),
    fM = (n) => "S/ " + nfM.format(n || 0);
  const mesActual = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  };
  const mesLabel = (k) => {
    const [y, m] = k.split("-");
    return (MESES[parseInt(m, 10) - 1] || m) + " " + y;
  };
  const perVacio = () => {
    const p = { people: {} };
    PEOPLE.forEach((x) => (p.people[x.id] = { rate: 0, rows: [] }));
    return p;
  };
  const forma = (p) => {
    p.people = p.people || {};
    PEOPLE.forEach((x) => {
      const d = p.people[x.id];
      if (!d || typeof d !== "object") p.people[x.id] = { rate: 0, rows: [] };
      else {
        if (typeof d.rate !== "number") d.rate = parseFloat(d.rate) || 0;
        if (!Array.isArray(d.rows)) d.rows = [];
      }
    });
    return p;
  };

  let mo = leer(MO_KEY) || leer(MO_LEGACY) || { periods: {} };
  if (!mo.periods) mo.periods = {};
  if (!Object.keys(mo.periods).length) mo.periods[mesActual()] = perVacio();
  let moKey = mo.periods[mesActual()]
    ? mesActual()
    : Object.keys(mo.periods).sort().pop();

  let tMo = null;
  function moGuardar(inmediato) {
    clearTimeout(tMo);
    const f = () => {
      grabar(MO_KEY, mo);
      subir();
    };
    inmediato ? f() : (tMo = setTimeout(f, 500));
  }
  const totales = (d) => {
    let h = 0;
    d.rows.forEach((r) => (h += parseFloat(r.horas) || 0));
    return { h, c: h * (parseFloat(d.rate) || 0) };
  };

  function moRender() {
    const per = forma(mo.periods[moKey]);
    moRates(moKey);
    moCfgRender();
    $("moMes").innerHTML = Object.keys(mo.periods)
      .sort()
      .map(
        (k) =>
          `<option value="${k}" ${k === moKey ? "selected" : ""}>${mesLabel(k)}</option>`,
      )
      .join("");
    $("moCards").innerHTML = VIS().map((p) => {
      const d = per.people[p.id],
        rate = parseFloat(d.rate) || 0,
        t = totales(d);
      const filas = d.rows.length
        ? d.rows
            .map(
              (r, i) => `<tr>
          <td class="t-idx">${i + 1}</td>
          <td><input class="t-in t-up" data-f="placa" data-i="${i}" value="${esc(r.placa)}" placeholder="ABC-123"></td>
          <td><input class="t-in" data-f="trabajo" data-i="${i}" value="${esc(r.trabajo)}" placeholder="Descripción del trabajo"></td>
          <td><input class="t-in t-r" type="number" min="0" step="0.5" data-f="horas" data-i="${i}" value="${esc(r.horas)}" placeholder="0"></td>
          <td class="mo-sub" data-sub="${i}">${fM((parseFloat(r.horas) || 0) * rate)}</td>
          <td class="t-acc"><button class="t-delrow" data-del="${i}" title="Eliminar fila">🗑</button></td></tr>`,
            )
            .join("")
        : `<tr><td colspan="6" class="t-empty">Sin trabajos registrados. Haz clic en “+ Agregar trabajo”.</td></tr>`;
      return `<section class="card mo-card" data-p="${p.id}">
        <div class="mo-head">
          <div class="mo-who"><div class="mo-av" style="background:${p.color}">${esc(p.name[0])}</div><div><h3>${esc(p.name)}</h3><span class="mo-role">${esc(p.role)}</span></div></div>
          <label class="mo-rate"><span>Costo / hora</span><div class="mo-money"><b>S/</b><input type="text" class="mo-rate-in" value="${nfM.format(rate)}" readonly title="Calculado automáticamente desde el sueldo y el horario"></div></label>
        </div>
        <div class="mo-tw"><table class="t-tab mo-tab"><thead><tr><th class="t-idx">#</th><th>Placa</th><th>Trabajo</th><th class="t-r" style="width:86px">Horas</th><th class="t-r" style="width:104px">Subtotal</th><th class="t-acc"></th></tr></thead><tbody>${filas}</tbody></table></div>
        <button class="mo-add">+ Agregar trabajo</button>
        <div class="mo-ind" data-ind="${p.id}"></div>
        <div class="mo-foot"><div><span>Horas totales</span><b class="mo-th">${fN(t.h)} h</b></div><div class="r"><span>Costo total</span><b class="mo-tc">${fM(t.c)}</b></div></div>
      </section>`;
    }).join("");
    moGrand();
  }

  function moRefresh(pid) {
    const d = mo.periods[moKey].people[pid],
      rate = parseFloat(d.rate) || 0,
      card = $("moCards").querySelector(`[data-p="${pid}"]`);
    d.rows.forEach((r, i) => {
      const el = card.querySelector(`[data-sub="${i}"]`);
      el && (el.textContent = fM((parseFloat(r.horas) || 0) * rate));
    });
    const t = totales(d);
    card.querySelector(".mo-th").textContent = fN(t.h) + " h";
    card.querySelector(".mo-tc").textContent = fM(t.c);
    moGrand();
  }

  const semaf = (x) => x > 1 ? ["#2563eb", "🔵 Sobre 100%"] : x >= 0.85 ? ["#16a34a", "🟢 Bueno"] : x >= 0.6 ? ["#d97706", "🟡 Aceptable"] : ["#dc2626", "🔴 Bajo"];
  function moIndData() {
    const per = forma(mo.periods[moKey]), Hd = horasMes(moKey);
    return VIS().filter((p) => !p.legacy).map((p) => {
      const d = per.people[p.id], t = totales(d), su = sueldoPEN(p), ap = t.h * (parseFloat(d.rate) || 0);
      return { p, hd: Hd, hr: t.h, su, ap, oc: su - ap, pct: su > 0 ? ap / su : 0 };
    });
  }
  function moIndic() {
    const L = moIndData();
    L.forEach((x) => {
      const el = $("moCards").querySelector(`[data-ind="${x.p.id}"]`);
      if (!el) return;
      const [c, lab] = semaf(x.pct);
      el.innerHTML = `<div class="mo-ind-top"><span>Aprovechamiento</span><b style="color:${c}">${nfM.format(x.pct * 100)}% · ${lab}</b></div>
        <div class="mo-bar"><i style="width:${Math.min(100, x.pct * 100)}%;background:${c}"></i></div>
        <div class="mo-ind-row"><span>Aplicado <b>${fM(x.ap)}</b></span><span>Pendiente <b>${fN(Math.max(0, x.hd - x.hr))} h</b></span></div>`;
    });
    const S = L.slice().sort((a, b) => a.pct - b.pct), mx = Math.max(1, ...L.map((x) => Math.max(x.su, x.ap)));
    let su = 0, ap = 0, hr = 0, hd = 0;
    L.forEach((x) => { su += x.su; ap += x.ap; hr += x.hr; hd += x.hd; });
    const tp = su ? ap / su : 0, [tc] = semaf(tp);
    $("moInd").innerHTML = `<div class="card-head"><h2>📊 Aprovechamiento de mano de obra</h2><span class="sub">Costo aplicado = horas reales × costo/hora · Aprovechamiento = aplicado ÷ sueldo</span></div>
      <div class="mo-chart"><div class="mo-leg"><span><i style="background:#cbd5e1"></i>Sueldo pagado</span><span><i style="background:#2563eb"></i>Costo aplicado</span></div>
      ${S.map((x) => `<div class="mo-cr"><span class="mo-cn">${esc(x.p.name)}</span><div class="mo-cb"><div class="mo-b1" style="width:${(x.su / mx) * 100}%"></div><div class="mo-b2" style="width:${(x.ap / mx) * 100}%;background:${semaf(x.pct)[0]}"></div></div><span class="mo-cv">${nfM.format(x.pct * 100)}%</span></div>`).join("")}</div>
      <p class="mo-note">Nota: un % bajo puede indicar tiempo ocioso o trabajos no registrados. Jhosmy Guerra (Divemotor) se paga por factura: su costo ocioso es servicio contratado no utilizado.</p>`;
    return { su, ap, tp, tc };
  }

  function moGrand() {
    const per = forma(mo.periods[moKey]);
    let H = 0,
      C = 0,
      J = 0,
      top = null;
    VIS().forEach((p) => {
      const d = per.people[p.id],
        t = totales(d);
      H += t.h;
      C += t.c;
      J += d.rows.length;
      if (!top || t.c > top.c) top = { n: p.name, c: t.c };
    });
    const I = moIndic();
    $("moKpis").innerHTML = [
      [fN(H) + " h", "⏱ Horas del mes", "#f59e0b"],
      [fM(C), "💰 Costo del mes", "#16a34a"],
      [J, "🔧 Trabajos registrados", "#2563eb"],
      [top && top.c > 0 ? esc(top.n) : "—", "🏆 Mayor costo", "#6366f1"],
      [nfM.format(I.tp * 100) + "%", "📈 Aprovechamiento", I.tc],
      [fM(I.su - I.ap), "⚠️ Costo ocioso", "#dc2626"],
    ]
      .map(
        ([v, l, c]) =>
          `<div class="kpi" style="--c:${c}"><div class="val">${v}</div><div class="lbl">${l}</div></div>`,
      )
      .join("");
    $("moSub").innerHTML = `Periodo: <b>${mesLabel(moKey)}</b>`;
  }

  function moMeses() {
    const keys = Object.keys(mo.periods).sort(),
      uno = keys.length <= 1;
    $("moLista").innerHTML = keys
      .map((k) => {
        let j = 0;
        Object.values(mo.periods[k].people || {}).forEach(
          (x) => (j += (x.rows || []).length),
        );
        return `<div class="mo-mes ${k === moKey ? "active" : ""}" data-mes="${k}"><span class="mo-mes-ico">📅</span><div class="mo-mes-info"><h4>${mesLabel(k)}</h4><p>${j} trabajo${j === 1 ? "" : "s"} registrado${j === 1 ? "" : "s"}</p></div>${k === moKey ? '<span class="mo-badge">Activo</span>' : ""}<button class="t-delrow" data-delmes="${k}" ${uno ? 'disabled title="No puedes eliminar el último mes"' : 'title="Eliminar mes"'}>🗑</button></div>`;
      })
      .join("");
  }

  function moInit() {
    $("moMes").addEventListener("change", (e) => {
      moKey = e.target.value;
      moRender();
    });
    $("moEditar").addEventListener("click", () => {
      moMeses();
      $("tModalMeses").classList.add("show");
    });
    $("moLista").addEventListener("click", (e) => {
      const del = e.target.closest("[data-delmes]");
      if (del) {
        e.stopPropagation();
        if (del.disabled || Object.keys(mo.periods).length <= 1) return;
        const k = del.dataset.delmes;
        $("tModalMeses").classList.remove("show");
        confirmar(
          "🗑 Eliminar mes",
          `¿Eliminar <b>TODOS</b> los datos de <b>${mesLabel(k)}</b>?<br><br>Esta acción no se puede deshacer.`,
          "🗑 Eliminar",
          () => {
            delete mo.periods[k];
            if (moKey === k) moKey = Object.keys(mo.periods).sort().pop();
            moRender();
            moGuardar(true);
            toast("Mes eliminado", "warn");
          },
        );
        return;
      }
      const it = e.target.closest("[data-mes]");
      if (it) {
        moKey = it.dataset.mes;
        moRender();
        $("tModalMeses").classList.remove("show");
      }
    });
    $("moAddMes").addEventListener("click", () => {
      const v = $("moNuevoMes").value;
      if (!v) {
        $("moNuevoMes").focus();
        return;
      }
      if (!mo.periods[v]) mo.periods[v] = perVacio();
      moKey = v;
      $("moNuevoMes").value = "";
      moRender();
      moGuardar(true);
      $("tModalMeses").classList.remove("show");
      toast("Mes activo: " + mesLabel(v), "info");
    });
    $("moExcelBtn").addEventListener("click", moExcel);
    $("moGuardar").addEventListener("click", () => {
      moGuardar(true);
      toast("Datos guardados ✔");
    });
    $("moConfig").addEventListener("click", () => { moCfgRender(); $("tModalCfg").classList.add("show"); });

    const cfgH = (e) => {
      const t = e.target, c = moCfg();
      if (t.dataset.sueldo) c.sueldos[t.dataset.sueldo] = parseFloat(t.value) || 0;
      else if (t.dataset.c === "lv" || t.dataset.c === "sa") { c.diasOv = c.diasOv || {}; c.diasOv[moKey] = c.diasOv[moKey] || {}; c.diasOv[moKey][t.dataset.c] = parseInt(t.value, 10) || 0; }
      else if (t.dataset.c) c[t.dataset.c] = ["ent", "sal", "sEnt", "sSal"].includes(t.dataset.c) ? t.value : parseFloat(t.value) || 0;
      else return;
      moRender();
      moGuardar();
    };
    $("moCfg").addEventListener("change", cfgH);
    const cont = $("moCards");
    cont.addEventListener("input", (e) => {
      const t = e.target,
        card = t.closest("[data-p]");
      if (!card) return;
      const pid = card.dataset.p,
        d = mo.periods[moKey].people[pid];
      if (t.classList.contains("mo-rate-in")) return;
      else if (t.dataset.f) {
        let v = t.value;
        if (t.classList.contains("t-up")) {
          const p = t.selectionStart;
          v = t.value = v.toUpperCase();
          t.setSelectionRange(p, p);
        }
        d.rows[+t.dataset.i] && (d.rows[+t.dataset.i][t.dataset.f] = v);
      }
      moRefresh(pid);
      moGuardar();
    });
    cont.addEventListener("click", (e) => {
      const card = e.target.closest("[data-p]");
      if (!card) return;
      const pid = card.dataset.p,
        d = mo.periods[moKey].people[pid];
      const del = e.target.closest("[data-del]");
      if (del) {
        d.rows.splice(+del.dataset.del, 1);
        moRender();
        moGuardar(true);
        return;
      }
      if (e.target.closest(".mo-add")) {
        d.rows.push({ placa: "", trabajo: "", horas: "" });
        moRender();
        moGuardar();
        const ins = $("moCards")
          .querySelector(`[data-p="${pid}"]`)
          .querySelectorAll('input[data-f="placa"]');
        ins.length && ins[ins.length - 1].focus();
      }
    });
    moRender();
  }

  async function moExcel() {
    await (window.__cargarXLSX ? window.__cargarXLSX() : Promise.resolve());
    if (!window.XLSX) {
      toast("No se pudo cargar el exportador", "error");
      return;
    }
    const per = forma(mo.periods[moKey]),
      A = [
        [
          "Persona",
          "Rol",
          "Costo/hora (S/)",
          "Placa",
          "Trabajo",
          "Horas",
          "Subtotal (S/)",
        ],
      ];
    VIS().forEach((p) => {
      const d = per.people[p.id];
      d.rows.forEach((r) => {
        const h = parseFloat(r.horas) || 0;
        A.push([
          p.name,
          p.role,
          d.rate,
          r.placa,
          r.trabajo,
          h,
          +(h * d.rate).toFixed(2),
        ]);
      });
    });
    const R = [["Persona", "Rol", "Costo/hora (S/)", "Horas", "Costo (S/)"]];
    let H = 0,
      C = 0;
    VIS().forEach((p) => {
      const d = per.people[p.id],
        t = totales(d);
      H += t.h;
      C += t.c;
      R.push([p.name, p.role, d.rate, t.h, +t.c.toFixed(2)]);
    });
    R.push(["TOTAL", "", "", H, +C.toFixed(2)]);
    const cf = moCfg();
    R.push([]);
    R.push(["Horario Lun–Vie", cf.ent + " - " + cf.sal + " (almuerzo " + cf.alm + " h)"]);
    if (cf.sab) R.push(["Horario Sábado", cf.sEnt + " - " + cf.sSal]);
    R.push(["Horas Lun–Vie/día", hDia()], ["Días Lun–Vie", cuenta(moKey).lv], ["Horas sábado", hSab()], ["Sábados", cuenta(moKey).sa], ["Horas del mes", horasMes(moKey)], ["Tipo de cambio", cf.tc], ["IGV %", cf.igv]);
    VIS().forEach((p) => R.push(["Sueldo " + p.name, (p.mon === "USD" ? "US$ " : "S/ ") + cf.sueldos[p.id], p.mon === "USD" && p.igv ? "Sin IGV en S/:" : "", "", +sueldoPEN(p).toFixed(2)]));
    const wb = XLSX.utils.book_new(),
      w1 = XLSX.utils.aoa_to_sheet(R),
      w2 = XLSX.utils.aoa_to_sheet(A);
    w1["!cols"] = [
      { wch: 14 },
      { wch: 12 },
      { wch: 15 },
      { wch: 10 },
      { wch: 12 },
    ];
    w2["!cols"] = [
      { wch: 12 },
      { wch: 11 },
      { wch: 15 },
      { wch: 11 },
      { wch: 44 },
      { wch: 8 },
      { wch: 13 },
    ];
    XLSX.utils.book_append_sheet(wb, w1, "Resumen");
    XLSX.utils.book_append_sheet(wb, w2, "Detalle");
    const IA = [["Trabajador", "Rol", "Sueldo (S/)", "Horas disponibles", "Horas reales", "Costo/hora (S/)", "Costo aplicado (S/)", "Costo ocioso (S/)", "Aprovechamiento %", "Estado"]];
    moIndData().forEach((x) => IA.push([x.p.name, x.p.role, +x.su.toFixed(2), +x.hd.toFixed(2), x.hr, +(per.people[x.p.id].rate || 0).toFixed(2), +x.ap.toFixed(2), +x.oc.toFixed(2), +(x.pct * 100).toFixed(2), semaf(x.pct)[1].replace(/^\S+\s/, "")]));
    const w3 = XLSX.utils.aoa_to_sheet(IA);
    w3["!cols"] = [{ wch: 26 }, { wch: 11 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 18 }, { wch: 16 }, { wch: 17 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, w3, "Aprovechamiento");
    XLSX.writeFile(wb, "mano_de_obra_" + moKey + ".xlsx");
    toast("Excel descargado ⬇️", "info");
  }

  /* ================================================================
     Nube (mismo documento Firestore del sistema)
     ================================================================ */
  window.__eqGet = () => eq;
  window.__moGet = () => mo;
  window.__eqApplyRemote = (d) => {
    if (!d || !Array.isArray(d.items)) return;
    eq = d;
    if (!Array.isArray(eq.rows)) eq.rows = [];
    grabar(EQ_KEY, eq);
    if (
      document.activeElement &&
      document.activeElement.closest &&
      document.activeElement.closest("#eqTabla")
    )
      return;
    eqRender();
  };
  window.__moApplyRemote = (d) => {
    if (!d || !d.periods || !Object.keys(d.periods).length) return;
    mo = d;
    if (!mo.periods[moKey])
      moKey = mo.periods[mesActual()]
        ? mesActual()
        : Object.keys(mo.periods).sort().pop();
    grabar(MO_KEY, mo);
    if (
      document.activeElement &&
      document.activeElement.closest &&
      document.activeElement.closest("#moCards")
    )
      return;
    moRender();
  };

  /* ---------- Arranque ---------- */
  function init() {
    $("tConfOk").addEventListener("click", () => {
      const cb = confirmCb;
      cerrarConf();
      cb && cb();
    });
    ["tConfCancel", "tConfClose"].forEach((id) =>
      $(id).addEventListener("click", cerrarConf),
    );
    document
      .querySelectorAll("[data-tclose]")
      .forEach((b) =>
        b.addEventListener("click", () =>
          b.closest(".modal-overlay").classList.remove("show"),
        ),
      );
    ["tModalConfirm", "tModalCol", "tModalMeses", "tModalCfg"].forEach((id) =>
      $(id).addEventListener("click", (e) => {
        if (e.target.id === id) {
          $(id).classList.remove("show");
          if (id === "tModalConfirm") confirmCb = null;
        }
      }),
    );
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape")
        ["tModalConfirm", "tModalCol", "tModalMeses", "tModalCfg"].forEach((id) =>
          $(id).classList.remove("show"),
        );
    });
    eqInit();
    moInit();
    grabar(EQ_KEY, eq);
    grabar(MO_KEY, mo);
  }
  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", init)
    : init();
})();

/* Recuperar pendientes del respaldo */
document.addEventListener("click", function (ev) {
  if (!ev.target.closest(".recup-btn")) return;
  const rec = window.__obsRecuperables();
  if (!rec.length) return;
  const lista = rec.slice(0, 12).map((o) => `• ${o.placa} · ${o.motivo} (${o.fechaObs || "sin fecha"})`).join("\n");
  if (!window.confirm(`Se van a recuperar ${rec.length} pendiente(s):\n\n${lista}${rec.length > 12 ? "\n…" : ""}\n\n¿Recuperar y subir a la nube?`)) return;
  const act = window.__obsGet() || [];
  let id = Math.max(0, ...act.map((o) => o.id || 0)) + 1;
  const nuevos = act.concat(rec.map((o) => ({ ...o, id: id++ })));
  window.__obsApplyRemote(nuevos);
  try { localStorage.setItem("obs_respaldo", "[]"); } catch (e) {}
  window.__subir && window.__subir();
  window.__pendRender && window.__pendRender();
  window.showToast && window.showToast(`♻️ ${rec.length} pendiente(s) recuperado(s)`, "success", 2500);
});

/* ================================================================
   RESPALDO TOTAL + MODO RESCATE
   ================================================================ */
(function () {
  const KEYS = ["obs_vehiculares_master_data", "mantenimiento_tracto_carreta_v1", "cv_equipos_v1", "cv_mano_obra_v1", "tractos_taller_v1", "m_preventivo_v10"];
  const cnt = (x) => (Array.isArray(x) ? x.length : x && typeof x == "object" ? Object.keys(x).length : 0);
  const leer = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  function resumen(d) {
    const o = (k) => { try { return JSON.parse(d[k] || "null"); } catch (e) { return null; } };
    const mt = o("mantenimiento_tracto_carreta_v1") || {}, mp = o("m_preventivo_v10") || {};
    return {
      pendientes: cnt(o("obs_vehiculares_master_data")),
      tracto: cnt(mt.tracto), carreta: cnt(mt.carreta),
      equipos: cnt(o("cv_equipos_v1")), manoObra: cnt(o("cv_mano_obra_v1")),
      tallerTercero: cnt(o("tractos_taller_v1")),
      histPreventivo: cnt(mp.history),
    };
  }
  const txt = (r) => `${r.pendientes} pendientes · tracto ${r.tracto} · carreta ${r.carreta} · equipos ${r.equipos} · mano de obra ${r.manoObra} · taller tercero ${r.tallerTercero} · M. Preventivo ${r.histPreventivo} registros`;
  // Antes de aplicar datos de la nube, guarda una copia completa de este equipo si es distinta (últimas 4)
  window.__respaldoTotal = function (remoto) {
    try {
      const S = JSON.stringify, loc = window.__payloadNube ? window.__payloadNube() : null;
      if (loc && remoto && S(loc.obs) === S(remoto.obs) && S(loc.tracto) === S(remoto.tracto) && S(loc.carreta) === S(remoto.carreta) &&
          S(loc.equipos) === S(remoto.equipos) && S(loc.manoObra) === S(remoto.manoObra) && S(loc.tallerTercero) === S(remoto.tallerTercero)) return;
      const datos = {};
      KEYS.forEach((k) => { const v = localStorage.getItem(k); v != null && (datos[k] = v); });
      const L = leer("respaldos_total") || [];
      L.unshift({ fecha: new Date().toISOString(), datos });
      while (L.length > 4) L.pop();
      localStorage.setItem("respaldos_total", JSON.stringify(L));
    } catch (e) { console.warn("Respaldo:", e); }
  };
  if (!window.__RESCATE) return;

  // ---------- Panel del modo rescate ----------
  const actual = {};
  KEYS.forEach((k) => { const v = localStorage.getItem(k); v != null && (actual[k] = v); });
  const ra = resumen(actual), resp = leer("respaldos_total") || [];
  const box = document.createElement("div");
  box.className = "rescate-panel";
  box.innerHTML = `
    <div class="rs-tit">🛟 MODO RESCATE — esta página NO baja ni sube nada a la nube</div>
    <div class="rs-linea"><b>Datos guardados en este equipo:</b> <span>${txt(ra)}</span></div>
    ${resp.length ? `<div class="rs-linea"><b>Copias automáticas de este equipo:</b></div>` + resp.map((r, i) => `<div class="rs-linea rs-resp">• ${new Date(r.fecha).toLocaleString("es-PE")} — ${txt(resumen(r.datos))} <button type="button" data-rs="rest" data-i="${i}">Restaurar esta copia</button></div>`).join("") : ""}
    <div class="rs-linea rs-comb" id="rsComb">⏳ Conectando con la nube para comparar…</div>
    <div class="rs-botones">
      <button type="button" data-rs="bajar">💾 Descargar respaldo (archivo)</button>
      <button type="button" data-rs="combinar" class="rs-peligro" disabled>♻️ Agregar a la nube lo que le falta (sin borrar nada)</button>
      <button type="button" data-rs="salir">Salir del modo rescate</button>
    </div>
    <details class="rs-nota"><summary>Opción avanzada</summary>
      <button type="button" data-rs="subir">⚠️ Reemplazar TODA la nube con los datos de este equipo</button>
    </details>
    <div class="rs-nota">Primero descarga el respaldo. Luego usa <b>♻️ Agregar a la nube lo que le falta</b>: suma los Pendientes y registros de Taller tercero de este equipo que no estén en la nube, sin borrar ni cambiar nada de lo que ya hay.</div>`;
  document.body.prepend(box);
  const claveTT = (r) => r && (r.id || [r.placa, r.ingreso, r.taller].join("|"));
  function faltantes() {
    const rem = window.__remotoRescate;
    if (!rem) return null;
    const ks = new Set((rem.obs || []).map(window.__obsClave));
    const obsF = (window.__obsGet() || []).filter((o) => !ks.has(window.__obsClave(o)));
    const kt = new Set((rem.tallerTercero || []).map(claveTT));
    const ttF = ((window.__ttGet && window.__ttGet()) || []).filter((r) => !kt.has(claveTT(r)));
    return { rem, obsF, ttF };
  }
  window.__rescateActualizar = function () {
    const f = faltantes(), el = document.getElementById("rsComb"), bt = box.querySelector('button[data-rs="combinar"]');
    if (!f || !el) return;
    el.innerHTML = `<b>Comparado con la nube</b> (nube: ${(f.rem.obs || []).length} pendientes · ${(f.rem.tallerTercero || []).length} taller tercero): este equipo tiene <b>${f.obsF.length} pendiente(s)</b> y <b>${f.ttF.length} registro(s) de taller tercero</b> que NO están en la nube.` +
      (f.obsF.length ? "<br>Pendientes: " + f.obsF.slice(0, 15).map((o) => `${o.placa} · ${o.motivo}`).join(" | ") + (f.obsF.length > 15 ? " …" : "") : "") +
      (f.ttF.length ? "<br>Taller tercero: " + f.ttF.slice(0, 15).map((r) => `${r.placa} · ${r.taller || ""} (${String(r.ingreso || "").slice(0, 10)})`).join(" | ") + (f.ttF.length > 15 ? " …" : "") : "");
    bt && (bt.disabled = !(f.obsF.length || f.ttF.length));
  };
  setTimeout(() => { if (!window.__remotoRescate) { const el = document.getElementById("rsComb"); el && (el.textContent = "⚠️ Aún no hay conexión con la nube. Revisa internet y recarga la página."); } }, 15000);
  box.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-rs]");
    if (!b) return;
    const op = b.dataset.rs;
    if (op === "salir") return void (location.href = location.pathname);
    if (op === "bajar") {
      const blob = new Blob([JSON.stringify({ fecha: new Date().toISOString(), datos: actual, respaldos: resp }, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "respaldo_control_vehicular_" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".json";
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    if (op === "rest") {
      const r = resp[+b.dataset.i];
      if (!r || !confirm("¿Restaurar en este equipo la copia del " + new Date(r.fecha).toLocaleString("es-PE") + "?\n\n" + txt(resumen(r.datos)))) return;
      sessionStorage.setItem("rs_restaurar", JSON.stringify(r.datos));
      return void location.reload();
    }
    if (op === "combinar") {
      const f = faltantes();
      if (!f || !(f.obsF.length || f.ttF.length)) return;
      if (!confirm(`Se van a AGREGAR a la nube:\n• ${f.obsF.length} pendiente(s)\n• ${f.ttF.length} registro(s) de taller tercero\n\nNo se borra ni cambia nada de lo que ya está en la nube. ¿Continuar?`)) return;
      b.disabled = true; b.textContent = "Subiendo…";
      const nueva = JSON.parse(JSON.stringify(f.rem));
      let id = Math.max(0, ...(nueva.obs || []).map((o) => o.id || 0)) + 1;
      nueva.obs = (nueva.obs || []).concat(f.obsF.map((o) => ({ ...o, id: id++ })));
      nueva.tallerTercero = (nueva.tallerTercero || []).concat(f.ttF);
      try {
        for (let i = 0; i < 40 && !(window.NUBE && window.NUBE.listo); i++) await new Promise((r) => setTimeout(r, 250));
        await window.NUBE.subir(nueva);
        window.__remotoRescate = nueva;
        window.__rescateActualizar();
        b.textContent = "✅ Agregado a la nube";
        alert(`✅ Listo. Se agregaron a la nube ${f.obsF.length} pendiente(s) y ${f.ttF.length} registro(s) de taller tercero.\n\nSi hay otro equipo con datos, repite este paso en ese equipo.`);
      } catch (e) { b.disabled = false; b.textContent = "♻️ Agregar a la nube lo que le falta (sin borrar nada)"; alert("No se pudo subir: " + e); }
      return;
    }
    if (op === "subir") {
      if (!confirm("Se van a SUBIR a la nube los datos de este equipo:\n\n" + txt(ra) + "\n\nEsto REEMPLAZA lo que hay en la nube. ¿Continuar?")) return;
      if (!confirm("¿Seguro? Confirma que revisaste que estos son tus datos buenos.")) return;
      b.disabled = true; b.textContent = "Subiendo…";
      for (let i = 0; i < 40 && !(window.NUBE && window.NUBE.listo); i++) await new Promise((r) => setTimeout(r, 250));
      if (!(window.NUBE && window.NUBE.listo)) { b.disabled = false; b.textContent = "☁️ Subir los datos de ESTE equipo a la nube"; return void alert("No hay conexión con la nube. Revisa internet e intenta de nuevo."); }
      try {
        await window.NUBE.subir(window.__payloadNube());
        b.textContent = "✅ Subido a la nube";
        alert("✅ Listo. Los datos de este equipo ya están en la nube.\n\nAhora sal del modo rescate.");
      } catch (e) { b.disabled = false; alert("No se pudo subir: " + e); }
    }
  });
})();

/* ================================================================
   BOTÓN 💾 RESPALDO: descargar todo (.json / Excel) y restaurar
   ================================================================ */
(function () {
  const $ = (id) => document.getElementById(id);
  const btn = $("btnRespaldo"), menu = $("respaldoMenu"), inp = $("respaldoArchivo");
  if (!btn || !menu) return;
  const sello = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`; };
  const toast = (m, t) => (window.showToast ? window.showToast(m, t || "success", 2600) : alert(m));
  const datos = () => JSON.parse(JSON.stringify(window.__payloadNube()));
  const bajar = (blob, nombre) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const cnt = (x) => (Array.isArray(x) ? x.length : x && typeof x == "object" ? Object.keys(x).length : 0);
  const resumen = (d) => {
    const mp = d.mPrev10 || {};
    return `• Pendientes: ${cnt(d.obs)}\n• Tracto: ${cnt(d.tracto)} · Carreta: ${cnt(d.carreta)}\n• Taller tercero: ${cnt(d.tallerTercero)}\n• M. Preventivo: ${cnt(mp.vehicles)} vehículos · ${cnt(mp.history)} registros\n• Equipos y Mano de obra: ${d.equipos ? "sí" : "no"} / ${d.manoObra ? "sí" : "no"}`;
  };
  btn.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
  document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest(".respaldo-wrap")) menu.hidden = true; });

  menu.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-rp]");
    if (!b) return;
    const op = b.dataset.rp;
    menu.hidden = true;
    if (op === "json") {
      const d = datos();
      bajar(new Blob([JSON.stringify({ app: "control_vehicular", version: 1, fecha: new Date().toISOString(), datos: d }, null, 1)], { type: "application/json" }), `RESPALDO_Control_Vehicular_${sello()}.json`);
      toast("💾 Respaldo descargado");
      return;
    }
    if (op === "xlsx") {
      await (window.__cargarXLSX ? window.__cargarXLSX() : Promise.resolve());
      if (typeof XLSX == "undefined") return void alert("No se pudo cargar el generador de Excel.");
      const d = datos(), wb = XLSX.utils.book_new();
      const hoja = (nombre, filas) => XLSX.utils.book_append_sheet(wb, filas.length ? XLSX.utils.json_to_sheet(filas) : XLSX.utils.aoa_to_sheet([["(sin datos)"]]), nombre);
      hoja("Pendientes", (d.obs || []).map((o) => ({ Placa: o.placa, Motivo: o.motivo, Descripción: o.descripcion, Importancia: o.importancia, "Fecha obs.": o.fechaObs, "Fecha levante": o.fechaLevante || "" })));
      hoja("Taller tercero", (d.tallerTercero || []).map((r) => ({ Placa: r.placa, Tipo: r.tipo || "", Taller: r.taller, Motivo: r.motivo, Ingreso: String(r.ingreso || "").slice(0, 10), Salida: String(r.salida || "").slice(0, 10) })));
      const extra = (r, i) => (r[i] && typeof r[i] == "object" ? r[i] : {});
      hoja("Tracto", (d.tracto || []).map((r) => ({ "N°": r[0], Placa: r[1], Marca: r[2], Modelo: r[3], "Últ. engrase": r[4] || "", "Últ. frenos": r[5] || "", "Últ. alineamiento": r[6] || "", "Km base alineam.": extra(r, 8).kb ?? "", "Km actual": extra(r, 8).ka ?? "" })));
      hoja("Carreta", (d.carreta || []).map((r) => ({ "N°": r[0], Placa: r[1], Marca: r[2], Modelo: r[3], "Últ. engrase": r[4] || "", "Últ. frenos": r[5] || "" })));
      const mp = d.mPrev10 || {};
      hoja("M. Preventivo", (mp.vehicles || []).map((v) => ({ Placa: v.placa, Marca: v.marca, Grupo: v.grupoId, "Km actual": v.currentKm, "Fecha toma": v.currentDate, "Km últ. mant.": v.baselineKm, "Fecha últ. mant.": v.baselineDate })));
      hoja("Histórico PM", (mp.history || []).map((h) => ({ Placa: h.placa, Marca: h.marca, PM: h.pmLabel, "Km anterior": h.prevKm ?? "", Km: h.km, Fecha: h.fecha, Estado: h.estado, Costo: h.costo })));
      const eq = d.equipos || {};
      hoja("Equipos", (eq.rows || []).map((r) => { const o = { Conductor: r.conductor, Tracto: r.tracto, Carreta: r.carreta }; (eq.items || []).forEach((it) => { const v = (r.vals || {})[it.id] || {}; o[it.name] = v.chk ? (v.num ?? "✓") : ""; }); return o; }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Mano de obra (datos completos)"], [JSON.stringify(d.manoObra || {})]]), "Mano de obra");
      XLSX.writeFile(wb, `RESPALDO_Control_Vehicular_${sello()}.xlsx`);
      toast("📊 Excel descargado");
      return;
    }
    if (op === "restaurar") { inp.value = ""; inp.click(); }
  });

  inp && inp.addEventListener("change", async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    let d;
    try {
      const j = JSON.parse(await f.text());
      d = j && j.app === "control_vehicular" ? j.datos : j && j.datos && j.datos.obs_vehiculares_master_data ? null : j;
      if (!d && j && j.datos) { // respaldo del modo rescate (claves del navegador)
        const L = j.datos, P = (k) => { try { return JSON.parse(L[k] || "null"); } catch (e) { return null; } };
        const mt = P("mantenimiento_tracto_carreta_v1") || {};
        d = { obs: P("obs_vehiculares_master_data") || [], tracto: mt.tracto, carreta: mt.carreta, equipos: P("cv_equipos_v1"), manoObra: P("cv_mano_obra_v1"), tallerTercero: P("tractos_taller_v1") || [], mPrev10: P("m_preventivo_v10") };
      }
      if (!d || !Array.isArray(d.obs)) throw new Error("formato");
    } catch (e) { return void alert("Ese archivo no es un respaldo válido de Control Vehicular."); }
    if (!confirm("Se va a RESTAURAR este respaldo (" + f.name + "):\n\n" + resumen(d) + "\n\nReemplaza los datos actuales en este equipo y en la nube. Antes se descargará un respaldo de lo que hay ahora.\n\n¿Continuar?")) return;
    // respaldo de seguridad de lo actual antes de restaurar
    bajar(new Blob([JSON.stringify({ app: "control_vehicular", version: 1, fecha: new Date().toISOString(), datos: datos() }, null, 1)], { type: "application/json" }), `RESPALDO_antes_de_restaurar_${sello()}.json`);
    window.nubeAplicarRemoto(d);
    d.mPrev10 && window.__mpApplyRemote && window.__mpApplyRemote(d.mPrev10);
    window.__nubeOK ? window.__subir() : (window.__subirPend = !0);
    window.__pendRender && window.__pendRender();
    toast("♻️ Respaldo restaurado");
  });
})();

/* ================================================================
   IMPORTACIÓN ÚNICA (se hace una sola vez en la nube y queda marcada)
   ================================================================ */
window.__correrImportacion = function () {
  const I = window.__IMPORTACION;
  if (window.__RESCATE || !I || !window.__nubeOK) return;
  window.__importes = window.__importes || [];
  if (window.__importes.includes(I.id)) return;
  try {
    // Observaciones: unión por placa + motivo + fecha; si una está levantada, gana esa
    const K = window.__obsClave, act = (window.__obsGet() || []).slice(), idx = new Map(act.map((o, i) => [K(o), i]));
    let nuevas = 0, cerradas = 0;
    I.obs.forEach((o) => {
      const k = K(o);
      if (idx.has(k)) {
        const a = act[idx.get(k)];
        if (!a.fechaLevante && o.fechaLevante) { act[idx.get(k)] = { ...a, fechaLevante: o.fechaLevante }; cerradas++; }
      } else { act.push({ ...o }); idx.set(k, act.length - 1); nuevas++; }
    });
    let id = 1;
    const obs = act.map((o) => ({ ...o, id: id++ }));
    window.__obsApplyRemote(obs);
    // Taller tercero: unión por id (o placa + ingreso + motivo)
    const kt = (r) => r.id || [r.placa, r.ingreso, r.motivo].join("|");
    const tt = ((window.__ttGet && window.__ttGet()) || []).slice(), ya = new Set(tt.map(kt)), ya2 = new Set(tt.map((r) => [String(r.placa).replace(/[\s-]/g, "").toUpperCase(), String(r.ingreso || "").slice(0, 10), String(r.motivo || "").trim().toUpperCase()].join("|")));
    let nTT = 0;
    I.tallerTercero.forEach((r) => {
      const k2 = [r.placa, r.ingreso, String(r.motivo || "").trim().toUpperCase()].join("|");
      if (!ya.has(kt(r)) && !ya2.has(k2)) { tt.push({ ...r }); nTT++; }
    });
    window.__ttApplyRemote && window.__ttApplyRemote(tt);
    window.__importes.push(I.id);
    window.__subir();
    window.__pendRender && window.__pendRender();
    window.showToast && window.showToast(`📥 Cargado: ${nuevas} observaciones nuevas, ${cerradas} actualizadas y ${nTT} ingresos de taller (Shacman)`, "success", 4500);
  } catch (e) { console.warn("Importación:", e); }
};
/* Corrección única de placas mal escritas en Pendientes (18/12/2026) */
window.__correrCorrecciones = function () {
  const ID = "correccion_placas_2026-12-18", MAPA = { TOC9882: "TOC-982", BWZ950: "BWZ-850" };
  if (window.__RESCATE || !window.__nubeOK) return;
  window.__importes = window.__importes || [];
  if (window.__importes.includes(ID)) return;
  const n = (p) => String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  let c = 0;
  const obs = (window.__obsGet() || []).map((o) => (MAPA[n(o.placa)] ? (c++, { ...o, placa: MAPA[n(o.placa)] }) : o));
  c && window.__obsApplyRemote(obs);
  window.__importes.push(ID);
  window.__subir();
  window.__pendRender && window.__pendRender();
};

/* Indicador de conexión con la nube (arriba) */
window.__nubeEstado = function (st) {
  const el = document.getElementById("nubeEstado");
  if (!el) return;
  const h = new Date(), hh = String(h.getHours()).padStart(2, "0") + ":" + String(h.getMinutes()).padStart(2, "0");
  const M = {
    conectando: ["⏳ Conectando…", "Conectando con la nube"],
    espera: ["⏳ Conectando… (cambios en espera)", "Tus cambios se subirán apenas haya conexión con la nube"],
    subiendo: ["☁️ Guardando…", "Subiendo cambios a la nube"],
    ok: ["☁️ En línea · " + hh, "Conectado: lo que cambies se guarda en la nube y lo ven los demás"],
    error: ["⚠️ Sin conexión", "No hay conexión con la nube: se guarda solo en este equipo"],
  };
  const m = M[st] || M.conectando;
  el.textContent = m[0] + " · v" + (window.__APP_VERSION || "");
  el.title = m[1] + " · versión " + (window.__APP_VERSION || "");
  el.dataset.st = st;
};
window.__RESCATE || (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", () => window.__nubeOK || window.__nubeEstado("conectando")) : window.__nubeOK || window.__nubeEstado("conectando"));

window.addEventListener("online", () => window.__nubeOK && window.__subir && window.__subir());

/* ================================================================
   AVISO DE VERSIÓN NUEVA: si se sube otra versión, las pestañas abiertas lo avisan
   ================================================================ */
(function () {
  if (location.protocol === "file:") return;
  let avisado = false;
  function mostrar(nueva) {
    if (avisado) return;
    avisado = true;
    const d = document.createElement("div");
    d.className = "aviso-version";
    d.innerHTML = `<span>🔄 Hay una <b>versión nueva</b> de la página (v${String(nueva).replace(/[^0-9a-zA-Z.]/g, "")}). Recarga para usarla.</span><button type="button" id="btnRecargarVersion">Recargar ahora</button>`;
    document.body.appendChild(d);
    d.querySelector("button").addEventListener("click", function () {
      const b = this;
      b.disabled = true;
      b.textContent = "Guardando cambios…";
      // espera a que no quede nada por subir antes de recargar (máx. 15 s)
      let n = 0;
      const t = setInterval(() => {
        const st = (document.getElementById("nubeEstado") || {}).dataset || {};
        if ((st.st === "ok" && !window.__subirPend) || ++n > 30) { clearInterval(t); const u = new URL(location.href); u.searchParams.set("v", String(nueva).replace(/[^0-9a-zA-Z.]/g, "")); location.replace(u.toString()); }
      }, 500);
    });
  }
  async function revisar() {
    try {
      const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) return;
      const v = String((await r.json()).version || "");
      v && v !== window.__APP_VERSION && mostrar(v);
    } catch (e) {}
  }
  setTimeout(revisar, 20000);
  setInterval(revisar, 120000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && revisar());
  window.addEventListener("focus", revisar);
})();
