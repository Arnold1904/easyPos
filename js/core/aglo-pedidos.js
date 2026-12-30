// Muestra los pedidos de WhatsApp en caja.
(() => {
 'use strict';
 if(!window.AgloVerona?.activo||!window.AgloOperaciones?.post)return;
 const bar=document.getElementById('topbarContainer');
 if(!bar||document.getElementById('aglo-domicilios'))return;
 const tag=(name,cls='',text='')=>{
   const el=document.createElement(name);
   el.className=cls;el.textContent=text;
   return el;
 };
 function button(text,cls='btn-outline-secondary'){
   const b=tag('button','btn btn-sm '+cls,text);b.type='button';return b;
 }
 const css=tag('style','',`
 #aglo-domicilios{background:#09634f;color:#fff;border:0;min-height:44px;white-space:nowrap;padding-inline:12px}
 #aglo-domicilios:hover{background:#064836}
 #aglo-domicilios.aglo-pendiente{background:#943b12}
 #aglo-nuevo:not([hidden]){display:flex;align-items:center;gap:10px 16px;flex-wrap:wrap;background:#ffedd1;
   color:#59260d;border-bottom:1px solid #efc080;border-left:5px solid #b94e14;padding:12px 18px}
 #aglo-nuevo .aglo-resumen{min-width:0;flex:1 1 265px;overflow-wrap:anywhere}
 #aglo-nuevo .aglo-resumen div{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 #aglo-nuevo button{min-height:44px;border-color:#93390b;color:#73320c;font-weight:600}
 #aglo-nuevo button:last-child{background:#8d370d;color:white;padding-inline:20px}
 #aglo-pedidos{margin:auto;width:min(560px,96vw);max-width:96vw;max-height:91dvh;overscroll-behavior:contain}
 #aglo-pedidos::backdrop{background:#0d20335e}
 #aglo-pedidos article{min-width:0;scroll-margin-top:82px}
 #aglo-pedidos .aglo-novedad{border-color:#db7728!important;border-left-width:5px!important}
 #aglo-pedidos :is(button:not(.btn-close),input[type=number]){min-height:44px}
 #aglo-pedidos .btn-close{min-width:28px;min-height:28px}
 #aglo-pedidos .aglo-detalle{white-space:pre-line;overflow-wrap:anywhere}
 #aglo-pedidos form{min-width:0;scroll-margin-block:108px 16px}
 #aglo-pedidos [role=status]:empty{display:none}
 #aglo-pedidos :is(input,select,button){scroll-margin-block:108px 16px}
 @media(max-width:575px){
  #aglo-domicilios{padding-inline:8px;font-size:13px}
  #aglo-nuevo:not([hidden]){padding:10px 12px}
  #aglo-nuevo .aglo-opciones{width:100%}
  #aglo-nuevo button{flex:1}
 }
 @media(prefers-reduced-motion:no-preference){
  #aglo-nuevo:not([hidden]){animation:aviso-aglo .22s ease-out}
  @keyframes aviso-aglo{from{opacity:.5;transform:translateY(-6px)}}
 }`);
 document.head.append(css);
 const btn=button('Pedidos AGLO','d-flex align-items-center gap-2 fw-semibold rounded-pill');
 btn.id='aglo-domicilios';btn.title='Pedidos AGLO';
 btn.setAttribute('aria-haspopup','dialog');
 const counter=tag('span','badge text-bg-light rounded-pill');
 btn.append(counter);
 const alertBox=tag('aside','no-print');
 alertBox.id='aglo-nuevo';alertBox.hidden=true;alertBox.setAttribute('role','status');
 const panel=tag('dialog','border rounded-4 p-0 shadow bg-body text-body no-print');
 panel.id='aglo-pedidos';panel.setAttribute('aria-label','Pedidos AGLO');
 const head=tag('div','border-bottom sticky-top bg-body');
 const header=tag('div','d-flex align-items-center gap-2 p-3');
 const close=tag('button','btn-close ms-1');
 close.setAttribute('aria-label','Cerrar');
 close.onclick=()=>panel.close();
 const refresh=button('Actualizar');
 header.append(tag('h2','fs-5 fw-bold m-0 me-auto','Pedidos AGLO'),refresh,close);
 const sounds=tag('div','d-flex align-items-center gap-2 bg-body-tertiary px-3 py-2');
 const audioBtn=button('Activar sonido','btn-outline-primary flex-shrink-0');
 audioBtn.setAttribute('aria-pressed','false');
 const soundState=tag('span','small text-body-secondary','Para pedidos nuevos en esta pantalla');
 soundState.classList.add('aglo-sonido');
 sounds.append(audioBtn,soundState);
 const msg=tag('p','mb-0 small px-3 pb-2');
 msg.setAttribute('role','status');
 const list=tag('div','p-3 d-grid gap-3 text-break');
 const sync=tag('div','small px-3 text-danger');
 sync.setAttribute('role','status');sync.hidden=true;
 head.append(header,sync,msg);panel.append(head,sounds,list);
 const money=n=>n!=null&&String(n).trim()!==''&&Number.isFinite(Number(n))
  ?Number(n).toLocaleString('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}):'Por confirmar';
 const statuses={provider_confirmed:'Por preparar',waiting_preparation:'En preparación',searching_driver:'Buscando domiciliario',
   driver_assigned:'Ya tiene domiciliario',driver_going_to_provider:'Domiciliario en camino al local',driver_at_provider:'Domiciliario en el local',going_to_client:'En camino al cliente',
   assigned:'Asignado',picked_up:'En camino',delivered:'Entregado',new:'Nuevo',preparing:'En preparación',
   ready:'Listo',completed:'Completado',out_for_delivery:'En camino',cancelled:'Cancelado',accepted:'Aceptado'};
 let reading=false,saving=false,sequence=0,last='',offline=true;
 let stopped=false;
 const uncertain=new Map();
 const identity=new WeakMap(),announced=new Set(),acknowledged=new Set(),saved=new Map();
 const orderKey=(o,quote=false)=>JSON.stringify(quote?['q',o.id,o.revision]:['p',o.id,o.public_code]);
 const unread=(o,quote=false)=>o.seen===false&&!acknowledged.has(orderKey(o,quote));
 const chats=window.AgloAtencion?.crear({panel,tag,button,post,toolbar:sounds,counter,ring,
   enabled:()=>permitido()&&!offline&&!saving,refresh:update}) ?? {
   lock(){},tick(){},reset(){},openOrder(){notice('Recarga la caja para abrir el chat.',true)}
 };
 if(!window.AgloAtencion)soundState.textContent='Recarga para recuperar los chats.';
 const dates=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
 let audio=null;
 function ring(){
   if(audio?.state!=='running')return;
   const t=audio.currentTime,g=audio.createGain(),osc=audio.createOscillator();
   osc.frequency.value=880;
   g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.11,t+.018);
   g.gain.exponentialRampToValueAtTime(.0001,t+.52);
   osc.connect(g);g.connect(audio.destination);osc.start(t);osc.stop(t+.55);
   osc.onended=()=>{osc.disconnect();g.disconnect()};
 }
 audioBtn.onclick=async()=>{
   audioBtn.disabled=true;
   try{
     if(audio){await audio.close();audio=null;soundState.textContent='Avisos sin sonido en esta pantalla';}
     else{
       audio=new AudioContext();await audio.resume();
       if(audio.state!=='running')throw Error();
       ring();soundState.textContent='Sonido activo en esta pantalla';
     }
   }catch{
     if(audio)audio.close().catch(()=>{});
     audio=null;soundState.textContent='Revisa los permisos de audio del navegador.';
   }finally{
     audioBtn.textContent=audio?'Silenciar':'Activar sonido';audioBtn.disabled=false;
     audioBtn.setAttribute('aria-pressed',String(!!audio));
   }
 };
 const card=(name,stage,pending)=>{
   const el=tag('article','p-3 rounded-3 border'+(pending?' border-primary':''));
   const head=tag('div','d-flex align-items-center justify-content-between gap-2 flex-wrap');
   head.append(tag('b','small',name),tag('span','badge rounded-pill '+(pending?'text-bg-primary':'bg-body-secondary text-body'),stage));
   el.append(head);
   return el;
 };
 function notice(text,error=false){
   delete msg.dataset.kitchen;
   msg.textContent=text;msg.classList.toggle('text-danger',error);
 }
 function lock(){
   chats.lock();
   for(const area of [list,alertBox])for(const b of area.querySelectorAll('button,input,select'))if(!b.closest('.aglo-pdf'))b.disabled=saving||offline;
   refresh.disabled=stopped||saving||reading;
 }
 function interrupted(issue){
   stopped=stopped||issue==='expired'||issue==='auth';
   clearProof();offline=true;last='';counter.textContent='!';alertBox.hidden=true;
   sync.textContent=({expired:'Vuelve a vincular este equipo para gestionar pedidos.',
    auth:'Revisa el acceso de tu usuario y pulsa «Vincular equipo» en la caja.',
    server:'No se pudieron actualizar los pedidos. Revisa el estado de la caja.',
    timeout:'La caja tardó en responder. Pulsa Actualizar.'})[issue]||'Sin conexión. Los datos pueden estar desactualizados. Pulsa Actualizar.';
   sync.hidden=false;btn.setAttribute('aria-label',sync.textContent);
   if(stopped){permiso(false);notice("");}
   lock();
 }
 function refreshed(fresh){
   if(stopped)return;
   draw(fresh);
   if(fresh.connected!==true){interrupted('network');return}
   offline=false;sync.hidden=true;sync.textContent='';permiso(true);
   chats.tick();
   refreshNative(fresh);
 }
 function checkAttempt(el,key,revision){
   if(!uncertain.has(key))return false;
   if(uncertain.get(key)!=null&&uncertain.get(key)!==revision){uncertain.delete(key);return false}
   const checked=button('Ya revisé el estado','btn-outline-secondary mt-1');
   el.append(tag('div','small fw-semibold mt-2 text-danger','Cambio sin confirmar. Comprueba el estado en AGLO antes de repetirlo.'),checked);
   checked.onclick=async()=>{
     if(!el.isConnected||offline||saving||reading)return;
     uncertain.delete(key);last='';
     await update();
   };
   return true;
 }
 function tariff(el,row,viaChat){
   if(checkAttempt(el,viaChat?orderKey(row,true):'r:'+row.public_code,row.revision))return;
   identity.set(el,JSON.stringify([viaChat,row,unread(row,viaChat)]));
   const form=tag('form','mt-2');
   const label=tag('label','small fw-semibold w-100','Valor del domicilio ($)');
   const input=tag('input','form-control mt-1');
   const key=JSON.stringify([viaChat,row.id,row.public_code,row.revision,row.address,row.subtotal]);
   const old=[...list.querySelectorAll('input[data-tarifa]')].find(i=>i.dataset.tarifa===key);
   input.dataset.tarifa=key;
   Object.assign(input,{type:'number',required:true,min:'0',max:'100000',step:'1',inputMode:'numeric',placeholder:'Valor acordado'});
   if(old)input.value=old.value;
   label.append(input);
   const submit=tag('button','btn btn-primary w-100 mt-2',viaChat?'Enviar total por WhatsApp':'Guardar tarifa');
   submit.type='submit';
   form.append(label,submit);
   form.onsubmit=e=>{
     e.preventDefault();
     if(saving||offline||!form.isConnected||!form.reportValidity()||!/^\d+$/.test(input.value))return;
     const envio=Number(input.value);
     if(viaChat)send('cotizar',{phone:row.phone,quote:{id:row.id,revision:row.revision},envio});
     else send('reparto',{codigo:row.public_code,stage:'quoted',envio});
   };
   el.append(form);
 }
 function orderData(o,action){
   return {id:o.id,public_code:o.public_code,revision:o.revision,action,confirmed:true};
 }
 function seenButton(o,quote=false){
   const b=button('Ya lo vi','btn-outline-success');
   const data=quote?{id:o.id,revision:o.revision,action:'seen_quote',confirmed:true}:orderData(o,'seen');
   b.onclick=()=>{if(b.isConnected&&unread(o,quote))send('pedido',data)};
   return b;
 }
 // Avisa de pedidos nuevos y cancelaciones.
 const vistasCancelacion=new Set();
 function announce(rows,quotes,requests){
   const keys=new Set(requests.map(o=>orderKey(o)));
   for(const key of vistasCancelacion)if(!keys.has(key))vistasCancelacion.delete(key);
   const request=requests.find(o=>!vistasCancelacion.has(orderKey(o)));
   if(request){
     const key=orderKey(request);
     const alertKey='cancel:'+key;
     if(!announced.has(alertKey)){
       announced.add(alertKey);
       try{ring()}catch{soundState.textContent='No se pudo reproducir el sonido.'}
     }
     const text=tag('div','aglo-resumen');
     text.append(tag('strong','','El cliente pidió cancelar · '+request.public_code),tag('div','small','El pedido sigue activo. Revisa la solicitud.'));
     const view=button('Ver solicitud','');
     view.onclick=()=>{
       if(!panel.open)panel.showModal();
       [...list.children].find(el=>el.dataset.key===key)?.scrollIntoView({block:'start'});
       vistasCancelacion.add(key);
       announce(rows,quotes,requests);
     };
     const actions=tag('div','aglo-opciones d-flex gap-2');actions.append(view);
     alertBox.replaceChildren(text,actions);alertBox.hidden=false;
     return;
   }
   const quote=rows.length===0;
   const o=quote?quotes[0]:rows[0];
   if(!o){alertBox.hidden=true;alertBox.replaceChildren();return;}
   const key=orderKey(o,quote);
   if(!announced.has(key)){
     announced.add(key);
     try{ring()}catch{soundState.textContent='No se pudo reproducir el sonido.'}
   }
   const label=quote?'Domicilio por cotizar':(o.cancel_requested?'El cliente pidió cancelar':rows.length>1?rows.length+' pedidos nuevos':'Nuevo pedido AGLO')+' · '+o.public_code;
   const text=tag('div','aglo-resumen');
   const summary=quote?[o.address,'Productos '+money(o.subtotal)]:
     [o.fulfillment_type==='delivery'?'Domicilio':'Para recoger',o.resumen,money(o.total_amount)];
   text.append(tag('strong','',label),tag('div','small',summary.filter(Boolean).join(' · ')));
   const actions=tag('div','aglo-opciones d-flex gap-2');
   const view=button(quote?'Ver cotización':'Ver pedido','');
   view.onclick=()=>{
     if(!panel.open)panel.showModal();
     const row=[...list.children].find(el=>el.dataset.key===key);
     row?.scrollIntoView({block:'start'});update();
   };
   actions.append(view,seenButton(o,quote));
   alertBox.replaceChildren(text,actions);alertBox.hidden=false;
 }
 // Muestra el comprobante del pedido.
 let closeProof=null;
 const clearProof=()=>closeProof?.();
 panel.addEventListener('close',clearProof);
 window.addEventListener('pagehide',clearProof);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearProof()});
 function viewProof(el,o){
   const b=button('Ver comprobante','btn-outline-primary mt-2');
   const slot=tag('div','small mt-1');
   slot.setAttribute('role','status');b.setAttribute('aria-expanded','false');
   el.append(b,slot);
   b.onclick=async()=>{
     if(b.getAttribute('aria-expanded')==='true'){clearProof();return}
     if(!b.isConnected||!panel.open||offline||saving)return;
     clearProof();
     let pdfTask,renderTask;
     const dismiss=()=>{
       closeProof=null;slot.replaceChildren();b.textContent='Ver comprobante';b.setAttribute('aria-expanded','false');
       renderTask?.cancel();
       pdfTask?.destroy().catch(()=>{});
     };
     closeProof=dismiss;
     b.textContent='Ocultar comprobante';b.setAttribute('aria-expanded','true');
     slot.textContent='Abriendo comprobante…';
     const active=()=>closeProof===dismiss&&b.isConnected&&panel.open&&!document.hidden;
     const fail=()=>{
       if(!active())return;
       dismiss();slot.textContent='No se pudo abrir. Reintenta o pide una foto en el chat del pedido.';
     };
     try{
       const r=await post('pedido',{action:'view_proof',id:o.id,public_code:o.public_code,revision:o.revision});
       if(!active())return;
       if(typeof r.image!=='string'||!r.image.length||r.image.length>4266668||/[^A-Za-z0-9+/=]/.test(r.image))throw Error();
       if(r.mime==='application/pdf'){
         if(!o.payment?.proof_document)throw Error();
         const raw=atob(r.image);
         if(raw.length>3200000||!raw.startsWith('%PDF-')||!raw.trimEnd().endsWith('%%EOF'))throw Error();
         const bytes=new Uint8Array(raw.length);
         for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
         // Solo dibuja la página elegida. Al cerrar, libera el documento.
         const base='/assets/vendor/aglo-pdf-5.6.205/';
         const pdf=await import(base+'pdf.min.mjs');
         if(!active())return;
         pdf.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs';
         pdfTask=pdf.getDocument({data:bytes,isEvalSupported:false,useWasm:false,enableXfa:false,
           useSystemFonts:true,maxImageSize:20000000,stopAtErrors:true});
         const doc=await pdfTask.promise;
         if(!active())return;
         const tools=tag('div','aglo-pdf d-flex align-items-center flex-wrap gap-2 mt-2');
         const prev=button('Anterior'),next=button('Siguiente'),zoom=button('Ampliar');
         const counter=tag('span','small me-auto');
         const view=tag('div','overflow-auto rounded border mt-2');
         view.style.maxHeight='60vh';view.tabIndex=0;
         let page=1;
         if(doc.numPages>1)tools.append(prev,next);
         tools.append(counter,zoom);
         const draw=async number=>{
           try{
             if(!active()||number<1||number>doc.numPages)return;
             prev.disabled=next.disabled=zoom.disabled=true;
             const sheet=await doc.getPage(number);
             if(!active())return;
             const {width,height}=sheet.getViewport({scale:1});
             const scale=Math.min(3,1700/width,3400/height);
             if(!Number.isFinite(scale)||Math.min(width,height)*scale<1)throw Error();
             const viewport=sheet.getViewport({scale});
             const canvas=tag('canvas','d-block');
             canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
             canvas.style.width='100%';
             canvas.setAttribute('role','img');
             canvas.setAttribute('aria-label','Comprobante de '+o.public_code+', página '+number);
             renderTask=sheet.render({canvasContext:canvas.getContext('2d'),viewport,annotationMode:pdf.AnnotationMode.DISABLE});
             await renderTask.promise;
             if(!active())return;
             sheet.cleanup();
             page=number;
             view.replaceChildren(canvas);view.scrollTop=view.scrollLeft=0;
             counter.textContent='Página '+page+' de '+doc.numPages;
             prev.disabled=page===1;next.disabled=page===doc.numPages;
             zoom.disabled=false;zoom.textContent='Ampliar';
             zoom.onclick=()=>{
               const enlarge=canvas.style.width==='100%';
               canvas.style.width=enlarge?'200%':'100%';
               zoom.textContent=enlarge?'Ajustar':'Ampliar';
             };
             if(!view.isConnected)slot.replaceChildren(tools,view);
           }catch{fail()}
         };
         prev.onclick=()=>draw(page-1);next.onclick=()=>draw(page+1);
         await draw(1);
         return;
       }
       if(!['image/jpeg','image/png','image/webp'].includes(r.mime))throw Error();
       const img=tag('img','d-block w-100 rounded border mt-2');
       img.alt='Comprobante de pago de '+o.public_code;
       img.onerror=fail;
       img.src='data:'+r.mime+';base64,'+r.image;
       slot.replaceChildren(img);
     }catch{fail()}
   };
 }
 function kitchenNotice(flag){
   if(flag==='manual')return 'Avisa al cliente desde el chat del local.';
   if(flag==='queued')return 'Aviso al cliente en cola.';
   if(flag==='unconfirmed')return 'No se confirmó el aviso al cliente. Revisa el chat.';
   return '';
 }
 function details(el,o,cancelled){
   const line=(text,cls='small mt-1')=>{if(text)el.append(tag('div',cls,text))};
   line(o.customer_name,'fw-semibold mt-2');
   line(o.resumen,'aglo-detalle mt-1');
   const notes=o.notes||o.notas;
   if(notes)line('Notas · '+notes,'small aglo-detalle mt-1');
   if(o.fulfillment_type==='delivery'){
     line(o.delivery_address);line(o.delivery_reference,'small text-body-secondary');
   }
   if(o.minutes&&!cancelled)line('Tiempo de preparación · '+o.minutes+' min');
   if(!cancelled&&['preparing','ready'].includes(o.local_status)){
     const warning=tag('div','aglo-aviso-cocina small mt-1 fw-semibold text-warning-emphasis',kitchenNotice(o.kitchen_notice));
     warning.hidden=!warning.textContent;el.append(warning);
   }
   const method={cash:'Efectivo',transfer:'Transferencia',nequi:'Nequi',daviplata:'DaviPlata',card:'Tarjeta'}[o.payment_method];
   const pay=o.payment;
   const status={pending:'Pendiente de pago',partial:'Pago parcial',paid:'Pagado',refund_pending:'Devolución pendiente',
     unconfigured:'Pago por definir',cancelled:'Pago cancelado'}[pay?.status];
   const collect=o.fulfillment_type==='delivery'&&o.payment_method==='cash'&&pay?.cash_on_delivery===true
     &&pay.can_dispatch===true&&pay.status==='pending'&&!pay.proof_pending&&!pay.refund_due;
   if(!cancelled&&(method||status))line(collect?'Efectivo al entregar':[status||'Pago',method].filter(Boolean).join(' · '),'small fw-semibold mt-2');
   if(pay){
     const amounts=[];
     if(pay.received!=null&&(!collect||pay.received>0))amounts.push('Recibido '+money(pay.received));
     if(pay.outstanding>0&&!cancelled)amounts.push((collect?'Por cobrar ':'Falta ')+money(pay.outstanding));
     line(amounts.join(' · '),'small text-body-secondary');
     if(pay.proof_pending)line(pay.has_proof===false?'Aviso de pago pendiente, sin comprobante asociado.':'Comprobante pendiente de revisión','small mt-1 fw-semibold text-warning-emphasis');
     if(!cancelled&&!o.history_only&&(pay.has_proof||pay.proof_reviewed)){
       viewProof(el,o);
     }
     if(pay.refund_due>0)line('Revisar devolución de '+money(pay.refund_due),'small fw-semibold text-danger');
     if(!cancelled&&pay.can_dispatch===false&&!pay.proof_pending&&!o.block)
       line(o.payment_method==='cash'?'Revisa el pedido antes de despachar.':'Revisa el pago antes de despachar.','small mt-1 fw-semibold text-warning-emphasis');
   }
   if(o.block&&!(cancelled&&o.block==='Revisa la comanda en AGLO antes de continuar.')&&
      !(o.cancel_requested&&o.block==='Revisa la conversación en AGLO antes de continuar.'))
     line(o.block,'mt-2 small p-2 rounded bg-warning-subtle text-warning-emphasis');
 }
 const finances={
   receive_transfer:'Registrar transferencia',receive_cash:'Registrar efectivo',
   reject_proof:'Rechazar comprobante',verify_proof:'Verificar comprobante'
 };
 const reasons={not_received:'No se recibió el dinero',wrong_amount:'El importe no corresponde',
   unreadable:'El comprobante no es legible',other_order:'Pertenece a otro pedido'};
 // Confirma cobros y cancelaciones.
 function reviewAction(box,buttonFrom,o,action){
   const cancel=action==='cancel',transfer=action==='receive_transfer',cash=action==='receive_cash';
   const pickup=action==='completed';
   const name=pickup?'Confirmar recogida':cancel?'Cancelar pedido':finances[action],pay=o.payment||{};
   const data=orderData(o,action);
   const form=tag('form','mt-2 rounded bg-body-tertiary p-3');
   const line=(text,cls='small mb-2')=>form.append(tag('div',cls,text));
   line(name+' · '+o.public_code,'fw-semibold mb-2');
   const due=cash?pay.cash_due:pay.transfer_due;
   let amount,reason,check;
   if(pickup){
     line('Cierra el pedido solo después de entregarlo en el local.');
     check='Ya entregué el pedido al cliente en el local.';
   }else if(cancel){
     line('La cancelación no se puede deshacer.');
     if(pay.received>0)line('Recibido '+money(pay.received)+'. La devolución se gestiona por separado.','small mb-2 text-danger');
     if(o.kitchen_required)check='Ya confirmé la cancelación con cocina.';
   }else{
     line('Este registro no mueve dinero. Verifica el saldo antes de confirmar.');
     if(transfer||cash){
       if(transfer)line(pay.has_proof?'Revisa el comprobante y verifica el abono en tu cuenta.':
         'Sin comprobante. Verifica el ingreso directamente en la cuenta.');
       else line('Solo efectivo recibido en el local.');
       const label=tag('label','w-100 fw-semibold small mb-2','Escribe el importe exacto en pesos · '+money(due));
       amount=tag('input','form-control mt-1');
       Object.assign(amount,{type:'number',required:true,step:'1',min:'1',inputMode:'numeric',placeholder:'Importe recibido'});
       amount.oninput=()=>amount.setCustomValidity('');
       label.append(amount);form.append(label);
       check=transfer?'Verifiqué el abono en la cuenta.':'Conté el efectivo recibido en el local.';
     }else if(action==='reject_proof'){
       line('Revisa el comprobante antes de rechazarlo.');
       const label=tag('label','small fw-semibold w-100 mb-2','Motivo');
       reason=tag('select','form-select mt-1');reason.required=true;
       reason.append(new Option('Elige un motivo',''));
       for(const [value,text] of Object.entries(reasons))reason.append(new Option(text,value));
       label.append(reason);form.append(label);
       check='Revisé el comprobante y el saldo.';
     }else{
       line('El pago ya está registrado. Revisa el comprobante.');
       check='Confirmé que corresponde al pago registrado.';
     }
   }
   if(check){
     const input=tag('input','form-check-input m-0 flex-shrink-0');input.type='checkbox';input.required=true;
     const label=tag('label','small d-flex gap-2 align-items-center mb-2');
     label.append(input,check);form.append(label);
   }
   const review=button(pickup?'Revisar recogida':cancel?'Revisar cancelación':'Revisar datos',cancel?'btn-outline-danger':'btn-primary');
   review.type='submit';
   const back=button('Volver');back.onclick=()=>{form.replaceWith(box);buttonFrom.focus()};
   const row=tag('div','d-flex gap-2 flex-wrap');row.append(review,back);form.append(row);
   form.onsubmit=e=>{
     e.preventDefault();
     if(saving||offline||!form.isConnected||!form.reportValidity())return;
     if(amount){
       if(!/^\d+$/.test(amount.value)||amount.valueAsNumber!==due){
         amount.setCustomValidity('El importe debe coincidir con '+money(due)+'.');
         amount.reportValidity();return;
       }
       data.amount=amount.valueAsNumber;
     }
     if(reason)data.reason=reason.value;
     if(cancel&&o.kitchen_required)data.kitchen_confirmed=true;
     if(pickup)data.pickup_confirmed=true;
     else if(!cancel)data.financial_confirmed=true;
     if(transfer&&pay.has_proof===false)data.without_proof=true;
     const final=tag('div','mt-2 rounded border p-3');
     final.append(tag('strong','small',name+' · '+o.public_code));
     if(pickup)final.append(tag('div','small','Se cerrará como entregado al cliente en el local.'));
     if(amount)final.append(tag('div','fs-5 fw-bold',money(data.amount)));
     if(reason)final.append(tag('div','small',reasons[data.reason]));
     if(cancel&&pay.received>0)final.append(tag('div','small','Recibido '+money(pay.received)+'. Sin devolución automática.'));
     if((transfer||action==='verify_proof')&&o.local_status==='new')final.append(tag('div','small mt-1','Después de registrar el pago falta aceptar el pedido para enviarlo a cocina.'));
     if(data.without_proof)final.append(tag('div','small','Ingreso verificado sin comprobante.'));
     const confirm=button(pickup?'Cerrar pedido':cancel?'Confirmar cancelación':'Confirmar registro',cancel?'btn-danger':'btn-success');
     const edit=button('Volver');
     edit.onclick=()=>{final.replaceWith(form);back.focus()};
     confirm.onclick=()=>{
       if(saving||offline||!final.isConnected)return;
       final.replaceWith(box);send('pedido',data);
     };
     const buttons=tag('div','d-flex flex-wrap gap-2 mt-2');
     buttons.append(confirm,edit);final.append(buttons);
     form.replaceWith(final);final.scrollIntoView({block:'nearest'});edit.focus({preventScroll:true});
   };
   box.replaceWith(form);form.scrollIntoView({block:'nearest'});back.focus({preventScroll:true});
 }
 function manage(el,o){
   const actions=Array.isArray(o.actions)?o.actions:[];
   const box=tag('div','d-flex gap-2 flex-wrap mt-2');
   const minutes=tag('input','form-control mt-1');
   Object.assign(minutes,{type:'number',min:'1',max:'240',step:'1',inputMode:'numeric',placeholder:'1 a 240'});
   if(actions.includes('preparing')||actions.includes('estimate')){
     const label=tag('label','small fw-semibold w-100',
       actions.includes('preparing')?'Tiempo en minutos (opcional)':'Nuevo tiempo en minutos');
     label.append(minutes);box.append(label);
   }
   if(unread(o)){el.classList.add('aglo-novedad');box.append(seenButton(o));}
   const names={preparing:'Aceptar y preparar',estimate:'Actualizar tiempo',ready:'Marcar listo'};
   for(const [action,name] of Object.entries(names)){
     if(!actions.includes(action)||(action==='ready'&&o.local_status!=='preparing'))continue;
     const b=button(name,action==='estimate'?'btn-outline-primary':'btn-success');
     b.onclick=()=>{
       if(saving||offline||!el.isConnected)return;
       const data=orderData(o,action);
       if(action==='preparing'||action==='estimate'){
         minutes.required=action==='estimate';
         if(!minutes.reportValidity())return;
         if(minutes.value!=='')data.minutes=minutes.valueAsNumber;
       }
       const form=tag('form','p-2 rounded mt-2 bg-body-tertiary');
       const extra=data.minutes?' · '+data.minutes+' min':'';
       form.append(tag('div','small fw-semibold','¿'+name+extra+' para '+o.public_code+'?'));
       const confirm=button('Confirmar','btn-success');confirm.type='submit';
       const back=button('Volver');back.onclick=()=>{form.replaceWith(box);b.focus()};
       const row=tag('div','d-flex mt-2 gap-2');row.append(confirm,back);form.append(row);
       form.onsubmit=e=>{
         e.preventDefault();
         if(!form.isConnected||!form.reportValidity()||saving||offline)return;
         form.replaceWith(box);send('pedido',data);
       };
       box.replaceWith(form);form.scrollIntoView({block:'nearest'});back.focus({preventScroll:true});
     };
     box.append(b);
   }
   if(actions.includes('completed')&&o.fulfillment_type==='pickup'&&o.local_status==='ready'&&o.payment?.status==='paid'){
     const pickup=button('Confirmar recogida','btn-success');
     pickup.onclick=()=>{if(!saving&&!offline&&box.isConnected)reviewAction(box,pickup,o,'completed')};
     box.append(pickup);
   }
   const moneyActions=tag('div','d-flex w-100 gap-2 flex-wrap border-top pt-2');
   for(const [action,name] of Object.entries({...finances,cancel:'Cancelar pedido'})){
     if(!actions.includes(action))continue;
     if(action==='receive_cash'||action==='receive_transfer'){
       const transfer=action==='receive_transfer',due=transfer?o.payment?.transfer_due:o.payment?.cash_due;
       if(!Number.isSafeInteger(due)||due<=0||(transfer&&typeof o.payment.has_proof!=='boolean'))continue;
     }
     if(['verify_proof','reject_proof'].includes(action)&&(!o.payment?.has_proof||!o.payment.proof_pending))continue;
     const cancel=action==='cancel';
     const b=button(name,cancel?'btn-outline-danger':'btn-outline-primary');
     b.onclick=()=>{if(!saving&&!offline&&box.isConnected)reviewAction(box,b,o,action)};
     (cancel?box:moneyActions).append(b);
   }
   if(moneyActions.childElementCount)box.append(moneyActions);
   if(box.childElementCount)el.append(box);
 }
 // Resuelve la solicitud antes de cambiar el pedido.
 function decision(el,o){
   const codes=o.cancel_codes;
   if(!Array.isArray(codes)||!codes.length||!codes.includes(o.public_code))return;
   const box=tag('div','aglo-decision mt-2');
   const options=tag('div','d-flex gap-2 flex-wrap');
   const group=codes.length>1;
   const summary=codes.join(' · ');
   if(group)box.append(tag('b','small','La decisión aplica a estos '+codes.length+' pedidos: '+summary));
   const review=(accept,action)=>{
     const form=tag('form','p-2 mt-2 rounded border');
     form.append(tag('strong','d-block small',(accept?'Cancelar: ':'Mantener: ')+summary));
     form.append(tag('p','small mb-2',accept
       ?'Esta decisión no se puede deshacer. Revisa lo preparado y el dinero recibido.'
       :'Se cerrará la solicitud. El pedido sigue activo.'));
     const data=orderData(o,action);
     for(const [required,key,text] of [
       [o.kitchen_required,'kitchen_confirmed','Confirmé con cocina que podemos cancelar.'],
       [o.dispatch_required,'dispatch_confirmed','Confirmé con despacho que podemos cancelar.']
     ]){
       if(!accept||!required)continue;
       const input=tag('input','form-check-input m-0');
       input.type='checkbox';input.required=true;
       const label=tag('label','small');
       label.append(input,text);form.append(label);
       data[key]=true;
     }
     const confirm=button(accept?'Confirmar cancelación':'Confirmar que sigue',accept?'btn-danger':'btn-success');
     confirm.type='submit';
     const back=button('Volver');
     back.onclick=()=>{form.replaceWith(options);options.firstChild?.focus()};
     const buttons=tag('div','d-flex flex-wrap gap-2');
     buttons.append(confirm,back);form.append(buttons);
     form.onsubmit=e=>{
       e.preventDefault();
       if(!saving&&!offline&&form.isConnected&&form.reportValidity()){
         form.replaceWith(options);send('pedido',data);
       }
     };
     options.replaceWith(form);back.focus({preventScroll:true});form.scrollIntoView({block:'nearest'});
   };
   for(const action of ['accept_cancel','decline_cancel']){
     if(!o.actions.includes(action))continue;
     const accept=action==='accept_cancel';
     const b=button(accept?'Aceptar cancelación':'Mantener pedido',accept?'btn-outline-danger':'btn-outline-primary');
     b.onclick=()=>{if(!saving&&!offline&&b.isConnected)review(accept,action)};
     options.append(b);
   }
   if(options.childElementCount){box.append(options);el.append(box)}
 }
 function draw(s){
   if(!Array.isArray(s.pos)||!Array.isArray(s.quotes)||!Array.isArray(s.orders))throw Error();
   const ready=s.connected===true;
   const signature=JSON.stringify([s.quotes,s.orders,s.pos,ready]);
   if(signature===last)return;
   const pending=[],active=[],news=[],newCards=[],quotes=[],requests=[],reviewCards=[];
   for(const q of s.quotes){
     const el=card('WhatsApp · '+String(q.phone).slice(-4),'Por cotizar',true);
     el.dataset.key=orderKey(q,true);
     el.append(tag('div','mt-2',q.address),tag('div','small text-body-secondary','Productos · '+money(q.subtotal)));
     if(unread(q,true)){
       const b=seenButton(q,true);b.classList.add('mt-2');
       el.append(b);quotes.push(q);
     }
     if(ready)tariff(el,q,true);
     else el.append(tag('p','mt-2 mb-0 text-danger','Sin conexión con WhatsApp.'));
     pending.push(el);
   }
   for(const o of s.orders){
     const manual=o.origin==='external',delivery=o.fulfillment_type==='delivery';
     if(manual&&!delivery)continue;
     const pos=s.pos.find(p=>p.aglo_codigo===o.public_code);
     const review=pos?.aglo_estado==='revision'||pos?.estado==='cancelado';
     const terminal=['cancelled','completed','delivered'].some(v=>[o.local_status,o.parent_status,o.status].includes(v));
     if(!review&&terminal)continue;
     const quote=manual&&pos&&!review&&o.delivery_fee===null&&['new','preparing'].includes(o.local_status);
     const cancelled=o.local_status==='cancelled'||o.parent_status==='cancelled';
     const requested=!terminal&&o.cancel_requested===true;
     const inKitchen=['en_preparacion','servido'].includes(pos?.estado);
     const state=cancelled?(o.local_status==='cancelled'?'Cancelado en AGLO':'Domicilio cancelado en AGLO'):
       requested?'El cliente pidió cancelar':review?'Revisar en caja':quote?'Por cotizar':statuses[o.local_status]||statuses[o.parent_status]||'Estado por confirmar';
     const el=card((manual?'POS':'AGLO')+' · '+(pos?.id?'#'+pos.id:o.public_code),state,quote);
     el.dataset.key=orderKey(o);el.dataset.codigo=o.public_code;
     if(requested){
       const note=tag('div','mt-2 small p-2 rounded bg-warning-subtle text-warning-emphasis');
       note.setAttribute('role','status');
       const guide=['picked_up','going_to_client','in_transit'].includes(o.parent_status)||o.local_status==='out_for_delivery'
         ?'Consulta con la central si aún se puede detener la entrega.'
         :o.local_status==='new'?'Antes de prepararlo, revisa la solicitud.'
         :'Pregunta a cocina si todavía se puede detener el pedido.';
       note.append(tag('strong','d-block','El pedido sigue activo.'),tag('div','',guide));
       if(o.cancel_claim_required)note.append(tag('div','mt-1','Abre el chat, pulsa «Atender» y vuelve a este pedido.'));
       el.append(note);
     }else if(cancelled&&o.local_status!=='cancelled'){
       el.append(tag('div','mt-2 small p-2 rounded bg-warning-subtle text-warning-emphasis',
         'Solo se canceló el domicilio. El pedido sigue activo. Coordina con cocina y confirma la entrega con el cliente.'));
     }else if(cancelled&&inKitchen){
       el.append(tag('div','mt-2 small p-2 rounded bg-warning-subtle text-warning-emphasis',
         'Avisa a cocina y revisa qué se alcanzó a preparar. El inventario no se repone automáticamente.'));
     }
     const sub=pos?.id?[o.public_code]:[];
     if(Number.isFinite(Date.parse(o.created_at)))sub.push(dates.format(new Date(o.created_at)));
     if(!cancelled&&statuses[o.parent_status]&&statuses[o.parent_status]!==state)sub.push(statuses[o.parent_status]);
     if(sub.length)el.append(tag('div','small text-body-secondary',sub.join(' · ')));
     details(el,o,cancelled);
     const detail=delivery?'Domicilio '+(o.delivery_fee==null?'por cotizar':money(o.delivery_fee)):'Para recoger';
     const total=tag('div','mt-2 small p-2 bg-body-tertiary rounded');
     total.append(tag('span','text-body-secondary',[o.subtotal!=null?'Productos '+money(o.subtotal):null,detail].filter(Boolean).join(' · ')));
     if(!delivery||o.delivery_fee!=null)total.append(tag('div','fw-bold mt-1','Total '+money(o.total_amount)));
     el.append(total);
     if(!manual&&!terminal&&!o.history_only){
       const chat=button('Abrir chat','mt-2 btn-outline-success');
       chat.onclick=()=>{clearProof();chats.openOrder(chat,o)};
       el.append(chat);
     }
     if(quote)tariff(el,o,false);
     if(!manual&&!terminal){
       const waiting=saved.has(orderKey(o))&&saved.get(orderKey(o))===o.revision;
       identity.set(el,JSON.stringify([{...o,kitchen_notice:undefined},pos,unread(o),waiting]));
       if(checkAttempt(el,orderKey(o),o.revision))identity.delete(el);
       else if(waiting)el.append(tag('div','small mt-2 fw-semibold','Cambio registrado. Actualiza para ver el nuevo estado.'));
       else if(requested)decision(el,o);
       else manage(el,o);
     }
     if(requested){requests.push(o);reviewCards.push(el);}
     else if(!manual&&!terminal&&unread(o)){news.push(o);newCards.push(el);}
     else (quote?pending:active).push(el);
   }
   announce(news,quotes,requests);
   counter.textContent=String(pending.length+news.length+requests.length);
   btn.classList.toggle('aglo-pendiente',!!(news.length||quotes.length||requests.length));
   const cancels=requests.length?' · '+requests.length+(requests.length===1?' solicitud':' solicitudes')+' de cancelación':'';
   btn.setAttribute('aria-label','Pedidos AGLO'+cancels+' · '+news.length+' sin revisar · '+pending.length+' por cotizar');
   const next=[];
   if(requests.length)next.push(tag('h3','fs-6 m-0','Solicitudes de cancelación'),...reviewCards);
   if(news.length)next.push(tag('h3','fs-6 m-0','Sin revisar'),...newCards);
   if(pending.length)next.push(tag('h3','fs-6 m-0','Por cotizar'),...pending);
   if(active.length)next.push(tag('h3','fs-6 m-0','Seguimiento'),...active);
   if(!next.length)next.push(tag('p','mb-0 text-body-secondary','No hay solicitudes ni pedidos activos.'));
   const focus=document.activeElement;
   const editing=list.contains(focus),top=editing?focus.getBoundingClientRect().top:0;
   for(const item of next){
     const old=[...list.children].find(c=>identity.has(item)&&identity.get(c)===identity.get(item));
     if(old){
       const previous=old.querySelector('.aglo-aviso-cocina'),latest=item.querySelector('.aglo-aviso-cocina');
       if(previous&&latest&&previous.textContent!==latest.textContent){
         previous.replaceWith(latest);
         if(msg.dataset.kitchen===old.dataset.key)notice('');
       }
       next[next.indexOf(item)]=old;
     }
   }
   list.replaceChildren(...next);
   if(closeProof&&!list.querySelector('button[aria-expanded="true"]'))clearProof();
   if(editing&&focus.isConnected){
     focus.focus({preventScroll:true});panel.scrollTop+=focus.getBoundingClientRect().top-top;
   }
   last=signature;
 }
 async function post(path,data){
   const avisa=path==='cotizar'||(path==='chat'&&data.action==='reply')||(path==='pedido'&&['preparing','estimate','ready','cancel','completed','receive_transfer','view_proof','accept_cancel','decline_cancel'].includes(data.action));
   const stamp=epoch;
   const valid=()=>stamp===epoch&&sameUser()&&!stopped&&btn.isConnected;
   if(!valid())throw Object.assign(Error(),{issue:'auth'});
   let s;
   try{s=await window.AgloOperaciones.post(path,data,{signal:AbortSignal.timeout(avisa?26000:15000)})}
   catch(e){if(!valid())throw Object.assign(Error(),{issue:'auth'});throw e}
   if(!valid())throw Object.assign(Error(),{issue:'auth'});
   if(!s.ok){
     const err=Error();
     err.issue=s.pos_issue||(s.sinConexion?'network':'server');
     if(!s.pos_issue&&(path==='pedido'||path==='chat')&&typeof s.error==='string'){
       err.reason=s.error;
       err.unknown=/no (?:pudimos|se pudo) confirmar|comprobar cómo quedó/i.test(err.reason);
     }
     if(err.issue==='expired'||err.issue==='auth')interrupted(err.issue);
     throw err;
   }
   return s;
 }
 function kitchenResult(data,fresh,current,result){
   if(!['preparing','estimate','ready'].includes(data.action))return;
   const ready=data.action==='ready',status=ready?'ready':'preparing';
   const applied=current?.local_status===status&&(data.minutes==null||Number(current.minutes)===data.minutes);
   if(!applied&&!result)return;
   const pos=fresh.pos.find(p=>p.aglo_codigo===data.public_code);
   const paidReady=ready&&pos?.estado==='pagado'&&pos.conciliado===true&&current?.payment?.status==='paid';
   const synced=applied&&pos?.aglo_estado==='recibido'&&(paidReady||pos.estado===(ready?'servido':'en_preparacion'));
   const flag=result?.notice_status??(result?.notice_ok===false?'unconfirmed':applied?current.kitchen_notice:null);
   const pending=kitchenNotice(flag)||(!result&&!flag?'No se confirmó el aviso al cliente. Revisa el chat.':'');
   const text=!synced?'Falta comprobar el cambio en cocina. Actualiza y revisa la comanda.':
     ready?'La comanda figura como lista.':data.action==='estimate'?'Tiempo actualizado en cocina.':
     result?'Pedido aceptado en cocina.':'La comanda figura en cocina.';
   notice([text,pending].filter(Boolean).join(' '),!synced||flag==='manual'||flag==='unconfirmed'||(!result&&!flag));
   if(synced&&pending)msg.dataset.kitchen=orderKey(data);
 }
 async function send(path,data){
   if(saving||offline)return;
   const order=path==='pedido',seen=data.action==='seen'||data.action==='seen_quote';
   const operationEpoch=epoch;
   saving=true;sequence++;lock();notice(order?'Guardando cambio…':'Guardando tarifa…');
   let result;
   try{
     result=await post(path,data);
     if(order){
       acknowledged.add(orderKey(data,data.action==='seen_quote'));
       if(!seen&&!result.duplicate)saved.set(orderKey(data),data.revision);
       last='';const fresh=await post('resumen',{});refreshed(fresh);
       const current=fresh.orders.find(o=>o.id===data.id && o.public_code===data.public_code);
       if(result.sync_pending===true){
         notice('Cambio guardado en AGLO. Falta sincronizar con la caja. No repitas la acción. Actualiza y revisa la comanda.',true);
         return;
       }
       if(['accept_cancel','decline_cancel'].includes(data.action)){
         const status=result.status==='cancelled'?'Cancelación registrada.':'El pedido sigue activo.';
         const warn=result.human_kept?' El chat sigue a tu cargo. Informa al cliente.':
           result.notice_ok===false?' Revisa el chat. No se confirmó el aviso al cliente.':'';
         notice(status+warn,!!warn);
         return;
       }
       const paid=['receive_transfer','verify_proof'].includes(data.action)&&current?.payment?.status==='paid';
       if(data.action==='receive_transfer'||paid&&current.local_status==='new'&&current.actions?.includes('preparing')){
         const aviso=kitchenNotice(result.notice_status||(result.notice_ok===false?'unconfirmed':null));
         const next=paid&&current.local_status==='new'&&current.actions?.includes('preparing')?' Para enviarlo a cocina, pulsa «Aceptar y preparar».':'';
         notice('Pago registrado.'+next+(aviso?' '+aviso:''),!!aviso);
         const card=[...list.children].find(el=>el.dataset.key===orderKey(data));
         card?.scrollIntoView({block:'nearest'});
       }else if(['preparing','estimate','ready'].includes(data.action))kitchenResult(data,fresh,current,result);
       else if(result.notice_ok===false)notice('Cambio guardado. No se confirmó el aviso al cliente.',true);
       else notice(seen?'Marcado como visto.':result.duplicate?'El pedido ya tenía ese valor.':'Cambio guardado.');
     }else{
       refreshed(result);
       notice(path==='cotizar'?'Tarifa registrada. Espera la confirmación del cliente.':'Tarifa guardada.');
     }
   }catch(e){
     if(operationEpoch!==epoch||!sameUser())return;
     if(!result&&!seen&&(!e.reason||e.unknown)){
       const key=order?orderKey(data):data.quote?orderKey(data.quote,true):'r:'+data.codigo;
       uncertain.set(key,data.quote?.revision??data.revision);last='';
     }
     if(!stopped)interrupted(e.issue);
     const aviso=result?kitchenNotice(result.notice_status||(result.notice_ok===false?'unconfirmed':null)):'';
     const error=e.reason||(order&&result?'Cambio guardado. '+(aviso?aviso+' ':'')+'Actualiza para consultar el pedido.':
       'No se pudo confirmar '+(order?'el cambio':'la tarifa')+'. Revisa el pedido antes de repetir.');
     notice(error,true);
     if(seen&&!panel.open&&permitido())panel.showModal();
     if(order&&!result&&!stopped&&navigator.onLine!==false){
       try{
         const fresh=await post('resumen',{});
         refreshed(fresh);
         const current=fresh.orders.find(o=>o.id===data.id&&o.public_code===data.public_code);
         if(!e.reason||e.unknown)kitchenResult(data,fresh,current,null);
       }
       catch(readError){if(!stopped)interrupted(readError.issue)}
     }
   }finally{saving=false;lock()}
 }
 async function update(){
   if(!sameUser()){reset();return}
   if(document.hidden||reading||saving||stopped||!btn.isConnected)return;
   if(navigator.onLine===false){interrupted('network');return}
   reading=true;lock();
   const current=sequence;
   try{
     const s=await post('resumen',{});
     if(current!==sequence)return;
     refreshed(s);
   }catch(e){
     if(current!==sequence)return;
     if(!stopped)interrupted(e.issue||((e.name==='TimeoutError')?'timeout':'network'));
   }finally{
     reading=false;lock();
     if(current!==sequence&&offline&&!saving&&navigator.onLine!==false)update();
   }
 }
 let epoch=0, operador='', huellaCaja=null, recargando=false, autorizado=false, terminal='';
 function current(){
   const user=window.Auth?.obtenerUsuarioActual?.();
   return user?.id&&['admin','cajero'].includes(user.rol)?user.rol+':'+user.id:'';
 }
 const sameUser=()=>!!operador&&current()===operador;
 const permitido=()=>autorizado&&sameUser()&&!stopped&&btn.isConnected;
 function permiso(ok){
   btn.disabled=!ok;
   if(ok)btn.style.removeProperty('display');
   else btn.style.setProperty('display','none','important');
   if(!ok){
     chats.reset();
     if(panel.open)panel.close();
     clearProof();list.replaceChildren();alertBox.replaceChildren();alertBox.hidden=true;
   }
   if(autorizado===ok)return;
   autorizado=ok;
   window.dispatchEvent(new Event(ok?'aglo-vista-autorizada':'aglo-retirar-pedidos'));
 }
 // Actualiza los pedidos que cambiaron.
 async function refreshNative(s){
   const signature=JSON.stringify([s.pos,s.orders.map(o=>[o.public_code,o.local_status,o.payment?.received,o.payment?.status])]);
   if(signature===huellaCaja||recargando||!permitido())return;
   if(huellaCaja===null){huellaCaja=signature;return}
   if(typeof procesandoPago!=='undefined'&&procesandoPago)return;
   const stamp=epoch;
   recargando=true;
   try{
     if(typeof actualizarPedidosActivos==='function')await actualizarPedidosActivos();
     else if(typeof cargarPedidosPendientes==='function'){
       await cargarPedidosPendientes(false);
       if(typeof cargarEstadoCaja==='function'&&stamp===epoch)await cargarEstadoCaja();
     }
     if(stamp===epoch)huellaCaja=signature;
   }catch{
     if(stamp===epoch)notice('Falta actualizar la caja. Comprueba la comanda antes de repetir la operación.',true);
   }finally{recargando=false}
 }
 function reset(){
   epoch++;sequence++;operador='';last='';huellaCaja=null;offline=true;stopped=true;
   permiso(false);
   clearProof();if(panel.open)panel.close();
   list.replaceChildren();alertBox.replaceChildren();alertBox.hidden=true;
   counter.textContent='';btn.remove();alertBox.remove();panel.remove();
   sync.hidden=true;notice('');acknowledged.clear();announced.clear();saved.clear();uncertain.clear();vistasCancelacion.clear();
   if(audio){audio.close().catch(()=>{});audio=null}
   audioBtn.textContent='Activar sonido';audioBtn.setAttribute('aria-pressed','false');
   soundState.textContent='Para pedidos nuevos en esta pantalla';
 }
 function abrir(codigo){
   if(!sameUser()){reset();return}
   if(!permitido())return;
   if(!panel.open)panel.showModal();
   const focusOrder=()=>{
     if(!codigo||!panel.open)return;
     const item=[...list.children].find(el=>el.dataset.codigo===codigo);
     if(item)item.scrollIntoView({block:'start'});
     else if(!offline)notice('Este pedido ya no aparece entre los activos. Revisa la comanda en caja.',true);
   };
   focusOrder();update().then(focusOrder);
 }
 window.AgloPedidos=Object.freeze({abrir,permitido});
 btn.onclick=()=>abrir();
 refresh.onclick=update;
 function mount(){
   const user=current();
   if(operador&&user!==operador)reset();
   if(!user||btn.isConnected)return;
   const slot=document.getElementById('topbarPrintStationSlot')||document.getElementById('themeToggleBtn');
   if(!slot)return;
   operador=user;stopped=false;offline=true;permiso(false);
   slot.before(btn);bar.after(alertBox);document.body.append(panel);
   update();
 }
 function renew(){
   reset();
   if(!document.hidden)mount();
 }
 new MutationObserver(mount).observe(bar,{childList:true,subtree:true});
 mount();
 setInterval(()=>btn.isConnected?update():mount(),6500);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)btn.isConnected?update():mount()});
 window.addEventListener('offline',()=>{if(!stopped){sequence++;interrupted('network')}});
 window.addEventListener('online',update);
 window.addEventListener('pagehide',reset);
 window.addEventListener('pageshow',e=>{if(e.persisted)renew()});
 window.addEventListener('storage',()=>{if(current()!==operador)renew()});
 window.addEventListener('aglo-equipo',renew);
 document.addEventListener('click',e=>{if(e.target.closest?.('.btn-salir'))reset()},true);
 window.getSupabase?.()?.auth?.onAuthStateChange?.((event,session)=>{
   const uid=session?.user?.id||'';
   if(event==='INITIAL_SESSION'){terminal=uid;return}
   if(event==='SIGNED_OUT'){terminal='';reset();return}
   if(event==='SIGNED_IN'&&(stopped||uid!==terminal)){
     terminal=uid;reset();
     if(!document.hidden)setTimeout(mount,0);
   }
 });
})();
