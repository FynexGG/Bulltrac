/* ================================================================
   TALLER TERCERO · Control de tractos en taller externo
   Integrado al sistema Control Vehicular (misma nube y diseño).
   Vista: tt-activos (resumen + activos arriba + histórico abajo)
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
  const KEY = "tractos_taller_v1";

  const PLACA_TIPO = new Map();
  Object.entries(CATALOGO).forEach(([t, ps]) => ps.forEach((p) => PLACA_TIPO.set(p, t)));
  const normPlaca = (p) => String(p || "").trim().toUpperCase().replace(/[\s-]/g, "");
  const tipoDe = (p) => PLACA_TIPO.get(normPlaca(p)) || null;
  // Devuelve la placa tal como está en el catálogo, o null si no existe
  window.__placaCat = (p) => (PLACA_TIPO.has(normPlaca(p)) ? normPlaca(p) : null);

  /* ---------- Estado ---------- */
  let datos = [];
  let salidaId = null;
  let editId = null;
  let confCb = null;
  let qAct = "";
  let qHis = "";
  let fPlaca = "";

  /* ---------- Utilidades ---------- */
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // Solo fechas (sin horas): "YYYY-MM-DD"
  function nowLocal() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }
  const soloDia = (v) => String(v || "").slice(0, 10);
  const fecha = (v) => { const d = new Date(v); return isNaN(d) ? null : d; };
  const fmtDia = (v) => {
    const m = soloDia(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? m[3] + "/" + m[2] + "/" + m[1] : "—";
  };
  const fmtFecha = (v) => (v ? fmtDia(v) : "—");
  const diaUTC = (v) => {
    const m = soloDia(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  };
  // Días enteros en taller (de la fecha de ingreso a la de salida, o a hoy)
  function diffDias(ing, sal) {
    const a = diaUTC(ing), b = diaUTC(sal || nowLocal());
    if (isNaN(a) || isNaN(b)) return 0;
    return Math.max(0, Math.round((b - a) / 864e5));
  }
  const fmtDias = (d) => d + (d === 1 ? " día" : " días");
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  const coincide = (r, q) =>
    !q || [r.placa, r.taller, r.motivo, TIPO_PILL[tipoDe(r.placa)]].some((x) => String(x || "").toLowerCase().includes(q));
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
    const totDias = datos.reduce((a, r) => a + diffDias(r.ingreso, r.salida), 0);
    const cerrados = datos.filter((r) => r.salida);
    $("ttKpis").innerHTML = [
      { v: activos.length, l: "🔧 En taller ahora", c: "#c07c00" },
      { v: cerrados.length, l: "✅ Salidas registradas", c: "var(--baja)" },
      { v: datos.length, l: "📋 Total de ingresos", c: "var(--primary)" },
      { v: totDias, l: "⏱ Días acumulados", c: "var(--primary-dark)" },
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
      if (!map.has(r.placa)) map.set(r.placa, { placa: r.placa, veces: 0, dias: 0 });
      const o = map.get(r.placa);
      o.veces++;
      o.dias += diffDias(r.ingreso, r.salida);
    });
    const arr = [...map.values()];
    $("ttSubVeces").innerHTML = `<b>${arr.length}</b> unidades`;
    $("ttSubDias").innerHTML = `<b>${arr.reduce((a, o) => a + o.dias, 0)}</b> días totales`;
    barras("ttChartVeces", arr.slice().sort((a, b) => b.veces - a.veces || a.placa.localeCompare(b.placa)),
      (o) => o.veces, (o) => o.veces, (o) => `${o.veces} ingreso${o.veces === 1 ? "" : "s"}`, "azul");
    barras("ttChartDias", arr.slice().sort((a, b) => b.dias - a.dias || a.placa.localeCompare(b.placa)),
      (o) => o.dias, (o) => o.dias + " d", (o) => fmtDias(o.dias), "ambar");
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

  const trunc = (v) => (v ? `<span class="tt-trunc" title="${esc(v)}">${esc(v)}</span>` : "—");

  /* ---------- Filtro por placa (en la cabecera del histórico) ---------- */
  const hayFiltros = () => !!fPlaca;
  const pasaFiltros = (r) => !fPlaca || normPlaca(r.placa) === fPlaca;
  function filtrosHist(todos) {
    const placas = [...new Set(todos.map((r) => normPlaca(r.placa)).filter(Boolean))].sort();
    if (fPlaca && !placas.includes(fPlaca)) fPlaca = "";
    const sel = $("ttFPlaca");
    sel.innerHTML = `<option value="">${fPlaca ? "Todas las placas" : "Placa ▾"}</option>` +
      placas.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
    sel.value = fPlaca;
    sel.classList.toggle("activo", !!fPlaca);
  }
  document.addEventListener("change", (e) => {
    if (e.target.id === "ttFPlaca") { fPlaca = e.target.value; renderHistorico(); }
  });

  function renderActivos() {
    const todos = datos.filter((r) => !r.salida);
    toolbar("ttToolbarActivos", todos, "en taller", "", "ttBuscarAct", qAct, "");
    const lista = todos.filter((r) => coincide(r, qAct)).sort((a, b) => new Date(a.ingreso) - new Date(b.ingreso));
    $("ttBodyActivos").innerHTML = !lista.length ? vacio(7, qAct, "No hay unidades en taller") :
      lista.map((r) => {
        const d = diffDias(r.ingreso, null);
        return `<tr data-ttrow="${r.id}">
          <td class="placa">${esc(r.placa)}</td>
          <td>${tipoPill(r.placa)}</td>
          <td class="tt-cut">${trunc(r.taller)}</td>
          <td class="tt-cut tt-motivo">${trunc(r.motivo)}</td>
          <td>${fmtDia(r.ingreso)}</td>
          <td class="tt-center"><b class="tt-dias warn">${d}</b><div class="tt-sub">${fmtDias(d)}</div></td>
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
    filtrosHist(todos);
    const lista = todos.filter((r) => coincide(r, qHis) && pasaFiltros(r)).sort((a, b) => new Date(b.salida) - new Date(a.salida));
    $("ttBodyHistorico").innerHTML = !lista.length ? vacio(9, qHis || hayFiltros(), "Aún no hay salidas registradas") :
      lista.map((r) => {
        const d = diffDias(r.ingreso, r.salida);
        return `<tr data-ttrow="${r.id}">
          <td class="placa">${esc(r.placa)}</td>
          <td>${tipoPill(r.placa)}</td>
          <td class="tt-cut">${trunc(r.taller)}</td>
          <td class="tt-cut tt-motivo">${trunc(r.motivo)}</td>
          <td>${fmtDia(r.ingreso)}</td>
          <td>${fmtDia(r.salida)}</td>
          <td class="tt-center"><b class="tt-dias">${d}</b><div class="tt-sub">${fmtDias(d)}</div></td>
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
  const MODALES = ["ttModalReg", "ttModalSalida", "ttModalConf"];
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
    $("ttIngreso").value = r ? soloDia(r.ingreso) : nowLocal();
    $("ttSalida").value = r ? soloDia(r.salida) : "";
    syncTipo();
    abrir("ttModalReg");
    setTimeout(() => $("ttPlaca").focus(), 60);
  }
  let vistaActual = "tt-activos";
  $("fabTT").addEventListener("click", () => abrirRegistro(null));

  $("ttRegOk").addEventListener("click", () => {
    const placa = normPlaca($("ttPlaca").value);
    const taller = $("ttTaller").value.trim(), motivo = $("ttMotivo").value.trim();
    const ing = $("ttIngreso").value, sal = editId ? $("ttSalida").value || null : null;
    if (!placa || !taller || !motivo || !ing) { toast("⚠ Completa placa, taller, motivo y fecha de ingreso", "warn"); return; }
    if (!PLACA_TIPO.has(normPlaca(placa))) { toast(`⚠ La placa ${placa} no existe en la lista. Elige una placa de la lista.`, "warn"); $("ttPlaca").focus(); return; }
    if (sal && sal < ing) { toast("⚠ La salida no puede ser anterior al ingreso", "warn"); return; }
    if (editId) {
      const r = datos.find((x) => x.id === editId);
      if (!r) return;
      Object.assign(r, { placa, tipo: tipoDe(placa), taller, motivo, ingreso: ing, salida: sal });
      guardar("💾 Registro actualizado");
    } else {
      datos.push({ id: uid(), placa, tipo: tipoDe(placa), taller, motivo, ingreso: ing, salida: null,
        creado: new Date().toISOString() });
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
    if (val < soloDia(r.ingreso)) { toast("⚠ La salida no puede ser anterior al ingreso", "warn"); return; }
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
    const cab = ["Placa", "Tipo", "Taller", "Motivo", "Ingreso", "Salida", "Dias en taller", "Estado"];
    const filas = datos.map((r) => [
      r.placa, tipoDe(r.placa) ? TIPO_LABEL[tipoDe(r.placa)] : "—", r.taller, r.motivo,
      celdaFecha(r.ingreso, false), r.salida ? celdaFecha(r.salida, false) : "",
      diffDias(r.ingreso, r.salida), r.salida ? "Salió" : "En taller",
    ]);
    const ws = XLSX.utils.aoa_to_sheet([cab, ...filas]);
    ws["!cols"] = [{ wch: 11 }, { wch: 12 }, { wch: 24 }, { wch: 28 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 11 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Taller tercero");
    XLSX.writeFile(wb, "taller_tercero_" + new Date().toISOString().slice(0, 10) + ".xlsx");
    toast("Excel descargado 📊", "info");
  }

  /* ---------- Lista desplegable compacta (reemplaza el datalist del navegador) ---------- */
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
  document.querySelectorAll("#ttModalReg [data-ttclose], #ttRegOk").forEach((b) =>
    b.addEventListener("click", () => acPlaca.ocultar()));

  /* Misma lista desplegable escribible en Pendientes · "Nueva observación pendiente" */
  if ($("addPlaca")) {
    const acPend = autocompletar($("addPlaca"), () => PLACAS,
      (p) => `<span class="placa">${p}</span>${tipoPill(p)}`,
      () => { const m = $("addMotivo"); m && m.focus(); });
    ["btnCloseAgregar", "btnCancelarAgregar", "btnGuardarNueva"].forEach((id) =>
      $(id) && $(id).addEventListener("click", () => acPend.ocultar()));
  }


  /* ---------- Inicio ---------- */
  window.__ttOnView = (v) => { vistaActual = v || vistaActual; render(); };
  cargar();
  render();
  setInterval(() => { if (datos.some((r) => !r.salida)) { renderKpis(); renderCharts(); renderActivos(); } }, 6e4);
})();
