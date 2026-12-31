/**
 * CAPA DE DATOS (DB.js)
 * Métodos unificados para interactuar con Supabase (PostgreSQL)
 * Incluye llamadas a RPCs y fallbacks de respaldo
 */

// Mantiene la operación local si no cargó el módulo de AGLO.
if (!window.AgloVerona) {
    const vinculado = p => ['aglo','pos'].includes(p?.aglo_origen);
    const aviso = 'No se pudo cargar AGLO. Actualiza la página antes de operar este pedido.';
    window.AgloVerona = Object.freeze({
        activo: false, campos: '', esNuevo: () => false, integrado: vinculado,
        ventaVisible: p => !vinculado(p), estadoHtml: () => '', conflicto: aviso,
        bloqueaEditar: vinculado, bloqueaAnular: vinculado, bloqueaComanda: vinculado,
        bloqueaCobro: vinculado, motivoCobro: () => aviso
    });
}
// En pausa, la fila del pedido puede tener o no los campos de AGLO.
const columnasPedido = base => window.AgloVerona?.activo ? base + window.AgloVerona.campos : '*';
const DB = {
    // -------------------------------------------------------------
    // 1. CONFIGURACIÓN DEL RESTAURANTE
    // -------------------------------------------------------------
    async obtenerConfiguracion() {
        const sb = window.getSupabase();
        if (!sb) {
            return {
                nombre_restaurante: 'PosRestaurante Gourmet',
                moneda: '$',
                impuesto_porcentaje: 19.00,
                propina_sugerida: 10.00,
                color_primario: '#f97316',
                modo_oscuro: false
            };
        }
        const { data, error } = await sb.from('configuracion').select('*').eq('id', 1).single();
        if (error || !data) return null;
        return data;
    },

    async guardarConfiguracion(datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };
        const { data, error } = await sb.from('configuracion').upsert({ id: 1, ...datos }).select().single();
        if (error) return { success: false, error: error.message };
        return { success: true, data };
    },

    // -------------------------------------------------------------
    // 2. MESAS
    // -------------------------------------------------------------
    async obtenerMesas() {
        const sb = window.getSupabase();
        if (!sb) return [];
        const { data, error } = await sb.from('mesas').select('*').eq('activo', true).order('id', { ascending: true });
        if (error) { console.error('Error mesas:', error); return []; }
        return data || [];
    },

    async obtenerMesasConPedidosActivos() {
        const sb = window.getSupabase();
        if (!sb) return [];

        const { data: mesas, error: errM } = await sb.from('mesas').select('*').eq('activo', true).order('id', { ascending: true });
        if (errM || !mesas) return [];

        // Obtener pedidos activos para las mesas (en preparación o servidos)
        const { data: pedidosActivos } = await sb
            .from('pedidos')
            .select(`
                id, mesa_id, cliente_nombre, creado_en, total, estado, notas,
                usuarios ( id, nombre ),
                pedido_detalles (
                    id, cantidad, precio_unitario, subtotal, sabores, notas,
                    productos ( id, nombre, precio )
                )
            `)
            .eq('tipo_pedido', 'mesa')
            .in('estado', ['abierto', 'en_preparacion', 'servido']);

        const pedidosPorMesa = {};
        if (pedidosActivos) {
            pedidosActivos.forEach(p => {
                if (p.mesa_id) {
                    pedidosPorMesa[p.mesa_id] = p;
                }
            });
        }

        const ahora = Date.now();
        return mesas.map(m => {
            const ped = pedidosPorMesa[m.id] || null;
            let minutosTranscurridos = 0;
            if (ped && ped.creado_en) {
                const creadoMs = new Date(ped.creado_en).getTime();
                minutosTranscurridos = Math.max(0, Math.floor((ahora - creadoMs) / 60000));
            }

            return {
                ...m,
                pedido_activo: ped,
                pedido_activo_id: ped ? ped.id : null,
                pedido_activo_total: ped ? parseFloat(ped.total || 0) : 0,
                pedido_activo_minutos: minutosTranscurridos,
                pedido_activo_creado_en: ped ? ped.creado_en : null,
                pedido_activo_items: ped ? (ped.pedido_detalles || []) : []
            };
        });
    },

    async obtenerPedidoActivoPorMesa(mesaId) {
        const sb = window.getSupabase();
        if (!sb || !mesaId) return null;

        const { data, error } = await sb
            .from('pedidos')
            .select(`
                id, mesa_id, cliente_nombre, telefono_cliente, direccion_entrega, total, estado, creado_en, notas,
                usuarios ( id, nombre ),
                pedido_detalles (
                    id, cantidad, precio_unitario, subtotal, sabores, notas,
                    productos ( id, nombre, precio )
                )
            `)
            .eq('tipo_pedido', 'mesa')
            .eq('mesa_id', mesaId)
            .in('estado', ['abierto', 'en_preparacion', 'servido'])
            .order('id', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (error) {
            console.error('[DB] Error obteniendo pedido activo por mesa:', error);
            return null;
        }
        return data || null;
    },

    async guardarPosicionesMesas(mesasCoord) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };
        
        for (const m of mesasCoord) {
            await sb.from('mesas').update({ pos_x: m.pos_x, pos_y: m.pos_y }).eq('id', m.id);
        }
        return { success: true };
    },

    async toggleReservaMesa(mesaId) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const { data: mesa } = await sb.from('mesas').select('estado').eq('id', mesaId).single();
        if (!mesa) return { success: false, error: 'Mesa no encontrada' };

        const nuevoEstado = mesa.estado === 'reservada' ? 'disponible' : 'reservada';
        const { error } = await sb.from('mesas').update({ estado: nuevoEstado }).eq('id', mesaId);
        if (error) return { success: false, error: error.message };
        return { success: true, nuevo_estado: nuevoEstado };
    },

    async crearMesa(datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const { count } = await sb.from('mesas').select('*', { count: 'exact', head: true }).eq('activo', true);
            const total = count || 0;
            const pos_x = 40 + ((total % 6) * 130);
            const pos_y = 40 + (Math.floor(total / 6) * 130);

            const { data, error } = await sb.from('mesas').insert({
                numero: datos.numero.trim(),
                capacidad: parseInt(datos.capacidad) || 4,
                tipo: datos.tipo || 'cuadrada',
                estado: datos.estado || 'disponible',
                pos_x: pos_x,
                pos_y: pos_y,
                activo: true
            }).select().single();

            if (error) throw error;
            return { success: true, mesa: data };
        } catch (err) {
            console.error('[DB Crear Mesa]', err);
            return { success: false, error: err.message || 'Error al crear la mesa' };
        }
    },

    async actualizarMesa(id, datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const updatePayload = {
                numero: datos.numero.trim(),
                capacidad: parseInt(datos.capacidad) || 4,
                tipo: datos.tipo || 'cuadrada'
            };
            if (datos.estado) {
                updatePayload.estado = datos.estado;
            }

            const { data, error } = await sb.from('mesas').update(updatePayload).eq('id', id).select().single();
            if (error) throw error;
            return { success: true, mesa: data };
        } catch (err) {
            console.error('[DB Actualizar Mesa]', err);
            return { success: false, error: err.message || 'Error al actualizar la mesa' };
        }
    },

    async eliminarMesa(id) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            // Verificar si la mesa tiene un pedido activo
            const { data: pedidosActivos, error: errPed } = await sb
                .from('pedidos')
                .select('id, estado')
                .eq('mesa_id', id)
                .in('estado', ['abierto', 'en_preparacion', 'servido']);

            if (pedidosActivos && pedidosActivos.length > 0) {
                return { 
                    success: false, 
                    error: `No se puede eliminar la mesa porque tiene el Pedido #${pedidosActivos[0].id} en curso (${pedidosActivos[0].estado}). Despacha o cobra el pedido primero.` 
                };
            }

            // Desactivar mesa de forma segura (soft delete)
            const { error } = await sb.from('mesas').update({ activo: false }).eq('id', id);
            if (error) throw error;

            return { success: true };
        } catch (err) {
            console.error('[DB Eliminar Mesa]', err);
            return { success: false, error: err.message || 'Error al eliminar la mesa' };
        }
    },

    async obtenerMesaPorId(id) {
        const sb = window.getSupabase();
        if (!sb) return null;
        const { data, error } = await sb.from('mesas').select('*').eq('id', id).single();
        if (error) return null;
        return data;
    },

    // -------------------------------------------------------------
    // 3. CATEGORÍAS Y PRODUCTOS
    // -------------------------------------------------------------
    async obtenerCategorias() {
        const sb = window.getSupabase();
        if (!sb) return [];
        const { data, error } = await sb.from('categorias').select('*').eq('activo', true).order('nombre');
        return error ? [] : (data || []);
    },

    async obtenerCategoriasConConteo() {
        const sb = window.getSupabase();
        if (!sb) return [];
        const { data: cats, error: errC } = await sb.from('categorias').select('*').eq('activo', true).order('nombre');
        if (errC || !cats) return [];

        const { data: prods } = await sb.from('productos').select('categoria_id').eq('activo', true).is('deleted_at', null);
        const conteos = {};
        (prods || []).forEach(p => {
            if (p.categoria_id) {
                conteos[p.categoria_id] = (conteos[p.categoria_id] || 0) + 1;
            }
        });

        return cats.map(c => ({
            ...c,
            total_productos: conteos[c.id] || 0
        }));
    },

    async crearCategoria(datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const nombre = (datos.nombre || '').trim();
            if (!nombre) return { success: false, error: 'El nombre de la categoría es requerido' };

            const { data: existente } = await sb.from('categorias').select('id, activo').ilike('nombre', nombre).maybeSingle();
            if (existente) {
                if (existente.activo) {
                    return { success: false, error: `Ya existe una categoría llamada "${nombre}"` };
                } else {
                    const { data: reactivada } = await sb.from('categorias').update({ activo: true, icono: datos.icono || 'fa-utensils' }).eq('id', existente.id).select().single();
                    return { success: true, id: existente.id, categoria: reactivada || { id: existente.id, nombre, icono: datos.icono || 'fa-utensils' } };
                }
            }

            const { data, error } = await sb.from('categorias').insert({
                nombre: nombre,
                icono: datos.icono || 'fa-utensils',
                activo: true
            }).select().single();

            if (error) throw error;
            return { success: true, categoria: data };
        } catch (err) {
            console.error('[DB Crear Categoria]', err);
            return { success: false, error: err.message || 'Error al crear la categoría' };
        }
    },

    async actualizarCategoria(id, datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const nombre = (datos.nombre || '').trim();
            if (!nombre) return { success: false, error: 'El nombre de la categoría es requerido' };

            const updateData = {
                nombre: nombre,
                icono: datos.icono || 'fa-utensils'
            };

            const { data, error } = await sb.from('categorias').update(updateData).eq('id', id).select().single();
            if (error) throw error;
            return { success: true, categoria: data };
        } catch (err) {
            console.error('[DB Actualizar Categoria]', err);
            return { success: false, error: err.message || 'Error al actualizar la categoría' };
        }
    },

    async eliminarCategoria(id) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const { count } = await sb
                .from('productos')
                .select('*', { count: 'exact', head: true })
                .eq('categoria_id', id)
                .eq('activo', true)
                .is('deleted_at', null);

            if (count && count > 0) {
                return {
                    success: false,
                    error: `No se puede eliminar la categoría porque tiene ${count} producto(s) asignados. Por favor reasigna o elimina los productos antes de continuar.`
                };
            }

            const { error } = await sb.from('categorias').update({ activo: false }).eq('id', id);
            if (error) throw error;

            return { success: true };
        } catch (err) {
            console.error('[DB Eliminar Categoria]', err);
            return { success: false, error: err.message || 'Error al eliminar la categoría' };
        }
    },

    async obtenerProductos() {
        const sb = window.getSupabase();
        if (!sb) return [];
        const { data, error } = await sb
            .from('productos')
            .select(`
                *,
                categorias ( id, nombre, icono )
            `)
            .eq('activo', true)
            .is('deleted_at', null)
            .order('nombre');

        if (error) {
            console.error('Error cargando productos:', error);
            return [];
        }

        return (data || []).map(p => ({
            ...p,
            categoria_nombre: p.categorias?.nombre || 'General',
            categoria_icono: p.categorias?.icono || 'fa-utensils',
            sabores: Array.isArray(p.sabores) ? p.sabores : (typeof p.sabores === 'string' ? JSON.parse(p.sabores || '[]') : [])
        }));
    },

    async guardarProducto(producto) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const payload = {
            categoria_id: producto.categoria_id,
            nombre: producto.nombre,
            descripcion: producto.descripcion,
            precio: parseFloat(producto.precio || 0),
            imagen: producto.imagen || null,
            estado: producto.estado || 'disponible',
            es_inventariable: !!producto.es_inventariable,
            costo_unitario: parseFloat(producto.costo_unitario || 0),
            stock_actual: parseInt(producto.stock_actual || 0),
            stock_minimo: parseInt(producto.stock_minimo || 5),
            tiene_sabores: !!producto.tiene_sabores,
            tipo_sabores: producto.tipo_sabores || 'multi',
            sabores: producto.sabores || [],
            activo: true
        };

        if (producto.id) {
            payload.actualizado_en = new Date().toISOString();
            const { error } = await sb.from('productos').update(payload).eq('id', producto.id);
            if (error) return { success: false, error: error.message };
            return { success: true };
        } else {
            const { error } = await sb.from('productos').insert(payload);
            if (error) return { success: false, error: error.message };
            return { success: true };
        }
    },

    async toggleEstadoProducto(id) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const { data: p } = await sb.from('productos').select('estado').eq('id', id).single();
        if (!p) return { success: false, error: 'Producto no encontrado' };

        const nuevoEstado = p.estado === 'disponible' ? 'agotado' : 'disponible';
        const { error } = await sb.from('productos').update({ estado: nuevoEstado }).eq('id', id);
        if (error) return { success: false, error: error.message };
        return { success: true, estado: nuevoEstado };
    },

    async eliminarProducto(id) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const { error } = await sb.from('productos').update({ activo: false }).eq('id', id);
        if (error) return { success: false, error: error.message };
        return { success: true };
    },

    // -------------------------------------------------------------
    // GESTIÓN DE IMÁGENES EN SUPABASE STORAGE
    // -------------------------------------------------------------
    async subirImagenProducto(fileBlob, nombreOriginal = 'producto.webp') {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            let ext = 'webp';
            if (fileBlob.type === 'image/jpeg') ext = 'jpg';
            else if (fileBlob.type === 'image/png') ext = 'png';
            else if (fileBlob.type === 'image/webp') ext = 'webp';
            else if (fileBlob.type === 'image/gif') ext = 'gif';

            const safeName = (nombreOriginal || 'prod').toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 20);
            const fileName = `prod_${safeName}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
            const filePath = `${fileName}`;

            const { data, error } = await sb.storage
                .from('productos')
                .upload(filePath, fileBlob, {
                    contentType: fileBlob.type || 'image/webp',
                    upsert: true
                });

            if (error) {
                if (error.message && (error.message.includes('bucket not found') || error.message.includes('The resource was not found') || error.statusCode === '404')) {
                    throw new Error('El bucket "productos" no existe en Supabase Storage. Debes crearlo en tu panel de Supabase o ejecutar sql/setup_storage.sql');
                }
                throw error;
            }

            const { data: publicData } = sb.storage.from('productos').getPublicUrl(filePath);
            return {
                success: true,
                publicUrl: publicData.publicUrl,
                path: filePath
            };
        } catch (err) {
            console.error('[Storage Error]', err);
            return { success: false, error: err.message || 'Error al subir imagen a Supabase Storage' };
        }
    },

    async subirLogoEmpresa(fileBlob, nombreOriginal = 'logo') {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            let ext = 'png';
            if (fileBlob.type === 'image/jpeg') ext = 'jpg';
            else if (fileBlob.type === 'image/png') ext = 'png';
            else if (fileBlob.type === 'image/webp') ext = 'webp';
            else if (fileBlob.type === 'image/svg+xml') ext = 'svg';

            const safeName = (nombreOriginal || 'logo').toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 15);
            const fileName = `logos/logo_${safeName}_${Date.now()}.${ext}`;

            const { data, error } = await sb.storage
                .from('productos')
                .upload(fileName, fileBlob, {
                    contentType: fileBlob.type || 'image/png',
                    upsert: true
                });

            if (error) throw error;

            const { data: publicData } = sb.storage.from('productos').getPublicUrl(fileName);
            return {
                success: true,
                publicUrl: publicData.publicUrl,
                path: fileName
            };
        } catch (err) {
            console.error('[DB] Error subiendo logo:', err);
            return { success: false, error: err.message || 'Error al subir el logo a Supabase Storage' };
        }
    },

    async eliminarImagenStorage(urlOPath) {
        const sb = window.getSupabase();
        if (!sb || !urlOPath) return { success: false };

        try {
            let filePath = urlOPath;
            if (urlOPath.includes('/productos/')) {
                const parts = urlOPath.split('/productos/');
                filePath = parts[parts.length - 1];
            }

            if (!filePath || filePath.startsWith('http')) {
                return { success: true };
            }

            await sb.storage.from('productos').remove([filePath]);
            return { success: true };
        } catch (err) {
            console.warn('[Storage remove warning]', err);
            return { success: false, error: err.message };
        }
    },

    async anexarAComanda(pedidoId, nuevosItems, nuevoUsuarioId = null, nuevasNotas = '') {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            // 1. Obtener pedido actual
            const { data: pedidoActual, error: errPed } = await sb
                .from('pedidos')
                .select(columnasPedido('id, total, subtotal, notas, mesa_id'))
                .eq('id', pedidoId)
                .single();

            if (errPed || !pedidoActual) {
                throw new Error('No se encontró el pedido activo para anexar');
            }

            if (window.AgloVerona?.bloqueaEditar(pedidoActual)) return { success:false, error:AgloVerona.conflicto };
            let subtotalAnexo = 0;
            const itemsDetalles = [];
            const itemsAnexadosParaCocina = [];

            // 2. Insertar nuevos renglones y descontar inventario
            for (const item of (nuevosItems || [])) {
                const prodId = item.producto_id || item.id;
                const cant = Math.max(1, parseInt(item.cantidad || 1));
                const prec = parseFloat(item.precio || 0);
                const sub = cant * prec;
                subtotalAnexo += sub;

                const saboresVal = Array.isArray(item.sabores) ? item.sabores.join(', ') : (item.sabores || null);

                const { data: det, error: errDet } = await sb.from('pedido_detalles').insert({
                    pedido_id: pedidoId,
                    producto_id: prodId,
                    cantidad: cant,
                    precio_unitario: prec,
                    subtotal: sub,
                    sabores: saboresVal,
                    notas: item.notas || null
                }).select().single();

                if (errDet) throw errDet;
                itemsDetalles.push(det);

                // Descontar inventario si aplica
                const { data: prod } = await sb.from('productos').select('es_inventariable, stock_actual, nombre').eq('id', prodId).single();

                itemsAnexadosParaCocina.push({
                    producto_id: prodId,
                    nombre: item.nombre || prod?.nombre || 'Producto',
                    cantidad: cant,
                    precio: prec,
                    sabores: saboresVal || '',
                    notas: item.notas || ''
                });

                if (prod && prod.es_inventariable) {
                    const nuevoStock = prod.stock_actual - cant;
                    await sb.from('productos').update({
                        stock_actual: nuevoStock,
                        estado: nuevoStock > 0 ? 'disponible' : 'agotado'
                    }).eq('id', prodId);

                    await sb.from('movimientos_inventario').insert({
                        producto_id: prodId,
                        tipo: 'salida_venta',
                        cantidad: cant,
                        stock_anterior: prod.stock_actual,
                        stock_nuevo: nuevoStock,
                        referencia_id: pedidoId,
                        usuario_id: nuevoUsuarioId,
                        motivo: `Anexo de platos a Pedido #${pedidoId}`
                    });
                }
            }

            // 3. Actualizar total y notas en la cabecera del pedido
            const nuevoTotal = parseFloat(pedidoActual.total || 0) + subtotalAnexo;
            const notasCombinadas = nuevasNotas 
                ? (pedidoActual.notas ? `${pedidoActual.notas} | ${nuevasNotas}` : nuevasNotas)
                : pedidoActual.notas;

            const { error: errUpd } = await sb.from('pedidos').update({
                total: nuevoTotal,
                subtotal: nuevoTotal,
                notas: notasCombinadas,
                estado: 'en_preparacion',
                actualizado_en: new Date().toISOString()
            }).eq('id', pedidoId);

            if (errUpd) throw errUpd;

            return {
                success: true,
                pedido_id: pedidoId,
                total_anexo: subtotalAnexo,
                nuevo_total: nuevoTotal,
                es_anexo: true,
                items_anexados: itemsAnexadosParaCocina,
                message: `¡Se anexaron los platos a la cuenta existente #${pedidoId}!`
            };
        } catch (err) {
            console.error('[DB Anexar Comanda]', err);
            return { success: false, error: err.message || 'Error al anexar platos a la comanda' };
        }
    },

    async guardarCambiosPedidoActivo(pedidoId, datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const { data: pedidoActual, error: errPed } = await sb
                .from('pedidos')
                .select(`
                    ${columnasPedido('id, total, subtotal, notas, mesa_id, tipo_pedido, estado')},
                    pedido_detalles ( id, producto_id, cantidad, precio_unitario, subtotal, sabores, notas )
                `)
                .eq('id', pedidoId)
                .single();

            if (errPed || !pedidoActual) {
                throw new Error('No se encontró el pedido activo para actualizar');
            }

            if (window.AgloVerona?.bloqueaEditar(pedidoActual)) return { success:false, error:AgloVerona.conflicto };
            if (window.AgloVerona?.activo && datos.tipo_pedido !== pedidoActual.tipo_pedido
                && [datos.tipo_pedido, pedidoActual.tipo_pedido].includes('domicilio'))
                return { success:false, error:'No se puede convertir una comanda activa en otra modalidad de domicilio.' };
            const detallesActuales = pedidoActual.pedido_detalles || [];
            const detallesActualesMap = {};
            detallesActuales.forEach(d => {
                detallesActualesMap[d.id] = d;
            });

            const itemsEnviados = datos.items || [];
            const idsEnviados = new Set(
                itemsEnviados.filter(i => i.detalle_id).map(i => parseInt(i.detalle_id))
            );

            let huboEdicionExistentes = false;
            let subtotalAnexo = 0;
            const itemsAnexadosParaCocina = [];

            // 1. Detectar platos existentes que fueron eliminados de la comanda
            for (const detAnt of detallesActuales) {
                if (!idsEnviados.has(detAnt.id)) {
                    const { error: errDel } = await sb.from('pedido_detalles').delete().eq('id', detAnt.id);
                    if (errDel) throw errDel;
                    huboEdicionExistentes = true;

                    // Devolver stock si el producto es inventariable
                    const { data: prod } = await sb.from('productos').select('es_inventariable, stock_actual').eq('id', detAnt.producto_id).single();
                    if (prod && prod.es_inventariable) {
                        const nuevoStock = prod.stock_actual + parseInt(detAnt.cantidad || 0);
                        await sb.from('productos').update({
                            stock_actual: nuevoStock,
                            estado: nuevoStock > 0 ? 'disponible' : 'agotado'
                        }).eq('id', detAnt.producto_id);

                        await sb.from('movimientos_inventario').insert({
                            producto_id: detAnt.producto_id,
                            tipo: 'anulacion',
                            cantidad: parseInt(detAnt.cantidad || 0),
                            stock_anterior: prod.stock_actual,
                            stock_nuevo: nuevoStock,
                            referencia_id: pedidoId,
                            usuario_id: datos.usuario_id || null,
                            motivo: `Plato retirado en edición de Pedido #${pedidoId}`
                        });
                    }
                }
            }

            // 2. Procesar ítems en la comanda (actualizar existentes o insertar nuevos anexos)
            let nuevoTotal = 0;

            for (const item of itemsEnviados) {
                const prodId = item.producto_id || item.id;
                const cant = Math.max(1, parseInt(item.cantidad || 1));
                const prec = parseFloat(item.precio || 0);
                const sub = cant * prec;
                nuevoTotal += sub;

                const saboresVal = Array.isArray(item.sabores) ? item.sabores.join(', ') : (item.sabores || null);
                const notasVal = item.notas || null;
                const detId = item.detalle_id ? parseInt(item.detalle_id) : null;

                if (detId && detallesActualesMap[detId]) {
                    const detAnt = detallesActualesMap[detId];
                    const cantAnt = parseInt(detAnt.cantidad || 0);
                    const diffCant = cant - cantAnt;
                    const cambioSabores = (detAnt.sabores || '') !== (saboresVal || '');
                    const cambioNotas = (detAnt.notas || '') !== (notasVal || '');

                    if (diffCant !== 0 || cambioSabores || cambioNotas) {
                        const { error: errUpdDet } = await sb.from('pedido_detalles').update({
                            cantidad: cant,
                            precio_unitario: prec,
                            subtotal: sub,
                            sabores: saboresVal,
                            notas: notasVal
                        }).eq('id', detId);

                        if (errUpdDet) throw errUpdDet;

                        if (diffCant > 0) {
                            subtotalAnexo += (diffCant * prec);
                            itemsAnexadosParaCocina.push({
                                producto_id: prodId,
                                nombre: item.nombre || 'Producto',
                                cantidad: diffCant,
                                precio: prec,
                                sabores: saboresVal || '',
                                notas: notasVal || ''
                            });
                        } else {
                            huboEdicionExistentes = true;
                        }

                        // Ajustar inventario si cambió la cantidad
                        if (diffCant !== 0) {
                            const { data: prod } = await sb.from('productos').select('es_inventariable, stock_actual').eq('id', prodId).single();
                            if (prod && prod.es_inventariable) {
                                const nuevoStock = prod.stock_actual - diffCant;
                                await sb.from('productos').update({
                                    stock_actual: nuevoStock,
                                    estado: nuevoStock > 0 ? 'disponible' : 'agotado'
                                }).eq('id', prodId);

                                await sb.from('movimientos_inventario').insert({
                                    producto_id: prodId,
                                    tipo: diffCant > 0 ? 'salida_venta' : 'anulacion',
                                    cantidad: Math.abs(diffCant),
                                    stock_anterior: prod.stock_actual,
                                    stock_nuevo: nuevoStock,
                                    referencia_id: pedidoId,
                                    usuario_id: datos.usuario_id || null,
                                    motivo: diffCant > 0
                                        ? `Aumento de cantidad (+${diffCant}) en Pedido #${pedidoId}`
                                        : `Disminución de cantidad (${diffCant}) en Pedido #${pedidoId}`
                                });
                            }
                        }
                    }
                } else {
                    // Plato completamente nuevo anexado al pedido
                    const { error: errIns } = await sb.from('pedido_detalles').insert({
                        pedido_id: pedidoId,
                        producto_id: prodId,
                        cantidad: cant,
                        precio_unitario: prec,
                        subtotal: sub,
                        sabores: saboresVal,
                        notas: notasVal
                    });

                    if (errIns) throw errIns;

                    subtotalAnexo += sub;
                    itemsAnexadosParaCocina.push({
                        producto_id: prodId,
                        nombre: item.nombre || 'Producto',
                        cantidad: cant,
                        precio: prec,
                        sabores: saboresVal || '',
                        notas: notasVal || ''
                    });

                    // Descontar inventario
                    const { data: prod } = await sb.from('productos').select('es_inventariable, stock_actual').eq('id', prodId).single();
                    if (prod && prod.es_inventariable) {
                        const nuevoStock = prod.stock_actual - cant;
                        await sb.from('productos').update({
                            stock_actual: nuevoStock,
                            estado: nuevoStock > 0 ? 'disponible' : 'agotado'
                        }).eq('id', prodId);

                        await sb.from('movimientos_inventario').insert({
                            producto_id: prodId,
                            tipo: 'salida_venta',
                            cantidad: cant,
                            stock_anterior: prod.stock_actual,
                            stock_nuevo: nuevoStock,
                            referencia_id: pedidoId,
                            usuario_id: datos.usuario_id || null,
                            motivo: `Anexo de plato a Pedido #${pedidoId}`
                        });
                    }
                }
            }

            // 3. Actualizar cabecera del pedido
            const tipoNuevo = datos.tipo_pedido || pedidoActual.tipo_pedido || 'mesa';
            const nuevaMesaId = (tipoNuevo === 'mesa') ? (datos.mesa_id || pedidoActual.mesa_id) : null;

            const updatePedidoPayload = {
                tipo_pedido: tipoNuevo,
                mesa_id: nuevaMesaId,
                cliente_nombre: datos.cliente_nombre || 'General',
                telefono_cliente: datos.telefono_cliente || null,
                direccion_entrega: datos.direccion_entrega || null,
                notas: datos.notas !== undefined ? (datos.notas || null) : pedidoActual.notas,
                subtotal: nuevoTotal,
                total: nuevoTotal,
                actualizado_en: new Date().toISOString()
            };

            if (itemsAnexadosParaCocina.length > 0) {
                updatePedidoPayload.estado = 'en_preparacion';
            }

            const { error: errUpdPed } = await sb.from('pedidos').update(updatePedidoPayload).eq('id', pedidoId);
            if (errUpdPed) throw errUpdPed;

            // Si cambió la mesa asignada, actualizar estados de mesa
            if (pedidoActual.mesa_id && pedidoActual.mesa_id !== nuevaMesaId) {
                await sb.from('mesas').update({ estado: 'disponible' }).eq('id', pedidoActual.mesa_id);
            }
            if (nuevaMesaId) {
                await sb.from('mesas').update({ estado: 'ocupada' }).eq('id', nuevaMesaId);
            }

            return {
                success: true,
                pedido_id: pedidoId,
                total_anexo: subtotalAnexo,
                nuevo_total: nuevoTotal,
                es_anexo: itemsAnexadosParaCocina.length > 0,
                hubo_edicion: huboEdicionExistentes,
                items_anexados: itemsAnexadosParaCocina,
                message: itemsAnexadosParaCocina.length > 0
                    ? `¡Pedido #${pedidoId} actualizado y platos anexados!`
                    : `¡Cambios guardados en el Pedido #${pedidoId}!`
            };
        } catch (err) {
            console.error('[DB Guardar Cambios Pedido Activo]', err);
            return { success: false, error: err.message || 'Error al actualizar el pedido activo' };
        }
    },

    // -------------------------------------------------------------
    // 4. COMANDAS Y PEDIDOS (TRANSACCIÓN ATÓMICA O ANEXO)
    // -------------------------------------------------------------
    async crearPedido(datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const tipo = datos.tipo_pedido || 'mesa';
        const mesaId = (tipo === 'mesa') ? datos.mesa_id : null;

        // Si viene desde el modo de edición/anexión interactivo de comanda
        if (datos.pedido_id_anexo && datos.modo_edicion_comanda) {
            return await this.guardarCambiosPedidoActivo(datos.pedido_id_anexo, datos);
        }

        // Si se indicó explícitamente anexar a un pedido activo (modo solo anexo)
        if (datos.pedido_id_anexo) {
            return await this.anexarAComanda(datos.pedido_id_anexo, datos.items, datos.usuario_id, datos.notas);
        }

        // Si la mesa ya tiene una comanda activa, anexar los nuevos ítems a la cuenta existente
        if (tipo === 'mesa' && mesaId) {
            const pedidoActivo = await this.obtenerPedidoActivoPorMesa(mesaId);
            if (pedidoActivo) {
                return await this.anexarAComanda(pedidoActivo.id, datos.items, datos.usuario_id, datos.notas);
            }
        }

        // 1. Intentar llamar al RPC atómico de PostgreSQL si no es anexo
        const enviarAglo = window.AgloVerona?.esNuevo(datos);
        if (enviarAglo) {
            const errorEquipo = await AgloVerona.errorEquipo();
            if (errorEquipo) return {success:false, error:errorEquipo};
        }
        try {
            const { data, error } = await sb.rpc('crear_pedido', { p_datos: datos });
            if (!error && data && data.success) {
                return data;
            }
            // Evita duplicar la venta al reintentar.
            if (tipo === 'domicilio' && error?.code !== 'PGRST202') {
                if (!error && data?.success === false) return data;
                return {success:false, error:AgloVerona.incierto || 'Revisa Pedidos activos antes de volver a registrar el domicilio.'};
            }
            if (error) {
                console.warn('[DB] Fallback al método directo para crearPedido:', error.message);
            }
        } catch (e) {
            if (tipo === 'domicilio') return {success:false, error:AgloVerona.incierto || 'Revisa Pedidos activos antes de volver a registrar el domicilio.'};
            console.warn('[DB] RPC crear_pedido no disponible, ejecutando en cliente:', e);
        }

        // 2. Fallback directo en cliente
        try {

            // Obtener turno activo
            const turno = await this.obtenerTurnoActivo();

            const { data: pedido, error: errPed } = await sb.from('pedidos').insert({
                mesa_id: mesaId,
                tipo_pedido: tipo,
                usuario_id: datos.usuario_id,
                turno_id: turno ? turno.id : null,
                cliente_nombre: datos.cliente_nombre || 'General',
                telefono_cliente: datos.telefono_cliente || null,
                direccion_entrega: datos.direccion_entrega || null,
                estado: 'en_preparacion',
                subtotal: datos.total,
                total: datos.total,
                notas: datos.notas || null
            }).select().single();

            if (errPed || !pedido) throw new Error(errPed ? errPed.message : 'No se pudo crear el pedido');

            // Insertar renglones y descontar stock
            for (const item of (datos.items || [])) {
                const prodId = item.producto_id || item.id;
                const cant = Math.max(1, parseInt(item.cantidad || 1));
                const prec = parseFloat(item.precio || 0);

                const lineaCreada = await sb.from('pedido_detalles').insert({
                    pedido_id: pedido.id,
                    producto_id: prodId,
                    cantidad: cant,
                    precio_unitario: prec,
                    subtotal: cant * prec,
                    sabores: item.sabores || null,
                    notas: item.notas || null
                });

                if (tipo === 'domicilio' && lineaCreada?.error) return {success:false, error:AgloVerona.incierto || 'Revisa Pedidos activos antes de volver a registrar el domicilio.'};
                // Consultar inventario
                const { data: prod } = await sb.from('productos').select('es_inventariable, stock_actual').eq('id', prodId).single();
                if (prod && prod.es_inventariable) {
                    const nuevoStock = prod.stock_actual - cant;
                    await sb.from('productos').update({
                        stock_actual: nuevoStock,
                        estado: nuevoStock > 0 ? 'disponible' : 'agotado'
                    }).eq('id', prodId);

                    await sb.from('movimientos_inventario').insert({
                        producto_id: prodId,
                        tipo: 'salida_venta',
                        cantidad: cant,
                        stock_anterior: prod.stock_actual,
                        stock_nuevo: nuevoStock,
                        referencia_id: pedido.id,
                        usuario_id: datos.usuario_id,
                        motivo: `Venta en Pedido #${pedido.id} (${tipo})`
                    });
                }
            }

            if (tipo === 'mesa' && mesaId) {
                await sb.from('mesas').update({ estado: 'ocupada' }).eq('id', mesaId);
            }

            return { success: true, pedido_id: pedido.id, message: `¡Pedido #${pedido.id} creado con éxito!` };
        } catch (err) {
            if (tipo === 'domicilio') return {success:false, error:AgloVerona.incierto || 'Revisa Pedidos activos antes de volver a registrar el domicilio.'};
            return { success: false, error: err.message };
        }
    },

    async cambiarEstadoPedido(pedidoId, nuevoEstado, usuarioId = null, integrado = false) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        // 1. Intentar RPC atómico
        try {
            const { data, error } = await sb.rpc('cambiar_estado_pedido', {
                p_pedido_id: pedidoId,
                p_nuevo_estado: nuevoEstado,
                p_usuario_id: usuarioId
            });
            if (!error && data && data.success) return data;
            if (integrado && error?.code !== 'PGRST202') return {success:false, error:AgloVerona.conflicto};
        } catch (e) {
            if (integrado) return {success:false, error:AgloVerona.conflicto};
            console.warn('[DB] Fallback cambiarEstadoPedido:', e);
        }

        // 2. Fallback cliente
        try {
            const { data: pedido } = await sb.from('pedidos').select('*').eq('id', pedidoId).single();
            if (!pedido) return { success: false, error: 'Pedido no encontrado' };

            if (integrado && AgloVerona.bloqueaAnular(pedido)) return {success:false,error:AgloVerona.conflicto};
            const guardarEstado = sb.from('pedidos').update({ estado: nuevoEstado, actualizado_en: new Date().toISOString() }).eq('id', pedidoId);
            if (integrado) {
                const confirmado = await guardarEstado.in('estado',['abierto','en_preparacion','servido']).select('id').maybeSingle();
                if (confirmado.error || !confirmado.data) return {success:false,error:AgloVerona.conflicto};
            } else await guardarEstado;

            if (nuevoEstado === 'cancelado' && pedido.estado !== 'cancelado') {
                const { data: detalles } = await sb.from('pedido_detalles').select('producto_id, cantidad').eq('pedido_id', pedidoId);
                for (const det of (detalles || [])) {
                    const { data: prod } = await sb.from('productos').select('es_inventariable, stock_actual').eq('id', det.producto_id).single();
                    if (prod && prod.es_inventariable) {
                        const nuevoStock = prod.stock_actual + det.cantidad;
                        await sb.from('productos').update({
                            stock_actual: nuevoStock,
                            estado: nuevoStock > 0 ? 'disponible' : 'agotado'
                        }).eq('id', det.producto_id);

                        await sb.from('movimientos_inventario').insert({
                            producto_id: det.producto_id,
                            tipo: 'anulacion',
                            cantidad: det.cantidad,
                            stock_anterior: prod.stock_actual,
                            stock_nuevo: nuevoStock,
                            referencia_id: pedidoId,
                            usuario_id: usuarioId,
                            motivo: `Cancelación de Pedido #${pedidoId}`
                        });
                    }
                }
            }

            if ((nuevoEstado === 'pagado' || nuevoEstado === 'cancelado') && pedido.mesa_id) {
                await sb.from('mesas').update({ estado: 'disponible' }).eq('id', pedido.mesa_id);
            }

            return { success: true, message: `Estado actualizado a ${nuevoEstado}` };
        } catch (err) {
            return { success: false, error: err.message };
        }
    },

    async cancelarPedidoActivo(pedidoId, usuarioId = null, motivo = '') {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            // 1. Verificar que el pedido exista y esté activo (NUNCA cancelar pedidos ya pagados ni duplicar cancelación)
            const { data: pedido, error: errPed } = await sb
                .from('pedidos')
                .select(columnasPedido('id, estado, mesa_id, notas'))
                .eq('id', pedidoId)
                .single();

            if (errPed || !pedido) {
                return { success: false, error: 'No se encontró el pedido para cancelar.' };
            }
            if (window.AgloVerona?.bloqueaAnular(pedido)) return {success:false, error:AgloVerona.conflicto};
            if (pedido.estado === 'pagado') {
                return { success: false, error: `El Pedido #${pedidoId} ya fue cobrado y registrado en caja. No se puede eliminar como pedido activo.` };
            }
            if (pedido.estado === 'cancelado') {
                return { success: false, error: `El Pedido #${pedidoId} ya fue cancelado previamente.` };
            }

            // 2. Asegurar montos de pago en 0 y dejar constancia en notas (nunca entra al cuadre de caja)
            const notaCancel = motivo && String(motivo).trim()
                ? `[CANCELADO: ${String(motivo).trim()}]`
                : '[CANCELADO: Cuenta eliminada por usuario]';
            const notasNuevas = pedido.notas ? `${pedido.notas} | ${notaCancel}` : notaCancel;

            const integrado = !!window.AgloVerona?.integrado(pedido);
            if (!integrado) await sb.from('pedidos').update({
                pago_efectivo: 0,
                pago_tarjeta: 0,
                pago_transferencia: 0,
                metodo_pago: null,
                notas: notasNuevas,
                actualizado_en: new Date().toISOString()
            }).eq('id', pedidoId).in('estado', ['abierto', 'en_preparacion', 'servido']);

            // 3. Ejecutar cancelación (cambia estado a 'cancelado', devuelve stock inventariable y libera mesa)
            const res = await this.cambiarEstadoPedido(pedidoId, 'cancelado', usuarioId, integrado);
            if (!res.success) {
                return res;
            }

            // Garantizar liberación de la mesa si el RPC no la liberó
            if (pedido.mesa_id) {
                await sb.from('mesas').update({ estado: 'disponible' }).eq('id', pedido.mesa_id);
            }

            return {
                success: true,
                pedido_id: pedidoId,
                message: `Pedido #${pedidoId} cancelado y eliminado de pedidos activos (no aparecerá en el cuadre de caja).`
            };
        } catch (err) {
            console.error('[DB Cancelar Pedido Activo]', err);
            return { success: false, error: err.message || 'No se pudo cancelar el pedido' };
        }
    },

    async obtenerPedidosActivos(filtro = {}) {
        const sb = window.getSupabase();
        if (!sb) return [];

        let query = sb
            .from('pedidos')
            .select(`
                *,
                mesas ( id, numero ),
                usuarios ( id, nombre ),
                pedido_detalles (
                    id, cantidad, precio_unitario, subtotal, sabores, notas,
                    productos ( id, nombre, precio )
                )
            `)
            .in('estado', ['abierto', 'en_preparacion', 'servido'])
            .order('id', { ascending: false });

        if (filtro.tipo) {
            query = query.eq('tipo_pedido', filtro.tipo);
        }

        const { data, error } = await query;
        if (error) { console.error('Error pedidos activos:', error); return []; }
        return data || [];
    },

    async obtenerPedidoPorId(id) {
        const sb = window.getSupabase();
        if (!sb) return null;

        const { data, error } = await sb
            .from('pedidos')
            .select(`
                *,
                mesas ( id, numero ),
                usuarios ( id, nombre ),
                pedido_detalles (
                    id, cantidad, precio_unitario, subtotal, sabores, notas,
                    productos ( id, nombre, precio )
                )
            `)
            .eq('id', id)
            .single();

        return error ? null : data;
    },

    // -------------------------------------------------------------
    // 5. CAJA, TURNOS Y PAGOS
    // -------------------------------------------------------------
    roundMoney(valor) {
        const num = parseFloat(valor);
        if (!Number.isFinite(num)) return 0;
        return Math.round((num + Number.EPSILON) * 100) / 100;
    },

    rangoLocalAIso(fechaStr, esFinDia = false) {
        if (!fechaStr || !/^\d{4}-\d{2}-\d{2}$/.test(fechaStr)) return null;
        const [y, m, d] = fechaStr.split('-').map(Number);
        const dt = esFinDia
            ? new Date(y, m - 1, d, 23, 59, 59, 999)
            : new Date(y, m - 1, d, 0, 0, 0, 0);
        return dt.toISOString();
    },

    async obtenerTurnoActivo() {
        const sb = window.getSupabase();
        if (!sb) return null;
        const { data, error } = await sb
            .from('turnos_caja')
            .select('*, usuarios ( id, nombre )')
            .eq('estado', 'abierta')
            .order('id', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (error) {
            console.error('[DB obtenerTurnoActivo]', error);
            return null;
        }
        return data || null;
    },

    async obtenerDetalleTurno(turnoId) {
        const sb = window.getSupabase();
        if (!sb || !turnoId) return null;

        const { data: turno, error: errTurno } = await sb
            .from('turnos_caja')
            .select('*, usuarios ( id, nombre )')
            .eq('id', turnoId)
            .single();

        if (errTurno || !turno) {
            console.error('[DB obtenerDetalleTurno turno]', errTurno);
            return null;
        }

        const { data: pedidos, error: errPed } = await sb
            .from('pedidos')
            .select('id, total, metodo_pago, pago_efectivo, pago_tarjeta, pago_transferencia, actualizado_en, creado_en')
            .eq('turno_id', turnoId)
            .eq('estado', 'pagado');

        if (errPed) {
            console.error('[DB obtenerDetalleTurno pedidos]', errPed);
            return null;
        }

        const { data: gastos, error: errGas } = await sb
            .from('gastos_caja')
            .select('*')
            .eq('turno_id', turnoId)
            .order('id', { ascending: false });

        if (errGas) {
            console.error('[DB obtenerDetalleTurno gastos]', errGas);
            return null;
        }

        const listaPedidos = pedidos || [];
        const listaGastos = gastos || [];

        let ventasTotal = 0, ventasEf = 0, ventasTar = 0, ventasTrf = 0;
        let inconsistenciasPago = 0;

        listaPedidos.forEach(p => {
            const pTotal = this.roundMoney(p.total);
            const pEf = this.roundMoney(p.pago_efectivo);
            const pTar = this.roundMoney(p.pago_tarjeta);
            const pTrf = this.roundMoney(p.pago_transferencia);

            ventasTotal += pTotal;
            ventasEf += pEf;
            ventasTar += pTar;
            ventasTrf += pTrf;

            if (Math.abs((pEf + pTar + pTrf) - pTotal) > 0.01) {
                inconsistenciasPago++;
            }
        });

        let gastosTotal = 0;
        listaGastos.forEach(g => {
            gastosTotal += this.roundMoney(g.monto);
        });

        const montoBase = this.roundMoney(turno.monto_inicial);
        ventasTotal = this.roundMoney(ventasTotal);
        ventasEf = this.roundMoney(ventasEf);
        ventasTar = this.roundMoney(ventasTar);
        ventasTrf = this.roundMoney(ventasTrf);
        gastosTotal = this.roundMoney(gastosTotal);

        const esAbierta = turno.estado === 'abierta';
        const efFinal = esAbierta ? ventasEf : this.roundMoney(turno.ventas_efectivo ?? ventasEf);
        const tarFinal = esAbierta ? ventasTar : this.roundMoney(turno.ventas_tarjeta ?? ventasTar);
        const trfFinal = esAbierta ? ventasTrf : this.roundMoney(turno.ventas_transferencia ?? ventasTrf);
        const gastosFinal = esAbierta ? gastosTotal : this.roundMoney(turno.total_gastos ?? gastosTotal);
        const totalVentasFinal = this.roundMoney(efFinal + tarFinal + trfFinal);
        const efectivoEsperado = this.roundMoney(montoBase + efFinal - gastosFinal);
        const montoDeclarado = esAbierta ? null : this.roundMoney(turno.monto_declarado);
        const diferencia = esAbierta ? null : this.roundMoney(turno.diferencia ?? (montoDeclarado - efectivoEsperado));

        return {
            turno,
            montoBase,
            ventasTotal: totalVentasFinal,
            ventasTotalPedidos: ventasTotal,
            ventasEf: efFinal,
            ventasTar: tarFinal,
            ventasTrf: trfFinal,
            gastosTotal: gastosFinal,
            efectivoEnCaja: efectivoEsperado,
            montoDeclarado,
            diferencia,
            cantidadPedidos: listaPedidos.length,
            inconsistenciasPago,
            gastos: listaGastos
        };
    },

    async obtenerResumenCaja() {
        const sb = window.getSupabase();
        if (!sb) return null;

        const turno = await this.obtenerTurnoActivo();
        if (!turno) {
            return {
                turno: null,
                montoBase: 0,
                ventasTotal: 0,
                ventasEf: 0,
                ventasTar: 0,
                ventasTrf: 0,
                gastosTotal: 0,
                efectivoEnCaja: 0,
                cantidadPedidos: 0,
                gastos: []
            };
        }

        const detalle = await this.obtenerDetalleTurno(turno.id);
        if (!detalle) {
            return {
                turno,
                errorResumen: true,
                montoBase: this.roundMoney(turno.monto_inicial),
                ventasTotal: 0,
                ventasEf: 0,
                ventasTar: 0,
                ventasTrf: 0,
                gastosTotal: 0,
                efectivoEnCaja: this.roundMoney(turno.monto_inicial),
                cantidadPedidos: 0,
                gastos: []
            };
        }

        return detalle;
    },

    async abrirTurno(montoInicial, usuarioId) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const montoNum = parseFloat(montoInicial);
        if (!Number.isFinite(montoNum) || montoNum < 0) {
            return { success: false, error: 'El monto base inicial debe ser un número mayor o igual a 0' };
        }

        const activo = await this.obtenerTurnoActivo();
        if (activo) return { success: false, error: 'Ya existe un turno de caja abierto' };

        const { data, error } = await sb.from('turnos_caja').insert({
            usuario_id: usuarioId,
            monto_inicial: this.roundMoney(montoNum),
            estado: 'abierta'
        }).select().single();

        if (error) return { success: false, error: error.message };
        return { success: true, turno: data };
    },

    async cerrarTurno(turnoId, montoDeclarado) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const declNum = parseFloat(montoDeclarado);
        if (!Number.isFinite(declNum) || declNum < 0) {
            return { success: false, error: 'Debes ingresar un monto declarado válido (mayor o igual a 0)' };
        }
        const declRedondeado = this.roundMoney(declNum);

        // 1. Verificar turno y que siga abierto
        const { data: turno, error: errTurno } = await sb
            .from('turnos_caja')
            .select('id, monto_inicial, estado')
            .eq('id', turnoId)
            .single();

        if (errTurno || !turno) {
            return { success: false, error: errTurno ? `Error consultando turno: ${errTurno.message}` : 'Turno no encontrado' };
        }
        if (turno.estado !== 'abierta') {
            return { success: false, error: 'Este turno de caja ya fue cerrado previamente' };
        }

        // 2. Calcular ventas del turno (abortando si hay error de red/BD)
        const { data: pedidos, error: errPed } = await sb
            .from('pedidos')
            .select('id, total, pago_efectivo, pago_tarjeta, pago_transferencia')
            .eq('turno_id', turnoId)
            .eq('estado', 'pagado');

        if (errPed) {
            return { success: false, error: `No se pudieron consultar las ventas del turno: ${errPed.message}` };
        }

        let totalEf = 0, totalTar = 0, totalTrf = 0;
        (pedidos || []).forEach(p => {
            totalEf += this.roundMoney(p.pago_efectivo);
            totalTar += this.roundMoney(p.pago_tarjeta);
            totalTrf += this.roundMoney(p.pago_transferencia);
        });
        totalEf = this.roundMoney(totalEf);
        totalTar = this.roundMoney(totalTar);
        totalTrf = this.roundMoney(totalTrf);

        // 3. Calcular gastos del turno (abortando si hay error de red/BD)
        const { data: gastos, error: errGas } = await sb
            .from('gastos_caja')
            .select('id, monto')
            .eq('turno_id', turnoId);

        if (errGas) {
            return { success: false, error: `No se pudieron consultar los gastos del turno: ${errGas.message}` };
        }

        let totalGastos = 0;
        (gastos || []).forEach(g => { totalGastos += this.roundMoney(g.monto); });
        totalGastos = this.roundMoney(totalGastos);

        const montoInicial = this.roundMoney(turno.monto_inicial);
        const montoEsperado = this.roundMoney(montoInicial + totalEf - totalGastos);
        const diferencia = this.roundMoney(declRedondeado - montoEsperado);
        const totalVentas = this.roundMoney(totalEf + totalTar + totalTrf);

        // 4. Actualizar atómicamente solo si sigue en estado 'abierta'
        const { data: actualizado, error: errUpd } = await sb
            .from('turnos_caja')
            .update({
                fecha_cierre: new Date().toISOString(),
                ventas_efectivo: totalEf,
                ventas_tarjeta: totalTar,
                ventas_transferencia: totalTrf,
                total_gastos: totalGastos,
                monto_declarado: declRedondeado,
                diferencia: diferencia,
                estado: 'cerrada'
            })
            .eq('id', turnoId)
            .eq('estado', 'abierta')
            .select('id')
            .maybeSingle();

        if (errUpd) return { success: false, error: errUpd.message };
        if (!actualizado) {
            return { success: false, error: 'El turno ya fue cerrado desde otro dispositivo o pestaña' };
        }

        return {
            success: true,
            turnoId,
            montoInicial,
            diferencia,
            totalEf,
            totalTar,
            totalTrf,
            totalVentas,
            totalGastos,
            montoEsperado,
            montoDeclarado: declRedondeado,
            cantidadPedidos: (pedidos || []).length
        };
    },

    async registrarGasto(monto, descripcion, turnoId) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        const montoNum = parseFloat(monto);
        if (!Number.isFinite(montoNum) || montoNum <= 0) {
            return { success: false, error: 'El monto del gasto debe ser mayor a 0' };
        }
        const descLimpia = String(descripcion || '').trim();
        if (!descLimpia) {
            return { success: false, error: 'La descripción del gasto es obligatoria' };
        }

        // Confirmar que el turno siga abierto
        const { data: turno, error: errTurno } = await sb
            .from('turnos_caja')
            .select('id, estado')
            .eq('id', turnoId)
            .single();

        if (errTurno || !turno || turno.estado !== 'abierta') {
            return { success: false, error: 'No se puede registrar el gasto: el turno de caja no está abierto' };
        }

        const { error } = await sb.from('gastos_caja').insert({
            turno_id: turnoId,
            monto: this.roundMoney(montoNum),
            descripcion: descLimpia
        });

        if (error) return { success: false, error: error.message };
        return { success: true };
    },

    async registrarPagoPedido(pedidoId, datosPago) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        // 1. Verificar que existe un turno activo en BD (nunca cobrar con turno_id = null)
        const turno = await this.obtenerTurnoActivo();
        if (!turno) {
            return { success: false, error: 'No hay un turno de caja abierto. Abre un turno antes de registrar cobros.' };
        }

        // 2. Verificar montos válidos (no negativos)
        const ef = this.roundMoney(datosPago.pago_efectivo);
        const tar = this.roundMoney(datosPago.pago_tarjeta);
        const trf = this.roundMoney(datosPago.pago_transferencia);

        if (ef < 0 || tar < 0 || trf < 0) {
            return { success: false, error: 'Los montos de pago no pueden ser negativos.' };
        }

        // 3. Verificar estado y total actual del pedido en BD (evita doble cobro y cobro desactualizado)
        const { data: pedActual, error: errPed } = await sb
            .from('pedidos')
            .select(columnasPedido('id, estado, total, mesa_id'))
            .eq('id', pedidoId)
            .single();

        if (errPed || !pedActual) {
            return { success: false, error: 'No se encontró el pedido para registrar el pago.' };
        }
        if (pedActual.estado === 'pagado') {
            return { success: false, error: `El Pedido #${pedidoId} ya fue cobrado previamente.` };
        }
        if (pedActual.estado === 'cancelado') {
            return { success: false, error: `El Pedido #${pedidoId} está cancelado y no puede cobrarse.` };
        }

        if (window.AgloVerona?.integrado(pedActual)) {
            if (AgloVerona.bloqueaCobro(pedActual)) return {success:false,error:AgloVerona.motivoCobro(pedActual)};
            if (pedActual.aglo_origen === 'pos' && !pedActual.aglo_medio)
                return {success:false,error:'Primero vincula el domicilio en Pedidos activos. No crees otra venta.'};
            if (pedActual.estado !== 'servido')
                return {success:false,error:'Primero marca el pedido como listo en Cocina. Así la comanda no desaparece antes de prepararla.'};
        }
        const totalBD = this.roundMoney(pedActual.total);
        const sumaPagos = this.roundMoney(ef + tar + trf);
        if (Math.abs(sumaPagos - totalBD) > 0.01) {
            return {
                success: false,
                code: 'TOTAL_MISMATCH',
                totalActual: totalBD,
                error: `El total del Pedido #${pedidoId} cambió en el sistema (actual: $${totalBD.toLocaleString('es-CO')}). Se actualizará la comanda para que confirmes el monto correcto.`
            };
        }

        const payload = {
            estado: 'pagado',
            metodo_pago: datosPago.metodo_pago || 'efectivo',
            pago_efectivo: ef,
            pago_tarjeta: tar,
            pago_transferencia: trf,
            turno_id: turno.id,
            actualizado_en: new Date().toISOString()
        };

        // 4. Actualización con guard de estado para evitar doble cobro concurrente
        const cobro = sb
            .from('pedidos')
            .update(payload)
            .eq('id', pedidoId);
        if (window.AgloVerona?.integrado(pedActual)) cobro.eq('total',pedActual.total);
        const { data: pagado, error } = await cobro
            .in('estado', window.AgloVerona?.integrado(pedActual) ? ['servido'] : ['abierto', 'en_preparacion', 'servido'])
            .select('id')
            .maybeSingle();

        if (error) return { success: false, error: error.message };
        if (!pagado) {
            return { success: false, error: `El Pedido #${pedidoId} ya fue cobrado o modificado desde otro dispositivo.` };
        }

        // Liberar mesa si aplica
        if (pedActual.mesa_id) {
            await sb.from('mesas').update({ estado: 'disponible' }).eq('id', pedActual.mesa_id);
        }

        return { success: true, turno_id: turno.id };
    },

    // -------------------------------------------------------------
    // 6. INVENTARIO, COMPRAS Y KARDEX
    // -------------------------------------------------------------
    async guardarFacturaCompra(compraData) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        // 1. Intentar RPC
        try {
            const { data, error } = await sb.rpc('guardar_factura_compra', { p_compra: compraData });
            if (!error && data && data.success) return data;
        } catch (e) {
            console.warn('[DB] Fallback guardarFacturaCompra:', e);
        }

        // 2. Fallback cliente
        try {
            let total = 0;
            compraData.items.forEach(it => {
                total += parseInt(it.cantidad) * parseFloat(it.costo_unitario);
            });

            const { data: compra, error: errC } = await sb.from('compras').insert({
                numero_factura: compraData.numero_factura || null,
                proveedor: compraData.proveedor || null,
                usuario_id: compraData.usuario_id || null,
                fecha_compra: compraData.fecha_compra || new Date().toISOString().split('T')[0],
                total: total,
                notas: compraData.notas || null
            }).select().single();

            if (errC || !compra) throw new Error(errC ? errC.message : 'Error creando factura');

            for (const item of compraData.items) {
                const prodId = parseInt(item.producto_id);
                const cant = parseInt(item.cantidad);
                const costo = parseFloat(item.costo_unitario);

                await sb.from('compra_detalles').insert({
                    compra_id: compra.id,
                    producto_id: prodId,
                    cantidad: cant,
                    costo_unitario: costo,
                    subtotal: cant * costo
                });

                const { data: prod } = await sb.from('productos').select('stock_actual').eq('id', prodId).single();
                const stockAnt = prod ? prod.stock_actual : 0;
                const nuevoStock = stockAnt + cant;

                await sb.from('productos').update({
                    stock_actual: nuevoStock,
                    costo_unitario: costo,
                    es_inventariable: true,
                    estado: nuevoStock > 0 ? 'disponible' : 'agotado'
                }).eq('id', prodId);

                await sb.from('movimientos_inventario').insert({
                    producto_id: prodId,
                    tipo: 'entrada_compra',
                    cantidad: cant,
                    stock_anterior: stockAnt,
                    stock_nuevo: nuevoStock,
                    referencia_id: compra.id,
                    usuario_id: compraData.usuario_id || null,
                    motivo: `Compra #${compra.id} ${compraData.numero_factura ? '(Fact. ' + compraData.numero_factura + ')' : ''}`
                });
            }

            return { success: true, compra_id: compra.id, total, message: '¡Factura guardada con éxito!' };
        } catch (err) {
            return { success: false, error: err.message };
        }
    },

    async ajustarStock(productoId, nuevoStock, motivo, usuarioId = null) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const { data, error } = await sb.rpc('ajustar_stock', {
                p_producto_id: productoId,
                p_nuevo_stock: nuevoStock,
                p_motivo: motivo,
                p_usuario_id: usuarioId
            });
            if (!error && data && data.success) return data;
        } catch (e) {
            console.warn('[DB] Fallback ajustarStock:', e);
        }

        const { data: prod } = await sb.from('productos').select('stock_actual').eq('id', productoId).single();
        const stockAnt = prod ? prod.stock_actual : 0;

        await sb.from('productos').update({
            stock_actual: nuevoStock,
            es_inventariable: true,
            estado: nuevoStock > 0 ? 'disponible' : 'agotado'
        }).eq('id', productoId);

        await sb.from('movimientos_inventario').insert({
            producto_id: productoId,
            tipo: 'ajuste_manual',
            cantidad: Math.abs(nuevoStock - stockAnt),
            stock_anterior: stockAnt,
            stock_nuevo: nuevoStock,
            referencia_id: null,
            usuario_id: usuarioId,
            motivo: motivo
        });

        return { success: true, nuevo_stock: nuevoStock, message: 'Stock ajustado correctamente' };
    },

    async actualizarProductoCostoStock(productoId, { costo_unitario, stock_actual, stock_minimo, es_inventariable, motivo, usuarioId }) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const { data: prod, error: errP } = await sb.from('productos').select('stock_actual, costo_unitario').eq('id', productoId).single();
            if (errP) throw errP;

            const stockAnt = prod ? (parseInt(prod.stock_actual) || 0) : 0;
            const nuevoStock = (stock_actual !== undefined && stock_actual !== '') ? Math.max(0, parseInt(stock_actual, 10)) : stockAnt;
            const nuevoCosto = (costo_unitario !== undefined && costo_unitario !== '') ? Math.max(0, parseFloat(costo_unitario)) : (prod?.costo_unitario || 0);

            const updateData = {
                costo_unitario: nuevoCosto,
                stock_actual: nuevoStock,
                estado: nuevoStock > 0 ? 'disponible' : 'agotado'
            };
            if (stock_minimo !== undefined && stock_minimo !== '') {
                updateData.stock_minimo = Math.max(0, parseInt(stock_minimo, 10));
            }
            if (es_inventariable !== undefined) {
                updateData.es_inventariable = Boolean(es_inventariable);
            }

            const { error: errUp } = await sb.from('productos').update(updateData).eq('id', productoId);
            if (errUp) throw errUp;

            if (nuevoStock !== stockAnt) {
                await sb.from('movimientos_inventario').insert({
                    producto_id: productoId,
                    tipo: 'ajuste_manual',
                    cantidad: Math.abs(nuevoStock - stockAnt),
                    stock_anterior: stockAnt,
                    stock_nuevo: nuevoStock,
                    referencia_id: null,
                    usuario_id: usuarioId || 1,
                    motivo: motivo || 'Ajuste manual de costo y existencias'
                });
            }

            return { success: true, message: 'Producto y costo actualizados con éxito' };
        } catch (e) {
            console.error('[DB] Error actualizarProductoCostoStock:', e);
            return { success: false, error: e.message };
        }
    },

    async obtenerKardex(productoId = 0, tipo = '', limit = 100) {
        const sb = window.getSupabase();
        if (!sb) return [];

        let query = sb
            .from('movimientos_inventario')
            .select(`
                *,
                productos ( id, nombre ),
                usuarios ( id, nombre )
            `)
            .order('id', { ascending: false })
            .limit(limit);

        if (productoId > 0) query = query.eq('producto_id', productoId);
        if (tipo) query = query.eq('tipo', tipo);

        const { data, error } = await query;
        if (error) { console.error('Error kardex:', error); return []; }
        return data || [];
    },

    async obtenerCompras(limit = 50) {
        const sb = window.getSupabase();
        if (!sb) return [];

        const { data, error } = await sb
            .from('compras')
            .select(`
                *,
                usuarios ( id, nombre ),
                compra_detalles (
                    id, cantidad, costo_unitario, subtotal,
                    productos ( id, nombre )
                )
            `)
            .order('id', { ascending: false })
            .limit(limit);

        return error ? [] : (data || []);
    },

    // -------------------------------------------------------------
    // 7. REPORTES Y VENTAS
    // -------------------------------------------------------------
    async obtenerVentas(fechaInicio, fechaFin) {
        const sb = window.getSupabase();
        if (!sb) return [];

        let query = sb
            .from('pedidos')
            .select(`
                *,
                mesas ( numero ),
                pedido_detalles (
                    id, cantidad, precio_unitario, subtotal, sabores,
                    productos ( id, nombre, precio )
                )
            `)
            .eq('estado', 'pagado')
            .order('id', { ascending: false });

        const inicioIso = this.rangoLocalAIso(fechaInicio, false);
        const finIso = this.rangoLocalAIso(fechaFin, true);
        if (inicioIso) query = query.gte('actualizado_en', inicioIso);
        if (finIso) query = query.lte('actualizado_en', finIso);

        const { data, error } = await query;
        return error ? [] : (data || []);
    },

    async obtenerResumenVentasPeriodo(fechaInicio, fechaFin) {
        const sb = window.getSupabase();
        if (!sb) return { pedidos: [], error: null };

        const inicioIso = this.rangoLocalAIso(fechaInicio, false);
        const finIso = this.rangoLocalAIso(fechaFin, true);
        const pageSize = 500;
        let offset = 0;
        const todosLosPedidos = [];

        try {
            while (true) {
                let query = sb
                    .from('pedidos')
                    .select(`
                        id, total, metodo_pago, pago_efectivo, pago_tarjeta, pago_transferencia,
                        tipo_pedido, cliente_nombre, creado_en, actualizado_en,
                        mesas ( numero ),
                        pedido_detalles (
                            id, cantidad, precio_unitario, subtotal, sabores, notas, producto_id,
                            productos ( id, nombre, precio, categoria_id, categorias ( id, nombre ) )
                        )
                    `)
                    .eq('estado', 'pagado')
                    .order('actualizado_en', { ascending: false })
                    .range(offset, offset + pageSize - 1);

                if (inicioIso) query = query.gte('actualizado_en', inicioIso);
                if (finIso) query = query.lte('actualizado_en', finIso);

                const { data, error } = await query;
                if (error) {
                    console.error('[DB] Error obteniendo resumen de ventas por período:', error);
                    return { pedidos: todosLosPedidos, error: error.message };
                }

                const lote = data || [];
                todosLosPedidos.push(...lote);

                if (lote.length < pageSize) break;
                offset += pageSize;
            }

            return { pedidos: todosLosPedidos, error: null };
        } catch (err) {
            console.error('[DB] Excepción obteniendo resumen de ventas por período:', err);
            return { pedidos: todosLosPedidos, error: err.message || 'Error consultando ventas del período' };
        }
    },

    async obtenerHistorialPedidos({ fechaInicio = null, fechaFin = null, limit = 100 } = {}) {
        const sb = window.getSupabase();
        if (!sb) return { pedidos: [], error: null };

        const selectCols = `
            id, tipo_pedido, mesa_id, cliente_nombre, telefono_cliente, direccion_entrega,
            estado, metodo_pago, pago_efectivo, pago_tarjeta, pago_transferencia,
            subtotal, total, notas, creado_en, actualizado_en,
            mesas ( id, numero ),
            usuarios ( id, nombre ),
            pedido_detalles (
                id, cantidad, precio_unitario, subtotal, sabores, notas,
                productos ( id, nombre, precio )
            )
        `;

        const inicioIso = fechaInicio ? this.rangoLocalAIso(fechaInicio, false) : null;
        const finIso = fechaFin ? this.rangoLocalAIso(fechaFin, true) : null;

        try {
            // Modo "Últimos N pedidos" sin filtro de fechas
            if (!inicioIso && !finIso) {
                const { data, error } = await sb
                    .from('pedidos')
                    .select(selectCols)
                    .order('id', { ascending: false })
                    .limit(Math.max(1, parseInt(limit, 10) || 100));

                if (error) {
                    console.error('[DB] Error obteniendo historial reciente de pedidos:', error);
                    return { pedidos: [], error: error.message };
                }
                return { pedidos: data || [], error: null };
            }

            // Modo por rango de fechas con paginación por lotes (evita tope de 1000 filas)
            const pageSize = 500;
            let offset = 0;
            const todos = [];

            while (true) {
                let query = sb
                    .from('pedidos')
                    .select(selectCols)
                    .order('id', { ascending: false })
                    .range(offset, offset + pageSize - 1);

                if (inicioIso) query = query.gte('creado_en', inicioIso);
                if (finIso) query = query.lte('creado_en', finIso);

                const { data, error } = await query;
                if (error) {
                    console.error('[DB] Error obteniendo historial de pedidos por fecha:', error);
                    return { pedidos: todos, error: error.message };
                }

                const lote = data || [];
                todos.push(...lote);

                if (lote.length < pageSize) break;
                offset += pageSize;
            }

            return { pedidos: todos, error: null };
        } catch (err) {
            console.error('[DB] Excepción obteniendo historial de pedidos:', err);
            return { pedidos: [], error: err.message || 'Error consultando historial de pedidos' };
        }
    },

    async obtenerProductosMasVendidos(filtroMes) {
        const sb = window.getSupabase();
        if (!sb) return [];

        let fechaIni, fechaFin;
        if (filtroMes && filtroMes.includes('-')) {
            const [y, m] = filtroMes.split('-');
            const year = parseInt(y);
            const month = parseInt(m);
            const lastDay = new Date(year, month, 0).getDate();
            fechaIni = new Date(year, month - 1, 1, 0, 0, 0, 0).toISOString();
            fechaFin = new Date(year, month - 1, lastDay, 23, 59, 59, 999).toISOString();
        } else {
            const now = new Date();
            const year = now.getFullYear();
            const month = now.getMonth() + 1;
            const lastDay = new Date(year, month, 0).getDate();
            fechaIni = new Date(year, month - 1, 1, 0, 0, 0, 0).toISOString();
            fechaFin = new Date(year, month - 1, lastDay, 23, 59, 59, 999).toISOString();
        }

        const { data, error } = await sb
            .from('pedido_detalles')
            .select(`
                id, cantidad, precio_unitario, subtotal, sabores, notas, producto_id,
                productos ( id, nombre, precio, categorias ( nombre ) ),
                pedidos!inner ( id, estado, creado_en, actualizado_en )
            `)
            .eq('pedidos.estado', 'pagado')
            .gte('pedidos.actualizado_en', fechaIni)
            .lte('pedidos.actualizado_en', fechaFin);

        if (error) {
            console.error('Error obteniendo productos más vendidos:', error);
            return [];
        }

        return data || [];
    },

    async obtenerTurnosHistorial(limit = 30) {
        const sb = window.getSupabase();
        if (!sb) return [];

        const { data, error } = await sb
            .from('turnos_caja')
            .select(`
                *,
                usuarios ( nombre )
            `)
            .order('id', { ascending: false })
            .limit(limit);

        return error ? [] : (data || []);
    },

    // -------------------------------------------------------------
    // 8. COLA DE IMPRESIÓN REMOTA (ESTACIÓN PC PRINCIPAL)
    // -------------------------------------------------------------
    async encolarImpresion(datos) {
        const sb = window.getSupabase();
        if (!sb) return { success: false, error: 'Supabase no conectado' };

        try {
            const insertPayload = {
                pedido_id: datos.pedido_id || null,
                tipo_documento: datos.tipo_documento || 'comanda',
                es_anexo: !!datos.es_anexo,
                payload: datos.payload || {},
                estado: 'pendiente',
                solicitado_por: datos.solicitado_por || null,
                dispositivo_origen: datos.dispositivo_origen || 'desconocido'
            };

            const { data, error } = await sb
                .from('cola_impresion')
                .insert(insertPayload)
                .select()
                .single();

            if (error) throw error;
            return { success: true, job: data };
        } catch (err) {
            console.error('[DB Encolar Impresión]', err);
            return { success: false, error: err.message || 'No se pudo enviar el trabajo a la cola de impresión' };
        }
    },

    async obtenerTrabajoImpresionPorId(jobId) {
        const sb = window.getSupabase();
        if (!sb || !jobId) return null;

        try {
            const { data, error } = await sb
                .from('cola_impresion')
                .select('*')
                .eq('id', jobId)
                .maybeSingle();

            if (error) {
                console.error('[DB Obtener Trabajo Impresión]', error);
                return null;
            }
            return data || null;
        } catch (err) {
            console.error('[DB Obtener Trabajo Impresión]', err);
            return null;
        }
    },

    async obtenerImpresionesPendientes(limit = 30) {
        const sb = window.getSupabase();
        if (!sb) return [];

        try {
            const { data, error } = await sb
                .from('cola_impresion')
                .select('*')
                .eq('estado', 'pendiente')
                .order('id', { ascending: true })
                .limit(limit);

            if (error) {
                console.error('[DB Pendientes Impresión]', error);
                return [];
            }
            return data || [];
        } catch (err) {
            console.error('[DB Pendientes Impresión]', err);
            return [];
        }
    },

    async obtenerHistorialImpresiones(limit = 30) {
        const sb = window.getSupabase();
        if (!sb) return [];

        try {
            const { data, error } = await sb
                .from('cola_impresion')
                .select('*')
                .order('id', { ascending: false })
                .limit(limit);

            if (error) {
                console.error('[DB Historial Impresión]', error);
                return [];
            }
            return data || [];
        } catch (err) {
            console.error('[DB Historial Impresión]', err);
            return [];
        }
    },

    async reclamarTrabajoImpresion(jobId, estacionId = 'estacion_pc') {
        const sb = window.getSupabase();
        if (!sb || !jobId) return { claimed: false };

        try {
            const { data, error } = await sb
                .from('cola_impresion')
                .update({
                    estado: 'imprimiendo',
                    estacion_id: estacionId
                })
                .eq('id', jobId)
                .eq('estado', 'pendiente')
                .select()
                .maybeSingle();

            if (error || !data) {
                return { claimed: false, error: error?.message || null };
            }
            return { claimed: true, job: data };
        } catch (err) {
            console.error('[DB Reclamar Impresión]', err);
            return { claimed: false, error: err.message };
        }
    },

    async marcarTrabajoImpreso(jobId, estado = 'impreso', errorDetalle = null) {
        const sb = window.getSupabase();
        if (!sb || !jobId) return { success: false };

        try {
            const payload = {
                estado: estado,
                error_detalle: errorDetalle || null
            };
            if (estado === 'impreso') {
                payload.impreso_en = new Date().toISOString();
            }

            const { error } = await sb
                .from('cola_impresion')
                .update(payload)
                .eq('id', jobId);

            if (error) throw error;
            return { success: true };
        } catch (err) {
            console.error('[DB Marcar Impreso]', err);
            return { success: false, error: err.message };
        }
    },

    async reencolarTrabajoImpresion(jobId) {
        const sb = window.getSupabase();
        if (!sb || !jobId) return { success: false };

        try {
            const { data, error } = await sb
                .from('cola_impresion')
                .update({
                    estado: 'pendiente',
                    estacion_id: null,
                    error_detalle: null,
                    impreso_en: null
                })
                .eq('id', jobId)
                .select()
                .single();

            if (error) throw error;
            return { success: true, job: data };
        } catch (err) {
            console.error('[DB Reencolar Impresión]', err);
            return { success: false, error: err.message };
        }
    },

    async actualizarEstadoTrabajoImpresion(jobId, estado) {
        const sb = window.getSupabase();
        if (!sb || !jobId) return { success: false };

        try {
            const { error } = await sb
                .from('cola_impresion')
                .update({ estado })
                .eq('id', jobId);

            if (error) throw error;
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    },

    async recuperarTrabajosAtascados(segundosLimite = 120) {
        const sb = window.getSupabase();
        if (!sb) return 0;

        try {
            const corteIso = new Date(Date.now() - segundosLimite * 1000).toISOString();
            const { data, error } = await sb
                .from('cola_impresion')
                .update({
                    estado: 'pendiente',
                    estacion_id: null,
                    error_detalle: 'Recuperado automáticamente tras interrupción'
                })
                .eq('estado', 'imprimiendo')
                .lt('creado_en', corteIso)
                .select('id');

            if (error) {
                console.warn('[DB Recuperar Atascados]', error);
                return 0;
            }
            return Array.isArray(data) ? data.length : 0;
        } catch (err) {
            console.warn('[DB Recuperar Atascados]', err);
            return 0;
        }
    }
};

window.DB = DB;
