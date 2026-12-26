/**
 * GESTOR DE CATEGORÍAS (categorias.js)
 * CRUD completo de Categorías del Catálogo con selector visual de iconos
 * e integración directa en la barra de navegación (Navbar).
 */

const CATEGORIAS_ICONOS = [
    { icon: 'fa-pizza-slice', label: 'Pizza' },
    { icon: 'fa-burger', label: 'Hamburguesa' },
    { icon: 'fa-hotdog', label: 'Comida Rápida' },
    { icon: 'fa-drumstick-bite', label: 'Pollo / Carnes' },
    { icon: 'fa-bowl-food', label: 'Pastas / Fuertes' },
    { icon: 'fa-plate-wheat', label: 'Entradas' },
    { icon: 'fa-fish', label: 'Pescados' },
    { icon: 'fa-cheese', label: 'Quesos' },
    { icon: 'fa-bacon', label: 'Tocino / Asados' },
    { icon: 'fa-bread-slice', label: 'Panadería' },
    { icon: 'fa-glass-water', label: 'Bebidas' },
    { icon: 'fa-wine-glass', label: 'Vinos / Cocteles' },
    { icon: 'fa-beer-mug-empty', label: 'Cervezas' },
    { icon: 'fa-mug-hot', label: 'Cafetería' },
    { icon: 'fa-cake-candles', label: 'Postres' },
    { icon: 'fa-ice-cream', label: 'Helados' },
    { icon: 'fa-apple-whole', label: 'Ensaladas' },
    { icon: 'fa-boxes-stacked', label: 'Combos' },
    { icon: 'fa-fire', label: 'Especiales' },
    { icon: 'fa-utensils', label: 'General' }
];

let listaCategoriasCargadas = [];

// Inicialización automática
document.addEventListener('DOMContentLoaded', () => {
    inyectarModalesCategorias();
});

/**
 * Inyecta los modales de Categoría en el DOM si no existen aún
 */
