// === CONFIGURACIÓN DE SUPABASE ===
const SUPABASE_URL = 'https://vbxovoikorfaypownein.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_DxVl9Vv2G6C3ptuX2RFSpQ_30-x5csf';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Estado local
let usuarioActual = null;
let cabanas = [];
let reservas = [];
let fechaVista = new Date();
fechaVista.setDate(1);
let reservaSeleccionadaPanel = null;

// Elementos del DOM
const loginView = document.getElementById('login-view');
const appView = document.getElementById('app-view');
const modal = document.getElementById('modal-reserva');
const reservaForm = document.getElementById('reserva-form');

// === INICIO Y SESIÓN ===
async function init() {
  const { data: { session } } = await db.auth.getSession();
  if (session?.user) {
    mostrarApp(session.user);
  }
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    errEl.textContent = 'Correo o contraseña incorrectos.';
    return;
  }
  mostrarApp(data.user);
});

document.getElementById('btn-logout').addEventListener('click', async () => {
  await db.auth.signOut();
  usuarioActual = null;
  appView.classList.add('hidden');
  loginView.classList.remove('hidden');
});

async function mostrarApp(user) {
  usuarioActual = user;
  document.getElementById('user-badge').textContent = user.email;
  loginView.classList.add('hidden');
  appView.classList.remove('hidden');

  await cargarDatos();
  suscribirTiempoReal();
}

// === CARGA DE DATOS ===
async function cargarDatos() {
  const [resCab, resRes, resBit] = await Promise.all([
    db.from('cabanas').select('*').order('id'),
    db.from('reservas').select('*').order('fecha_inicio'),
    db.from('bitacora').select('*').order('creado_en', { ascending: false }).limit(20)
  ]);

  cabanas = resCab.data || [];
  reservas = resRes.data || [];

  llenarSelectCabanas();
  llenarFiltroCabanas();
  renderCalendario();
  renderBitacora(resBit.data || []);
  renderPanelHoy();
}

function llenarSelectCabanas() {
  const select = document.getElementById('reserva-cabana');
  select.innerHTML = cabanas.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
}

function llenarFiltroCabanas() {
  const select = document.getElementById('filtro-cabana');
  if (!select) return;
  const actual = select.value;
  select.innerHTML = '<option value="todas">Todas las cabañas</option>' +
    cabanas.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
  if ([...select.options].some(o => o.value === actual)) select.value = actual;
}

// === TIEMPO REAL ===
let canalActivo = null;
function suscribirTiempoReal() {
  if (canalActivo) db.removeChannel(canalActivo);
  canalActivo = db
    .channel('cambios-cabanas')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, () => cargarDatos())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bitacora' }, () => cargarDatos())
    .subscribe();
}

// === FESTIVOS DE COLOMBIA (LEY EMILIANI) + TEMPORADAS ===
function obtenerPascua(anio) {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(anio, mes - 1, dia);
}

function trasladarALunes(fecha) {
  const f = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const diaSemana = f.getDay();
  if (diaSemana === 1) return f;
  const diasASumar = diaSemana === 0 ? 1 : (8 - diaSemana);
  f.setDate(f.getDate() + diasASumar);
  return f;
}

function sumarDias(fecha, dias) {
  const f = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  f.setDate(f.getDate() + dias);
  return f;
}

