/**
 * CONFIGURACIONES CONTROLLER (configuraciones.js)
 * Ajustes de negocio, subida de logo a Supabase Storage,
 * interruptor de propina sugerida y administración de usuarios.
 */

const escapeHtml = window.escapeHtml || ((str) => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));

let logoFileActual = null;
let logoUrlActual = null;

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin'])) return;

    UI.renderSidebar('configuraciones');
    const tit = document.getElementById('paginaTituloDisplay');
    if (tit) tit.textContent = 'Configuraciones del Sistema';

    verificarEstadoSupabase();
    await cargarConfiguracionGeneral();
    await cargarUsuariosAdmin();
});

function verificarEstadoSupabase() {
    const statusBadge = document.getElementById('supabaseStatusBadge');
    if (!statusBadge) return;

    if (window.isSupabaseConfigured()) {
        statusBadge.className = 'badge bg-success-subtle text-success border border-success-subtle px-3 py-2 rounded-pill shadow-xs fw-semibold';
        statusBadge.innerHTML = '<i class="fa-solid fa-circle-check me-1"></i> Conectado a Supabase';
    } else {
        statusBadge.className = 'badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-3 py-2 rounded-pill shadow-xs fw-semibold';
        statusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation me-1"></i> Credenciales pendientes';
    }
}

// -------------------------------------------------------------
// 1. CARGAR CONFIGURACIÓN GENERAL Y LOGO
// -------------------------------------------------------------
async function cargarConfiguracionGeneral() {
    const conf = await DB.obtenerConfiguracion();
    if (!conf) return;

    document.getElementById('confNombre').value = conf.nombre_restaurante || '';
    document.getElementById('confNit').value = conf.nit || '';
    document.getElementById('confTelefono').value = conf.telefono || '';
    document.getElementById('confDireccion').value = conf.direccion || '';
    document.getElementById('confMoneda').value = conf.moneda || '$';
    document.getElementById('confPie').value = conf.pie_factura || '';

    // Color y tema
    const colorPrimario = conf.color_primario || '#00fac8';
    document.getElementById('confColorInput').value = colorPrimario;
    document.documentElement.style.setProperty('--pos-primary', colorPrimario);

    // Propina Sugerida (Switch Checkbox)
    const propinaVal = parseFloat(conf.propina_sugerida || 0);
    const habilitarPropina = propinaVal > 0;
    const chkPropina = document.getElementById('confHabilitarPropina');
    const inputPropina = document.getElementById('confPropina');

    if (chkPropina) chkPropina.checked = habilitarPropina;
    if (inputPropina) inputPropina.value = habilitarPropina ? propinaVal : 10;
    togglePropinaInput(habilitarPropina);

    // Logo del Negocio
    logoUrlActual = conf.logo || localStorage.getItem('pos_logo') || null;
    actualizarVistaPreviaLogo(logoUrlActual);

    // Sincronizar en localStorage para uso inmediato en el resto de vistas y sidebar
    if (conf.logo) localStorage.setItem('pos_logo', conf.logo);
    if (conf.nombre_restaurante) localStorage.setItem('pos_empresa_nombre', conf.nombre_restaurante);
    if (conf.color_primario) localStorage.setItem('pos_primary_color', conf.color_primario);
    localStorage.setItem('pos_habilitar_propina', habilitarPropina ? '1' : '0');
    localStorage.setItem('pos_propina_sugerida', String(habilitarPropina ? propinaVal : 0));
}

function togglePropinaInput(activo) {
    const contenedor = document.getElementById('contenedorPropinaPct');
    const input = document.getElementById('confPropina');
    if (contenedor && input) {
        if (activo) {
            contenedor.style.opacity = '1';
            input.disabled = false;
        } else {
            contenedor.style.opacity = '0.4';
            input.disabled = true;
        }
    }
}

