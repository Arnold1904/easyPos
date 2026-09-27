/**
 * SUPABASE CLIENT INITIALIZER
 * Utiliza @supabase/supabase-js cargado vía CDN
 */

(function() {
    let client = null;

    function initClient() {
        const config = window.CONFIG || {};
        const url = config.SUPABASE_URL || '';
        const key = config.SUPABASE_ANON_KEY || '';

        if (!url || !key || url.includes('TU_PROYECTO') || key.includes('TU_CLAVE')) {
            console.warn('[Supabase] Credenciales no configuradas en pos-app/config.js');
            return null;
        }

        if (window.supabase && typeof window.supabase.createClient === 'function') {
            client = window.supabase.createClient(url, key);
            return client;
        } else {
            console.error('[Supabase] SDK no disponible en window.supabase');
            return null;
        }
    }

    window.getSupabase = function() {
        if (!client) {
            initClient();
        }
        return client;
    };

    window.isSupabaseConfigured = function() {
        const config = window.CONFIG || {};
        const url = config.SUPABASE_URL || '';
        const key = config.SUPABASE_ANON_KEY || '';
        return url && key && !url.includes('TU_PROYECTO') && !key.includes('TU_CLAVE');
    };

    // Helper para suscripciones en tiempo real
    window.subscribeRealtime = function(channelName, table, callback) {
        const sb = window.getSupabase();
        if (!sb) return null;

        return sb
            .channel(channelName)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: table },
                (payload) => {
                    if (typeof callback === 'function') {
                        callback(payload);
                    }
                }
            )
            .subscribe();
    };
})();