function formatearFechaISO(fecha) {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function obtenerFestivosColombia(anio) {
  const festivos = {};
  const agregar = (fecha, nombre) => {
    const clave = formatearFechaISO(fecha);
    festivos[clave] = festivos[clave] ? `${festivos[clave]} / ${nombre}` : nombre;
  };

  // Fijos
  agregar(new Date(anio, 0, 1), 'Año Nuevo');
  agregar(new Date(anio, 4, 1), 'Día del Trabajo');
  agregar(new Date(anio, 6, 20), 'Día de la Independencia');
  agregar(new Date(anio, 7, 7), 'Batalla de Boyacá');
  agregar(new Date(anio, 11, 8), 'Inmaculada Concepción');
  agregar(new Date(anio, 11, 25), 'Navidad');

  // Ley Emiliani
  agregar(trasladarALunes(new Date(anio, 0, 6)), 'Día de los Reyes Magos');
  agregar(trasladarALunes(new Date(anio, 2, 19)), 'Día de San José');
  agregar(trasladarALunes(new Date(anio, 5, 29)), 'San Pedro y San Pablo');
  agregar(trasladarALunes(new Date(anio, 7, 15)), 'Asunción de la Virgen');
  agregar(trasladarALunes(new Date(anio, 9, 12)), 'Día de la Raza');
  agregar(trasladarALunes(new Date(anio, 10, 1)), 'Todos los Santos');
  agregar(trasladarALunes(new Date(anio, 10, 11)), 'Independencia de Cartagena');

  // Basados en Semana Santa (Pascua)
  const pascua = obtenerPascua(anio);
  agregar(sumarDias(pascua, -3), 'Jueves Santo');
  agregar(sumarDias(pascua, -2), 'Viernes Santo');
  agregar(trasladarALunes(sumarDias(pascua, 39)), 'Ascensión del Señor');
  agregar(trasladarALunes(sumarDias(pascua, 60)), 'Corpus Christi');
  agregar(trasladarALunes(sumarDias(pascua, 68)), 'Sagrado Corazón');

  return festivos;
}

function esTemporadaAlta(fecha, festivosAnio) {
  const mes = fecha.getMonth() + 1;
  const dia = fecha.getDate();
  const diaSemana = fecha.getDay();
  const anio = fecha.getFullYear();

  if (mes === 12 || (mes === 1 && dia <= 15)) return true;
  if ((mes === 6 && dia >= 15) || (mes === 7 && dia <= 20)) return true;

  const pascua = obtenerPascua(anio);
  const ramos = sumarDias(pascua, -7);
  if (fecha >= ramos && fecha <= pascua) return true;

  if (mes === 10 && dia >= 5 && dia <= 13) return true;

  const iso = formatearFechaISO(fecha);
  if (festivosAnio[iso] && diaSemana === 1) return true;
  if (diaSemana === 0 && festivosAnio[formatearFechaISO(sumarDias(fecha, 1))]) return true;
  if (diaSemana === 6 && festivosAnio[formatearFechaISO(sumarDias(fecha, 2))]) return true;
  if (diaSemana === 5 && festivosAnio[formatearFechaISO(sumarDias(fecha, 3))]) return true;

  return false;
}

function renderCalendarioCabecera(anio, mes, diasEnMes, theadId = 'calendario-head') {
  const theadEl = document.getElementById(theadId);
  if (!theadEl) return;

  const festivosAnio = obtenerFestivosColombia(anio);
  let html = '<tr><th>Cabaña</th>';

  for (let d = 1; d <= diasEnMes; d++) {
    const fechaObj = new Date(anio, mes, d);
    const fechaISO = formatearFechaISO(fechaObj);
    const nombreFestivo = festivosAnio[fechaISO] || '';
    const temporadaAlta = esTemporadaAlta(fechaObj, festivosAnio);

    const clases = [];
    if (nombreFestivo) clases.push('es-festivo');
    if (temporadaAlta) clases.push('es-temporada-alta');

    const tooltip = [
      fechaISO,
      nombreFestivo ? `Festivo: ${nombreFestivo}` : '',
      temporadaAlta ? 'Temporada ALTA' : 'Temporada baja'
    ].filter(Boolean).join(' · ');

    const badge = nombreFestivo ? 'F' : (temporadaAlta ? 'A' : '');
    html += `<th class="${clases.join(' ')}" title="${tooltip}">${d}<span class="badge-temporada">${badge}</span></th>`;
  }

  html += '</tr>';
  theadEl.innerHTML = html;
}

// === KPIs ===
function renderKPIs(anio, mes, diasEnMes) {
  const inicioMes = `${anio}-${String(mes + 1).padStart(2, '0')}-01`;
  const finMes = `${anio}-${String(mes + 1).padStart(2, '0')}-${String(diasEnMes).padStart(2, '0')}`;

  const reservasMes = reservas.filter(r => r.fecha_inicio <= finMes && r.fecha_fin > inicioMes);
  const totalCeldas = Math.max(cabanas.length * diasEnMes, 1);

  let nochesOcupadas = 0;
  cabanas.forEach(cab => {
    for (let d = 1; d <= diasEnMes; d++) {
      const fechaStr = `${anio}-${String(mes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const ocupada = reservas.some(r =>
        r.cabana_id === cab.id && fechaStr >= r.fecha_inicio && fechaStr < r.fecha_fin && r.estado !== 'mantenimiento'
      );
      if (ocupada) nochesOcupadas++;
    }
  });

  const ocupacionPct = Math.round((nochesOcupadas / totalCeldas) * 100);
  const totalMonto = reservasMes.reduce((acc, r) => acc + (Number(r.valor_total) || 0), 0);
  const totalAbono = reservasMes.reduce((acc, r) => acc + (Number(r.abono) || 0), 0);
  const saldoPendiente = Math.max(totalMonto - totalAbono, 0);

  const festivosAnio = obtenerFestivosColombia(anio);
  let festivosMes = 0;
  for (let d = 1; d <= diasEnMes; d++) {
    const iso = formatearFechaISO(new Date(anio, mes, d));
    if (festivosAnio[iso]) festivosMes++;
  }

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('kpi-ocupacion', `${ocupacionPct}%`);
  setText('kpi-noches', `${nochesOcupadas} noches reservadas`);
  setText('kpi-total', `$${totalMonto.toLocaleString('es-CO')}`);
  setText('kpi-festivos', `${festivosMes} festivo(s) este mes`);
  setText('kpi-abono', `$${totalAbono.toLocaleString('es-CO')}`);
  setText('kpi-saldo', `$${saldoPendiente.toLocaleString('es-CO')}`);
}

// === CALENDARIO ===
function renderCalendario() {
  const anio = fechaVista.getFullYear();
  const mes = fechaVista.getMonth();
  const diasEnMes = new Date(anio, mes + 1, 0).getDate();

  const titulo = fechaVista.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  document.getElementById('mes-actual-titulo').textContent = titulo;

  renderKPIs(anio, mes, diasEnMes);
  renderCalendarioCabecera(anio, mes, diasEnMes);

  const filtroCab = document.getElementById('filtro-cabana')?.value || 'todas';
  const filtroEst = document.getElementById('filtro-estado')?.value || 'todos';
  const filtroTexto = (document.getElementById('filtro-huesped')?.value || '').trim().toLowerCase();
  const hayFiltroActivo = Boolean(filtroTexto) || filtroEst !== 'todos';

  const cabanasVisibles = cabanas.filter(c => filtroCab === 'todas' || String(c.id) === filtroCab);

  const tbody = document.getElementById('calendario-body');
  tbody.innerHTML = '';

  cabanasVisibles.forEach(cab => {
    const tr = document.createElement('tr');
    const tdNombre = document.createElement('td');
    tdNombre.className = 'cabana-col';
    tdNombre.textContent = cab.nombre;
    tr.appendChild(tdNombre);

    for (let d = 1; d <= diasEnMes; d++) {
      const fechaStr = `${anio}-${String(mes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const reservaDia = reservas.find(r =>
        r.cabana_id === cab.id && fechaStr >= r.fecha_inicio && fechaStr < r.fecha_fin
      );

      const td = document.createElement('td');
      td.className = `celda ${reservaDia ? reservaDia.estado : 'libre'}`;
      td.title = reservaDia ? `${reservaDia.huesped_nombre} (${reservaDia.estado})` : `Libre - ${fechaStr}`;
      td.textContent = reservaDia ? reservaDia.estado[0].toUpperCase() : '';

      if (hayFiltroActivo) {
        const coincideEstado = filtroEst === 'todos' || reservaDia?.estado === filtroEst;
        const coincideTexto = !filtroTexto || (reservaDia?.huesped_nombre || '').toLowerCase().includes(filtroTexto);
        const esMatch = Boolean(reservaDia) && coincideEstado && coincideTexto;
        td.classList.toggle('atenuada', !esMatch);
        td.classList.toggle('resaltada', esMatch);
      }

      if (reservaDia) {
        td.addEventListener('mouseenter', () => mostrarDetallePanel(reservaDia));
        td.addEventListener('click', () => mostrarDetallePanel(reservaDia));
        td.addEventListener('dblclick', () => abrirModalEditar(reservaDia));
      } else {
        td.addEventListener('click', () => abrirModalNueva(cab.id, fechaStr));
      }

      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
}

function mostrarDetallePanel(r) {
  const panelVacio = document.getElementById('detalle-vacio');
  const panelCont = document.getElementById('detalle-contenido');
  if (!panelVacio || !panelCont) return;

  reservaSeleccionadaPanel = r;
  const cabNombre = cabanas.find(c => c.id === r.cabana_id)?.nombre || 'Cabaña';
  const total = Number(r.valor_total) || 0;
  const abono = Number(r.abono) || 0;
  const saldo = total - abono;

  panelVacio.classList.add('hidden');
  panelCont.classList.remove('hidden');
  document.getElementById('detalle-estado').textContent = r.estado;
  document.getElementById('detalle-titulo').textContent = `${r.huesped_nombre} · ${cabNombre}`;
  document.getElementById('detalle-meta').textContent =
    `${r.fecha_inicio} → ${r.fecha_fin} · Admin: ${r.creado_por || 'N/A'}`;
  document.getElementById('detalle-finanzas').textContent =
    `Total: $${total.toLocaleString('es-CO')} | Abono: $${abono.toLocaleString('es-CO')} | Saldo: $${saldo.toLocaleString('es-CO')}`;

  document.getElementById('detalle-btn-wa')?.classList.toggle('hidden', !r.huesped_telefono);
}

function renderBitacora(items) {
  const ul = document.getElementById('bitacora-lista');
  if (!items.length) {
    ul.innerHTML = '<li>Aún no hay movimientos registrados.</li>';
    return;
  }
  ul.innerHTML = items.map(i => {
    const fecha = new Date(i.creado_en).toLocaleString('es-CO', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
    });
    return `<li><strong>${i.usuario}</strong>: ${i.accion} — ${i.detalle}<span>${fecha}</span></li>`;
  }).join('');
}

// === OPERACIÓN DEL DÍA (CHECK-IN / CHECK-OUT / ASEO) ===
function renderPanelHoy() {
  const inputFecha = document.getElementById('hoy-fecha-selector');
  if (!inputFecha) return;

  if (!inputFecha.value) {
    inputFecha.value = formatearFechaISO(new Date());
  }
  const fechaRef = inputFecha.value;

  const llegadas = reservas.filter(r => r.fecha_inicio === fechaRef && r.estado !== 'mantenimiento');
  const salidas = reservas.filter(r => r.fecha_fin === fechaRef && r.estado !== 'mantenimiento');
  const aseos = reservas.filter(r =>
    r.estado === 'mantenimiento' && fechaRef >= r.fecha_inicio && fechaRef < r.fecha_fin
  );

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('hoy-count-in', llegadas.length);
  setText('hoy-count-out', salidas.length);
  setText('hoy-count-aseo', aseos.length + salidas.length);

  const renderLista = (ulId, items, mensajeVacio, tipo) => {
    const ul = document.getElementById(ulId);
    if (!ul) return;
    if (!items.length) {
      ul.innerHTML = `<li class="hoy-vacio">${mensajeVacio}</li>`;
      return;
    }

    ul.innerHTML = '';
    items.forEach(item => {
      const li = document.createElement('li');
      li.className = 'hoy-item';
      const cabNombre = cabanas.find(c => c.id === item.cabana_id)?.nombre || 'Cabaña';
      const saldo = Math.max((Number(item.valor_total) || 0) - (Number(item.abono) || 0), 0);

      if (tipo === 'in') {
        li.innerHTML = `<strong>${cabNombre} · ${item.huesped_nombre}</strong><span>Saldo: $${saldo.toLocaleString('es-CO')} · ${item.estado}</span>`;
      } else if (tipo === 'out') {
        li.innerHTML = `<strong>${cabNombre} · ${item.huesped_nombre}</strong><span>Entrega llave · Saldo: $${saldo.toLocaleString('es-CO')}</span>`;
      } else {
        li.innerHTML = `<strong>${cabNombre}</strong><span>${item.huesped_nombre || 'Bloqueo / Aseo'} (${item.fecha_inicio} → ${item.fecha_fin})</span>`;
      }

      li.addEventListener('click', () => abrirModalEditar(item));
      ul.appendChild(li);
    });
  };

  renderLista('hoy-lista-in', llegadas, 'Sin llegadas programadas.', 'in');
  renderLista('hoy-lista-out', salidas, 'Sin salidas programadas.', 'out');

  const listaAseoCombinada = [
    ...aseos,
    ...salidas.map(s => ({ ...s, huesped_nombre: `Aseo post check-out (${s.huesped_nombre})` }))
  ];
  renderLista('hoy-lista-aseo', listaAseoCombinada, 'No hay aseo ni mantenimiento.', 'aseo');
}

document.getElementById('hoy-fecha-selector')?.addEventListener('change', () => renderPanelHoy());
document.getElementById('btn-hoy-reset')?.addEventListener('click', () => {
  const inputFecha = document.getElementById('hoy-fecha-selector');
  if (inputFecha) {
    inputFecha.value = formatearFechaISO(new Date());
    renderPanelHoy();
  }
});

// === FILTROS Y NAVEGACIÓN DE MESES ===
document.getElementById('btn-prev-mes').addEventListener('click', () => {
  fechaVista.setMonth(fechaVista.getMonth() - 1);
  renderCalendario();
});

document.getElementById('btn-next-mes').addEventListener('click', () => {
  fechaVista.setMonth(fechaVista.getMonth() + 1);
  renderCalendario();
});

['filtro-huesped', 'filtro-cabana', 'filtro-estado'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', () => renderCalendario());
  document.getElementById(id)?.addEventListener('change', () => renderCalendario());
});

document.getElementById('btn-limpiar-filtros')?.addEventListener('click', () => {
  const huesped = document.getElementById('filtro-huesped');
  const cabana = document.getElementById('filtro-cabana');
  const estado = document.getElementById('filtro-estado');
  if (huesped) huesped.value = '';
  if (cabana) cabana.value = 'todas';
  if (estado) estado.value = 'todos';
  renderCalendario();
});

document.getElementById('detalle-btn-editar')?.addEventListener('click', () => {
  if (reservaSeleccionadaPanel) abrirModalEditar(reservaSeleccionadaPanel);
});

document.getElementById('detalle-btn-wa')?.addEventListener('click', () => {
  if (reservaSeleccionadaPanel) abrirWhatsAppReserva(reservaSeleccionadaPanel);
});

// === MODAL RESERVAS ===
document.getElementById('btn-nueva-reserva').addEventListener('click', () => {
  const hoy = new Date().toISOString().split('T')[0];
  abrirModalNueva(cabanas[0]?.id, hoy);
});

document.getElementById('btn-cerrar-modal').addEventListener('click', () => {
  modal.classList.add('hidden');
});

function abrirModalNueva(cabanaId, fechaInicio) {
  reservaForm.querySelectorAll('input, select, textarea').forEach(el => {
    el.disabled = false;
  });
  const btnGuardar = reservaForm.querySelector('button[type="submit"]');
  btnGuardar.classList.remove('hidden');
  btnGuardar.disabled = false;

  reservaForm.reset();
  document.getElementById('reserva-id').value = '';
  document.getElementById('modal-titulo').textContent = 'Nueva reserva';
  document.getElementById('reserva-cabana').value = cabanaId || '';
  document.getElementById('reserva-inicio').value = fechaInicio;

  const diaSig = new Date(`${fechaInicio}T12:00:00`);
  diaSig.setDate(diaSig.getDate() + 1);
  document.getElementById('reserva-fin').value = diaSig.toISOString().split('T')[0];

  document.getElementById('btn-eliminar-reserva').classList.add('hidden');
  document.getElementById('btn-whatsapp-reserva').classList.add('hidden');
  document.getElementById('reserva-error').textContent = '';
  actualizarResumenModal();
  modal.classList.remove('hidden');
}

function abrirModalEditar(r) {
  document.getElementById('reserva-id').value = r.id;
  document.getElementById('reserva-cabana').value = r.cabana_id;
  document.getElementById('reserva-inicio').value = r.fecha_inicio;
  document.getElementById('reserva-fin').value = r.fecha_fin;
  document.getElementById('reserva-huesped').value = r.huesped_nombre;
  document.getElementById('reserva-telefono').value = r.huesped_telefono || '';
  document.getElementById('reserva-estado').value = r.estado;
  document.getElementById('reserva-total').value = r.valor_total || 0;
  document.getElementById('reserva-abono').value = r.abono || 0;
  document.getElementById('reserva-notas').value = r.notas || '';

  const esMia = !r.creado_por_id || r.creado_por_id === usuarioActual.id;

  reservaForm.querySelectorAll('input, select, textarea').forEach(el => {
    if (el.id !== 'reserva-id') el.disabled = !esMia;
  });

  const btnGuardar = reservaForm.querySelector('button[type="submit"]');
  const btnEliminar = document.getElementById('btn-eliminar-reserva');
  btnGuardar.classList.toggle('hidden', !esMia);
  btnEliminar.classList.toggle('hidden', !esMia);

  const btnWhatsapp = document.getElementById('btn-whatsapp-reserva');
  btnWhatsapp.classList.toggle('hidden', !r.huesped_telefono);

  const total = Number(r.valor_total) || 0;
  const abono = Number(r.abono) || 0;
  const saldo = total - abono;
  const resumen = `Total: $${total.toLocaleString('es-CO')} · Abono: $${abono.toLocaleString('es-CO')} · Saldo: $${saldo.toLocaleString('es-CO')}`;

  document.getElementById('modal-titulo').textContent = esMia
    ? 'Editar reserva'
    : 'Detalle de reserva (Solo lectura)';

  document.getElementById('reserva-error').textContent = esMia
    ? ''
    : `Solo ${r.creado_por || 'su creador'} puede modificarla. (${resumen})`;

  actualizarResumenModal();
  modal.classList.remove('hidden');
}

// === CÁLCULO DE NOCHES, TRASLAPES, SALDO Y VALIDACIONES DEL MODAL ===
function calcularNoches(fechaInicio, fechaFin) {
  if (!fechaInicio || !fechaFin) return 0;
  const inicio = new Date(`${fechaInicio}T00:00:00`);
  const fin = new Date(`${fechaFin}T00:00:00`);
  return Math.round((fin - inicio) / (1000 * 60 * 60 * 24));
}

function buscarTraslapeReserva(cabanaId, fechaInicio, fechaFin, excluirId = null) {
  if (!cabanaId || !fechaInicio || !fechaFin) return null;
  const idCab = Number(cabanaId);
  const idExcluir = excluirId ? String(excluirId) : null;

  return reservas.find(r => {
    if (Number(r.cabana_id) !== idCab) return false;
    if (idExcluir && String(r.id) === idExcluir) return false;
    return fechaInicio < r.fecha_fin && fechaFin > r.fecha_inicio;
  }) || null;
}

function actualizarResumenModal() {
  const id = document.getElementById('reserva-id').value;
  const cabanaId = document.getElementById('reserva-cabana').value;
  const inicio = document.getElementById('reserva-inicio').value;
  const fin = document.getElementById('reserva-fin').value;
  const total = Number(document.getElementById('reserva-total').value) || 0;
  const abono = Number(document.getElementById('reserva-abono').value) || 0;

  const nochesEl = document.getElementById('reserva-noches-info');
  const dispEl = document.getElementById('reserva-disponibilidad-info');
  const saldoEl = document.getElementById('reserva-saldo-info');
  const btnGuardar = reservaForm.querySelector('button[type="submit"]');

  const noches = calcularNoches(inicio, fin);
  const hayFechaValida = Boolean(inicio && fin && noches > 0);
  const choque = hayFechaValida ? buscarTraslapeReserva(cabanaId, inicio, fin, id) : null;

  if (nochesEl) {
    if (!inicio || !fin) {
      nochesEl.textContent = 'Selecciona fechas de entrada y salida.';
      nochesEl.className = 'modal-info-chip';
    } else if (noches <= 0) {
      nochesEl.textContent = '⚠️ La fecha de salida debe ser posterior a la entrada.';
      nochesEl.className = 'modal-info-chip is-error';
    } else {
      nochesEl.textContent = `🌙 Estadía: ${noches} ${noches === 1 ? 'noche' : 'noches'}`;
      nochesEl.className = 'modal-info-chip is-ok';
    }
  }

  if (dispEl) {
    if (!hayFechaValida) {
      dispEl.textContent = 'Esperando rango de fechas válido...';
      dispEl.className = 'modal-info-chip';
    } else if (choque) {
      dispEl.textContent = `⛔ Ocupada del ${choque.fecha_inicio} al ${choque.fecha_fin} (${choque.huesped_nombre} · ${choque.estado})`;
      dispEl.className = 'modal-info-chip is-error';
    } else {
      dispEl.textContent = '✅ Fechas disponibles para esta cabaña.';
      dispEl.className = 'modal-info-chip is-ok';
    }
  }

  if (saldoEl) {
    if (total < 0 || abono < 0) {
      saldoEl.textContent = '⚠️ Los valores no pueden ser negativos.';
      saldoEl.className = 'modal-info-chip is-error';
    } else if (abono > total) {
      saldoEl.textContent = '⚠️ El abono no puede ser mayor al valor total.';
      saldoEl.className = 'modal-info-chip is-error';
    } else {
      const saldo = total - abono;
      saldoEl.textContent = `🧾 Saldo pendiente: $${saldo.toLocaleString('es-CO')}`;
      saldoEl.className = 'modal-info-chip is-ok';
    }
  }

  if (btnGuardar && !btnGuardar.classList.contains('hidden')) {
    btnGuardar.disabled = !hayFechaValida || Boolean(choque) || abono > total || total < 0 || abono < 0;
  }
}

['reserva-cabana', 'reserva-inicio', 'reserva-fin', 'reserva-total', 'reserva-abono'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', actualizarResumenModal);
  document.getElementById(id)?.addEventListener('change', actualizarResumenModal);
});

reservaForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('reserva-error');
  errEl.textContent = '';

  const id = document.getElementById('reserva-id').value;

  const payloadBase = {
    cabana_id: Number(document.getElementById('reserva-cabana').value),
    fecha_inicio: document.getElementById('reserva-inicio').value,
    fecha_fin: document.getElementById('reserva-fin').value,
    huesped_nombre: document.getElementById('reserva-huesped').value.trim(),
    huesped_telefono: document.getElementById('reserva-telefono').value.trim(),
    estado: document.getElementById('reserva-estado').value,
    valor_total: Number(document.getElementById('reserva-total').value) || 0,
    abono: Number(document.getElementById('reserva-abono').value) || 0,
    notas: document.getElementById('reserva-notas').value.trim(),
    creado_por: usuarioActual.email
  };

  const noches = calcularNoches(payloadBase.fecha_inicio, payloadBase.fecha_fin);
  if (noches <= 0) {
    errEl.textContent = 'La fecha de salida debe ser posterior a la fecha de entrada.';
    return;
  }

  const choque = buscarTraslapeReserva(
    payloadBase.cabana_id,
    payloadBase.fecha_inicio,
    payloadBase.fecha_fin,
    id
  );
  if (choque) {
    errEl.textContent = `Conflicto: ya existe una reserva de ${choque.huesped_nombre} (${choque.fecha_inicio} a ${choque.fecha_fin}).`;
    return;
  }

  if (payloadBase.valor_total < 0 || payloadBase.abono < 0) {
    errEl.textContent = 'El valor total y el abono no pueden ser negativos.';
    return;
  }
  if (payloadBase.abono > payloadBase.valor_total) {
    errEl.textContent = 'El abono no puede ser mayor al valor total de la reserva.';
    return;
  }

  let error;
  if (id) {
    ({ error } = await db.from('reservas').update(payloadBase).eq('id', id));
  } else {
    ({ error } = await db.from('reservas').insert({
      ...payloadBase,
      creado_por_id: usuarioActual.id
    }));
  }

  if (error) {
    errEl.textContent = error.code === '23P01'
      ? 'Esta cabaña ya está ocupada en alguna de estas fechas.'
      : `Error al guardar (${error.code || 'sin código'}): ${error.message}`;
    return;
  }

  const cabNombre = cabanas.find(c => c.id === payloadBase.cabana_id)?.nombre || 'Cabaña';
  await db.from('bitacora').insert({
    accion: id ? 'Editó reserva' : 'Creó reserva',
    detalle: `${cabNombre} (${payloadBase.fecha_inicio} a ${payloadBase.fecha_fin}) - ${payloadBase.huesped_nombre} [${payloadBase.estado}]`,
    usuario: usuarioActual.email
  });

  modal.classList.add('hidden');
  cargarDatos();
});

document.getElementById('btn-eliminar-reserva').addEventListener('click', async () => {
  const id = document.getElementById('reserva-id').value;
  if (!id || !confirm('¿Seguro que deseas eliminar esta reserva?')) return;

  const { error } = await db.from('reservas').delete().eq('id', id);
  if (!error) {
    await db.from('bitacora').insert({
      accion: 'Eliminó reserva',
      detalle: `Registro eliminado (${document.getElementById('reserva-huesped').value})`,
      usuario: usuarioActual.email
    });
    modal.classList.add('hidden');
    cargarDatos();
  }
});

function abrirWhatsAppReserva(datos) {
  let tel = (datos.huesped_telefono || '').replace(/\D/g, '');
  if (!tel) {
    alert('Esta reserva no tiene un número de teléfono válido.');
    return;
  }
  if (tel.length === 10) {
    tel = `57${tel}`;
  }

  const cabNombre = cabanas.find(c => c.id === Number(datos.cabana_id))?.nombre || 'Cabaña';
  const total = Number(datos.valor_total) || 0;
  const abono = Number(datos.abono) || 0;
  const saldo = total - abono;

  const estadoTexto = {
    confirmada: 'Confirmada (pago recibido)',
    apartada: 'Apartada / Pendiente de pago',
    mantenimiento: 'Mantenimiento / Aseo'
  }[datos.estado] || datos.estado;

  const mensaje =
    `Hola ${datos.huesped_nombre}, te compartimos el resumen de tu reserva en *${cabNombre}*:\n\n` +
    `📅 *Entrada:* ${datos.fecha_inicio}\n` +
    `📅 *Salida:* ${datos.fecha_fin}\n` +
    `📌 *Estado:* ${estadoTexto}\n` +
    `💰 *Valor total:* $${total.toLocaleString('es-CO')}\n` +
    `💵 *Abono:* $${abono.toLocaleString('es-CO')}\n` +
    `🧾 *Saldo pendiente:* $${saldo.toLocaleString('es-CO')}\n\n` +
    `¡Gracias por reservar con nosotros!`;

  const url = `https://wa.me/${tel}?text=${encodeURIComponent(mensaje)}`;
  window.open(url, '_blank');
}

document.getElementById('btn-whatsapp-reserva').addEventListener('click', () => {
  abrirWhatsAppReserva({
    cabana_id: document.getElementById('reserva-cabana').value,
    fecha_inicio: document.getElementById('reserva-inicio').value,
    fecha_fin: document.getElementById('reserva-fin').value,
    huesped_nombre: document.getElementById('reserva-huesped').value.trim(),
    huesped_telefono: document.getElementById('reserva-telefono').value.trim(),
    estado: document.getElementById('reserva-estado').value,
    valor_total: document.getElementById('reserva-total').value,
    abono: document.getElementById('reserva-abono').value
  });
});

// =========================================================
// EXPORTAR RESERVAS DEL MES A CSV (COMPATIBLE CON EXCEL)
// =========================================================
function exportarCSV() {
  if (!Array.isArray(reservas) || reservas.length === 0) {
    alert('No hay reservas para exportar.');
    return;
  }

  const anio = fechaVista instanceof Date ? fechaVista.getFullYear() : null;
  const mes = fechaVista instanceof Date ? fechaVista.getMonth() : null;

  const filtroTexto = (document.getElementById('filtro-huesped')?.value || '').trim().toLowerCase();
  const filtroCab = document.getElementById('filtro-cabana')?.value || 'todas';
  const filtroEst = document.getElementById('filtro-estado')?.value || 'todos';

  const lista = reservas.filter((r) => {
    if (r.fecha_inicio && anio !== null && mes !== null) {
      const partes = String(r.fecha_inicio).split('-').map(Number);
      if (partes.length >= 2 && (partes[0] !== anio || partes[1] !== mes + 1)) {
        return false;
      }
    }
    const cumpleCab = filtroCab === 'todas' || String(r.cabana_id) === String(filtroCab);
    const cumpleEst = filtroEst === 'todos' || String(r.estado) === String(filtroEst);
    const cumpleTexto = !filtroTexto || String(r.huesped_nombre || '').toLowerCase().includes(filtroTexto);
    return cumpleCab && cumpleEst && cumpleTexto;
  });

  if (!lista.length) {
    alert('No hay reservas para exportar con el mes o los filtros actuales.');
    return;
  }

  const encabezados = [
    'Cabaña',
    'Huésped',
    'Teléfono',
    'Entrada',
    'Salida',
    'Noches',
    'Estado',
    'Valor Total',
    'Abono',
    'Saldo Pendiente',
    'Notas'
  ];

  const escapar = (valor) => {
    const texto = String(valor ?? '').replace(/\r?\n|\r/g, ' ');
    return `"${texto.replace(/"/g, '""')}"`;
  };

  const mapaCabanas = new Map(
    (Array.isArray(cabanas) ? cabanas : []).map(c => [String(c.id), c.nombre])
  );

  const filas = lista.map((r) => {
    const total = Number(r.valor_total) || 0;
    const abono = Number(r.abono) || 0;
    const saldo = total - abono;
    const nombreCabana = mapaCabanas.get(String(r.cabana_id)) || r.cabana_id || '';
    const noches = Math.max(calcularNoches(r.fecha_inicio, r.fecha_fin), 0);

    return [
      nombreCabana,
      r.huesped_nombre || '',
      r.huesped_telefono || '',
      r.fecha_inicio || '',
      r.fecha_fin || '',
      noches,
      r.estado || '',
      total,
      abono,
      saldo,
      r.notas || ''
    ].map(escapar).join(';');
  });

  const csvContenido = '\uFEFF' + [encabezados.join(';'), ...filas].join('\r\n');
  const blob = new Blob([csvContenido], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const hoy = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `CabanaSync_reservas_${hoy}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

document.getElementById('btn-exportar-csv')?.addEventListener('click', exportarCSV);

init();