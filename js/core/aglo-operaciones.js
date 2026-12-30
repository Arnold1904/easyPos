window.AgloOperaciones = (() => {
    'use strict';
    const fail = pos_issue => ({ ok: false, pos_issue });
    const session = async () => (await window.getSupabase().auth.getSession()).data?.session;
    async function post(path, data = {}, { signal } = {}) {
        if (!window.AgloVerona?.activo || !['resumen', 'pedido', 'cotizar', 'reparto', 'chat'].includes(path)) return fail('auth');
        const ctrl = new AbortController();
        const stop = () => ctrl.abort();
        const timer = setTimeout(stop, 22000);
        signal?.addEventListener('abort', stop, { once: true });
        try {
            const s = await session();
            if (!s?.user?.id || !s.access_token || signal?.aborted) return fail('auth');
            const response = await fetch('/aglo-verona/operacion', {
                method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
                headers: { Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
                body: JSON.stringify({ path, data }), signal: ctrl.signal
            });
            if (response.status === 401) return fail('expired');
            if (response.status === 403) return fail('auth');
            const result = await response.json();
            if (signal?.aborted || (await session())?.user?.id !== s.user.id) return fail('auth');
            if (response.ok && result?.ok === true) return result;
            if (response.status === 409 && !result?.ok && typeof result?.error === 'string') return { ok:false, error:result.error };
            return fail('server');
        } catch {
            return fail(ctrl.signal.aborted ? 'timeout' : 'network');
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', stop);
        }
    }
    return Object.freeze({ post });
})();
