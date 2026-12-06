"use strict";

let connectionProbe = null;

function connectionScreen() {
  const config = EstibaCloud.getConfig();
  const configured = cloudMode();
  const checked = connectionProbe?.url === config.url ? connectionProbe : null;
  return head("Conexión y datos compartidos", button("Configurar conexión", "sbConfigure", "", "primary")) +
    '<div class="stats">' +
    metric("Modo configurado", configured ? "Supabase" : "Demo local", configured ? "Los datos se cargan con tu cuenta autenticada" : "Solo en este navegador") +
    metric("Última carga de datos", configured ? (lastSync || "Sin verificar") : "—", configured ? "Hora de la última lectura confirmada; actualización cada 45 segundos" : "Datos de demostración") +
    metric("Servicio de acceso", checked ? (checked.ok ? "Disponible" : "Sin respuesta") : "Sin comprobar", checked ? checked.at : "Pulsa Comprobar conexión") +
    '</div>' +
    panel("Tu base de datos", '<p>' + (configured ? 'Proyecto configurado: <strong>' + h(config.url) + '</strong>' : 'Este navegador está usando la demostración local.') +
      '</p><p class="hint">La aplicación utiliza correo y contraseña de Supabase Auth. Los permisos de gerente, coordinador y logístico también se verifican en la base de datos.</p>' +
      (checked && !checked.ok ? '<p class="error">' + h(checked.error) + '</p>' : '') +
      '<div class="actions">' + (configured ? button("Actualizar datos", "sbRefresh") + button("Comprobar conexión", "sbProbe") : button("Conectar con Supabase", "sbConfigure")) + '</div>' +
      '<p class="hint">La configuración identifica el proyecto. La hora de carga confirma cuándo se leyeron sus datos; Comprobar conexión consulta la disponibilidad del servicio de acceso.</p>') +
    panel("Usar una instalación existente", '<p>Conserva la URL y la clave pública del proyecto donde ya se instaló ESTIBA. Inicia sesión con las cuentas reales y pulsa <strong>Actualizar datos</strong> para leer los registros compartidos.</p>' +
      '<p><strong>No vuelvas a ejecutar schema.sql sobre un proyecto ya instalado.</strong> Para volver desde la demo, usa Configurar conexión y los valores públicos incluidos en config.js.</p>') +
    panel("Instalar en otro proyecto nuevo", '<ol class="steps"><li>Solo para una base nueva: ejecuta el SQL de instalación de la carpeta <strong>supabase</strong> en el editor SQL del proyecto de destino.</li>' +
      '<li>Crea el primer gerente en Authentication y activa su perfil con el SQL de administración incluido.</li>' +
      '<li>Despliega la función <strong>estiba-users</strong> para gestionar las cuentas desde la aplicación.</li>' +
      '<li>Configura la URL de tu proyecto y su clave pública <strong>publishable</strong> o <strong>anon</strong>.</li>' +
      '<li>Inicia sesión con la cuenta real. Crea los responsables, las obras e importa el presupuesto desde <strong>Datos</strong>.</li></ol>' +
      '<p class="hint">Encontrarás el procedimiento completo en SUPABASE.md. Los datos demo se conservan por separado y no se envían automáticamente a tu base de datos.</p>');
}