function inyectarModalesCategorias() {
    if (document.getElementById('modalFormCategoria')) return;

    const divModales = document.createElement('div');
    divModales.id = 'contenedorModalesCategorias';
    divModales.innerHTML = `
        <!-- Modal Crear / Editar Categoría -->
        <div class="modal fade" id="modalFormCategoria" tabindex="-1" aria-hidden="true" style="z-index: 1065;">
            <div class="modal-dialog modal-dialog-centered">
                <div class="modal-content rounded-4 border-0 shadow-lg">
                    <div class="modal-header border-bottom py-3 px-4">
                        <h5 class="modal-title fw-bold text-dark d-flex align-items-center gap-2" id="modalFormCategoriaTitulo">
                            <i class="fa-solid fa-layer-group text-primary"></i>
                            <span>Nueva Categoría</span>
                        </h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
                    </div>
                    <form id="formCategoriaModal" onsubmit="guardarCategoriaSubmit(event)">
                        <div class="modal-body p-4">
                            <input type="hidden" id="catFormId" value="">
                            
                            <!-- Nombre de Categoría -->
                            <div class="mb-3">
                                <label for="catFormNombre" class="form-label small fw-semibold text-secondary">Nombre de la Categoría <span class="text-danger">*</span></label>
                                <input type="text" class="form-control form-control-lg fs-6" id="catFormNombre" placeholder="Ej: Pizzas Tradicionales, Bebidas Frías, Postres..." required autofocus>
                            </div>

                            <!-- Previsualizador de Icono Seleccionado -->
                            <div class="d-flex align-items-center gap-3 p-3 bg-light rounded-3 mb-3 border">
                                <div class="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center shadow-sm" style="width: 52px; height: 52px; min-width: 52px; font-size: 1.5rem;" id="catIconoPreviewBox">
                                    <i class="fa-solid fa-utensils" id="catIconoPreviewIcon"></i>
                                </div>
                                <div class="flex-grow-1">
                                    <small class="text-secondary fw-semibold d-block">Icono Seleccionado</small>
                                    <input type="text" class="form-control form-control-sm mt-1 font-monospace" id="catFormIcono" value="fa-utensils" oninput="actualizarIconoPreview(this.value)" placeholder="fa-pizza-slice">
                                </div>
                            </div>

                            <!-- Selector Visual de Iconos -->
                            <div>
                                <label class="form-label small fw-semibold text-secondary mb-2">Selecciona un icono gastronómico:</label>
                                <div class="d-flex flex-wrap gap-2 p-2 border rounded-3 bg-white" style="max-height: 180px; overflow-y: auto;" id="iconPickerGrid"></div>
                            </div>
                        </div>
                        <div class="modal-footer border-top py-3 px-4 bg-light bg-opacity-50">
                            <button type="button" class="btn btn-outline-secondary px-3" data-bs-dismiss="modal">Cancelar</button>
                            <button type="submit" class="btn text-white px-4 fw-semibold shadow-sm" id="btnGuardarCategoriaSubmit" style="background-color: #6366f1; border: none; border-radius: 8px;">
                                <i class="fa-solid fa-floppy-disk me-1"></i> Guardar Categoría
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>

        <!-- Modal Gestión / Lista de Categorías -->
        <div class="modal fade" id="modalGestionarCategorias" tabindex="-1" aria-hidden="true" style="z-index: 1060;">
            <div class="modal-dialog modal-dialog-centered modal-lg">
                <div class="modal-content rounded-4 border-0 shadow-lg">
                    <div class="modal-header border-bottom py-3 px-4 d-flex justify-content-between align-items-center">
                        <div class="d-flex align-items-center gap-2">
                            <div class="p-2 bg-indigo-subtle text-indigo rounded-3" style="background-color: rgba(99, 102, 241, 0.12); color: #6366f1;">
                                <i class="fa-solid fa-layer-group fs-5"></i>
                            </div>
                            <div>
                                <h5 class="modal-title fw-bold text-dark mb-0">Gestión de Categorías</h5>
                                <small class="text-secondary">Administra los grupos del menú y catálogo de productos</small>
                            </div>
                        </div>
                        <div class="d-flex align-items-center gap-2">
                            <button type="button" class="btn btn-sm text-white px-3 py-1.5 fw-semibold shadow-sm d-flex align-items-center gap-1" style="background-color: #6366f1; border: none; border-radius: 8px;" onclick="abrirModalCrearCategoria(null, true)">
                                <i class="fa-solid fa-plus"></i> Nueva Categoría
                            </button>
                            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
                        </div>
                    </div>
                    <div class="modal-body p-0">
                        <div class="table-responsive">
                            <table class="table table-hover align-middle mb-0">
                                <thead class="table-light">
                                    <tr>
                                        <th class="ps-4" style="width: 70px;">Icono</th>
                                        <th>Nombre de Categoría</th>
                                        <th class="text-center" style="width: 150px;">Productos</th>
                                        <th class="text-center" style="width: 120px;">Estado</th>
                                        <th class="text-end pe-4" style="width: 130px;">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody id="tablaCategoriasBody">
                                    <tr>
                                        <td colspan="5" class="text-center py-4 text-muted">
                                            <span class="spinner-border spinner-border-sm me-2"></span> Cargando categorías...
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(divModales);
}

/**
 * Abre el modal para Crear o Editar una Categoría
 */
function abrirModalCrearCategoria(catId = null, fromGestion = false) {
    if (!Auth.esAdmin()) {
        posAlert('Solo los administradores pueden gestionar categorías.', 'warning');
        return;
    }

    inyectarModalesCategorias();

    if (fromGestion) {
        bootstrap.Modal.getInstance(document.getElementById('modalGestionarCategorias'))?.hide();
    }

    const form = document.getElementById('formCategoriaModal');
    if (form) form.reset();

    const idInput = document.getElementById('catFormId');
    const titulo = document.getElementById('modalFormCategoriaTitulo');
    const nombreInput = document.getElementById('catFormNombre');
    const iconoInput = document.getElementById('catFormIcono');

    let iconoSeleccionado = 'fa-utensils';

    if (catId) {
        const c = listaCategoriasCargadas.find(x => x.id === catId);
        if (c) {
            idInput.value = c.id;
            titulo.innerHTML = `<i class="fa-solid fa-pen-to-square text-primary me-2"></i> Editar Categoría: ${escapeHtml(c.nombre)}`;
            nombreInput.value = c.nombre;
            iconoSeleccionado = c.icono || 'fa-utensils';
            iconoInput.value = iconoSeleccionado;
        }
    } else {
        idInput.value = '';
        titulo.innerHTML = `<i class="fa-solid fa-plus text-primary me-2"></i> Nueva Categoría`;
        iconoInput.value = 'fa-pizza-slice';
        iconoSeleccionado = 'fa-pizza-slice';
    }

    actualizarIconoPreview(iconoSeleccionado);
    renderIconPicker(iconoSeleccionado);

    const modal = new bootstrap.Modal(document.getElementById('modalFormCategoria'));
    modal.show();
}

/**
 * Renderiza el selector de iconos visuales
 */
function renderIconPicker(iconoActual) {
    const grid = document.getElementById('iconPickerGrid');
    if (!grid) return;

    let html = '';
    CATEGORIAS_ICONOS.forEach(item => {
        const isSelected = (item.icon === iconoActual);
        html += `
            <button type="button" class="btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline-secondary'} d-flex align-items-center gap-1.5 py-1 px-2.5 rounded-pill icon-pick-btn" 
                    onclick="seleccionarIconoPicker('${item.icon}')" title="${item.label}">
                <i class="fa-solid ${item.icon}"></i>
                <span style="font-size: 0.78rem;">${item.label}</span>
            </button>
        `;
    });
    grid.innerHTML = html;
}

function seleccionarIconoPicker(iconClass) {
    const input = document.getElementById('catFormIcono');
    if (input) input.value = iconClass;
    actualizarIconoPreview(iconClass);
    renderIconPicker(iconClass);
}

function actualizarIconoPreview(iconClass) {
    const iconEl = document.getElementById('catIconoPreviewIcon');
    if (!iconEl) return;
    
    // Limpiar clases previas
    iconEl.className = '';
    const cleanClass = (iconClass || 'fa-utensils').trim();
    if (cleanClass.startsWith('fa-')) {
        iconEl.className = `fa-solid ${cleanClass}`;
    } else {
        iconEl.className = cleanClass;
    }
}

/**
 * Envío del formulario para Crear o Actualizar Categoría
 */
async function guardarCategoriaSubmit(event) {
    event.preventDefault();

    if (!Auth.esAdmin()) {
        posAlert('No tienes permisos de administrador.');
        return;
    }

    const id = document.getElementById('catFormId').value;
    const nombre = document.getElementById('catFormNombre').value.trim();
    let icono = document.getElementById('catFormIcono').value.trim();

    if (!nombre) {
        posAlert('El nombre de la categoría es requerido.');
        return;
    }

    if (!icono.startsWith('fa-')) {
        icono = 'fa-utensils';
    }

    const btn = document.getElementById('btnGuardarCategoriaSubmit');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Guardando...';

    try {
        let res;
        if (id) {
            res = await DB.actualizarCategoria(parseInt(id), { nombre, icono });
        } else {
            res = await DB.crearCategoria({ nombre, icono });
        }

        if (res.success) {
            posToast(id ? 'Categoría actualizada correctamente' : '¡Categoría creada exitosamente!', 'success');
            bootstrap.Modal.getInstance(document.getElementById('modalFormCategoria'))?.hide();

            const catObj = res.categoria || res.data || null;
            // Notificar a toda la aplicación
            window.dispatchEvent(new CustomEvent('categoriaActualizada', { detail: { categoria: catObj, isNew: !id } }));

            // Si la función de recarga de pedidos existe en la página actual, llamarla
            if (typeof window.cargarCategoriasYCatalogo === 'function') {
                await window.cargarCategoriasYCatalogo(catObj?.id);
            }
        } else {
            posAlert(res.error || 'Error al guardar la categoría');
        }
    } catch (err) {
        console.error(err);
        posAlert('Error inesperado al guardar la categoría');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1"></i> Guardar Categoría';
    }
}

/**
 * Abre el modal de Gestión de Categorías (Listado con conteo de productos)
 */
async function abrirModalGestionCategorias() {
    if (!Auth.esAdmin()) {
        posAlert('Solo los administradores pueden gestionar categorías.', 'warning');
        return;
    }

    inyectarModalesCategorias();
    const tbody = document.getElementById('tablaCategoriasBody');
    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center py-4 text-muted">
                    <span class="spinner-border spinner-border-sm me-2"></span> Cargando categorías...
                </td>
            </tr>
        `;
    }

    const modal = new bootstrap.Modal(document.getElementById('modalGestionarCategorias'));
    modal.show();

    await cargarTablaGestionCategorias();
}