// -------------------------------------------------------------
// 2. GESTIÓN DEL LOGO (SUBIDA Y PREVISUALIZACIÓN)
// -------------------------------------------------------------
async function manejarSeleccionLogo(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
        if (file.type === 'image/svg+xml') {
            logoFileActual = file;
            actualizarVistaPreviaLogo(URL.createObjectURL(file));
        } else {
            const opt = await ImageOptimizer.optimizar(file, 600, 0.88);
            logoFileActual = opt.blob;
            actualizarVistaPreviaLogo(opt.dataUrl);
        }
    } catch (err) {
        console.error('Error optimizando logo:', err);
        posAlert('No se pudo procesar la imagen seleccionada.');
    }
}

function actualizarVistaPreviaLogo(url) {
    const img = document.getElementById('imgLogoPreview');
    const placeholder = document.getElementById('placeholderLogo');
    const btnQuitar = document.getElementById('btnQuitarLogo');

    if (url) {
        img.src = url;
        img.classList.remove('d-none');
        placeholder.classList.add('d-none');
        btnQuitar.classList.remove('d-none');
    } else {
        img.src = '';
        img.classList.add('d-none');
        placeholder.classList.remove('d-none');
        btnQuitar.classList.add('d-none');
    }
}

function quitarLogo() {
    logoFileActual = null;
    logoUrlActual = null;
    const input = document.getElementById('inputSubirLogo');
    if (input) input.value = '';
    actualizarVistaPreviaLogo(null);
}

// -------------------------------------------------------------
// 3. GUARDAR AJUSTES DE NEGOCIO
// -------------------------------------------------------------
async function guardarAjustesNegocio(e) {
    e.preventDefault();

    const btnSubmit = document.getElementById('btnGuardarAjustesSubmit');
    if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Guardando configuración...';
    }

    try {
        let logoFinalUrl = logoUrlActual;

        // Si se seleccionó un nuevo archivo de logo, subir a Supabase Storage
        if (logoFileActual) {
            const resUpload = await DB.subirLogoEmpresa(logoFileActual, 'logo_empresa');
            if (resUpload.success) {
                logoFinalUrl = resUpload.publicUrl;
                logoUrlActual = logoFinalUrl;
                logoFileActual = null;
            } else {
                console.warn('Error subiendo logo a storage:', resUpload.error);
                // Si falla por alguna razón de red, mantener el previo o alertar
            }
        }

        const habilitarPropina = document.getElementById('confHabilitarPropina')?.checked || false;
        const propinaPct = habilitarPropina ? Math.max(0, parseFloat(document.getElementById('confPropina')?.value || 10)) : 0;

        const payload = {
            nombre_restaurante: document.getElementById('confNombre').value.trim(),
            nit: document.getElementById('confNit').value.trim(),
            telefono: document.getElementById('confTelefono').value.trim(),
            direccion: document.getElementById('confDireccion').value.trim(),
            moneda: document.getElementById('confMoneda').value.trim() || '$',
            impuesto_porcentaje: 0, // IVA eliminado
            propina_sugerida: propinaPct,
            pie_factura: document.getElementById('confPie').value.trim(),
            color_primario: document.getElementById('confColorInput').value,
            logo: logoFinalUrl || null
        };

        // Persistir en local para uso inmediato en toda la app
        localStorage.setItem('pos_primary_color', payload.color_primario);
        localStorage.setItem('pos_empresa_nombre', payload.nombre_restaurante);
        localStorage.setItem('pos_moneda', payload.moneda);
        localStorage.setItem('pos_habilitar_propina', habilitarPropina ? '1' : '0');
        localStorage.setItem('pos_propina_sugerida', String(propinaPct));
        if (logoFinalUrl) {
            localStorage.setItem('pos_logo', logoFinalUrl);
        } else {
            localStorage.removeItem('pos_logo');
        }

        document.documentElement.style.setProperty('--pos-primary', payload.color_primario);
        window.MONEDA = payload.moneda;

        // Actualizar logo en sidebar si existe en DOM
        const sidebarLogo = document.querySelector('.sidebar-logo-img');
        if (sidebarLogo) {
            if (logoFinalUrl) sidebarLogo.src = logoFinalUrl;
            else sidebarLogo.src = 'uploads/logo/logo_1789370051.png';
        }

        const res = await DB.guardarConfiguracion(payload);
        if (res.success) {
            posToast('Configuración guardada exitosamente', 'success');
        } else {
            posAlert(res.error || 'Error al guardar la configuración');
        }
    } catch (err) {
        console.error('Error guardando configuración:', err);
        posAlert('Error al guardar: ' + err.message);
    } finally {
        if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = '<i class="fa-solid fa-floppy-disk me-1.5"></i> Guardar Cambios';
        }
    }
}