function connectionDialog() {
  if (me && !admin()) throw Error("Solo gerencia puede cambiar la conexión.");
  if (EstibaCloud.hasPendingCommit()) throw Error("Pulsa Actualizar para verificar el guardado pendiente antes de cambiar de conexión.");
  const config = EstibaCloud.getConfig();
  const packaged = window.ESTIBA_CONFIG || {};
  dialog.innerHTML = '<div class="row"><h2>Conectar con Supabase</h2>' + button('Cerrar','close') + '</div>' +
    '<p class="hint">Usa la URL y la clave pública del proyecto en el que instalaste el SQL. La configuración se guarda en este navegador.</p>' +
    '<form id="connection-form"><div class="formgrid">' +
    field('url','URL del proyecto',{ type:'url',value:config.url || '',wide:true,extra:'placeholder="https://tu-proyecto.supabase.co"' }) +
    field('key','Clave pública (publishable o anon)',{type:'password',value:config.key || '',wide:true,extra:'autocomplete="off"'}) +
    '</div><p class="error" role="alert"></p><div class="actions"><button type="button" data-cmd="close">Cancelar</button>' +
    (packaged.supabaseUrl && packaged.supabaseKey ? '<button type="button" data-cmd="sbPackaged">Cargar configuración incluida</button>' : '') +
    (cloudMode() ? '<button type="button" data-cmd="sbDemo">Usar demostración local</button>' : '') +
    '<button class="primary" type="submit">Guardar e iniciar sesión</button></div></form>';
  dialog.showModal();
  document.querySelector('#connection-form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget, submit = form.querySelector('.primary');
    submit.disabled = true;
    try {
      const vals = Object.fromEntries(new FormData(form));
      await EstibaCloud.configure(vals.url.trim(), vals.key.trim());
      sessionStorage.removeItem(key);
      location.reload();
    } catch(error) {
      form.querySelector('.error').textContent = error.message;
      submit.disabled = false;
    }
  };
}

let cloudRefreshing = false;
async function refreshCloud(silent = false) {
  if (!cloudMode() || !me || saving || cloudRefreshing) return;
  if (silent && page === 'Datos') return;
  if (dialog.open) { if (!silent) notify('Termina el formulario antes de actualizar.'); return; }
  cloudRefreshing = true;
  try {
    const state = await EstibaCloud.load();
    adoptState(state);
    render();
    if (state.pendingRejection) notify('El guardado pendiente fue rechazado: ' + state.pendingRejection);
    else if (!silent) notify('Datos actualizados desde Supabase');
  } catch(error) {
    if (!silent) notify(error.message);
    const badge = document.querySelector('.connection-badge');
    if (badge) { badge.textContent = '● Sin actualizar'; badge.className = 'connection-badge stale'; badge.title = error.message; }
  } finally { cloudRefreshing = false; }
}

async function connectionAction(cmd) {
  if (cmd === 'appRetry') { await initialize(); return true; }
  if (cmd === 'sbConfigure') { connectionDialog(); return true; }
  if (cmd === 'sbPackaged') {
    check(!me || admin(), 'Solo gerencia puede cambiar la conexión.');
    const form = document.querySelector('#connection-form');
    const config = window.ESTIBA_CONFIG || {};
    check(form && config.supabaseUrl && config.supabaseKey, 'No hay una configuración incluida disponible.');
    form.elements.url.value = config.supabaseUrl;
    form.elements.key.value = config.supabaseKey;
    form.querySelector('.error').textContent = '';
    notify('Configuración cargada. Pulsa Guardar e iniciar sesión para aplicarla.');
    return true;
  }
  if (cmd === 'sbProbe') {
    check(cloudMode(), 'Configura primero el proyecto Supabase.');
    const url = EstibaCloud.getConfig().url;
    try {
      await EstibaCloud.probe();
      connectionProbe = {url, ok: true, at: new Date().toLocaleTimeString('es-PE')};
      notify('El servicio de acceso de Supabase respondió correctamente.');
    } catch (error) {
      connectionProbe = {url, ok: false, at: new Date().toLocaleTimeString('es-PE'), error: error.message || 'No se pudo contactar con el servicio de acceso.'};
      notify(connectionProbe.error);
    }
    if (page === 'Conexión') body();
    return true;
  }
  if (cmd === 'sbRefresh') { await refreshCloud(); return true; }
  if (cmd === 'sbReconcile') { if (dialog.open) dialog.close(); await refreshCloud(); return true; }
  if (cmd === 'sbDemo') {
    check(!me || admin(), 'Solo gerencia puede cambiar la conexión.');
    check(!EstibaCloud.hasPendingCommit(), 'Verifica el guardado pendiente con Actualizar antes de cambiar de modo.');
    await EstibaCloud.clearConfig();
    sessionStorage.removeItem(key);
    location.reload();
    return true;
  }
  return false;
}

setInterval(() => {
  if (document.visibilityState === 'visible' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) refreshCloud(true);
}, 45000);
