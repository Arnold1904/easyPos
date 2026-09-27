/**
 * CONFIGURACIONES CONTROLLER (configuraciones.js)
 * Ajustes de negocio, apariencia, usuarios, mesas y categorías
 */

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin'])) return;

    UI.renderSidebar('configuraciones');
    document.getElementById('paginaTituloDisplay').textContent = 'Configuraciones del Sistema';

    await cargarConfiguracionGeneral();
    await cargarUsuariosAdmin();
    verificarEstadoSupabase();
});

function verificarEstadoSupabase() {
    const statusBadge = document.getElementById('supabaseStatusBadge');
    if (!statusBadge) return;

    if (window.isSupabaseConfigured()) {
        statusBadge.className = 'badge bg-success';
        statusBadge.innerHTML = '<i class="fa-solid fa-circle-check me-1"></i> Conectado a Supabase';
    } else {
        statusBadge.className = 'badge bg-warning text-dark';
        statusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation me-1"></i> Credenciales pendientes en config.js';
    }
}

async function cargarConfiguracionGeneral() {
    const conf = await DB.obtenerConfiguracion();
    if (!conf) return;

    document.getElementById('confNombre').value = conf.nombre_restaurante || '';
    document.getElementById('confNit').value = conf.nit || '';
    document.getElementById('confTelefono').value = conf.telefono || '';
    document.getElementById('confDireccion').value = conf.direccion || '';
    document.getElementById('confMoneda').value = conf.moneda || '$';
    document.getElementById('confImpuesto').value = conf.impuesto_porcentaje || 19;
    document.getElementById('confPropina').value = conf.propina_sugerida || 10;
    document.getElementById('confPie').value = conf.pie_factura || '';

    // Color y tema
    const colorPrimario = conf.color_primario || '#f97316';
    document.getElementById('confColorInput').value = colorPrimario;
    document.documentElement.style.setProperty('--pos-primary', colorPrimario);
}

async function guardarAjustesNegocio(e) {
    e.preventDefault();

    const payload = {
        nombre_restaurante: document.getElementById('confNombre').value.trim(),
        nit: document.getElementById('confNit').value.trim(),
        telefono: document.getElementById('confTelefono').value.trim(),
        direccion: document.getElementById('confDireccion').value.trim(),
        moneda: document.getElementById('confMoneda').value.trim() || '$',
        impuesto_porcentaje: parseFloat(document.getElementById('confImpuesto').value || 0),
        propina_sugerida: parseFloat(document.getElementById('confPropina').value || 0),
        pie_factura: document.getElementById('confPie').value.trim(),
        color_primario: document.getElementById('confColorInput').value
    };

    localStorage.setItem('pos_primary_color', payload.color_primario);
    document.documentElement.style.setProperty('--pos-primary', payload.color_primario);
    window.MONEDA = payload.moneda;

    const res = await DB.guardarConfiguracion(payload);
    if (res.success) {
        posToast('Configuración guardada exitosamente', 'success');
    } else {
        posAlert(res.error || 'Error al guardar configuración');
    }
}

// -------------------------------------------------------------
// GESTIÓN DE USUARIOS
// -------------------------------------------------------------
async function cargarUsuariosAdmin() {
    const sb = window.getSupabase();
    const tbody = document.getElementById('tablaUsuariosBody');
    if (!tbody) return;

    if (!sb) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center py-3 text-muted">Configura Supabase para administrar usuarios en la base de datos</td></tr>';
        return;
    }

    const { data: usuarios } = await sb.from('usuarios').select('*').order('id');

    if (!usuarios || usuarios.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center py-3 text-muted">No hay usuarios registrados</td></tr>';
        return;
    }

    let html = '';
    usuarios.forEach(u => {
        let badgeRol = '';
        if (u.rol === 'admin') badgeRol = '<span class="badge bg-danger">ADMIN</span>';
        else if (u.rol === 'cajero') badgeRol = '<span class="badge bg-success">CAJERO</span>';
        else if (u.rol === 'cocina') badgeRol = '<span class="badge bg-warning text-dark">COCINA</span>';
        else badgeRol = '<span class="badge bg-primary">MESERO</span>';

        html += `
            <tr>
                <td><strong>${escapeHtml(u.nombre)}</strong></td>
                <td><code>${escapeHtml(u.usuario)}</code></td>
                <td>${badgeRol}</td>
                <td>${u.estado ? '<span class="badge bg-success">Activo</span>' : '<span class="badge bg-secondary">Inactivo</span>'}</td>
                <td class="text-end">
                    <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" onclick="toggleEstadoUsuario(${u.id}, ${u.estado})">
                        ${u.estado ? '<i class="fa-solid fa-ban me-1"></i>Desactivar' : '<i class="fa-solid fa-check me-1"></i>Activar'}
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
        posToast('Usuario creado con éxito');
        document.getElementById('formNuevoUsuario').reset();
        await cargarUsuariosAdmin();
    }
}