// -------------------------------------------------------------
// 4. GESTIÓN DE USUARIOS
// -------------------------------------------------------------
async function cargarUsuariosAdmin() {
    const sb = window.getSupabase();
    const tbody = document.getElementById('tablaUsuariosBody');
    if (!tbody) return;

    if (!sb) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted">Configura Supabase para administrar usuarios</td></tr>';
        return;
    }

    const { data: usuarios } = await sb.from('usuarios').select('*').order('id');

    if (!usuarios || usuarios.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted">No hay usuarios registrados</td></tr>';
        return;
    }

    let html = '';
    usuarios.forEach(u => {
        let badgeRol = '';
        if (u.rol === 'admin') badgeRol = '<span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 rounded-2">ADMIN</span>';
        else if (u.rol === 'cajero') badgeRol = '<span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-2">CAJERO</span>';
        else if (u.rol === 'cocina') badgeRol = '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2 py-1 rounded-2">COCINA</span>';
        else badgeRol = '<span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 rounded-2">MESERO</span>';

        const badgeEstado = u.estado
            ? '<span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-pill">Activo</span>'
            : '<span class="badge bg-secondary-subtle text-secondary border px-2 py-1 rounded-pill">Inactivo</span>';

        html += `
            <tr>
                <td class="ps-3"><strong class="text-dark">${escapeHtml(u.nombre)}</strong></td>
                <td><code class="text-secondary fw-semibold">${escapeHtml(u.usuario)}</code></td>
                <td>${badgeRol}</td>
                <td class="text-center">${badgeEstado}</td>
                <td class="text-end pe-3">
                    <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2.5 rounded-2 fw-semibold shadow-xs" onclick="toggleEstadoUsuario(${u.id}, ${u.estado})">
                        ${u.estado ? '<i class="fa-solid fa-ban text-danger me-1"></i>Desactivar' : '<i class="fa-solid fa-check text-success me-1"></i>Activar'}
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

async function toggleEstadoUsuario(id, estadoActual) {
    const sb = window.getSupabase();
    if (!sb) return;

    await sb.from('usuarios').update({ estado: !estadoActual }).eq('id', id);
    posToast('Estado de usuario actualizado');
    await cargarUsuariosAdmin();
}

async function guardarNuevoUsuario(e) {
    e.preventDefault();
    const sb = window.getSupabase();
    if (!sb) { posAlert('Supabase no conectado'); return; }

    const nombre = document.getElementById('nuevoUserNombre').value.trim();
    const usuario = document.getElementById('nuevoUserLogin').value.trim();
    const pass = document.getElementById('nuevoUserPass').value.trim();
    const rol = document.getElementById('nuevoUserRol').value;

    const { error } = await sb.from('usuarios').insert({
        nombre, usuario, password: pass, rol, estado: true
    });

    if (error) {
        posAlert(error.message);
    } else {
        bootstrap.Modal.getInstance(document.getElementById('modalNuevoUsuario'))?.hide();
        posToast('Usuario creado con éxito', 'success');
        document.getElementById('formNuevoUsuario').reset();
        await cargarUsuariosAdmin();
    }
}
