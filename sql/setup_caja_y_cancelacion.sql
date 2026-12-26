begin;
-- ==============================================================================
-- SCRIPT SQL DE SOPORTE: CUADRE DE CAJA, GASTOS EN TIEMPO REAL Y CANCELACIÓN
-- Ejecuta este script una sola vez en el SQL Editor de tu panel de Supabase.
-- Es 100% idempotente (puedes ejecutarlo de forma segura sin borrar datos).
-- ==============================================================================

-- 1. Habilitar Realtime en gastos_caja y turnos_caja para sincronización en vivo
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'gastos_caja'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.gastos_caja;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'turnos_caja'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.turnos_caja;
    END IF;
END
$$;

-- 2. Índices recomendados para acelerar el cuadre de caja, historial de turnos y reportes diarios
CREATE INDEX IF NOT EXISTS idx_pedidos_turno_estado
    ON public.pedidos (turno_id, estado);

CREATE INDEX IF NOT EXISTS idx_pedidos_estado_actualizado
    ON public.pedidos (estado, actualizado_en DESC);

CREATE INDEX IF NOT EXISTS idx_gastos_caja_turno
    ON public.gastos_caja (turno_id);

-- 3. Asegurar permisos completos para la app (anon y authenticated) sobre tablas de caja y pedidos
GRANT SELECT, INSERT, UPDATE, DELETE ON public.turnos_caja TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gastos_caja TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.pedidos TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedido_detalles TO anon, authenticated;
GRANT SELECT, UPDATE ON public.mesas TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.movimientos_inventario TO anon, authenticated;

commit;

-- ==============================================================================
-- CONSULTAS DE AUDITORÍA OPCIONALES (SOLO LECTURA - EJECUTAR POR SEPARADO SI DESEAS)
-- ==============================================================================
-- A) Detectar pedidos históricos marcados como 'pagado' sin montos registrados
--    (causados por el antiguo botón "Retirar del Monitor" en Cocina):
--
-- SELECT id, creado_en, actualizado_en, total, metodo_pago,
--        pago_efectivo, pago_tarjeta, pago_transferencia, turno_id
-- FROM public.pedidos
-- WHERE estado = 'pagado'
--   AND COALESCE(pago_efectivo, 0) + COALESCE(pago_tarjeta, 0) + COALESCE(pago_transferencia, 0) = 0
--   AND COALESCE(total, 0) > 0
-- ORDER BY id DESC;
--
-- B) Ver pedidos cancelados recientemente (nunca entran al cuadre de caja):
--
-- SELECT id, creado_en, actualizado_en, tipo_pedido, cliente_nombre, total, notas
-- FROM public.pedidos
-- WHERE estado = 'cancelado'
-- ORDER BY actualizado_en DESC
-- LIMIT 30;