async function cargarTablaGestionCategorias() {
    const tbody = document.getElementById('tablaCategoriasBody');
    if (!tbody) return;

    listaCategoriasCargadas = await DB.obtenerCategoriasConConteo();

    if (listaCategoriasCargadas.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center py-4 text-muted">
                    No hay categorías registradas en el sistema.
                </td>
            </tr>
        `;
        return;
    }

    let html = '';
    listaCategoriasCargadas.forEach(c => {
        html += `
            <tr>
                <td class="ps-4">
                    <div class="rounded-circle bg-primary-subtle text-primary d-flex align-items-center justify-content-center" style="width: 38px; height: 38px;">
                        <i class="fa-solid ${c.icono || 'fa-utensils'} fs-6"></i>
                    </div>
                </td>
                <td>
                    <strong class="d-block text-dark">${escapeHtml(c.nombre)}</strong>
                    <small class="text-muted font-monospace" style="font-size: 0.72rem;">${escapeHtml(c.icono || 'fa-utensils')}</small>
                </td>
                <td class="text-center">
                    <span class="badge ${c.total_productos > 0 ? 'bg-blue-subtle text-primary' : 'bg-light text-secondary'} border px-2 py-1">
                        <i class="fa-solid fa-box-open me-1"></i> ${c.total_productos || 0} producto(s)
                    </span>
                </td>
                <td class="text-center">
                    <span class="badge bg-success-subtle text-success border px-2 py-1">
                        <i class="fa-solid fa-check me-1"></i> Activa
                    </span>
                </td>
                <td class="text-end pe-4">
                    <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary" onclick="abrirModalCrearCategoria(${c.id}, true)" title="Editar categoría">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn btn-outline-danger" onclick="confirmarEliminarCategoria(${c.id}, '${escapeHtml(c.nombre)}', ${c.total_productos || 0})" title="Eliminar categoría">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

/**
 * Eliminación de categoría con confirmación y validación de dependencia
 */
async function confirmarEliminarCategoria(id, nombre, totalProductos) {
    if (totalProductos > 0) {
        Swal.fire({
            title: 'No se puede eliminar',
            html: `La categoría <strong>"${nombre}"</strong> tiene <strong>${totalProductos} producto(s)</strong> asociados en el catálogo.<br><br>Por favor reasigna o elimina los productos antes de poder eliminar esta categoría.`,
            icon: 'warning',
            confirmButtonColor: '#10b981',
            confirmButtonText: 'Entendido'
        });
        return;
    }

    let confirmado = false;
    if (window.Swal) {
        const result = await Swal.fire({
            title: `¿Eliminar categoría "${nombre}"?`,
            text: 'Esta acción retirará la categoría de los filtros y del catálogo.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: 'Sí, eliminar',
            cancelButtonText: 'Cancelar'
        });
        confirmado = result.isConfirmed;
    } else {
        confirmado = confirm(`¿Estás seguro de eliminar la categoría "${nombre}"?`);
    }

    if (!confirmado) return;

    const res = await DB.eliminarCategoria(id);
    if (res.success) {
        posToast(`Categoría "${nombre}" eliminada`, 'success');
        await cargarTablaGestionCategorias();

        // Notificar a la app
        window.dispatchEvent(new CustomEvent('categoriaActualizada'));
        if (typeof window.cargarCategoriasYCatalogo === 'function') {
            await window.cargarCategoriasYCatalogo();
        }
    } else {
        posAlert(res.error || 'No se pudo eliminar la categoría');
    }
}

// Exportar globalmente
window.abrirModalCrearCategoria = abrirModalCrearCategoria;
window.abrirModalGestionCategorias = abrirModalGestionCategorias;
window.guardarCategoriaSubmit = guardarCategoriaSubmit;
window.actualizarIconoPreview = actualizarIconoPreview;
window.seleccionarIconoPicker = seleccionarIconoPicker;
window.confirmarEliminarCategoria = confirmarEliminarCategoria;
