window.EASYPOS_AGLO = Object.freeze({ local: 'verona', activo: false });
window.AgloVerona = (() => {
    'use strict';
    const activo = window.EASYPOS_AGLO.local === 'verona' && window.EASYPOS_AGLO.activo === true;
    const medios = { cash: 'Efectivo', transfer: 'Transferencia', nequi: 'Nequi', daviplata: 'DaviPlata' };
    const estados = {
        por_aceptar: 'Por aceptar', visto: 'Visto · Falta aceptar',
        esperando: 'Listo en cocina. Falta validar tarifa o pago en AGLO',
        sin_medio: 'Falta vincular el pago previsto', pendiente: 'Pendiente de envío',
        enviado: 'Enviado a la central', recibido: 'Recibido de AGLO', revision: 'Revisar con la central', cancelado: 'Cancelado'
    };
    const repartos = {
        quoted: 'Cotizado', assigned: 'Domiciliario asignado', picked_up: 'Recogido',
        delivered: 'Entregado', cancelled: 'Cancelado', failed: 'Revisar con la central',
        retry_scheduled: 'Nuevo intento programado'
    };
    const etiqueta = (lista, valor) => Object.hasOwn(lista, valor) ? lista[valor] : 'Por verificar';
    // Una pausa solo afecta a las ventas nuevas.
    const integrado = p => !!p && ['pos', 'aglo'].includes(p.aglo_origen);
    const esNuevo = p => activo && p.tipo_pedido === 'domicilio' && !p.pedido_id_anexo;
    const bloqueaAnular = p => integrado(p) && (!activo || p.aglo_origen === 'aglo'
        || ['assigned', 'picked_up', 'delivered', 'retry_scheduled'].includes(p.aglo_reparto));
    const bloqueaEditar = p => integrado(p) && (!activo || p.aglo_origen === 'aglo' || !!p.aglo_medio
        || p.aglo_estado !== 'sin_medio' || !!p.aglo_codigo || !!p.aglo_reparto);
    const campos = activo ? ',aglo_origen,aglo_estado,aglo_medio,aglo_codigo,aglo_reparto,aglo_domicilio,aglo_ajustes' : '';
    const abiertos = ['abierto', 'en_preparacion', 'servido'];
    const pendiente = p => activo && integrado(p) && p.tipo_pedido === 'domicilio' && p.aglo_origen === 'pos'
        && abiertos.includes(p.estado) && !bloqueaEditar(p) && p.aglo_medio === null;
    const fallo = 'No se confirmó el enlace. En Pedidos activos busca la comanda y elige «Vincular a AGLO». No crees otra venta.';
    const conflicto = 'Coordina los cambios de esta comanda con la central de AGLO.';
    const incierto = 'No se confirmó la creación. Revisa Pedidos activos antes de volver a registrar la venta.';

    // Comprueba el acceso de esta caja.
    const sinPermiso = 'Esta sesión no tiene autorización de AGLO. Pide al administrador que revise el equipo. No se cambió la sesión.';
    const noVerificado = 'No pudimos verificar el equipo con AGLO. Comprueba la conexión e inténtalo de nuevo.';
    const sinSesion = 'Para enviar este domicilio, usa «Vincular equipo» en la parte superior de Pedidos.';
    async function usuarioEquipo(sb) {
        const {data, error} = await sb.auth.getSession();
        if (error || !data || (data.session && !data.session.user?.id)) throw new Error(noVerificado);
        return data.session?.user?.id || null;
    }
    async function estadoEquipo() {
        if (!activo) return {error:sinSesion};
        try {
            const sb = window.getSupabase();
            const id = await usuarioEquipo(sb);
            if (!id) return {error:sinSesion};
            const {data, error} = await sb.rpc('aglo_equipo_habilitado');
            if (error || await usuarioEquipo(sb) !== id) return {error:noVerificado};
            return data === true ? {id} : {error:sinPermiso};
        } catch { return {error:noVerificado}; }
    }
    async function errorEquipo() {
        const estado = await estadoEquipo();
        const boton = document.getElementById('agloEquipo');
        if (boton) boton.textContent = estado.id ? 'Desvincular equipo' :
            estado.error === sinSesion ? 'Vincular equipo' : 'Revisar equipo';
        return estado.error;
    }
    async function equipo() {
        if (!activo) return;
        const boton = document.getElementById('agloEquipo');
        if (boton?.disabled) return;
        if (boton) boton.disabled = true;
        try {
            const estado = await estadoEquipo();
            const sb = window.getSupabase();
            if (estado.id) {
                const opcion = await Swal.fire({
                    title:'¿Desvincular este equipo?',
                    text:'Las demás terminales seguirán vinculadas. Tu sesión de EasyPos seguirá abierta.',
                    confirmButtonText:'Desvincular equipo', showCancelButton:true, cancelButtonText:'Volver'
                });
                if (!opcion.isConfirmed) return;
                if ((await estadoEquipo()).id !== estado.id) return posAlert(noVerificado);
                const salida = await sb.auth.signOut({scope:'local'});
                if (salida.error || await usuarioEquipo(sb)) return posAlert('No se confirmó la desvinculación. Revisa este equipo.');
                return posAlert('Equipo desvinculado de AGLO en este navegador.');
            }
            if (estado.error !== sinSesion) return posAlert(estado.error);
            const respuesta = await Swal.fire({
                title:'Vincular equipo a AGLO',
                html:'<p class="small mb-2">Usa la cuenta de esta terminal. Tu usuario de EasyPos seguirá igual.</p>' +
                    '<label for="agloCorreoEquipo">Correo del equipo</label><input id="agloCorreoEquipo" class="form-control mb-2" type="email" autocomplete="off" required>' +
                    '<label for="agloClaveEquipo">Contraseña del equipo</label><input id="agloClaveEquipo" class="form-control" type="password" autocomplete="off" required>',
                focusConfirm:false, confirmButtonText:'Vincular equipo', cancelButtonText:'Volver',
                showCancelButton:true, showLoaderOnConfirm:true, allowOutsideClick:()=>!Swal.isLoading(),
                allowEscapeKey:()=>!Swal.isLoading(),
                preConfirm:async()=>{
                    const correo = document.getElementById('agloCorreoEquipo');
                    const clave = document.getElementById('agloClaveEquipo');
                    try {
                        if (!correo.value.trim() || !clave.value || correo.validity?.valid === false) {
                            Swal.showValidationMessage('Completa el correo y la contraseña de la terminal.');
                            return false;
                        }
                        if (await usuarioEquipo(sb)) return noVerificado;
                        const entrada = await sb.auth.signInWithPassword({email:correo.value.trim(), password:clave.value});
                        if (entrada.error || !entrada.data?.session?.user?.id) {
                            Swal.showValidationMessage('No se pudo iniciar sesión. Revisa los datos del equipo.');
                            return false;
                        }
                        const id = entrada.data.session.user.id;
                        const verificado = await estadoEquipo();
                        if (verificado.id === id) return true;
                        if (await usuarioEquipo(sb) === id) {
                            const salida = await sb.auth.signOut({scope:'local'});
                            if (salida.error) return noVerificado;
                        }
                        return verificado.error === sinPermiso ? 'El administrador debe habilitar esta terminal en AGLO.' : noVerificado;
                    } catch {
                        Swal.showValidationMessage('No se pudo vincular el equipo. Comprueba los datos y la conexión.');
                        return false;
                    } finally { clave.value=''; }
                }
            });
            if (respuesta.isConfirmed) posAlert(respuesta.value === true ? 'Equipo vinculado a AGLO.' : respuesta.value || noVerificado);
        } catch { posAlert(noVerificado); }
        finally {
            await errorEquipo();
            window.dispatchEvent(new Event('aglo-equipo'));
            if (boton) boton.disabled = false;
        }
    }
    if (activo) window.addEventListener('load', () => {
        const boton = document.getElementById('agloEquipo');
        if (!boton || !window.Auth?.obtenerUsuarioActual()) return;
        boton.hidden = false;
        boton.addEventListener('click', equipo);
        errorEquipo();
    }, {once:true});

    function validar(p, medio) {
        if (!p.cliente_nombre?.trim() || /^general$/i.test(p.cliente_nombre.trim())) return 'Escribe el nombre de quien recibe.';
        if (!/^(?:\+?57)?3\d{9}$/.test((p.telefono_cliente || '').replace(/[()\s-]/g, ''))) return 'Escribe un celular colombiano de 10 dígitos.';
        if (!p.direccion_entrega?.trim()) return 'Escribe la dirección de entrega.';
        if (!Object.hasOwn(medios, medio)) return 'Elige cómo piensa pagar el cliente.';
        return '';
    }

    const codigoValido = codigo => typeof codigo === 'string' && /^(?:ML-(?:[A-F0-9]{8}|[0-9]{12})|ME-[A-F0-9]{10})$/.test(codigo);
    const ventaVisible = p => !integrado(p) || p.aglo_origen !== 'aglo' || !!window.AgloPedidos?.permitido();
    const bloqueaComanda = p => integrado(p) && (!activo || p.aglo_ajustes?.cancelado === true || p.aglo_estado === 'cancelado'
        || (p.aglo_origen === 'aglo' && (p.estado === 'abierto' || !ventaVisible(p))));
    function motivoCobro(p) {
        if (!integrado(p)) return '';
        if (!activo) return 'Pedido vinculado a AGLO. Revisa el estado con la central antes de cobrar.';
        if (p.aglo_ajustes?.cancelado === true || p.aglo_estado === 'cancelado')
            return 'Cancelado en AGLO. Avisa a cocina y revisa los pagos.';
        if (p.aglo_ajustes?.verificar_pago === true)
            return 'Ya hay dinero registrado en AGLO. Revisa el ingreso antes de cerrar la venta. No vuelvas a cobrar.';
        if (!ventaVisible(p)) return 'Revisa la autorización de la caja.';
        if (p.aglo_origen === 'aglo') return 'Gestiona este cobro en Pedidos AGLO. No cobres de nuevo en caja.';
        if (p.aglo_estado === 'revision') return 'Revisa la comanda con AGLO antes de cobrar.';
        if (p.aglo_origen === 'pos' && !p.aglo_medio) return 'Primero vincula este domicilio en Pedidos activos.';
        return p.estado !== 'servido' ? 'Para cobrar, primero marca este pedido como listo en Cocina.' : '';
    }
    const bloqueaCobro = p => !!motivoCobro(p);
    function estadoHtml(p, permiteRecuperar = false) {
        if (!integrado(p)) return '';
        if (!activo) return '<span class="badge bg-secondary">Vinculado a AGLO · Consultar con caja</span>';
        const codigo = p.aglo_codigo ? ' · ' + escapeHtml(String(p.aglo_codigo)) : '';
        const reparto = p.aglo_reparto ? '<br>Reparto · ' + etiqueta(repartos, p.aglo_reparto) : '';
        const previsto = p.aglo_medio ? '<br>Pago previsto · ' + etiqueta(medios, p.aglo_medio) : '';
        let precio = '';
        if (p.tipo_pedido === 'domicilio') {
            const tarifa = p.aglo_domicilio;
            const importe = /^(?:\d+)(?:\.\d+)?$/.test(String(tarifa)) && Number.isFinite(Number(tarifa))
                ? MONEDA + ' ' + numberFormat(Number(tarifa)) : '';
            if (p.aglo_origen === 'pos')
                precio = '<br>Domicilio · ' + (importe || 'Tarifa por confirmar') + '. Lo gestiona la central y no entra en caja.';
            else if (importe) precio = '<br>Domicilio incluido en el total · ' + importe;
        }
        const avisoPago = motivoCobro(p)
            ? '<div class="alert alert-warning p-2 mt-2 mb-0" role="status">' + motivoCobro(p) + '</div>' : '';
        let ajustes = '';
        if (p.aglo_origen === 'aglo' && p.aglo_ajustes) {
            for (const [key, label] of [['packaging','Empaque'],['discount','Descuento'],['transfer_surcharge','Recargo por transferencia']]) {
                const valor = Number(p.aglo_ajustes[key]);
                if (Number.isFinite(valor) && valor > 0) ajustes += '<br>' + label + ' incluido · ' + MONEDA + ' ' + numberFormat(valor);
            }
        }
        const id = Number(p.id);
        const acciones = codigoValido(p.aglo_codigo) && window.AgloPedidos?.permitido()
            ? '<br><button type="button" class="btn btn-outline-primary mt-2" style="min-height:44px" onclick="AgloPedidos.abrir(&quot;'
                + p.aglo_codigo + '&quot;)">Ver pedido AGLO</button>' : '';
        const boton = permiteRecuperar && pendiente(p) && Number.isSafeInteger(id) && id > 0
            ? '<br><button type="button" class="btn btn-outline-primary btn-sm mt-2" onclick="AgloVerona.recuperar(' + id + ')">Vincular a AGLO</button>' : '';
        return '<div class="bg-light border rounded-3 p-2 mb-2 small text-break"><b>AGLO' + codigo + '</b> · '
            + etiqueta(estados, p.aglo_estado) + reparto + previsto + precio + ajustes + avisoPago + boton + acciones + '</div>';
    }

    // Vincula el domicilio con AGLO.
    async function vincular(id, medio) {
        if (!activo || !Number.isSafeInteger(Number(id)) || Number(id) < 1 || !Object.hasOwn(medios, medio)) return null;
        if (await errorEquipo()) return null;
        try {
            const { data, error } = await window.getSupabase().from('pedidos').update({ aglo_medio: medio })
                .eq('id', id).eq('tipo_pedido', 'domicilio').eq('aglo_origen', 'pos')
                .eq('aglo_estado', 'sin_medio').is('aglo_medio', null).is('aglo_codigo', null)
                .is('aglo_reparto', null).in('estado', abiertos).select('id,estado,tipo_pedido' + campos).maybeSingle();
            if (!error && data && data.aglo_medio === medio) return data;
        } catch { }
        try {
            const p = await DB.obtenerPedidoPorId(id);
            return integrado(p) && p.aglo_origen === 'pos' && p.aglo_medio && abiertos.includes(p.estado) ? p : null;
        } catch { return null; }
    }

    async function recuperar(id) {
        if (!activo) return;
        const error = await errorEquipo();
        if (error) return posAlert(error);
        const modal = document.querySelector?.('#modalPedidosActivos.show');
        if (modal) bootstrap.Modal.getInstance(modal)?.hide();
        let p;
        try { p = await DB.obtenerPedidoPorId(id); } catch { }
        if (!pendiente(p)) return posAlert('Actualiza Pedidos activos para comprobar el estado de esta comanda.');
        const errorDatos = validar(p, 'cash');
        if (errorDatos) return posAlert('Edita la comanda antes de vincularla. ' + errorDatos);
        const items = p.pedido_detalles || [];
        const suma = items.reduce((acc, i) => acc + Number(i.subtotal), 0);
        if (!items.length || !Number.isFinite(suma) || DB.roundMoney(suma) !== DB.roundMoney(p.total))
            return posAlert('La comanda está incompleta. Revisa el pedido antes de enviarlo a la central.');
        const respuesta = await Swal.fire({
            title: 'Vincular pedido #' + Number(id), text: 'Elige el pago previsto. Esto no registra un cobro.',
            input: 'select', inputOptions: medios, inputPlaceholder: 'Elige un medio',
            inputValidator: v => Object.hasOwn(medios, v) ? undefined : 'Elige un medio.',
            showCancelButton: true, cancelButtonText: 'Volver', confirmButtonText: 'Vincular a AGLO'
        });
        if (!respuesta.isConfirmed) return;
        const actualizado = await vincular(id, respuesta.value);
        await Swal.fire({ title: 'Pedido #' + Number(id), html: actualizado ? estadoHtml(actualizado) : fallo });
        if (typeof actualizarPedidosActivos === 'function') await actualizarPedidosActivos();
        else if (typeof cargarPedidosPendientes === 'function') await cargarPedidosPendientes(false);
    }

    async function seguimiento() {
        if (!activo) return;
        let filas;
        try {
            const { data, error } = await window.getSupabase().from('pedidos').select('id,estado,tipo_pedido' + campos)
                .eq('tipo_pedido', 'domicilio').in('aglo_origen', ['pos', 'aglo']).order('id', {ascending:false}).limit(25);
            if (!error) filas = data;
        } catch { }
        if (!filas) return posAlert('No se pudo consultar el reparto. Intenta de nuevo.');
        const html = filas.map(p => '<div class="text-start"><b>Pedido #' + Number(p.id) + '</b>'
            + (p.estado === 'cancelado' ? ' · Cancelado en caja' : '') + estadoHtml(p) + '</div>').join('');
        return Swal.fire({title:'Últimos domicilios', html: html || 'Sin domicilios vinculados.', confirmButtonText:'Volver'});
    }
    return Object.freeze({activo, integrado, esNuevo, campos, validar, estadoHtml, vincular, recuperar, ventaVisible, bloqueaComanda, bloqueaCobro, motivoCobro,
        seguimiento, pendiente, bloqueaEditar, bloqueaAnular, conflicto, fallo, incierto, equipo, errorEquipo});
})();
