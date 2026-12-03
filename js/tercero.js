/* ================================================================
   TALLER TERCERO · Control de tractos en taller externo
   Integrado al sistema Control Vehicular (misma nube y diseño).
   Vista: tt-activos (resumen + activos arriba + histórico abajo) · tt-llantero
   Datos: localStorage "tractos_taller_v1" + campo "tallerTercero" en la nube
   ================================================================ */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const toast = (m, t, d) => (window.__toast ? window.__toast(m, t, d) : alert(m));
  const subir = () => window.__subir && window.__subir();

  /* ---------- Catálogo de vehículos ---------- */
  const CATALOGO = {
    TRACTO: [
      "AJF810","C0T930","D5J763","ANW724","ANW818","TBA817","TBA881","BNT825","BNT746","BNU748",
      "BNV854","BNY841","BRK751","BRK717","BRK842","BXA858","BXA867","BWZ850","BWZ915","BTR812",
      "BZV789","BTA856","CAU930","CAU899","CAU877","CAU868","CAU842","CAU854","CAU785","TEJ870",
      "TEK867","TET892","TET893","TET886","TET887","TET901","TET927","TET935","TET944","TEU940",
      "TEU945","TFK841","TFK946","TFK882","TFK884","TFK810","TFJ946","TFK945","TFL904","TFM875",
      "CFQ949","B1L832","CNM850","T3G745","T3G754","T3H703","T3I715","T3I716","T3I717","T3I718",
      "T3I775","T3I776","T3I796","T3J713","TFK883","T9E893",
    ],
    CARRETA: [
      "CDF846","TES985","ANG990","ANI989","ASW989","ASW992","ASW993","TLE998","TLF973","TMV993",
      "TMV995","TMV996","TMV997","TLG984","TMH973","ATX978","TNI971","TNI974","TNI988","TNI986",
      "TNP975","TNP977","TOC976","TOC979","TOC982","TOC987","TOC992","TOL974","TOL976","TOL982",
      "TOL989","TOM971","TOF974","TQI980","TQJ986","TQJ988","TQJ983","TQI973","TQJ984","TQJ989",
      "TQJ971","TQI992","TQI974","B4M116","CUR085","TPI982","TPH981","TNK995",
    ],
    TOLVA: ["TJQ982", "TJQ980"],
  };
  const TIPO_LABEL = { TRACTO: "TRACTOS", CARRETA: "CARRETAS", TOLVA: "TOLVAS" };
  const TIPO_PILL = { TRACTO: "Tracto", CARRETA: "Carreta", TOLVA: "Tolva" };
  const DIAS_ALERTA = 7; // días en taller a partir de los cuales se marca en rojo
  const KEY = "tractos_taller_v1";

  const PLACA_TIPO = new Map();
  Object.entries(CATALOGO).forEach(([t, ps]) => ps.forEach((p) => PLACA_TIPO.set(p, t)));
  const normPlaca = (p) => String(p || "").trim().toUpperCase().replace(/[\s-]/g, "");
  const tipoDe = (p) => PLACA_TIPO.get(normPlaca(p)) || null;

  /* ---------- Estado ---------- */
  let datos = [];
  let salidaId = null;
  let editId = null;
  let confCb = null;
  let qAct = "";
  let qHis = "";

  /* ---------- Utilidades ---------- */
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function nowLocal() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  const fecha = (v) => { const d = new Date(v); return isNaN(d) ? null : d; };
  const fmtDia = (v) => { const d = fecha(v); return d ? d.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—"; };
  const fmtHora = (v) => { const d = fecha(v); return d ? d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }) : ""; };
  const fmtFecha = (v) => (v ? fmtDia(v) + " " + fmtHora(v) : "—");
  function diffMs(ing, sal) {
    const a = new Date(ing).getTime();
    const b = sal ? new Date(sal).getTime() : Date.now();
    if (isNaN(a) || isNaN(b)) return 0;
    return Math.max(0, b - a);
  }
  function fmtDur(ms) {
    const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
    return d > 0 ? d + "d " + h + "h" : h > 0 ? h + "h " + m + "m" : m + "m";
  }
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  const coincide = (r, q) =>
    !q || [r.placa, r.taller, r.motivo, r.obs, TIPO_PILL[tipoDe(r.placa)]].some((x) => String(x || "").toLowerCase().includes(q));
  const tipoPill = (p) => { const t = tipoDe(p); return `<span class="pill tt-${t || "none"}">${t ? TIPO_PILL[t] : "—"}</span>`; };

  /* ---------- Persistencia ---------- */
  function cargar() {
    try { datos = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { datos = []; }
    if (!Array.isArray(datos)) datos = [];
    datos.forEach((r) => { if (!r.tipo) r.tipo = tipoDe(r.placa); });
  }
  function guardar(msg) {
    try { localStorage.setItem(KEY, JSON.stringify(datos)); } catch (e) {}
    subir();
    msg && toast(msg, "success", 1600);
  }
  window.__ttGet = () => datos;
  window.__ttApplyRemote = (arr) => {
    datos = Array.isArray(arr) ? arr : [];
    try { localStorage.setItem(KEY, JSON.stringify(datos)); } catch (e) {}
    render();
  };

  /* ---------- Render ---------- */
  function render() {
    const act = datos.filter((r) => !r.salida).length;
    $("badgeTT").textContent = act;
    $("ttCountActivos").textContent = act;
    $("ttCountHistorico").textContent = datos.length - act;
    $("ttSecActivos").textContent = act;
    renderKpis();
    renderCharts();
    renderActivos();
    renderHistorico();
  }

  function cuentaTipos(lista) {
    const c = (t) => lista.filter((r) => tipoDe(r.placa) === t).length;
    return `<span>·</span><span><b style="color:var(--primary)">${c("TRACTO")}</b> tractos</span><span>·</span>
      <span><b style="color:var(--alineacion)">${c("CARRETA")}</b> carretas</span><span>·</span>
      <span><b style="color:var(--baja)">${c("TOLVA")}</b> tolvas</span>`;
  }

  function renderKpis() {
    const activos = datos.filter((r) => !r.salida);
    const largas = activos.filter((r) => diffMs(r.ingreso, null) / 864e5 >= DIAS_ALERTA).length;
    const totDias = datos.reduce((a, r) => a + diffMs(r.ingreso, r.salida), 0) / 864e5;
    const cerrados = datos.filter((r) => r.salida);
    const prom = cerrados.length ? cerrados.reduce((a, r) => a + diffMs(r.ingreso, r.salida), 0) / 864e5 / cerrados.length : 0;
    $("ttKpis").innerHTML = [
      { v: activos.length, l: "🔧 En taller ahora", c: "#c07c00" },
      { v: largas, l: `⚠️ Con +${DIAS_ALERTA} días`, c: "var(--alta)" },
      { v: cerrados.length, l: "✅ Salidas registradas", c: "var(--baja)" },
      { v: datos.length, l: "📋 Total de ingresos", c: "var(--primary)" },
      { v: totDias.toFixed(1), l: "⏱ Días acumulados", c: "var(--primary-dark)" },
      { v: prom.toFixed(1), l: "📈 Promedio días / salida", c: "var(--alineacion)" },
    ].map((k) => `<div class="kpi" style="--c:${k.c}"><div class="val">${k.v}</div><div class="lbl">${k.l}</div></div>`).join("");
  }

  function barras(id, items, val, disp, tip, cls) {
    const el = $(id);
    if (!items.length) { el.innerHTML = '<div class="tt-empty">Sin datos todavía.</div>'; return; }
    const max = Math.max(...items.map(val), 1);
    el.innerHTML = items.map((o) =>
      `<div class="tt-bar-row" title="${esc(o.placa)}: ${tip(o)}">
        <div class="tt-bar-label placa">${esc(o.placa)}</div>
        <div class="tt-bar-track"><div class="tt-bar-fill ${cls}" style="width:${Math.max(2, (val(o) / max) * 100)}%"></div></div>
        <div class="tt-bar-val">${disp(o)}</div>
      </div>`).join("");
  }

  function renderCharts() {
    const map = new Map();
    datos.forEach((r) => {
      if (!map.has(r.placa)) map.set(r.placa, { placa: r.placa, veces: 0, ms: 0 });
      const o = map.get(r.placa);
      o.veces++;
      o.ms += diffMs(r.ingreso, r.salida);
    });
    const arr = [...map.values()];
    $("ttSubVeces").innerHTML = `<b>${arr.length}</b> unidades`;
    $("ttSubDias").innerHTML = `<b>${(arr.reduce((a, o) => a + o.ms, 0) / 864e5).toFixed(2)}</b> días totales`;
    barras("ttChartVeces", arr.slice().sort((a, b) => b.veces - a.veces || a.placa.localeCompare(b.placa)),
      (o) => o.veces, (o) => o.veces, (o) => `${o.veces} ingreso${o.veces === 1 ? "" : "s"}`, "azul");
    barras("ttChartDias", arr.slice().sort((a, b) => b.ms - a.ms || a.placa.localeCompare(b.placa)),
      (o) => o.ms, (o) => (o.ms / 864e5).toFixed(1) + " d", (o) => fmtDur(o.ms), "ambar");
  }

  function acciones(r, conSalida) {
    return `<div class="acciones-row">
      ${conSalida ? `<button class="btn-cerrar" data-ttsalida="${r.id}">Salida</button>` : ""}
      <button class="btn-del tt-edit" data-ttedit="${r.id}" title="Editar">✏️</button>
      <button class="btn-borrar" data-ttdel="${r.id}" title="Eliminar">🗑</button>
    </div>`;
  }

  function vacio(cols, q, txtVacio) {
    return `<tr><td colspan="${cols}"><div class="empty-state">
      <div class="big-icon">${q ? "🔎" : "🚛"}</div>
      <div class="empty-title">${q ? "Sin resultados" : txtVacio}</div>
      <div class="empty-sub">${q ? "Prueba con otra placa, taller o motivo." : "Presiona el botón <b>+</b> para registrar un ingreso."}</div>
    </div></td></tr>`;
  }

  function toolbar(id, lista, etiqueta, extra, busqId, q, botones) {
    const tb = $(id);
    if (!tb.querySelector("#" + busqId)) {
      tb.innerHTML = `<span class="tt-resumen"></span>
        <span class="toolbar-right">
          <input type="search" class="t-search" id="${busqId}" placeholder="🔍 Buscar placa, taller, motivo…" />
          ${botones}
        </span>`;
    }
    tb.querySelector(".tt-resumen").innerHTML = `<span><b>${lista.length}</b> ${etiqueta}</span>${cuentaTipos(lista)}${extra}`;
    const inp = $(busqId);
    if (document.activeElement !== inp) inp.value = q;
  }

  function renderActivos() {
    const todos = datos.filter((r) => !r.salida);
    const largas = todos.filter((r) => diffMs(r.ingreso, null) / 864e5 >= DIAS_ALERTA).length;
    toolbar("ttToolbarActivos", todos, "en taller",
      `<span>·</span><span><b style="color:var(--alta)">${largas}</b> con +${DIAS_ALERTA} días</span>`,
      "ttBuscarAct", qAct, "");
    const lista = todos.filter((r) => coincide(r, qAct)).sort((a, b) => new Date(a.ingreso) - new Date(b.ingreso));
    $("ttBodyActivos").innerHTML = !lista.length ? vacio(9, qAct, "No hay unidades en taller") :
      lista.map((r) => {
        const ms = diffMs(r.ingreso, null), d = ms / 864e5;
        return `<tr data-ttrow="${r.id}">
          <td class="placa">${esc(r.placa)}</td>
          <td>${tipoPill(r.placa)}</td>
          <td>${esc(r.taller)}</td>
          <td>${esc(r.motivo)}</td>
          <td>${fmtDia(r.ingreso)}<div class="tt-sub">${fmtHora(r.ingreso)}</div></td>
          <td class="tt-center"><b class="tt-dias warn">${d.toFixed(2)}</b>${d >= DIAS_ALERTA ? `<span class="vencida">+${DIAS_ALERTA} días</span>` : ""}<div class="tt-sub">${fmtDur(ms)}</div></td>
          <td class="tt-obs">${r.obs ? `<span class="tt-obs-txt" title="${esc(r.obs)}">${esc(r.obs)}</span>` : "—"}</td>
          <td><span class="estado pend">En taller</span></td>
          <td>${acciones(r, true)}</td>
        </tr>`;
      }).join("");
  }

  function renderHistorico() {
    const todos = datos.filter((r) => r.salida);
    toolbar("ttToolbarHistorico", todos, "salidas", "", "ttBuscarHis", qHis,
      `<button class="btn-export-hist" id="ttCsv">📊 Exportar Excel</button>
       <button class="btn-batch" id="ttLimpiar">🗑 Borrar todo</button>`);
    const lista = todos.filter((r) => coincide(r, qHis)).sort((a, b) => new Date(b.salida) - new Date(a.salida));
    $("ttBodyHistorico").innerHTML = !lista.length ? vacio(10, qHis, "Aún no hay salidas registradas") :
      lista.map((r) => {
        const ms = diffMs(r.ingreso, r.salida);
        return `<tr data-ttrow="${r.id}">
          <td class="placa">${esc(r.placa)}</td>
          <td>${tipoPill(r.placa)}</td>
          <td>${esc(r.taller)}</td>
          <td>${esc(r.motivo)}</td>
          <td>${fmtDia(r.ingreso)}<div class="tt-sub">${fmtHora(r.ingreso)}</div></td>
          <td>${fmtDia(r.salida)}<div class="tt-sub">${fmtHora(r.salida)}</div></td>
          <td class="tt-center"><b class="tt-dias">${(ms / 864e5).toFixed(2)}</b><div class="tt-sub">${fmtDur(ms)}</div></td>
          <td class="tt-obs">${r.obs ? `<span class="tt-obs-txt" title="${esc(r.obs)}">${esc(r.obs)}</span>` : "—"}</td>
          <td><span class="estado ok">Salió</span></td>
          <td>${acciones(r, false)}</td>
        </tr>`;
      }).join("");
  }

  /* ---------- Modales ---------- */
  const abrir = (id) => $(id).classList.add("show");
  const cerrar = (id) => $(id).classList.remove("show");
  document.querySelectorAll("[data-ttclose]").forEach((b) =>
    b.addEventListener("click", () => b.closest(".modal-overlay").classList.remove("show")));
  const MODALES = ["ttModalReg", "ttModalSalida", "ttModalConf", "llModal"];
  MODALES.forEach((id) =>
    $(id).addEventListener("click", (e) => { if (e.target.id === id) cerrar(id); }));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") MODALES.forEach(cerrar);
  });

  function confirmar(titulo, html, btn, cb) {
    $("ttConfTitle").textContent = titulo;
    $("ttConfBody").innerHTML = html;
    $("ttConfOk").textContent = btn;
    confCb = cb;
    abrir("ttModalConf");
  }
  $("ttConfOk").addEventListener("click", () => { const cb = confCb; cerrar("ttModalConf"); confCb = null; cb && cb(); });

  function syncTipo() {
    const v = normPlaca($("ttPlaca").value), t = PLACA_TIPO.get(v), el = $("ttTipo");
    el.value = t ? TIPO_LABEL[t] : v ? "No registrado" : "";
    el.dataset.tipo = t || "";
  }
  $("ttPlaca").addEventListener("input", syncTipo);
  $("ttPlaca").addEventListener("change", syncTipo);

  function abrirRegistro(r) {
    editId = r ? r.id : null;
    $("ttRegTitle").textContent = r ? "✏️ Editar registro" : "➕ Registrar ingreso a taller";
    $("ttRegOk").textContent = r ? "Guardar cambios" : "Registrar ingreso";
    $("ttSalidaGroup").style.display = r ? "" : "none";
    $("ttPlaca").value = r ? r.placa : "";
    $("ttTaller").value = r ? r.taller : "";
    $("ttMotivo").value = r ? r.motivo : "";
    $("ttIngreso").value = r ? r.ingreso : nowLocal();
    $("ttSalida").value = r ? r.salida || "" : "";
    $("ttObs").value = r ? r.obs || "" : "";
    syncTipo();
    abrir("ttModalReg");
    setTimeout(() => $("ttPlaca").focus(), 60);
  }
  let vistaActual = "tt-activos";
  $("fabTT").addEventListener("click", () => (vistaActual === "tt-llantero" ? llAbrir(null) : abrirRegistro(null)));

  $("ttRegOk").addEventListener("click", () => {
    const placa = String($("ttPlaca").value).trim().toUpperCase();
    const taller = $("ttTaller").value.trim(), motivo = $("ttMotivo").value.trim();
    const ing = $("ttIngreso").value, sal = editId ? $("ttSalida").value || null : null;
    if (!placa || !taller || !motivo || !ing) { toast("⚠ Completa placa, taller, motivo y fecha de ingreso", "warn"); return; }
    if (sal && new Date(sal) < new Date(ing)) { toast("⚠ La salida no puede ser anterior al ingreso", "warn"); return; }
    if (editId) {
      const r = datos.find((x) => x.id === editId);
      if (!r) return;
      Object.assign(r, { placa, tipo: tipoDe(placa), taller, motivo, ingreso: ing, salida: sal, obs: $("ttObs").value.trim() });
      guardar("💾 Registro actualizado");
    } else {
      datos.push({ id: uid(), placa, tipo: tipoDe(placa), taller, motivo, ingreso: ing, salida: null,
        obs: $("ttObs").value.trim(), creado: new Date().toISOString() });
      guardar("✅ Ingreso registrado · " + placa);
      if (!document.getElementById("panel-tt-activos").classList.contains("active")) window.switchView("tt-activos");
    }
    cerrar("ttModalReg");
    editId = null;
    render();
  });

  $("ttSalidaOk").addEventListener("click", () => {
    const r = datos.find((x) => x.id === salidaId);
    const val = $("ttSalidaInput").value;
    if (!r || !val) return;
    if (new Date(val) < new Date(r.ingreso)) { toast("⚠ La salida no puede ser anterior al ingreso", "warn"); return; }
    r.salida = val;
    guardar("🚪 Salida registrada · " + r.placa);
    cerrar("ttModalSalida");
    salidaId = null;
    render();
  });

  /* ---------- Acciones en tablas ---------- */
  document.querySelectorAll(".tt-tab").forEach((tabla) =>
    tabla.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.ttsalida) {
        const r = datos.find((x) => x.id === b.dataset.ttsalida);
        if (!r) return;
        salidaId = r.id;
        $("ttSalidaInfo").innerHTML = `<span class="placa">${esc(r.placa)}</span> ${tipoPill(r.placa)}
          <div class="tt-sub">${esc(r.taller)} · ${esc(r.motivo)} · Ingresó: ${fmtFecha(r.ingreso)}</div>`;
        $("ttSalidaInput").value = nowLocal();
        abrir("ttModalSalida");
      } else if (b.dataset.ttedit) {
        const r = datos.find((x) => x.id === b.dataset.ttedit);
        r && abrirRegistro(r);
      } else if (b.dataset.ttdel) {
        const r = datos.find((x) => x.id === b.dataset.ttdel);
        if (!r) return;
        confirmar("🗑 Confirmar eliminación",
          `¿Eliminar el registro de la placa <b class="placa">${esc(r.placa)}</b> (${fmtFecha(r.ingreso)})?<br><br>Esta acción no se puede deshacer.`,
          "🗑 Eliminar", () => { datos = datos.filter((x) => x.id !== r.id); guardar("🗑 Registro eliminado"); render(); });
      }
    }));

  /* ---------- Buscadores, Excel y borrar todo (delegados: la barra se dibuja una vez) ---------- */
  document.addEventListener("input", (e) => {
    if (e.target.id === "ttBuscarAct") { qAct = e.target.value.trim().toLowerCase(); renderActivos(); }
    if (e.target.id === "ttBuscarHis") { qHis = e.target.value.trim().toLowerCase(); renderHistorico(); }
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("#ttCsv")) exportarExcel();
    if (e.target.closest("#ttLimpiar")) {
      if (!datos.length) return toast("No hay registros", "warn");
      confirmar("🗑 Borrar todo",
        "¿Seguro que deseas borrar <b>TODOS</b> los registros de Taller tercero (activos e histórico)?<br><br>Esta acción no se puede deshacer.",
        "🗑 Borrar todo", () => { datos = []; guardar("🗑 Registros borrados"); render(); });
    }
  });

  // Devuelve una celda de fecha real de Excel (se puede ordenar y filtrar por fecha)
  function celdaFecha(v, conHora) {
    let y, mo, d, h = 0, mi = 0;
    if (conHora) {
      const f = fecha(v);
      if (!f) return "";
      y = f.getFullYear(); mo = f.getMonth(); d = f.getDate(); h = f.getHours(); mi = f.getMinutes();
    } else {
      const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return "";
      y = +m[1]; mo = +m[2] - 1; d = +m[3];
    }
    return { t: "n", v: Date.UTC(y, mo, d, h, mi) / 864e5 + 25569, z: conHora ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy" };
  }

  async function exportarExcel() {
    if (!datos.length) return toast("No hay registros para exportar", "warn");
    await (window.__cargarXLSX ? window.__cargarXLSX() : Promise.resolve());
    if (!window.XLSX) return toast("No se pudo cargar la librería de Excel. Revisa tu conexión.", "error");
    const cab = ["Placa", "Tipo", "Taller", "Motivo", "Ingreso", "Salida", "Dias en taller", "Estado", "Observaciones"];
    const filas = datos.map((r) => [
      r.placa, tipoDe(r.placa) ? TIPO_LABEL[tipoDe(r.placa)] : "—", r.taller, r.motivo,
      celdaFecha(r.ingreso, true), r.salida ? celdaFecha(r.salida, true) : "",
      Number((diffMs(r.ingreso, r.salida) / 864e5).toFixed(2)), r.salida ? "Salió" : "En taller", r.obs || "",
    ]);
    const ws = XLSX.utils.aoa_to_sheet([cab, ...filas]);
    ws["!cols"] = [{ wch: 11 }, { wch: 12 }, { wch: 24 }, { wch: 28 }, { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 11 }, { wch: 40 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Taller tercero");
    XLSX.writeFile(wb, "taller_tercero_" + new Date().toISOString().slice(0, 10) + ".xlsx");
    toast("Excel descargado 📊", "info");
  }

  /* ---------- Lista desplegable compacta (reemplaza el datalist del navegador) ---------- */
  const MOTIVOS = ["Mantenimiento preventivo", "Reparación de motor", "Frenos", "Transmisión / caja",
    "Sistema eléctrico", "Llantas / suspensión", "Carrocería / planchado", "Refrigeración", "Cambio de aceite", "Otro"];
  const PLACAS = [...PLACA_TIPO.keys()].sort();

  function autocompletar(input, fuente, pintar, alElegir) {
    const box = document.createElement("div");
    box.className = "tt-ac";
    document.body.appendChild(box);
    let items = [], sel = -1;
    const ubicar = () => {
      const r = input.getBoundingClientRect();
      const abajo = window.innerHeight - r.bottom;
      box.style.left = r.left + "px";
      box.style.width = r.width + "px";
      if (abajo < 230 && r.top > abajo) { box.style.top = ""; box.style.bottom = window.innerHeight - r.top + 4 + "px"; }
      else { box.style.bottom = ""; box.style.top = r.bottom + 4 + "px"; }
    };
    const ocultar = () => { box.classList.remove("show"); sel = -1; };
    const marcar = () => box.querySelectorAll(".tt-ac-item").forEach((el, i) => {
      el.classList.toggle("sel", i === sel);
      i === sel && el.scrollIntoView({ block: "nearest" });
    });
    const mostrar = () => {
      const q = input.value.trim().toUpperCase().replace(/[\s-]/g, "");
      items = fuente().filter((x) => !q || x.toUpperCase().replace(/[\s-]/g, "").includes(q));
      if (!items.length || (items.length === 1 && items[0].toUpperCase() === input.value.trim().toUpperCase())) return ocultar();
      sel = -1;
      box.innerHTML = items.map((x, i) => `<div class="tt-ac-item" data-i="${i}">${pintar(x)}</div>`).join("");
      ubicar();
      box.classList.add("show");
    };
    const elegir = (i) => {
      if (i < 0 || i >= items.length) return;
      input.value = items[i];
      ocultar();
      alElegir && alElegir();
    };
    input.setAttribute("autocomplete", "off");
    input.addEventListener("input", mostrar);
    input.addEventListener("click", mostrar);
    input.addEventListener("blur", () => setTimeout(ocultar, 120));
    input.addEventListener("keydown", (e) => {
      if (!box.classList.contains("show")) { if (e.key === "ArrowDown") mostrar(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); marcar(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); marcar(); }
      else if (e.key === "Enter" && sel >= 0) { e.preventDefault(); elegir(sel); }
      else if (e.key === "Escape") { e.stopPropagation(); ocultar(); }
    });
    box.addEventListener("mousedown", (e) => {
      const it = e.target.closest(".tt-ac-item");
      if (it) { e.preventDefault(); elegir(+it.dataset.i); }
    });
    window.addEventListener("resize", () => box.classList.contains("show") && ubicar());
    document.addEventListener("scroll", () => box.classList.contains("show") && ubicar(), true);
    return { ocultar };
  }

  const acPlaca = autocompletar($("ttPlaca"), () => PLACAS,
    (p) => `<span class="placa">${p}</span>${tipoPill(p)}`, syncTipo);
  const acMotivo = autocompletar($("ttMotivo"), () => MOTIVOS, (m) => esc(m));
  document.querySelectorAll("#ttModalReg [data-ttclose], #ttRegOk").forEach((b) =>
    b.addEventListener("click", () => { acPlaca.ocultar(); acMotivo.ocultar(); }));


  /* ================================================================
     DEYSI LLANTERO · servicios de llantería por mes
     Datos: localStorage "llantero_registros_v7" + campo "llantero" en la nube
     ================================================================ */
  const LL_KEY = "llantero_registros_v7";
  const SERVICIOS = [
    { nombre: "Enllante / Desenllante", precio: 25, unidad: "llanta" },
    { nombre: "Parchado", precio: 70, unidad: "parcha" },
    { nombre: "Rotación", precio: 25, unidad: "llanta" },
    { nombre: "Auxilio mecánico", precio: 120, unidad: "servicio" },
    { nombre: "Venta de pitón", precio: 30, unidad: "unidad" },
    { nombre: "Cámara", precio: 30, unidad: "unidad" },
  ];
  const SOLO_UNO = "Auxilio mecánico";
  let ll = [];
  let llEditId = null;
  let llQ = "";
  const soles = (n) => "S/ " + Number(n || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const fmtF = (f) => { if (!f) return "—"; const [y, m, d] = String(f).split("-"); return `${d}/${m}/${y}`; };
  const subt = (r) => (Number(r.cantidad) || 0) * (Number(r.precio) || 0);
  const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const nombreMes = (ym) => { const [y, m] = String(ym).split("-"); return (MESES[+m - 1] || "") + " " + y; };

  function llCargar() {
    try { ll = JSON.parse(localStorage.getItem(LL_KEY)) || []; } catch (e) { ll = []; }
    if (!Array.isArray(ll)) ll = [];
  }
  function llGuardar(msg) {
    try { localStorage.setItem(LL_KEY, JSON.stringify(ll)); } catch (e) {}
    subir();
    msg && toast(msg, "success", 1600);
  }
  window.__llGet = () => ll;
  window.__llApplyRemote = (arr) => {
    ll = Array.isArray(arr) ? arr : [];
    try { localStorage.setItem(LL_KEY, JSON.stringify(ll)); } catch (e) {}
    llRender();
  };

  const mesSel = () => $("llMes").value || hoyISO().slice(0, 7);
  const delMes = () => ll.filter((r) => String(r.fecha || "").startsWith(mesSel()));

  function llRender() {
    const mes = delMes();
    $("llCountMes").textContent = ll.filter((r) => String(r.fecha || "").startsWith(hoyISO().slice(0, 7))).length;
    $("llExcel").disabled = !mes.length;

    const total = mes.reduce((a, r) => a + subt(r), 0);
    const placas = new Set(mes.map((r) => r.placa || "SIN PLACA"));
    $("llKpis").innerHTML = [
      { v: mes.length, l: "🛞 Servicios del mes", c: "#c07c00" },
      { v: soles(total), l: "💰 Total del mes", c: "var(--baja)" },
      { v: placas.size, l: "🚛 Placas atendidas", c: "var(--primary)" },
      { v: soles(mes.length ? total / mes.length : 0), l: "📈 Promedio por servicio", c: "var(--alineacion)" },
    ].map((k) => `<div class="kpi" style="--c:${k.c}"><div class="val">${k.v}</div><div class="lbl">${k.l}</div></div>`).join("");

    // Gráfico: placas con más gasto
    const porPlaca = new Map();
    mes.forEach((r) => { const p = r.placa || "SIN PLACA"; porPlaca.set(p, (porPlaca.get(p) || 0) + subt(r)); });
    const arrP = [...porPlaca].map(([placa, monto]) => ({ placa, monto })).sort((a, b) => b.monto - a.monto);
    $("llSubPlacas").innerHTML = `<b>${arrP.length}</b> placas · ${nombreMes(mesSel())}`;
    barras("llChartPlacas", arrP, (o) => o.monto, (o) => soles(o.monto), (o) => soles(o.monto), "azul");

    // Gráfico: servicios más pedidos
    const porServ = new Map();
    mes.forEach((r) => porServ.set(r.servicio, (porServ.get(r.servicio) || 0) + (Number(r.cantidad) || 0)));
    const arrS = [...porServ].map(([placa, cant]) => ({ placa, cant })).sort((a, b) => b.cant - a.cant);
    $("llSubServ").innerHTML = `<b>${arrS.reduce((a, o) => a + o.cant, 0)}</b> trabajos`;
    barras("llChartServ", arrS, (o) => o.cant, (o) => o.cant + (o.cant === 1 ? " vez" : " veces"), (o) => o.cant + " veces", "ambar");
    $("llChartServ").querySelectorAll(".tt-bar-label").forEach((el) => el.classList.remove("placa"));
    $("llChartServ").classList.add("ll-serv");

    // Barra de resumen + buscador
    const tb = $("llToolbar");
    if (!tb.querySelector("#llBuscar")) {
      tb.innerHTML = `<span class="tt-resumen"></span>
        <span class="toolbar-right"><input type="search" class="t-search" id="llBuscar" placeholder="🔍 Buscar placa, trabajo, detalle…" /></span>`;
    }
    tb.querySelector(".tt-resumen").innerHTML =
      `<span><b>${mes.length}</b> servicios en ${nombreMes(mesSel())}</span><span>·</span><span><b style="color:var(--baja)">${soles(total)}</b> total</span>`;
    const inp = $("llBuscar");
    if (document.activeElement !== inp) inp.value = llQ;

    const lista = mes
      .filter((r) => !llQ || [r.placa, r.servicio, r.nota, fmtF(r.fecha)].some((x) => String(x || "").toLowerCase().includes(llQ)))
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado || "").localeCompare(String(a.creado || "")));
    $("llBody").innerHTML = !lista.length
      ? `<tr><td colspan="8"><div class="empty-state">
          <div class="big-icon">${llQ ? "🔎" : "🛞"}</div>
          <div class="empty-title">${llQ ? "Sin resultados" : "No hay trabajos en " + nombreMes(mesSel())}</div>
          <div class="empty-sub">${llQ ? "Prueba con otra placa o trabajo." : "Presiona el botón <b>+</b> para anotar un trabajo realizado."}</div>
        </div></td></tr>`
      : lista.map((r) => `<tr>
          <td>${fmtF(r.fecha)}</td>
          <td class="placa">${esc(r.placa || "—")}</td>
          <td>${esc(r.servicio)}</td>
          <td class="tt-center">${esc(r.cantidad)}</td>
          <td class="tt-right">${soles(r.precio)}</td>
          <td class="tt-right"><b>${soles(subt(r))}</b></td>
          <td class="tt-obs">${r.nota ? `<span class="tt-obs-txt" title="${esc(r.nota)}">${esc(r.nota)}</span>` : "—"}</td>
          <td><div class="acciones-row">
            <button class="btn-del tt-edit" data-lledit="${r.id}" title="Editar">✏️</button>
            <button class="btn-borrar" data-lldel="${r.id}" title="Eliminar">🗑</button>
          </div></td>
        </tr>`).join("");
  }

  // ----- Formulario -----
  $("llServicio").innerHTML = SERVICIOS.map((sv, i) => `<option value="${i}">${sv.nombre} — ${soles(sv.precio)}</option>`).join("");
  function llPreview() {
    $("llPreview").textContent = soles((parseFloat($("llCantidad").value) || 0) * (parseFloat($("llPrecio").value) || 0));
  }
  function llServicioCambio(ponerPrecio) {
    const sv = SERVICIOS[+$("llServicio").value];
    if (!sv) return;
    if (ponerPrecio) $("llPrecio").value = sv.precio.toFixed(2);
    const uno = sv.nombre === SOLO_UNO;
    if (uno) $("llCantidad").value = 1;
    $("llCantidad").disabled = uno;
    llPreview();
  }
  $("llServicio").addEventListener("change", () => llServicioCambio(true));
  $("llCantidad").addEventListener("input", llPreview);
  $("llPrecio").addEventListener("input", llPreview);

  function llAbrir(r) {
    llEditId = r ? r.id : null;
    $("llModalTitle").textContent = r ? "✏️ Editar trabajo" : "🛞 Anotar trabajo realizado";
    $("llOk").textContent = r ? "Guardar cambios" : "Guardar trabajo";
    $("llPlaca").value = r ? r.placa : "";
    const mesAct = mesSel();
    $("llFecha").value = r ? r.fecha : hoyISO().startsWith(mesAct) ? hoyISO() : mesAct + "-01";
    const idx = r ? Math.max(0, SERVICIOS.findIndex((x) => x.nombre === r.servicio)) : 0;
    $("llServicio").value = idx;
    $("llNota").value = r ? r.nota || "" : "";
    $("llCantidad").value = r ? r.cantidad : 1;
    $("llPrecio").value = r ? Number(r.precio).toFixed(2) : SERVICIOS[idx].precio.toFixed(2);
    llServicioCambio(false);
    abrir("llModal");
    setTimeout(() => $("llPlaca").focus(), 60);
  }

  $("llOk").addEventListener("click", () => {
    const placa = String($("llPlaca").value).trim().toUpperCase();
    const fecha = $("llFecha").value;
    const sv = SERVICIOS[+$("llServicio").value];
    let cantidad = parseFloat($("llCantidad").value);
    const precio = parseFloat($("llPrecio").value);
    if (sv && sv.nombre === SOLO_UNO) cantidad = 1;
    if (!placa || !fecha || !sv) return toast("⚠ Completa placa, fecha y tipo de trabajo", "warn");
    if (!(cantidad > 0)) return toast("⚠ La cantidad debe ser mayor a 0", "warn");
    if (!(precio >= 0)) return toast("⚠ Ingresa un precio válido", "warn");
    const datosForm = { fecha, placa, servicio: sv.nombre, unidad: sv.unidad, cantidad, precio, nota: $("llNota").value.trim() };
    if (llEditId) {
      const r = ll.find((x) => x.id === llEditId);
      if (!r) return;
      Object.assign(r, datosForm);
      llGuardar("💾 Trabajo actualizado");
    } else {
      ll.unshift({ id: uid(), ...datosForm, creado: new Date().toISOString() });
      llGuardar("✅ Trabajo anotado · " + placa);
    }
    if (!fecha.startsWith(mesSel())) $("llMes").value = fecha.slice(0, 7);
    cerrar("llModal");
    llEditId = null;
    llRender();
  });

  // ----- Acciones de tabla, buscador y mes -----
  $("llTabla").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.lledit) { const r = ll.find((x) => x.id === b.dataset.lledit); r && llAbrir(r); }
    if (b.dataset.lldel) {
      const r = ll.find((x) => x.id === b.dataset.lldel);
      if (!r) return;
      confirmar("🗑 Confirmar eliminación",
        `¿Eliminar el trabajo <b>${esc(r.servicio)}</b> de la placa <b class="placa">${esc(r.placa)}</b> (${fmtF(r.fecha)} · ${soles(subt(r))})?<br><br>Esta acción no se puede deshacer.`,
        "🗑 Eliminar", () => { ll = ll.filter((x) => x.id !== r.id); llGuardar("🗑 Trabajo eliminado"); llRender(); });
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "llBuscar") { llQ = e.target.value.trim().toLowerCase(); llRender(); }
  });
  $("llMes").addEventListener("change", () => { llQ = ""; llRender(); });

  // ----- Excel y cierre de mes -----
  $("llExcel").addEventListener("click", async () => {
    const mes = delMes().slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    if (!mes.length) return toast("No hay trabajos en este mes", "warn");
    await (window.__cargarXLSX ? window.__cargarXLSX() : Promise.resolve());
    const ym = mesSel();
    const total = mes.reduce((a, r) => a + subt(r), 0);
    if (!window.XLSX) return toast("No se pudo cargar la librería de Excel. Revisa tu conexión.", "error");
    const filas = [["Fecha", "Placa", "Tipo de trabajo", "Cantidad", "Precio unitario (S/)", "Subtotal (S/)", "Detalle"]];
    mes.forEach((r) => filas.push([celdaFecha(r.fecha, false), r.placa, r.servicio, Number(r.cantidad), Number(r.precio), subt(r), r.nota || ""]));
    filas.push([], ["", "", "", "", "TOTAL MES", total, ""]);
    const ws = XLSX.utils.aoa_to_sheet(filas);
    ws["!cols"] = [{ wch: 12 }, { wch: 11 }, { wch: 24 }, { wch: 10 }, { wch: 18 }, { wch: 14 }, { wch: 48 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Llantero " + ym);
    XLSX.writeFile(wb, `Consolidado_Llantero_${ym}.xlsx`);
    toast(`📥 Excel de ${nombreMes(ym)} descargado`, "success");
    setTimeout(() => confirmar("✅ Excel descargado",
      `Se descargó el consolidado de <b>${nombreMes(ym)}</b> (${mes.length} trabajos · ${soles(total)}).<br><br>¿Deseas <b>cerrar el mes</b> y borrar estos registros para empezar de cero? Los demás meses no se tocan.`,
      "🗑 Cerrar mes y borrar", () => {
        ll = ll.filter((r) => !String(r.fecha || "").startsWith(ym));
        llGuardar("🗑 Mes cerrado");
        llRender();
      }), 400);
  });

  const acLlPlaca = autocompletar($("llPlaca"), () => PLACAS, (p) => `<span class="placa">${p}</span>${tipoPill(p)}`);
  document.querySelectorAll("#llModal [data-ttclose], #llOk").forEach((b) => b.addEventListener("click", () => acLlPlaca.ocultar()));
  $("llMes").value = hoyISO().slice(0, 7);
  llCargar();

  /* ---------- Inicio ---------- */
  window.__ttOnView = (v) => { vistaActual = v || vistaActual; render(); llRender(); };
  cargar();
  render();
  llRender();
  setInterval(() => { if (datos.some((r) => !r.salida)) { renderKpis(); renderCharts(); renderActivos(); } }, 6e4);
})();
