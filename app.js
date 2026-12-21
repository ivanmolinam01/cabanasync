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
  renderCalendario();
  renderBitacora(resBit.data || []);
}

function llenarSelectCabanas() {
  const select = document.getElementById('reserva-cabana');
  select.innerHTML = cabanas.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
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

// === CALENDARIO ===
function renderCalendario() {
  const anio = fechaVista.getFullYear();
  const mes = fechaVista.getMonth();
  const diasEnMes = new Date(anio, mes + 1, 0).getDate();

  const titulo = fechaVista.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  document.getElementById('mes-actual-titulo').textContent = titulo;

  // Cabecera
  let thead = '<tr><th>Cabaña</th>';
  for (let d = 1; d <= diasEnMes; d++) {
    thead += `<th>${d}</th>`;
  }
  thead += '</tr>';
  document.getElementById('calendario-head').innerHTML = thead;

  // Filas por cabaña
  const tbody = document.getElementById('calendario-body');
  tbody.innerHTML = '';

  cabanas.forEach(cab => {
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

      td.addEventListener('click', () => {
        if (reservaDia) {
          abrirModalEditar(reservaDia);
        } else {
          abrirModalNueva(cab.id, fechaStr);
        }
      });

      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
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

// === NAVEGACIÓN DE MESES ===
document.getElementById('btn-prev-mes').addEventListener('click', () => {
  fechaVista.setMonth(fechaVista.getMonth() - 1);
  renderCalendario();
});

document.getElementById('btn-next-mes').addEventListener('click', () => {
  fechaVista.setMonth(fechaVista.getMonth() + 1);
  renderCalendario();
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
  reservaForm.querySelector('button[type="submit"]').classList.remove('hidden');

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

  modal.classList.remove('hidden');
}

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
  // Agrega indicativo de Colombia (+57) si tiene 10 dígitos
  if (tel.length === 10) {
    tel = `57${tel}`;
  }

  const cabNombre = cabanas.find(c => c.id === Number(datos.cabana_id))?.nombre || 'Cabaña';
  const total = Number(datos.valor_total) || 0;
  const abono = Number(datos.abono) || 0;
  const saldo = total - abono;

  const estadoTexto = {
    confirmada: 'Confirmada (pago recibido)',
    pendiente: 'Apartada / Pendiente de pago',
    bloqueada: 'Bloqueada'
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
init();