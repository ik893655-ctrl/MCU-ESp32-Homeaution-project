let devices=[],currentStatus=null;
const $=id=>document.getElementById(id);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const fmt=x=>x?new Date(x).toLocaleString():'—';
async function api(url,opt){const r=await fetch(url,opt);let d={};try{d=await r.json()}catch{};if(!r.ok)throw new Error(d.error||'Request failed');return d}
async function init(){const me=await api('/api/me');if(!me.user)return location.href='/user-login.html';$('welcome').textContent=`Welcome, ${me.user.name}`;$('who').textContent=`@${me.user.username}`;const r=await api('/api/devices');devices=r.devices||[];$('device').innerHTML=devices.map(d=>`<option value="${d.id}">${esc(d.name)} · ${esc(d.device_type||'MCU')}</option>`).join('')||'<option value="">No device assigned</option>';if(devices.length){await loadDevice();setInterval(loadDevice,3000)}else{showEmpty()}}
function showEmpty(){$('deviceInfo').innerHTML='<div class="empty"><h2>No device assigned</h2><p class="muted">An Admin must assign an ESP32/ESP8266 or other microcontroller to your account before you can control loads.</p></div>';$('telemetry').innerHTML='';$('panel').innerHTML=''}
function sensorUI(t){return `<div class="sensor card"><span>🌡️ Room Temperature</span><b>${t?.temperature??'--'} °C</b></div><div class="sensor card"><span>💧 Humidity</span><b>${t?.humidity??'--'} %</b></div><div class="sensor card"><span>⚡ Voltage</span><b>${t?.voltage??'--'} V</b></div><div class="sensor card"><span>🔌 Current</span><b>${t?.current??'--'} A</b></div>`}
function countdown(s){if(!s||!s.enabled)return '';const start=new Date(s.started_at).getTime();const on=Number(s.on_minutes)*60000,off=Number(s.off_minutes)*60000,cycle=on+off;if(!cycle)return '';const pos=(Date.now()-start)%cycle;const left=s.phase==='on'?Math.max(0,Math.ceil((on-pos)/60000)):Math.max(0,Math.ceil((cycle-pos)/60000));return `${s.phase.toUpperCase()} · ${left} min left`}
async function loadDevice(){const id=Number($('device').value);if(!id)return showEmpty();try{const d=await api('/api/devices/'+id+'/status');currentStatus=d;$('deviceInfo').innerHTML=`<div class="sectionHead"><div><div class="eyebrow">${esc(d.device.device_type||'MICROCONTROLLER')}</div><h2>${esc(d.device.name)}</h2><p class="muted">Last seen: ${fmt(d.device.last_seen)}</p></div><span class="pill ${d.device.online?'online':'offline'}">${d.device.online?'ONLINE':'OFFLINE'}</span></div>`;$('telemetry').innerHTML=sensorUI(d.telemetry);renderPanel(d); }catch(e){$('panel').innerHTML=`<div class="card error">${esc(e.message)}</div>`}}
function renderPanel(d){const scheduleByRelay={};(d.schedules||[]).forEach(s=>scheduleByRelay[s.relay_no]=s);$('panel').innerHTML=`<section class="card"><div class="sectionHead"><div><div class="eyebrow">LIVE LOAD CONTROL</div><h2>My Controls</h2></div><span class="pill">Updates every 3 sec</span></div><div class="relay-grid">${d.relays.filter(x=>x.gpio!==null&&x.gpio!==undefined).map(x=>{const s=scheduleByRelay[x.relay_no];return `<div class="relay ${x.state?'active':''}"><div class="relayTop"><b>${esc(x.name||'Load '+x.relay_no)}</b><span class="pill ${x.state?'online':''}">${x.state?'ON':'OFF'}</span></div><div class="bigState ${x.state?'on':'off'}">${x.state?'ON':'OFF'}</div><button onclick="setRelay(${x.relay_no},${x.state?0:1})">${x.state?'⏹ Turn OFF':'▶ Turn ON'}</button><div class="scheduleBox"><label>ON minutes<input id="on${x.relay_no}" type="number" min="0" max="1440" placeholder="e.g. 10" value="${s?.on_minutes??''}"></label><label>OFF minutes<input id="off${x.relay_no}" type="number" min="0" max="1440" placeholder="e.g. 5" value="${s?.off_minutes??''}"></label><button class="secondary" onclick="addSchedule(${x.relay_no})">⏱ Save Auto Cycle</button>${s?`<div class="timerText">${s.enabled?'🔄 '+countdown(s):'⏸ Schedule disabled'}</div><button class="small secondary" onclick="toggleSchedule(${s.id},${s.enabled?0:1})">${s.enabled?'Pause Timer':'Resume Timer'}</button>`:''}</div></div>`}).join('')}</div></section><section class="card"><h2>Load Activity — কে কখন ON/OFF করেছে</h2><div id="activity" class="tableWrap"><p class="muted">Loading...</p></div></section>`;loadActivity()}
async function loadActivity(){const id=Number($('device').value);if(!id||!$('activity'))return;try{const d=await api('/api/devices/'+id+'/activity');$('activity').innerHTML=`<table><thead><tr><th>Time</th><th>Load</th><th>Action</th><th>By</th><th>Details</th></tr></thead><tbody>${d.activity.map(a=>`<tr><td>${fmt(a.created_at)}</td><td>${a.relay_no?'Load '+a.relay_no:'—'}</td><td>${esc(a.action)}</td><td>${esc(a.actor_name||'System')} ${a.actor_role?'('+esc(a.actor_role)+')':''}</td><td>${esc(a.details||'')}</td></tr>`).join('')||'<tr><td colspan="5">No activity yet</td></tr>'}</tbody></table>`}catch{} }
async function setRelay(relay,state){try{await api('/api/devices/'+$('device').value+'/relay',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({relay,state})});await loadDevice()}catch(e){alert(e.message)}}
async function addSchedule(relay){const on=Number($('on'+relay).value||0),off=Number($('off'+relay).value||0);try{await api('/api/devices/'+$('device').value+'/schedule',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({relay,on_minutes:on,off_minutes:off})});await loadDevice()}catch(e){alert(e.message)}}
async function toggleSchedule(id,enabled){try{await api('/api/devices/'+$('device').value+'/schedule/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:!!enabled})});await loadDevice()}catch(e){alert(e.message)}}
$('device').onchange=loadDevice;$('logout').onclick=async()=>{await fetch('/api/logout',{method:'POST'});location.href='/user-login.html'};let buttonConfig=[], gpioOptions=[];
async function loadBuilder(){
 const id=Number($('device').value); if(!id){$('builder').style.display='none';return;}
 $('builder').style.display='block';
 try{
  const d=await api('/api/devices/'+id+'/buttons'); buttonConfig=d.relays||[]; gpioOptions=d.availableGpios||[];
  renderBuilder();
 }catch(e){$('builderMsg').textContent=e.message;}
}
function renderBuilder(){
 const active=buttonConfig.filter(x=>x.gpio!==null && x.gpio!==undefined);
 const cards=active.map(b=>`
 <div class="relay builderRelay" data-slot="${b.relay_no}" style="border-top:4px solid ${esc(b.color||'#2563eb')}">
  <div class="relayTop"><b>${esc(b.name||'Button '+b.relay_no)}</b><span class="pill">GPIO ${b.gpio}</span></div>
  <label>Name<input class="bname" value="${esc(b.name||'Button '+b.relay_no)}"></label>
  <label>Icon<input class="bicon" value="${esc(b.icon||'⚡')}" maxlength="4"></label>
  <label>Color<input class="bcolor" type="color" value="${/^#[0-9a-fA-F]{6}$/.test(b.color||'')?b.color:'#2563eb'}"></label>
  <label>ESP32 GPIO<select class="bgpio"><option value="">Disabled</option>${gpioOptions.map(g=>`<option value="${g}" ${Number(b.gpio)===g?'selected':''}>GPIO ${g}</option>`).join('')}</select></label>
  <button class="small secondary" onclick="removeButton(${b.relay_no})">Remove Button</button>
 </div>`).join('');
 $('buttonBuilder').innerHTML=`<div class="inline builderTools"><button onclick="addButton()">＋ Add Button</button><span class="muted">${active.length}/16 buttons</span></div>${cards?`<div class="relay-grid">${cards}</div>`:`<div class="empty"><h3>No buttons yet</h3><p class="muted">＋ Add Button চাপুন। আপনার তৈরি করা button-ই শুধু এখানে এবং dashboard-এ থাকবে।</p></div>`}`;
}
function addButton(){
 const disabled=buttonConfig.find(x=>x.gpio===null||x.gpio===undefined);
 if(!disabled)return alert('Maximum 16 buttons already selected');
 const used=new Set(buttonConfig.filter(x=>x.gpio!=null).map(x=>Number(x.gpio)));
 const g=gpioOptions.find(x=>!used.has(x)); if(g===undefined)return alert('No free GPIO available');
 disabled.gpio=g; disabled.name='Load '+disabled.relay_no; disabled.icon='⚡'; disabled.color='#2563eb'; renderBuilder();
}
function removeButton(n){const b=buttonConfig.find(x=>Number(x.relay_no)===n);if(b){b.gpio=null;renderBuilder();}}
$('saveButtons').onclick=async()=>{
 const cards=[...document.querySelectorAll('.builderRelay')]; const buttons=[];
 for(const c of cards){const n=Number(c.dataset.slot),gpio=c.querySelector('.bgpio')?.value;if(!gpio)continue;
  buttons.push({relay_no:n,name:c.querySelector('.bname').value,icon:c.querySelector('.bicon').value,color:c.querySelector('.bcolor').value,gpio:Number(gpio)});
 }
 try{const d=await api('/api/devices/'+$('device').value+'/buttons',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({buttons})});buttonConfig=d.relays;renderBuilder();$('builderMsg').textContent=`Saved: ${buttons.length} buttons`;await loadDevice();}catch(e){$('builderMsg').textContent=e.message}
};
async function generateFirmware(){
 const id=Number($('device').value); if(!id)return;
 try{
  const d=await api('/api/devices/'+id+'/firmware/code');
  $('firmwareCard').style.display='block';
  $('firmwareMeta').textContent=`${d.device.name} · ${d.device.device_type||'ESP32'} · ${d.buttonCount} button · Server: ${d.serverUrl}`;
  $('firmwareCode').value=d.code;
  $('firmwareCard').scrollIntoView({behavior:'smooth',block:'start'});
 }catch(e){alert(e.message)}
}
$('downloadFirmware').onclick=generateFirmware;
$('copyFirmware').onclick=async()=>{try{await navigator.clipboard.writeText($('firmwareCode').value);$('copyFirmware').textContent='Copied ✓';setTimeout(()=>$('copyFirmware').textContent='Copy Code',1500)}catch{alert('Copy failed. Code box থেকে manually copy করুন.')}};
$('downloadFirmwareFile').onclick=()=>{const id=Number($('device').value);if(id)window.location='/api/devices/'+id+'/firmware'};
const oldInit=init;
init=async()=>{await oldInit(); $('device').addEventListener('change',loadBuilder); if(devices.length)await loadBuilder();};

init();
