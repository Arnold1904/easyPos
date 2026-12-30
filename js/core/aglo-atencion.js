// Conversaciones de WhatsApp en la caja.
window.AgloAtencion = (() => {
    'use strict';
    function crear({panel, tag, button, post, enabled, refresh, ring, toolbar, counter}) {
        const abrir = button('Chats', 'btn-outline-success ms-auto flex-shrink-0');
        abrir.id = 'aglo-abrir-chats';
        const pending = tag('span','badge rounded-pill text-bg-danger');
        pending.hidden = true;
        abrir.append(pending);
        toolbar.append(abrir);

        const dialog = tag('dialog','no-print bg-body text-body shadow rounded-4');
        dialog.id = 'aglo-chat';
        dialog.setAttribute('aria-label','Conversaciones de WhatsApp');
        const title = tag('h2','h6 fw-bold m-0','Conversaciones');
        const back = button('Ver chats','btn-light');
        const reload = button('Actualizar chat','btn-outline-secondary');
        const close = button('Volver a pedidos','btn-outline-secondary');
        const head = tag('div','aglo-tools');
        head.append(back,title,reload,close);
        const notice = tag('div','aglo-status');
        notice.setAttribute('role','status');
        const body = tag('div','aglo-hilo');
        body.tabIndex = 0;
        const footer = tag('div','aglo-escribir');
        dialog.append(head,notice,body,footer);
        const time = new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit'});
        const hora = s => Number.isFinite(Date.parse(s)) ? time.format(new Date(s)) : '';
        let serial = 0, writing = false, selected = null, openedFrom = null;
        let stamp = '', nextPoll = 0, loading = false, lastPriority = '', unsent = '';
        const uncertain = new Map();

        function info(text, warning=false) {
            notice.textContent = text;
            notice.classList.toggle('text-danger',warning);
        }
        function clear() {
            serial++;
            unsent = '';
            selected = null;
            stamp = '';
            loading = false;
            writing = false;
            body.replaceChildren();
            footer.replaceChildren();
            title.textContent = 'Conversaciones';
            info('');
        }
        function closeView() {
            if(writing) return;
            clear();
            if(dialog.open) dialog.close();
            if(openedFrom?.isConnected) openedFrom.focus({preventScroll:true});
            openedFrom = null;
        }
        close.onclick = closeView;
        dialog.addEventListener('cancel', e => { e.preventDefault(); closeView(); });
        function reset() {
            writing = false;
            closeView();
            dialog.remove();
            uncertain.clear();
            pending.hidden = true;
            pending.textContent = '';
            counter.removeAttribute('data-chats');
            nextPoll = 0;
            lastPriority = '';
        }
        function lock() {
            back.disabled = writing;
            close.disabled = writing;
            reload.disabled = writing || loading;
            for(const el of footer.querySelectorAll('button,textarea')) {
                el.disabled = writing || !enabled() || el.dataset.locked === 'true';
            }
        }
        function updated(chats) {
            const queue = chats.filter(c => c.pending);
            const key = queue.map(c=>c.id).sort().join(',');
            if(key && key!==lastPriority && queue.some(c=>!lastPriority.split(',').includes(String(c.id)))) {
                try {ring();} catch {}
            }
            lastPriority = key;
            pending.hidden = !queue.length;
            pending.textContent = queue.length ? ' '+queue.length : '';
            if(queue.length) counter.dataset.chats = String(queue.length);
            else counter.removeAttribute('data-chats');
            nextPoll = Date.now()+15000;
        }
        function inbox(chats) {
            selected = null;
            title.textContent = 'Conversaciones';
            back.hidden = true;
            footer.replaceChildren();
            body.classList.add('aglo-bandeja');
            const rows = [];
            for(const c of chats) {
                const b = button('','aglo-contacto');
                const status = c.pending ? 'Por atender' : c.human ? 'En atención' : 'Asistente';
                const name = tag('span','fw-semibold',c.name || 'Cliente');
                const badge = tag('span',c.pending?'aglo-espera':'text-body-secondary',status);
                b.append(name,badge,tag('time','small text-body-secondary',hora(c.last_at)));
                b.onclick = () => load({id:c.id});
                rows.push(b);
            }
            if(!rows.length) rows.push(tag('p','m-3 text-body-secondary','No hay conversaciones pendientes ni pedidos activos.'));
            body.replaceChildren(...rows);
        }
        function thread(r) {
            const c = r.chat;
            if(!c?.id || !Array.isArray(r.messages)) throw Error();
            const same = selected?.id===c.id;
            const draft = same ? footer.querySelector('textarea')?.value ?? unsent : '';
            unsent = '';
            const position = same && body.scrollHeight - body.scrollTop - body.clientHeight > 48 ? body.scrollTop : null;
            const focus = footer.contains(document.activeElement);
            selected = c;
            back.hidden = false;
            body.classList.remove('aglo-bandeja');
            title.textContent = c.name || 'Cliente';
            const rows = r.messages.map(m => {
                const out = m.direction==='outbound';
                const el = tag('div',out?'aglo-burbuja salida':'aglo-burbuja');
                el.append(tag('div','',m.text || 'Archivo adjunto'),tag('time','',hora(m.at)));
                return el;
            });
            if(!rows.length) rows.push(tag('p','text-body-secondary','Sin mensajes recientes.'));
            body.replaceChildren(...rows);
            body.scrollTop = position ?? body.scrollHeight;
            const changed = stamp !== JSON.stringify([c.id,c.revision,c.can_reply,c.can_claim,c.can_release,c.block]);
            if(!changed && footer.childElementCount) return;
            stamp = JSON.stringify([c.id,c.revision,c.can_reply,c.can_claim,c.can_release,c.block]);
            footer.replaceChildren();
            const actions = tag('div','d-flex gap-2 align-items-center flex-wrap');
            if(c.can_claim) {
                const claim = button('Atender','btn-success');
                claim.onclick = () => save('claim');
                actions.append(claim,tag('span','small text-body-secondary','El asistente se pausa en esta conversación.'));
            }
            if(c.can_reply) {
                const form = tag('form','d-flex gap-2 align-items-end');
                const input = tag('textarea','form-control');
                input.rows = 2;
                input.required = true;
                input.maxLength = 1500;
                input.placeholder = 'Escribe una respuesta';
                input.setAttribute('aria-label','Respuesta al cliente');
                input.value = draft;
                const send = button('Enviar','btn-success');
                send.type = 'submit';
                form.onsubmit = e => {
                    e.preventDefault();
                    const text = input.value.trim();
                    if(text) save('reply',text);
                };
                form.append(input,send);
                footer.append(form);
                if(focus) input.focus({preventScroll:true});
            }
            if(c.can_release) {
                const release = button('Devolver al asistente','btn-outline-secondary');
                release.onclick = () => {
                    const ok = button('Confirmar devolución','btn-success');
                    const no = button('Volver');
                    ok.onclick = () => { if(ok.isConnected) save('release'); };
                    no.onclick = () => actions.replaceChildren(release);
                    actions.replaceChildren(tag('small','','El asistente retomará el chat si está habilitado.'),ok,no);
                    no.focus();
                };
                actions.append(release);
            }
            if(actions.childElementCount) footer.append(actions);
            if(c.block) footer.append(tag('small','d-block text-body-secondary',c.block));
            if(uncertain.has(c.id)) {
                const reviewed=button('Ya revisé el chat');
                reviewed.onclick=()=>{
                    uncertain.delete(c.id);
                    reviewed.remove();
                    info('Si hace falta, escribe una nueva respuesta.');
                };
                footer.append(reviewed);
                info('No se pudo confirmar el envío. Revisa el chat antes de repetir.',true);
            }
        }
        async function load(target={}, quiet=false) {
            if(writing || !enabled() || !dialog.open || (quiet && loading)) return;
            const token=++serial;
            loading=true;
            if(!quiet) info('Consultando…');
            if(!quiet && (!target.id || target.id!==selected?.id)) {
                stamp='';unsent='';selected=null;body.replaceChildren();footer.replaceChildren();back.hidden=false;
            }
            lock();
            try {
                let id=target.id;
                if(!id) {
                    const r=await post('chat',{action:'list'});
                    if(token!==serial || !dialog.open) return;
                    updated(r.chats);
                    id=target.order && r.chats.find(c=>c.order_ids.includes(target.order))?.id;
                    if(!id) {
                        inbox(r.chats);
                        info(target.order?'No se encontró una conversación activa para ese pedido.':'',!!target.order);
                        return;
                    }
                }
                const r=await post('chat',{action:'read',id});
                if(token!==serial || !dialog.open || r.chat?.id!==id) return;
                if(!quiet && !uncertain.has(id)) info('');
                thread(r);
            } catch(e) {
                if(token!==serial) return;
                if(e.reason || e.issue==='expired' || e.issue==='auth') clear();
                else if(selected) unsent=footer.querySelector('textarea')?.value ?? unsent;
                footer.replaceChildren();
                stamp='';
                lock();
                info(e.reason || 'No se pudo actualizar la conversación. Intenta de nuevo.',true);
            } finally {
                if(token===serial) {loading=false;lock();}
            }
        }
        // Una sola respuesta por pulsación, incluso al perder la conexión.
        async function save(action,text) {
            if(!enabled() || writing || !selected || !dialog.open) return;
            const {id,revision}=selected;
            if(action==='reply' && uncertain.has(id)) {
                info('Revisa el último envío antes de repetir.',true);
                return;
            }
            const token=++serial;
            const command={action,id,revision,confirmed:true};
            if(action==='reply') Object.assign(command,{text,request_id:crypto.randomUUID()});
            writing=true; loading=false;
            lock();info(text?'Enviando…':'Guardando…');
            try {
                const r=await post('chat',command);
                if(token!==serial || !dialog.open) return;
                if(r.chat?.id!==id) throw Error();
                if(text && r.sent!==true) uncertain.set(id,true);
                if(text) {const field=footer.querySelector('textarea');if(field) field.value='';}
                stamp='';
                thread(r);
                info(text ? r.sent===true?'Respuesta enviada.':r.message||'No se pudo confirmar el envío. Revisa el chat antes de repetir.'
                     :action==='claim'?'Estás atendiendo este chat.':'Atención finalizada.',!!text && r.sent!==true);
                nextPoll=0;
                refresh();
            } catch(e) {
                if(token!==serial) return;
                if(text && !e.reason) uncertain.set(id,true);
                footer.replaceChildren();stamp='';
                info(e.reason || (text?'No se pudo confirmar el envío. Actualiza el chat antes de repetir.':'Actualiza el chat para revisar cómo quedó.'),true);
                nextPoll=0;
            } finally {
                if(token===serial) {writing=false;lock();}
            }
        }
        function show(from,target) {
            if(!enabled() || !panel.open || writing) return;
            openedFrom=from;
            if(!dialog.isConnected) document.body.append(dialog);
            if(!dialog.open) dialog.showModal();
            load(target);
        }
        abrir.onclick=()=>show(abrir,{});
        reload.onclick=()=>load({id:selected?.id});
        back.onclick=()=>load({});
        panel.addEventListener('close',closeView);
        async function tick() {
            if(!enabled() || document.hidden || writing || loading) return;
            if(dialog.open) return load({id:selected?.id},true);
            if(Date.now()<nextPoll) return;
            nextPoll=Date.now()+15000;
            const token=serial;
            try {
                const r=await post('chat',{action:'list'});
                if(token===serial && enabled()) updated(r.chats);
            } catch {if(token===serial) abrir.title='Pulsa para actualizar los chats';}
        }
        return {reset,lock,tick,openOrder(from,o){show(from,{id:o.conversation_id,order:o.id});}};
    }
    return Object.freeze({crear});
})();
