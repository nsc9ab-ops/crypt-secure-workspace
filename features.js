/* Scott.F.N local document scanner and original ringtone studio. */
(() => {
  const encoder = new TextEncoder();
  const ringtoneFiles = new Map();
  let scanStream = null;
  let scanPages = [];

  views.pdfscan = 'PDF Scan';
  views.ringtones = 'Ringtones';
  views.arcade = 'Cyber Arcade';
  views.holographic = 'Starship Holographic HUD';
  views.notifications = 'Notifications & Bluetooth';
  views.youtube = 'YouTube';

  let youtubeVideoId = '';
  let youtubeLink = '';
  function parseYouTubeVideoId(value) {
    const raw = String(value || '').trim();
    if (/^[\w-]{11}$/.test(raw)) return raw;
    try {
      const url = new URL(raw);
      const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
      if (host === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] || '';
      if (!['youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) return '';
      const parts = url.pathname.split('/').filter(Boolean);
      if (url.pathname === '/watch') return url.searchParams.get('v') || '';
      if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) return parts[1] || '';
    } catch {}
    return '';
  }
  function youtubeView() {
    const player = youtubeVideoId ? '<div class="sfn-youtube-player"><iframe src="https://www.youtube.com/embed/'+encodeURIComponent(youtubeVideoId)+'?rel=0" title="YouTube video player" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>' : '<div class="sfn-youtube-placeholder">Paste a YouTube video link above to play it here.</div>';
    return '<div class="pagehead"><div><div class="eyebrow">VIDEO PLAYER</div><h1>YouTube</h1><p>Play videos using YouTube’s official embedded player.</p></div></div><section class="card sfn-youtube-card"><form id="sfnYouTubeForm" class="sfn-youtube-form"><label for="sfnYouTubeUrl">YouTube video link or ID</label><div><input id="sfnYouTubeUrl" type="text" inputmode="url" value="'+esc(youtubeLink)+'" placeholder="https://www.youtube.com/watch?v=…" autocomplete="url" required><button class="btn primary" type="submit">Play</button></div><p id="sfnYouTubeStatus" class="hint" role="status">Use YouTube’s player controls for playback and any downloads offered by YouTube.</p></form>'+player+'<p class="hint sfn-youtube-note">YouTube playback and ads are provided by YouTube. This app does not block ads or copy videos or music to device storage. Use YouTube’s own offline feature when available, or import media files you own through the app’s Files area.</p><p class="hint">The embedded player sends playback data to YouTube. Playing a video means you agree to the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube Terms of Service</a> and acknowledge the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a>.</p></section>';
  }

  const bluetoothServiceUuid = '7c8d0001-6c3f-4c3a-9b7a-53464e4e0001';
  const bluetoothCharacteristicUuid = '7c8d0002-6c3f-4c3a-9b7a-53464e4e0001';
  let bluetoothDevice = null;
  let bluetoothCharacteristic = null;
  function readBluetoothMessages() {
    try { return JSON.parse(localStorage.getItem('sfn-bluetooth-messages-v1') || '[]').slice(-100); } catch { return []; }
  }
  function saveBluetoothMessages() {
    try { localStorage.setItem('sfn-bluetooth-messages-v1', JSON.stringify(bluetoothMessages.slice(-100))); } catch {}
  }
  let bluetoothMessages = readBluetoothMessages();

  function readNotifications() {
    try { return JSON.parse(localStorage.getItem('sfn-notifications-v1') || '[]').slice(0, 50); } catch { return []; }
  }
  function saveNotifications(items) {
    try { localStorage.setItem('sfn-notifications-v1', JSON.stringify(items.slice(0, 50))); } catch {}
  }
  function addNotification(title, body, kind = 'message') {
    const item = {id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title, body, kind, time: new Date().toISOString(), read: false};
    const items = readNotifications(); items.unshift(item); saveNotifications(items);
    document.querySelector('.notification-icon')?.classList.add('has-update');
    if (state.view === 'notifications') appBridge.render();
  }
  window.addEventListener('sfn:notification', event => {
    const item = event.detail || {};
    addNotification(item.title || 'Scott.F.N update', item.body || 'You have a new update.', item.kind || 'message');
  });
  function notificationView() {
    const items = readNotifications();
      return '<div class="pagehead"><div><div class="eyebrow">SCOTT.F.N INBOX</div><h1>Notifications</h1><p>Messages, connection requests, and nearby Bluetooth chat.</p></div><button class="btn" data-notification="clear">Clear all</button></div>' +
      '<div class="sfn-notification-tabs" role="tablist"><button class="sfn-notification-tab active" type="button" data-notification-tab="messages">Messages <span>'+items.filter(x=>x.kind!=='bluetooth'&&!x.read).length+'</span></button><button class="sfn-notification-tab" type="button" data-notification-tab="bluetooth">Bluetooth chat</button></div>' +
      '<section class="sfn-notification-panel" data-notification-panel="messages"><div class="card"><div class="cardhead"><h2>Recent activity</h2><span class="tag">LIVE INBOX</span></div>' + (items.length ? items.map(item => '<article class="sfn-notification-row '+(item.read?'':'unread')+'" data-notification-id="'+esc(item.id)+'" tabindex="0" role="button"><span class="sfn-notification-icon">'+(item.kind==='call'?'☎':'✉')+'</span><div><strong>'+esc(item.title)+'</strong><p>'+esc(item.body)+'</p><small>'+esc(new Date(item.time).toLocaleString())+'</small></div></article>').join('') : '<div class="empty">No messages yet. New member messages and calls will appear here.</div>') + '</div></section>' +
      '<section class="sfn-notification-panel" data-notification-panel="bluetooth" hidden><div class="card sfn-bluetooth-card"><div class="cardhead"><h2>Bluetooth chat</h2><span class="tag" id="sfnBluetoothState">NOT CONNECTED</span></div><p class="hint">Connect to a nearby device exposing the Scott.F.N Bluetooth chat service. Messages use a local Bluetooth link and are not sent through Firebase.</p><div class="button-row"><button class="btn primary" data-bluetooth="connect">⌁ Connect nearby device</button><button class="btn" data-bluetooth="disconnect" disabled>Disconnect</button></div><div id="sfnBluetoothPeer" class="sfn-bluetooth-peer">No Bluetooth device connected.</div><div id="sfnBluetoothMessages" class="chatmessages sfn-bluetooth-messages"><div class="chatwelcome">Connect a nearby compatible Scott.F.N device to start chatting.</div></div><form class="composer" id="sfnBluetoothForm"><textarea id="sfnBluetoothInput" maxlength="1000" placeholder="Write a Bluetooth message…" required></textarea><button class="btn primary" type="submit">Send ↗</button></form><p id="sfnBluetoothStatus" class="hint" role="status">Bluetooth access is requested only after you tap Connect.</p></div></section>';
  }
  function bluetoothRenderMessages() {
    const box = document.querySelector('#sfnBluetoothMessages'); if (!box) return;
    box.innerHTML = bluetoothMessages.length ? bluetoothMessages.map(item => '<div class="bubble '+(item.own?'mine':'')+'">'+esc(item.text)+'<time>'+esc(new Date(item.time).toLocaleTimeString())+'</time></div>').join('') : '<div class="chatwelcome">No Bluetooth messages yet.</div>';
    box.scrollTop = box.scrollHeight;
  }
  async function connectBluetooth() {
    if (!navigator.bluetooth?.requestDevice) throw Error('Bluetooth chat is not available in this WebView. Use Chrome on Android or the Firebase chat in Members.');
    const device = await navigator.bluetooth.requestDevice({filters:[{services:[bluetoothServiceUuid]}], optionalServices:[bluetoothServiceUuid]});
    bluetoothDevice = device; device.addEventListener('gattserverdisconnected', disconnectBluetooth);
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(bluetoothServiceUuid);
    bluetoothCharacteristic = await service.getCharacteristic(bluetoothCharacteristicUuid);
    await bluetoothCharacteristic.startNotifications();
    bluetoothCharacteristic.addEventListener('characteristicvaluechanged', event => {
      const text = new TextDecoder().decode(event.target.value).slice(0, 1000); if (!text) return;
      bluetoothMessages.push({text, own:false, time:Date.now()}); saveBluetoothMessages(); bluetoothRenderMessages(); addNotification('Bluetooth message', text, 'bluetooth');
    });
    document.querySelector('#sfnBluetoothState')?.replaceChildren(document.createTextNode('CONNECTED'));
    const peer = document.querySelector('#sfnBluetoothPeer'); if (peer) peer.textContent = device.name || 'Nearby Scott.F.N device';
    document.querySelector('[data-bluetooth="disconnect"]')?.removeAttribute('disabled');
    document.querySelector('#sfnBluetoothStatus')?.replaceChildren(document.createTextNode('Connected over Bluetooth.'));
  }
  function disconnectBluetooth() {
    try { if (bluetoothDevice?.gatt?.connected) bluetoothDevice.gatt.disconnect(); } catch {}
    bluetoothCharacteristic = null; bluetoothDevice = null;
    document.querySelector('#sfnBluetoothState')?.replaceChildren(document.createTextNode('NOT CONNECTED'));
    const peer = document.querySelector('#sfnBluetoothPeer'); if (peer) peer.textContent = 'No Bluetooth device connected.';
    document.querySelector('[data-bluetooth="disconnect"]')?.setAttribute('disabled', '');
    document.querySelector('#sfnBluetoothStatus')?.replaceChildren(document.createTextNode('Bluetooth disconnected.'));
  }
  async function sendBluetoothMessage() {
    const input = document.querySelector('#sfnBluetoothInput'), text = input?.value.trim(); if (!text) return;
    if (!bluetoothCharacteristic) throw Error('Connect a nearby Bluetooth device first.');
    const payload = new TextEncoder().encode(text);
    if (bluetoothCharacteristic.writeValueWithResponse) await bluetoothCharacteristic.writeValueWithResponse(payload);
    else await bluetoothCharacteristic.writeValue(payload);
    bluetoothMessages.push({text, own:true, time:Date.now()}); saveBluetoothMessages(); input.value = ''; bluetoothRenderMessages();
  }

  const nav = document.querySelector('#sfnBottomNav');
  // Keep the bottom bar focused on core navigation. Tools and games live in
  // the authenticated LIFEKEEP workspace instead of taking permanent slots.
  nav?.querySelector('[data-page="inventory"]')?.remove();
  nav?.querySelector('[data-page="messages"]')?.remove();

  function installFuturisticClock() {
    const mount = document.querySelector('#sfnClockMount');
    if (!mount || document.querySelector('#sfnFuturisticClock')) return;
    const clock = document.createElement('section');
    clock.id = 'sfnFuturisticClock';
    clock.className = 'sfn-clock-widget';
    clock.setAttribute('aria-label', 'Current time and date');
    clock.innerHTML = '<div class="sfn-clock-face" aria-hidden="true"><div class="sfn-clock-ticks"></div><span class="sfn-clock-hand sfn-hour"></span><span class="sfn-clock-hand sfn-minute"></span><span class="sfn-clock-hand sfn-second"></span><i class="sfn-clock-pin"></i></div><div class="sfn-clock-readout"><strong class="sfn-clock-time">--:--:--</strong><span class="sfn-clock-date">Loading date</span><div class="sfn-clock-alarm-row"><input class="sfn-clock-alarm-input" type="time" aria-label="Alarm time"><button class="sfn-clock-alarm-button" type="button">SET ALARM</button><button class="sfn-clock-ring-button" type="button">CHOOSE RING</button><input class="sfn-clock-ring-input" type="file" accept="audio/*" hidden></div><span class="sfn-clock-alarm-status">Alarm off</span></div>';
    const ticks = clock.querySelector('.sfn-clock-ticks');
    for (let index = 0; index < 12; index += 1) {
      const tick = document.createElement('b');
      tick.style.transform = `rotate(${index * 30}deg)`;
      ticks.appendChild(tick);
    }
    mount.appendChild(clock);
    const hour = clock.querySelector('.sfn-hour');
    const minute = clock.querySelector('.sfn-minute');
    const second = clock.querySelector('.sfn-second');
    const timeReadout = clock.querySelector('.sfn-clock-time');
    const dateReadout = clock.querySelector('.sfn-clock-date');
    const alarmInput = clock.querySelector('.sfn-clock-alarm-input');
    const alarmButton = clock.querySelector('.sfn-clock-alarm-button');
    const ringButton = clock.querySelector('.sfn-clock-ring-button');
    const ringInput = clock.querySelector('.sfn-clock-ring-input');
    const alarmStatus = clock.querySelector('.sfn-clock-alarm-status');
    let alarm = localStorage.getItem('sfn-clock-alarm') || '';
    let alarmTriggered = localStorage.getItem('sfn-clock-alarm-fired') || '';
    alarmInput.value = alarm;
    let ringData = localStorage.getItem('sfn-clock-ringtone') || '';
    let ringName = localStorage.getItem('sfn-clock-ringtone-name') || '';
    const syncRing = () => { ringButton.textContent = ringName ? `RING: ${ringName.slice(0, 13)}` : 'CHOOSE RING'; };
    ringButton.addEventListener('click', () => ringInput.click());
    ringInput.addEventListener('change', () => {
      const file = ringInput.files?.[0];
      if (!file || !file.type.startsWith('audio/')) return;
      if (file.size > 3 * 1024 * 1024) return toast('Choose an audio file under 3 MB for the alarm ring.');
      const reader = new FileReader();
      reader.onload = () => { ringData = String(reader.result); ringName = file.name; localStorage.setItem('sfn-clock-ringtone', ringData); localStorage.setItem('sfn-clock-ringtone-name', ringName); syncRing(); toast('Alarm ring saved on this device.'); };
      reader.readAsDataURL(file);
    });
    const playRing = () => {
      if (ringData) { const audio = new Audio(ringData); audio.volume = .85; audio.play().catch(() => {}); }
      if (navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 250]);
    };
    const syncAlarm = () => {
      alarmStatus.textContent = alarm ? `Alarm ${alarm}` : 'Alarm off';
      alarmButton.textContent = alarm ? 'CLEAR' : 'SET ALARM';
      clock.classList.toggle('sfn-alarm-set', Boolean(alarm));
    };
    alarmButton.addEventListener('click', () => {
      alarm = alarm ? '' : alarmInput.value;
      if (alarm) localStorage.setItem('sfn-clock-alarm', alarm); else localStorage.removeItem('sfn-clock-alarm');
      alarmTriggered = '';
      syncAlarm();
    });
    let lastTap = 0;
    const toggleAlarmPanel = () => { const open = !clock.classList.contains('sfn-clock-alarm-open'); clock.classList.toggle('sfn-clock-alarm-open', open); clock.setAttribute('aria-expanded', String(open)); if (open) alarmInput.focus({preventScroll:true}); };
    clock.addEventListener('dblclick', event => { if (event.target.closest('input,button')) return; toggleAlarmPanel(); });
    clock.addEventListener('pointerup', event => { if (event.target.closest('input,button')) return; const now = performance.now(); if (now - lastTap < 360) toggleAlarmPanel(); lastTap = now; });
    const update = () => {
      const now = new Date();
      const seconds = now.getSeconds() + now.getMilliseconds() / 1000;
      const minutes = now.getMinutes() + seconds / 60;
      const hours = (now.getHours() % 12) + minutes / 60;
      hour.style.transform = `translateX(-50%) rotate(${hours * 30}deg)`;
      minute.style.transform = `translateX(-50%) rotate(${minutes * 6}deg)`;
      second.style.transform = `translateX(-50%) rotate(${seconds * 6}deg)`;
      timeReadout.textContent = now.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'});
      dateReadout.textContent = now.toLocaleDateString([], {weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'}).toUpperCase();
      const minuteKey = `${now.toISOString().slice(0, 10)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (alarm && minuteKey.endsWith(alarm) && alarmTriggered !== minuteKey) {
        alarmTriggered = minuteKey;
        clock.classList.add('sfn-alarm-ringing');
        alarmStatus.textContent = `ALARM ${alarm} · NOW`;
        playRing();
        window.setTimeout(() => clock.classList.remove('sfn-alarm-ringing'), 7000);
      }
    };
    update();
    syncAlarm();
    syncRing();
    clock._sfnTimer = window.setInterval(update, 250);
  }

  function installProfilePhotoPicker() {
    const profileButton = document.querySelector('.top-actions [data-action="profile"]');
    const topActions = document.querySelector('.top-actions');
    if (!profileButton || !topActions || document.querySelector('#sfnProfilePhotoInput')) return;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true; input.id = 'sfnProfilePhotoInput';
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'topicon sfn-photo-button'; edit.title = 'Change profile picture';
    edit.setAttribute('aria-label', 'Change profile picture'); edit.textContent = '📷';
    edit.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; input.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) return toast('Choose an image for your profile picture.');
      if (file.size > 12 * 1024 * 1024) return toast('Choose a photo smaller than 12 MB.');
      try {
        const source = await new Promise((resolve, reject) => {
          const reader = new FileReader(); reader.onerror = () => reject(Error('Could not read that photo.'));
          reader.onload = () => { const image = new Image(); image.onerror = () => reject(Error('That image could not be opened.')); image.onload = () => resolve(image); image.src = String(reader.result); };
          reader.readAsDataURL(file);
        });
        const size = 256, side = Math.min(source.naturalWidth, source.naturalHeight);
        const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
        canvas.getContext('2d').drawImage(source, (source.naturalWidth-side)/2, (source.naturalHeight-side)/2, side, side, 0, 0, size, size);
        const photo = canvas.toDataURL('image/jpeg', .82);
        localStorage.setItem('sfn-profile-photo-v1', photo);
        applyProfilePhoto(photo); toast('Profile picture updated on this device.');
      } catch (error) { toast(error.message || 'Could not update the profile picture.'); }
    });
    topActions.insertBefore(edit, profileButton); topActions.append(input);
    const saved = localStorage.getItem('sfn-profile-photo-v1'); if (saved) applyProfilePhoto(saved);
  }
  function applyProfilePhoto(photo) {
    document.querySelectorAll('.profile-dot').forEach(dot => {
      dot.textContent = photo ? '' : 'SF';
      dot.style.backgroundImage = photo ? `url("${photo}")` : '';
      dot.classList.toggle('has-profile-photo', !!photo);
      dot.setAttribute('aria-label', photo ? 'Profile picture' : 'Scott.F.N profile');
    });
  }

  installProfilePhotoPicker();
  installFuturisticClock();
  // The authenticated shell is created after this enhancement script loads.
  // Retry after each render so the clock is present when the workspace opens.
  window.addEventListener('sfn:render', () => {
    installFuturisticClock();
    const banner = document.querySelector('.call-banner');
    if (banner && localStorage.getItem('sfn-private-call-registered') === '1') banner.remove();
  });
  window.addEventListener('sfn:unlocked', () => window.setTimeout(installFuturisticClock, 0));
  window.addEventListener('sfn:member-registered', () => document.querySelector('.call-banner')?.remove());
  const clockStyle = document.createElement('style');
  clockStyle.textContent = '.topbar{flex-wrap:wrap}.sfn-clock-widget{flex:0 1 auto;display:flex;align-items:center;gap:14px;min-width:250px;margin:0 18px;padding:10px 14px;border:1px solid #168d61;border-radius:16px;background:linear-gradient(145deg,#061f18,#03110e);box-shadow:0 0 18px #00ff6230,inset 0 0 12px #00ff6212;overflow:hidden}.sfn-clock-face{position:relative;flex:0 0 64px;width:64px;height:64px;border:2px solid #50f0b4;border-radius:50%;background:radial-gradient(circle,#123e30 0 44%,#061712 45%);box-shadow:0 0 14px #21e69466}.sfn-clock-ticks,.sfn-clock-ticks b{position:absolute;inset:0}.sfn-clock-ticks b:after{content:"";position:absolute;left:50%;top:3px;width:2px;height:7px;background:#96ffda;transform:translateX(-50%);transform-origin:50% 29px}.sfn-clock-hand{position:absolute;left:50%;bottom:50%;width:2px;border-radius:2px;transform-origin:50% 100%;transform:translateX(-50%) rotate(0deg)}.sfn-hour{height:17px;width:4px;background:#d6fff0}.sfn-minute{height:24px;width:3px;background:#6dffc2}.sfn-second{height:27px;background:#ffcf67;box-shadow:0 0 7px #ffcf67}.sfn-clock-pin{position:absolute;left:50%;top:50%;width:7px;height:7px;border-radius:50%;background:#fff;transform:translate(-50%,-50%);box-shadow:0 0 7px #fff}.sfn-clock-readout{display:grid;gap:3px;min-width:150px}.sfn-clock-time{font:800 16px var(--mono);letter-spacing:.08em;color:#d4ffed;white-space:nowrap}.sfn-clock-date{font:9px var(--mono);letter-spacing:.06em;color:#6fe6b4;white-space:nowrap}.sfn-clock-alarm-row{display:flex;gap:5px;align-items:center;margin-top:3px}.sfn-clock-alarm-input{width:82px;padding:4px 5px;border:1px solid #236c50;border-radius:5px;background:#071914;color:#d4ffed;font:10px var(--mono)}.sfn-clock-alarm-button{padding:5px 7px;border:1px solid #2b8d69;border-radius:5px;background:#0c3427;color:#9affd4;font:700 8px var(--mono);cursor:pointer}.sfn-clock-alarm-status{font:8px var(--mono);color:#7fa89a;white-space:nowrap}.sfn-clock-widget.sfn-alarm-set .sfn-clock-alarm-status{color:#f8d477}.sfn-clock-widget.sfn-alarm-ringing{border-color:#ffd166;box-shadow:0 0 30px #ffd16699,inset 0 0 18px #ffd16633}.sfn-clock-widget:hover{border-color:#55ffc0;box-shadow:0 0 24px #00ff6255,inset 0 0 12px #00ff6220}@media(max-width:1050px){.sfn-clock-widget{min-width:220px;margin:0 10px;padding:8px 10px;gap:9px}.sfn-clock-face{flex-basis:54px;width:54px;height:54px}.sfn-clock-readout{min-width:122px}.sfn-clock-time{font-size:13px}}@media(max-width:760px){.topbar{height:auto;min-height:58px;padding-bottom:8px}.sfn-clock-widget{order:3;flex-basis:100%;min-width:0;margin:4px 0 0;padding:7px 9px;justify-content:center}.sfn-clock-face{flex-basis:48px;width:48px;height:48px}.sfn-clock-readout{min-width:150px}.sfn-clock-time{font-size:13px}}';
  document.head.appendChild(clockStyle);
  const clockMountStyle = document.createElement('style');
  clockMountStyle.textContent = '.sfn-clock-mount{order:3!important;flex:1 0 100%!important;width:100%;min-width:0;display:flex}.sfn-clock-mount .sfn-clock-widget{flex:1 0 100%!important;width:100%;margin:8px 0 4px!important}';
  document.head.appendChild(clockMountStyle);
  const clockLayoutStyle = document.createElement('style');
  clockLayoutStyle.textContent = '.shell>main{grid-template-rows:auto 1fr!important}.shell main .topbar{height:auto!important;min-height:72px}@media(max-width:760px){.shell main .topbar{min-height:0;padding-bottom:8px}}';
  document.head.appendChild(clockLayoutStyle);
  const clockDisplayStyle = document.createElement('style');
  clockDisplayStyle.textContent = '.sfn-clock-widget{order:3!important;flex:1 0 100%!important;width:100%;min-height:100px;margin:8px 0 4px!important;padding:12px 20px!important;justify-content:flex-start;border-radius:18px!important;background:linear-gradient(105deg,#041812,#08291f 52%,#061923)!important;box-shadow:0 0 0 1px #57ffbf22,0 0 24px #00ff6230,inset 0 0 25px #00ff6212!important}.sfn-clock-face{flex-basis:76px!important;width:76px!important;height:76px!important}.sfn-clock-ticks b:after{transform-origin:50% 35px}.sfn-hour{height:21px}.sfn-minute{height:29px}.sfn-second{height:33px}.sfn-clock-readout{grid-template-columns:auto 1fr;align-items:center;column-gap:12px;min-width:0;flex:1}.sfn-clock-time{font-size:22px!important;letter-spacing:.1em}.sfn-clock-date{font-size:11px!important}.sfn-clock-alarm-row{grid-column:2}.sfn-clock-alarm-status{grid-column:2;font-size:9px}.sfn-clock-alarm-input{width:112px;padding:7px 8px;font-size:12px}.sfn-clock-alarm-button{padding:7px 11px;font-size:9px}@media(max-width:760px){.sfn-clock-widget{min-height:94px;padding:10px 12px!important;gap:12px}.sfn-clock-face{flex-basis:68px!important;width:68px!important;height:68px!important}.sfn-clock-time{font-size:20px!important}.sfn-clock-readout{grid-template-columns:1fr;gap:4px}.sfn-clock-alarm-row,.sfn-clock-alarm-status{grid-column:1}}';
  document.head.appendChild(clockDisplayStyle);
  const settingTabsStyle = document.createElement('style');
  settingTabsStyle.textContent = '.sfn-setting-tabs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px;margin:0 0 14px;padding:12px;border:1px solid #38d9bb66;border-radius:20px;background:linear-gradient(120deg,#06161b,#0a2522 55%,#091627);box-shadow:inset 0 0 28px #32e2c00b,0 10px 32px #0005}.sfn-setting-tab{position:relative;display:flex;min-width:0;min-height:78px;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:7px 3px;border:1px solid transparent;border-radius:14px;background:transparent;color:#93b9b6;font:700 10px var(--mono);cursor:pointer;transition:color .2s ease,background .2s ease,border-color .2s ease,transform .2s ease}.sfn-setting-tab:hover,.sfn-setting-tab.active{color:#dffff6;background:linear-gradient(155deg,#123b34,#0b252d);border-color:#53edc388;box-shadow:0 0 19px #30e9c025,inset 0 0 14px #45f6c512;transform:translateY(-2px)}.sfn-setting-orb{position:relative;isolation:isolate;display:grid;place-items:center;width:50px;height:34px;border:1px solid #45e8c5aa;border-radius:26px 26px 10px 10px;background:linear-gradient(180deg,#143e3c,#071923 75%);color:#a4ffe9;font-size:18px;box-shadow:0 0 13px #35edc633,inset 0 0 12px #6affde24;overflow:hidden}.sfn-setting-orb:before{content:"";position:absolute;z-index:-1;left:5px;right:5px;top:4px;height:19px;border:1px solid #88ffe844;border-bottom:0;border-radius:28px 28px 0 0;background:linear-gradient(180deg,#54ffd525,transparent);box-shadow:0 -2px 10px #53ffe044}.sfn-setting-tab.active .sfn-setting-orb{border-color:#a4ffe9;color:#f2fffc;box-shadow:0 0 22px #39f9ce88,inset 0 0 16px #61ffdc44;animation:sfnSettingTabGlow 2.7s ease-in-out infinite}.settings-dashboard>.setting-card[hidden]{display:none!important}@keyframes sfnSettingTabGlow{50%{filter:brightness(1.24);transform:translateY(-1px)}}@media(max-width:760px){.sfn-setting-tabs{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;padding:8px;border-radius:18px}.sfn-setting-tab{min-height:67px;font-size:9px}.sfn-setting-orb{width:45px;height:30px;font-size:16px}}@media(prefers-reduced-motion:reduce){.sfn-setting-tab,.sfn-setting-tab.active .sfn-setting-orb{transition:none;animation:none}}body.reduce-motion .sfn-setting-tab,body.reduce-motion .sfn-setting-tab.active .sfn-setting-orb{transition:none;animation:none!important}';
  document.head.appendChild(settingTabsStyle);

  const rail = document.querySelector('#railnav');
  if (rail && !rail.querySelector('[data-view="ringtones"]')) {
    const button = document.createElement('button');
    button.className = 'navbtn'; button.dataset.action = 'navigate'; button.dataset.view = 'ringtones';
    button.title = 'Ringtones'; button.setAttribute('aria-label', 'Ringtones');
    button.innerHTML = '<span class="glyph">♫</span>';
    rail.insertBefore(button, rail.querySelector('[data-view="appearance"]') || null);
  }

  if (rail && !rail.querySelector('[data-view="arcade"]')) {
    const button = document.createElement('button');
    button.className = 'navbtn'; button.dataset.action = 'navigate'; button.dataset.view = 'arcade';
    button.title = 'Cyber Arcade'; button.setAttribute('aria-label', 'Cyber Arcade');
    button.innerHTML = '<span class="glyph">✦</span>';
    rail.insertBefore(button, rail.querySelector('[data-view="appearance"]') || null);
  }

  if (rail && !rail.querySelector('[data-view="holographic"]')) {
    const button = document.createElement('button');
    button.className = 'navbtn'; button.dataset.action = 'navigate'; button.dataset.view = 'holographic';
    button.title = 'Starship Holographic HUD'; button.setAttribute('aria-label', 'Open Starship Holographic HUD');
    button.innerHTML = '<span class="glyph">✧</span>';
    rail.insertBefore(button, rail.querySelector('[data-view="appearance"]') || null);
  }

  if (rail && !rail.querySelector('[data-view="youtube"]')) {
    const button = document.createElement('button');
    button.className = 'navbtn'; button.dataset.action = 'navigate'; button.dataset.view = 'youtube';
    button.title = 'YouTube'; button.setAttribute('aria-label', 'YouTube');
    button.innerHTML = '<span class="glyph">▶</span>';
    rail.insertBefore(button, rail.querySelector('[data-view="appearance"]') || null);
  }

  function installArcadeBottomNav() {
    if (!nav || nav.querySelector('[data-page="arcade"]')) return;
    const button = document.createElement('button');
    button.className = 'sfn-nav-item'; button.dataset.page = 'arcade'; button.type = 'button';
    button.setAttribute('aria-label', 'Cyber Arcade');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8h12a4 4 0 0 1 3.8 5l-1 3a2 2 0 0 1-3.2 1l-2.3-1.8H8.7L6.4 17a2 2 0 0 1-3.2-1l-1-3A4 4 0 0 1 6 8Z"></path><path d="M7 11v4M5 13h4M16 12h.01M19 14h.01"></path></svg><span>Arcade</span>';
    const cycle = nav.querySelector('[data-page="cycle"]');
    (cycle || nav.querySelector('[data-page="calendar"]'))?.after(button);
    button.addEventListener('click', () => window.dispatchEvent(new CustomEvent('sfn:navigate', {detail:{page:'arcade'}})));
  }
  installArcadeBottomNav();

  function installHolographicBottomNav() {
    if (!nav || nav.querySelector('[data-page="holographic"]')) return;
    const button = document.createElement('button');
    button.className = 'sfn-nav-item'; button.dataset.page = 'holographic'; button.type = 'button';
    button.setAttribute('aria-label', 'Starship Holographic HUD');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3.5 7v10l8.5 5 8.5-5V7L12 2Z"></path><path d="m3.8 7.2 8.2 4.9 8.2-4.9M12 12v10"></path><path d="m8 5 8 5"></path></svg><span>Holographic</span>';
    nav.querySelector('[data-page="arcade"]')?.after(button);
    button.addEventListener('click', () => navigate('holographic'));
  }
  installHolographicBottomNav();

  function installNotificationBottomNav() {
    if (!nav || nav.querySelector('[data-page="notifications"]')) return;
    const button = document.createElement('button');
    button.className = 'sfn-nav-item'; button.dataset.page = 'notifications'; button.type = 'button';
    button.setAttribute('aria-label', 'Notifications and Bluetooth chat');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-7-3-9"></path><path d="M10 21h4"></path></svg><span>Alerts</span>';
    nav.querySelector('[data-page="home"]')?.after(button);
    button.addEventListener('click', () => window.dispatchEvent(new CustomEvent('sfn:navigate', {detail:{page:'notifications'}})));
  }
  installNotificationBottomNav();

  function installYouTubeBottomNav() {
    if (!nav || nav.querySelector('[data-page="youtube"]')) return;
    const button = document.createElement('button');
    button.className = 'sfn-nav-item'; button.dataset.page = 'youtube'; button.type = 'button';
    button.setAttribute('aria-label', 'YouTube');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4"></rect><path d="m10 9 5 3-5 3z"></path></svg><span>YouTube</span>';
    nav.querySelector('[data-page="notifications"]')?.after(button);
    button.addEventListener('click', () => window.dispatchEvent(new CustomEvent('sfn:navigate', {detail:{page:'youtube'}})));
  }
  installYouTubeBottomNav();

  function addHomeShortcut() {
    const grid = document.querySelector('.home-quickgrid');
    if (grid && !grid.querySelector('[data-feature="ringtones"]')) {
      grid.insertAdjacentHTML('beforeend', '<button class="quick home-quick" data-feature="ringtones"><span class="quickglyph">♫</span><span><strong>Ringtones</strong><small>Preview and save ten original tones</small></span></button>');
    }
    if (grid && !grid.querySelector('[data-feature="arcade"]')) {
      grid.insertAdjacentHTML('beforeend', '<button class="quick home-quick" data-feature="arcade"><span class="quickglyph">✦</span><span><strong>Cyber Arcade</strong><small>Play Cyber Serpent and Void Interceptor</small></span></button>');
    }
    if (grid && !grid.querySelector('[data-feature="holographic"]')) {
      grid.insertAdjacentHTML('beforeend', '<button class="quick home-quick" data-feature="holographic"><span class="quickglyph">✧</span><span><strong>Starship Holographic HUD</strong><small>Open the UEF Hyperion command dashboard</small></span></button>');
    }
  }

  function addHomeGames() {
    const panel = document.querySelector('#panel');
    if (state.view !== 'home' || !panel || panel.querySelector('.home-games')) return;
    const section = document.createElement('section');
    section.className = 'home-games';
    section.innerHTML = '<div class="side-title">Workspace · all games & holographic dashboard</div><div class="quickgrid">' +
      '<a class="quick" data-game-link="kenya-highway-pro" href="./games/kenya-highway-pro.html"><span class="quickglyph">🚛</span><strong>Kenya Highway PRO</strong><small>Realistic truck driving and tilt controls</small></a>' +
      '<a class="quick" data-game-link="nexus-v" href="./games/nexus-v-quantum-party-matrix.html"><span class="quickglyph">⚛</span><strong>NEXUS-V Party Matrix</strong><small>Quantum word and party game</small></a>' +
      '<a class="quick" data-game-link="aurora-dash" href="./games/aurora-dash.html"><span class="quickglyph">🌌</span><strong>Aurora Dash</strong><small>Race the light stream and dodge star gates</small></a>' +
      '<a class="quick" data-game-link="void-miner" href="./games/void-miner.html"><span class="quickglyph">⛏</span><strong>Void Miner</strong><small>Harvest crystals in the deep dark</small></a>' +
      '<a class="quick" data-game-link="quantum-orbit" href="./games/quantum-orbit.html"><span class="quickglyph">◉</span><strong>Quantum Orbit</strong><small>Protect a planet from rogue particles</small></a>' +
      '<a class="quick" data-game-link="neon-memory" href="./games/neon-memory.html"><span class="quickglyph">✦</span><strong>Neon Memory</strong><small>Decode a growing alien signal</small></a>' +
      '<a class="quick" data-game-link="cyber-arcade-twin-system" href="./games/cyber-arcade-twin-system.html"><span class="quickglyph">🕹</span><strong>Neon Nexus Twin-System</strong><small>Cyber Serpent and Void Interceptor</small></a>' +
      '<button class="quick" data-feature="holographic"><span class="quickglyph">✧</span><strong>Starship Holographic HUD</strong><small>Open the UEF Hyperion command dashboard</small></button>' +
      '<button class="quick" data-feature="arcade"><span class="quickglyph">✦</span><strong>Cyber Arcade</strong><small>Cyber Serpent and Void Interceptor</small></button>' +
      '</div>';
    panel.appendChild(section);
  }

  function addWorkspaceTools() {
    const panel = document.querySelector('#panel');
    if (state.view !== 'lifekeep' || !panel || panel.querySelector('.workspace-tools')) return;
    panel.querySelectorAll('.quick').forEach(item => {
      if (item.querySelector('strong')?.textContent.trim() === 'Smart shopping') item.remove();
    });
    const section = document.createElement('section');
    section.className = 'workspace-tools';
    section.innerHTML = '<div class="side-title">Workspace tools & games</div><div class="quickgrid">' +
      '<button class="quick" data-action="navigate:inventory"><span class="quickglyph">▤</span><strong>Inventory</strong><small>Track household stock and essentials</small></button>' +
      '<button class="quick" data-action="navigate:pdfscan"><span class="quickglyph">▧</span><strong>PDF Scanner</strong><small>Capture pages and save a PDF locally</small></button>' +
      '<a class="quick" href="./games/kenya-highway-pro.html"><span class="quickglyph">🚛</span><strong>Kenya Highway PRO</strong><small>Realistic truck driving and tilt controls</small></a>' +
      '<a class="quick" href="./games/nexus-v-quantum-party-matrix.html"><span class="quickglyph">⚛</span><strong>NEXUS-V Party Matrix</strong><small>Quantum word and party game</small></a>' +
      '<button class="quick" data-feature="arcade"><span class="quickglyph">✦</span><strong>Cyber Arcade</strong><small>Play Cyber Serpent and Void Interceptor</small></button>' +
      '</div>';
    panel.appendChild(section);
  }

  const oldRender = render;
  render = function () {
    oldRender();
    if (state.view === 'appearance') installSettingsTabs();
    if (state.view === 'pdfscan') { document.querySelector('#panel').innerHTML = pdfScanView(); renderPageList(); }
    if (state.view === 'ringtones') document.querySelector('#panel').innerHTML = ringtoneView();
    if (state.view === 'arcade') document.querySelector('#panel').innerHTML = arcadeView();
    if (state.view === 'holographic') document.querySelector('#panel').innerHTML = '<section class="sfn-holographic-view"><iframe title="Starship Holographic HUD" src="./games/starship-holographic-hud.html" allow="fullscreen; clipboard-write" loading="eager"></iframe></section>';
    if (state.view === 'notifications') document.querySelector('#panel').innerHTML = notificationView();
    if (state.view === 'youtube') document.querySelector('#panel').innerHTML = youtubeView();
    if (state.view === 'home') addHomeShortcut();
    addHomeGames();
    addWorkspaceTools();
    document.querySelectorAll('.home-quickgrid [data-game-link]').forEach(item => item.remove());
    installArcadeBottomNav();
    installHolographicBottomNav();
    installNotificationBottomNav();
    installYouTubeBottomNav();
    updateBottomNav();
    if (state.view === 'notifications') bluetoothRenderMessages();
  };

  const focusNavigationStyle = document.createElement('style');
  focusNavigationStyle.textContent = `
    body.sfn-focus-view:not(.sfn-nav-open) #rail,
    body.sfn-focus-view:not(.sfn-nav-open) .sidepanel,
    body.sfn-focus-view:not(.sfn-nav-open) .sfn-bottom-nav { display: none !important; }
    body.sfn-focus-view:not(.sfn-nav-open) .shell { grid-template-columns: minmax(0, 1fr) !important; }
    .sfn-nav-reveal { position: fixed; z-index: 10000; right: 14px; bottom: max(14px, env(safe-area-inset-bottom)); width: 42px; height: 42px; display: grid; place-items: center; border: 1px solid #377c70; border-radius: 50%; background: #0c1d1c; color: #cffff0; box-shadow: 0 4px 18px #0008; font-size: 19px; cursor: pointer; }
    .sfn-nav-reveal[hidden] { display: none !important; }
    @media (min-width: 761px) { .sfn-nav-reveal { right: 20px; bottom: 20px; } }
  `;
  document.head.append(focusNavigationStyle);
  const navigationSizeStyle = document.createElement('style');
  navigationSizeStyle.textContent = '.sfn-bottom-nav{height:100px;padding:8px 10px;gap:6px;overflow-x:auto;justify-content:flex-start;scrollbar-width:none}.sfn-bottom-nav::-webkit-scrollbar{display:none}.sfn-nav-item{flex:0 0 clamp(68px,15vw,112px);min-height:82px;padding:10px 8px;gap:8px;font-size:11px;font-weight:700;letter-spacing:.02em}.sfn-nav-item svg{width:30px;height:30px;stroke-width:1.8}.sfn-nav-item span{white-space:nowrap}.sfn-nav-item.active{transform:translateY(-2px);box-shadow:0 0 22px #35f6ae33,inset 0 0 18px #35f6ae13}.sfn-notification-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 14px;padding:8px;border:1px solid #2e5f50;border-radius:18px;background:#091b19}.sfn-notification-tab{min-height:54px;border:1px solid transparent;border-radius:13px;background:transparent;color:#9ab9af;font-weight:800;cursor:pointer}.sfn-notification-tab.active{background:#123c30;border-color:#59eeb8;color:#eafff5}.sfn-notification-tab span{display:inline-grid;place-items:center;min-width:23px;height:23px;margin-left:5px;border-radius:99px;background:#e4b95a;color:#172116;font-size:10px}.sfn-notification-row{display:flex;gap:12px;padding:14px 0;border-bottom:1px solid #1b3635}.sfn-notification-row:last-child{border-bottom:0}.sfn-notification-row.unread{background:#0e2c25;border-radius:12px;padding:14px}.sfn-notification-icon{width:42px;height:42px;display:grid;place-items:center;flex:none;border:1px solid #358365;border-radius:14px;background:#10352a;color:#75f3c0;font-size:20px}.sfn-notification-row strong,.sfn-notification-row p,.sfn-notification-row small{display:block}.sfn-notification-row p{margin:5px 0;color:#a8bfba;font-size:11px;line-height:1.45}.sfn-notification-row small{color:#75928e;font:9px var(--mono)}.sfn-bluetooth-card{min-height:520px}.sfn-bluetooth-peer{margin:14px 0;padding:11px;border:1px solid #2d584b;border-radius:11px;color:#9fe9c6;font:10px var(--mono);background:#0b211b}.sfn-bluetooth-messages{min-height:260px;height:clamp(260px,48vh,520px)}@media(max-width:760px){.sfn-bottom-nav{left:8px;right:8px;height:94px;border-radius:27px}.sfn-nav-item{flex-basis:70px;min-height:76px;font-size:10px}.sfn-nav-item svg{width:27px;height:27px}.sfn-notification-tabs{gap:6px}.sfn-notification-tab{min-height:50px;font-size:11px}.sfn-bluetooth-card{padding:14px}.sfn-bluetooth-messages{height:42vh}}@media(max-width:380px){.sfn-bottom-nav{height:88px;padding:5px}.sfn-nav-item{flex-basis:64px;min-height:72px;padding:7px 4px}.sfn-nav-item svg{width:24px;height:24px}}';
  document.head.append(navigationSizeStyle);
  const youtubeStyle = document.createElement('style');
  youtubeStyle.textContent = '.sfn-youtube-card{padding:clamp(14px,3vw,24px)}.sfn-youtube-form{display:grid;gap:8px;margin-bottom:16px}.sfn-youtube-form>label{font-weight:800;font-size:13px}.sfn-youtube-form>div{display:flex;gap:9px;min-width:0}.sfn-youtube-form input{flex:1;min-width:0;min-height:46px;padding:10px 13px;border:1px solid #31504a;border-radius:11px;background:#091816;color:var(--text)}.sfn-youtube-form .btn{min-width:82px;font-size:12px}.sfn-youtube-player{position:relative;width:100%;min-height:200px;aspect-ratio:16/9;overflow:hidden;border:1px solid #285447;border-radius:16px;background:#030706;box-shadow:0 12px 30px #0005}.sfn-youtube-player iframe{position:absolute;inset:0;width:100%;height:100%;border:0}.sfn-youtube-placeholder{display:grid;place-items:center;min-height:clamp(220px,55vw,440px);padding:22px;text-align:center;border:1px dashed #315a4b;border-radius:16px;background:#091713;color:#86a39a}.sfn-youtube-note{margin:15px 0 6px}.sfn-youtube-terms{display:inline-flex;margin-top:5px;color:#8bcaff;font-size:11px}@media(max-width:520px){.sfn-youtube-form>div{align-items:stretch}.sfn-youtube-form .btn{min-width:68px;padding-inline:10px}.sfn-youtube-player{border-radius:12px}}';
  document.head.append(youtubeStyle);
  const navRevealButton = document.createElement('button');
  navRevealButton.type = 'button';
  navRevealButton.className = 'sfn-nav-reveal';
  navRevealButton.textContent = '☰';
  navRevealButton.setAttribute('aria-label', 'Show navigation');
  navRevealButton.title = 'Show navigation';
  navRevealButton.hidden = true;
  document.body.append(navRevealButton);
  function syncFocusNavigation() {
    const focused = state.view !== 'home' && state.view !== 'appearance';
    document.body.classList.toggle('sfn-focus-view', focused);
    document.body.classList.remove('sfn-nav-open');
    navRevealButton.hidden = !focused;
    navRevealButton.setAttribute('aria-expanded', 'false');
    navRevealButton.setAttribute('aria-label', 'Show navigation');
    navRevealButton.title = 'Show navigation';
  }
  navRevealButton.addEventListener('click', () => {
    const open = document.body.classList.toggle('sfn-nav-open');
    navRevealButton.setAttribute('aria-expanded', String(open));
    navRevealButton.setAttribute('aria-label', open ? 'Hide navigation' : 'Show navigation');
    navRevealButton.title = open ? 'Hide navigation' : 'Show navigation';
  });
  window.addEventListener('sfn:render', syncFocusNavigation);
  syncFocusNavigation();

  function installSettingsTabs() {
    const grid = document.querySelector('#settingsGrid.settings-dashboard');
    if (!grid || grid.dataset.tabbed === '1') return;
    const cards = [...grid.querySelectorAll(':scope > .setting-card')];
    if (!cards.length) return;
    const groups = [
      {id:'display',label:'Display',icon:'◒',match:/atmosphere|wallpaper|interface color/i},
      {id:'security',label:'Security',icon:'◓',match:/security|sign-in|quick pin|pattern unlock/i},
      {id:'comfort',label:'Comfort',icon:'◑',match:/accessibility|comfort/i},
      {id:'layout',label:'Layout',icon:'◐',match:/workspace layout|arrange your workspace/i},
      {id:'alerts',label:'Alerts',icon:'◒',match:/sounds|notifications/i},
      {id:'privacy',label:'Privacy',icon:'◓',match:/privacy|storage/i}
    ];
    const tabs = document.createElement('div');
    tabs.className = 'sfn-setting-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Settings categories');
    let active = localStorage.getItem('sfn-settings-tab') || 'display';
    for (const group of groups) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sfn-setting-tab';
      button.dataset.settingTab = group.id;
      button.setAttribute('role', 'tab');
      button.innerHTML = `<span class="sfn-setting-orb" aria-hidden="true">${group.icon}</span><span>${group.label}</span>`;
      button.addEventListener('click', () => {
        active = group.id;
        localStorage.setItem('sfn-settings-tab', active);
        showGroup();
      });
      tabs.append(button);
    }
    grid.before(tabs);
    grid.dataset.tabbed = '1';
    function showGroup() {
      const selected = groups.some(group => group.id === active) ? active : 'display';
      for (const group of groups) {
        const button = tabs.querySelector(`[data-setting-tab="${group.id}"]`);
        const selectedGroup = group.id === selected;
        button?.classList.toggle('active', selectedGroup);
        button?.setAttribute('aria-selected', String(selectedGroup));
      }
      for (const card of cards) {
        const heading = card.querySelector('h3')?.textContent || '';
        const group = groups.find(item => item.match.test(heading));
        const category = group?.id || 'security';
        card.hidden = category !== selected;
      }
    }
    showGroup();
  }

  function updateBottomNav() {
    const active = state.view === 'chat' ? 'messages' : state.view === 'device' ? 'devices' : state.view;
    nav?.querySelectorAll('.sfn-nav-item').forEach(item => {
      const selected = item.dataset.page === active;
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
    });
  }
  window.addEventListener('sfn:render', () => {
    updateBottomNav();
    if (state.view !== 'pdfscan') stopScanner();
  });

  // Older cached home-page enhancers may still try to append game tiles to the
  // overview. Remove those tiles immediately so games remain inside Workspace.
  new MutationObserver(() => {
    if (state.view === 'home') document.querySelectorAll('.home-quickgrid [data-game-link]').forEach(item => item.remove());
  }).observe(document.body, { childList: true, subtree: true });

  window.addEventListener('click', event => {
    const hudLink = event.target.closest('[data-feature="holographic"]');
    if (hudLink) navigate('holographic');
    const homeLink = event.target.closest('[data-feature="ringtones"]');
    if (homeLink) navigate('ringtones');
    const arcadeLink = event.target.closest('[data-feature="arcade"]');
    if (arcadeLink) navigate('arcade');
    const tab = event.target.closest('[data-notification-tab]');
    if (tab) {
      document.querySelectorAll('[data-notification-tab]').forEach(item => item.classList.toggle('active', item === tab));
      document.querySelectorAll('[data-notification-panel]').forEach(panel => { panel.hidden = panel.dataset.notificationPanel !== tab.dataset.notificationTab; });
    }
    const notification = event.target.closest('[data-notification-id]');
    if (notification) {
      const id = notification.dataset.notificationId;
      const items = readNotifications().map(item => item.id === id ? {...item, read:true} : item);
      saveNotifications(items);
      document.querySelector('.notification-icon')?.classList.toggle('has-update', items.some(item => !item.read));
      notification.classList.remove('unread');
    }
    const bluetoothAction = event.target.closest('[data-bluetooth]')?.dataset.bluetooth;
    if (bluetoothAction === 'connect') connectBluetooth().catch(error => { const status = document.querySelector('#sfnBluetoothStatus'); if (status) status.textContent = error.message || 'Bluetooth connection failed.'; });
    if (bluetoothAction === 'disconnect') disconnectBluetooth();
    if (event.target.closest('[data-notification="clear"]')) { saveNotifications([]); document.querySelector('.notification-icon')?.classList.remove('has-update'); render(); }
  });
  document.addEventListener('submit', event => {
    if (event.target.id === 'sfnYouTubeForm') {
      event.preventDefault();
      const input = event.target.querySelector('#sfnYouTubeUrl');
      const value = input?.value.trim() || '';
      const videoId = parseYouTubeVideoId(value);
      const status = document.querySelector('#sfnYouTubeStatus');
      if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
        if (status) status.textContent = 'Enter a valid YouTube video link or 11 character video ID.';
        return;
      }
      youtubeLink = value; youtubeVideoId = videoId; render();
      return;
    }
    if (event.target.id !== 'sfnBluetoothForm') return;
    event.preventDefault(); sendBluetoothMessage().catch(error => { const status = document.querySelector('#sfnBluetoothStatus'); if (status) status.textContent = error.message || 'Bluetooth message failed.'; });
  });

  const arcadeScoreKeys = ['neon_nexus_snake_highscore', 'neon_nexus_space_highscore'];
  window.addEventListener('message', event => {
    const frame = document.querySelector('#sfnArcadeFrame');
    if (!frame || event.source !== frame.contentWindow || event.origin !== 'null' || !event.data || typeof event.data !== 'object') return;
    if (event.data.type === 'sfn-arcade-ready') {
      const scores = {};
      for (const key of arcadeScoreKeys) scores[key] = Math.max(0, Math.min(1000000000, Number(localStorage.getItem(key)) || 0));
      frame.contentWindow.postMessage({type:'sfn-arcade-scores', scores}, '*');
    } else if (event.data.type === 'sfn-arcade-score' && arcadeScoreKeys.includes(event.data.key)) {
      const score = Number(event.data.value);
      if (Number.isSafeInteger(score) && score >= 0 && score <= 1000000000) localStorage.setItem(event.data.key, String(score));
    }
  });

  function pdfScanView() {
    return '<div class="pagehead"><div><div class="eyebrow">DOCUMENTS · ON THIS DEVICE</div><h1>PDF Scan</h1><p>Scan paper pages with your camera or add images, arrange pages, then save a PDF to your phone.</p></div></div>' +
      '<div class="pdfscan-layout"><section class="card pdfscan-camera"><div class="cardhead"><h2>Capture document pages</h2><span class="tag">CAMERA STARTS ON TAP</span></div><div class="pdfscan-video-wrap"><video id="pdfScanVideo" playsinline autoplay muted></video><div id="pdfScanPlaceholder" class="pdfscan-placeholder">Camera preview appears here after you start scanning.</div></div><div class="button-row pdfscan-controls"><button class="btn" data-pdf="start">Open camera</button><button class="btn primary" data-pdf="capture" disabled>Capture page</button><button class="btn" data-pdf="stop" disabled>Stop camera</button><label class="btn pdfscan-upload">Add image pages<input id="pdfScanFiles" type="file" accept="image/*" multiple></label></div><p class="hint">Hold the page flat in good light. Capture one page at a time, or select existing photos. Each page is fitted to an A4 PDF sheet.</p></section>' +
      '<section class="card"><div class="cardhead"><h2>Pages <span id="pdfPageCount">0</span></h2><button class="btn small danger" data-pdf="clear">Clear all</button></div><div id="pdfScanPageList" class="pdfscan-pages"><div class="empty">No pages yet. Open the camera or add document images.</div></div><div class="pdfscan-save"><label class="field"><span>PDF file name</span><input id="pdfFileName" value="Scott-FN-Scan" maxlength="80"></label><button class="btn primary" data-pdf="save" disabled>Convert and save PDF</button><p id="pdfSaveStatus" class="hint" role="status"></p></div></section></div>';
  }

  function ringtoneView() {
    const items = [
      ['ios','Glass Pulse',[880,1174,1568,1174,880]],['ios','Marimba Steps',[523,659,784,659,523]],
      ['ios','Soft Current',[659,784,988,784,659]],['ios','Prism Bell',[1046,1318,1568,1318,1046]],
      ['ios','Morning Beacon',[784,988,1174,1568,1174]],['android','Pixel Chime',[587,784,1174,784,587]],
      ['android','Material Rise',[392,523,659,784,988]],['android','Orbit Tones',[880,660,880,1320,990]],
      ['android','Droid Pulse',[440,440,660,880,660]],['android','Amber Echo',[523,784,1046,784,523]]
    ];
    const card = ([family,name,notes], index) => '<article class="ringtone-card"><div class="ringtone-icon">♫</div><div class="ringtone-copy"><span class="tag">'+(family==='ios'?'IPHONE INSPIRED':'ANDROID INSPIRED')+'</span><h3>'+name+'</h3><p>Original Scott.F.N tone · WAV</p></div><div class="ringtone-actions"><button class="btn small" data-tone="preview" data-index="'+index+'">▶ Preview</button><button class="btn small primary" data-tone="download" data-index="'+index+'">↓ Save WAV</button></div></article>';
    const options=items.map((item,i)=>'<option value="'+i+'">'+(item[0]==='ios'?'iPhone inspired · ':'Android inspired · ')+item[1]+'</option>').join('');
    const callChoice=localStorage.getItem('sfn_call_tone')||'0',messageChoice=localStorage.getItem('sfn_message_tone')||'5';
    return '<div class="pagehead"><div><div class="eyebrow">PERSONAL AUDIO</div><h1>Ringtone studio</h1><p>Choose separate sounds for incoming calls and new messages.</p></div></div><div class="card ringtone-settings"><div class="cardhead"><h2>App alert sounds</h2><span class="tag">LOCAL SETTINGS</span></div><p class="hint">Alerts play while Scott.F.N is open. Call sound repeats until you answer or decline.</p><div class="ringtone-picks"><label class="field"><span>Incoming call sound</span><select data-tone-setting="call">'+options+'</select></label><button class="btn" data-tone-preview-setting="call">▶ Preview call</button><label class="field"><span>New message sound</span><select data-tone-setting="message">'+options+'</select></label><button class="btn" data-tone-preview-setting="message">▶ Preview message</button></div></div><div class="data-note">These are original Scott.F.N compositions inspired by broad mobile sound styles; they do not copy built-in Apple or Android ringtones.</div><h2 class="ringtone-group-title">iPhone inspired <span>5 tones</span></h2><div class="ringtone-list">'+items.slice(0,5).map(card).join('')+'</div><h2 class="ringtone-group-title">Android inspired <span>5 tones</span></h2><div class="ringtone-list">'+items.slice(5).map((item,i)=>card(item,i+5)).join('')+'</div><p class="hint">Save a WAV file to your phone, then choose it in your device’s sound or ringtone settings.</p>';
  }

  function arcadeView() {
    const games = [['aurora-dash','AURORA DASH','🌌','Ride the light stream and weave through collapsing star gates.','Reflex · endless runner','cyan'],['void-miner','VOID MINER','⛏','Harvest crystal worlds while dodging gravity wells in the deep dark.','Aim · arcade shooter','violet'],['quantum-orbit','QUANTUM ORBIT','◉','Protect the last living planet from a swarm of rogue particles.','Orbit · survival','amber'],['neon-memory','NEON MEMORY','✦','Decode the alien signal by repeating an ever growing colour sequence.','Focus · memory puzzle','pink']];
    const cards=games.map(([id,title,icon,copy,meta,color])=>'<a class="outerworld-game '+color+'" href="./games/'+id+'.html"><span class="outerworld-icon">'+icon+'</span><span class="outerworld-copy"><strong>'+title+'</strong><small>'+copy+'</small><em>'+meta+'</em></span><span class="outerworld-launch">PLAY <b>↗</b></span></a>').join('');
    return '<div class="pagehead"><div><div class="eyebrow">LOCAL PLAY · OUTERWORLD ARCADE</div><h1>Cyber Arcade</h1><p>Four original games with different worlds, colours, and challenges. Scores stay on this device and each game works offline after it loads.</p></div></div><button type="button" class="hud-portal" data-feature="holographic"><span class="hud-portal-mark">✦</span><span><small>UEF HYPERION · SECTOR 7G</small><strong>Open Starship Holographic HUD</strong><em>Interactive telemetry dashboard · amber and cyan command display</em></span><b>ENTER ↗</b></button><section class="outerworld-panel"><div class="outerworld-heading"><div><span class="tag">FOUR WORLDS · ONE PORTAL</span><h2>Choose your reality</h2></div><span class="outerworld-orb">✦</span></div><div class="outerworld-grid">'+cards+'</div></section><section class="card sfn-arcade-card"><div class="cardhead"><h2>NEON NEXUS · Twin-System</h2><span class="tag">OFFLINE READY</span></div><iframe id="sfnArcadeFrame" class="sfn-arcade-frame" title="Cyber Arcade: Cyber Serpent and Void Interceptor" src="./games/cyber-arcade-twin-system.html" sandbox="allow-scripts" allow="autoplay; gamepad" loading="lazy"></iframe></section>';
  }

  function stopScanner() {
    if (scanStream) scanStream.getTracks().forEach(track => track.stop());
    scanStream = null;
    const video = document.querySelector('#pdfScanVideo');
    if (video) video.srcObject = null;
  }

  async function startScanner() {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera access is unavailable. Use the Add image pages button instead.');
    stopScanner();
    scanStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1600},height:{ideal:2000}},audio:false});
    const video = document.querySelector('#pdfScanVideo');
    if (!video) return stopScanner();
    video.srcObject = scanStream;
    video.style.display = 'block';
    document.querySelector('#pdfScanPlaceholder').hidden = true;
    document.querySelector('[data-pdf="capture"]').disabled = false;
    document.querySelector('[data-pdf="stop"]').disabled = false;
  }

  function canvasJpeg(canvas, quality=.78) {
    return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Could not process that page image.')), 'image/jpeg', quality));
  }
  async function normalizeImage(blob, name) {
    const bitmap = await createImageBitmap(blob);
    const ratio = Math.min(1,1600/bitmap.width,2000/bitmap.height);
    const canvas = document.createElement('canvas'); canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const context=canvas.getContext('2d',{alpha:false});context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
    const jpeg=await canvasJpeg(canvas);const dataUrl=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(jpeg)});
    return {id:crypto.randomUUID?.()||String(Date.now()+Math.random()),name,width:canvas.width,height:canvas.height,dataUrl};
  }
  async function capturePage() {
    const video=document.querySelector('#pdfScanVideo');if(!video?.videoWidth)throw Error('Wait for the camera preview, then capture again.');
    const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,canvas.width,canvas.height);
    const page=await normalizeImage(await canvasJpeg(canvas,.82),'Page '+(scanPages.length+1));scanPages.push(page);renderPageList();
  }
  function renderPageList() {
    const list=document.querySelector('#pdfScanPageList');if(!list)return;
    document.querySelector('#pdfPageCount').textContent=String(scanPages.length);
    document.querySelector('[data-pdf="save"]').disabled=!scanPages.length;
    list.innerHTML=scanPages.length?scanPages.map((page,i)=>'<article class="pdfscan-page"><img src="'+page.dataUrl+'" alt="Preview of '+page.name+'"><div class="pdfscan-page-info"><strong>Page '+(i+1)+'</strong><small>'+page.width+' × '+page.height+' px</small></div><div class="pdfscan-page-actions"><button class="topicon" data-pdf="up" data-index="'+i+'" aria-label="Move page up" '+(!i?'disabled':'')+'>↑</button><button class="topicon" data-pdf="down" data-index="'+i+'" aria-label="Move page down" '+(i===scanPages.length-1?'disabled':'')+'>↓</button><button class="topicon" data-pdf="remove" data-index="'+i+'" aria-label="Remove page">×</button></div></article>').join(''):'<div class="empty">No pages yet. Open the camera or add document images.</div>';
  }

  function bytes(text) { return encoder.encode(text); }
  function concat(parts) { const size=parts.reduce((sum,part)=>sum+part.length,0),out=new Uint8Array(size);let offset=0;for(const part of parts){out.set(part,offset);offset+=part.length}return out; }
  async function makePdf(pages) {
    const objects=[];const pageRefs=pages.map((_,i)=>3+i*3);
    objects.push(bytes('<< /Type /Catalog /Pages 2 0 R >>'));
    objects.push(bytes('<< /Type /Pages /Kids ['+pageRefs.map(ref=>ref+' 0 R').join(' ') +'] /Count '+pages.length+' >>'));
    for(let i=0;i<pages.length;i++){
      const page=pages[i],pageObj=3+i*3,contentObj=pageObj+1,imageObj=pageObj+2;
      const scale=Math.min(595/page.width,842/page.height),w=page.width*scale,h=page.height*scale,x=(595-w)/2,y=(842-h)/2;
      const content=bytes('q '+w.toFixed(2)+' 0 0 '+h.toFixed(2)+' '+x.toFixed(2)+' '+y.toFixed(2)+' cm /Im0 Do Q');
      objects.push(bytes('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 '+imageObj+' 0 R >> >> /Contents '+contentObj+' 0 R >>'));
      objects.push(concat([bytes('<< /Length '+content.length+' >>\nstream\n'),content,bytes('\nendstream')]));
      const jpeg=Uint8Array.from(atob(page.dataUrl.split(',')[1]),c=>c.charCodeAt(0));
      objects.push(concat([bytes('<< /Type /XObject /Subtype /Image /Width '+page.width+' /Height '+page.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n'),jpeg,bytes('\nendstream')]));
    }
    const parts=[bytes('%PDF-1.4\n%âãÏÓ\n')],offsets=[0];let cursor=parts[0].length;
    for(let i=0;i<objects.length;i++){offsets.push(cursor);const chunk=concat([bytes((i+1)+' 0 obj\n'),objects[i],bytes('\nendobj\n')]);parts.push(chunk);cursor+=chunk.length}
    const xrefOffset=cursor;let xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';for(const offset of offsets.slice(1))xref+=String(offset).padStart(10,'0')+' 00000 n \n';
    parts.push(bytes(xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xrefOffset+'\n%%EOF'));
    return new Blob([concat(parts)],{type:'application/pdf'});
  }

  function safeFilename(raw) { return (raw||'Scott-FN-Scan').trim().replace(/\.pdf$/i,'').replace(/[\\/:*?"<>|]/g,'-').slice(0,80)||'Scott-FN-Scan'; }
  function arrayBufferBase64(buffer) { const data=new Uint8Array(buffer),parts=[];for(let start=0;start<data.length;start+=0x8000)parts.push(String.fromCharCode(...data.subarray(start,start+0x8000)));return btoa(parts.join('')); }
  async function savePdf() {
    if(!scanPages.length)throw Error('Capture or add at least one page first.');
    const button=document.querySelector('[data-pdf="save"]'),status=document.querySelector('#pdfSaveStatus');button.disabled=true;status.textContent='Creating PDF…';
    try{
      const blob=await makePdf(scanPages),filename=safeFilename(document.querySelector('#pdfFileName').value)+'.pdf';
      if(window.sfnNative?.savePdf){const data=await blob.arrayBuffer();window.sfnNative.savePdf(arrayBufferBase64(data),filename);status.textContent='Saving PDF to your phone…';return}
      const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);status.textContent='PDF downloaded to your device.';
    }finally{button.disabled=false}
  }
  window.sfnPdfSaved=(filename,error)=>{const status=document.querySelector('#pdfSaveStatus');if(status)status.textContent=error||('Saved '+filename+' to Downloads.')};

  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-pdf]');if(!button)return;
    const action=button.dataset.pdf,index=Number(button.dataset.index);
    try{
      if(action==='start')await startScanner();
      if(action==='capture')await capturePage();
      if(action==='stop'){stopScanner();document.querySelector('#pdfScanVideo').style.display='none';document.querySelector('#pdfScanPlaceholder').hidden=false;document.querySelector('[data-pdf="capture"]').disabled=true;button.disabled=true}
      if(action==='clear'){scanPages=[];renderPageList()}
      if(action==='remove'){scanPages.splice(index,1);renderPageList()}
      if(action==='up'&&index>0){[scanPages[index-1],scanPages[index]]=[scanPages[index],scanPages[index-1]];renderPageList()}
      if(action==='down'&&index<scanPages.length-1){[scanPages[index+1],scanPages[index]]=[scanPages[index],scanPages[index+1]];renderPageList()}
      if(action==='save')await savePdf();
    }catch(error){const status=document.querySelector('#pdfSaveStatus');if(status)status.textContent=error.message||'Could not process this document.';else toast(error.message||'Could not process this document.')}
  });
  document.addEventListener('change',async event=>{
    if(event.target.id!=='pdfScanFiles')return;
    const input=event.target;try{for(const file of [...input.files||[]])if(file.type.startsWith('image/'))scanPages.push(await normalizeImage(file,file.name));renderPageList()}catch(error){toast(error.message||'Could not read that image.')}finally{input.value=''}
  });

  const toneCatalog=[
    {group:'iPhone-inspired',name:'Glass Pulse',notes:[880,1174,1568,1174,880],wave:'sine'},
    {group:'iPhone-inspired',name:'Marimba Steps',notes:[523,659,784,659,523],wave:'triangle'},
    {group:'iPhone-inspired',name:'Soft Current',notes:[659,784,988,784,659],wave:'sine'},
    {group:'iPhone-inspired',name:'Prism Bell',notes:[1046,1318,1568,1318,1046],wave:'triangle'},
    {group:'iPhone-inspired',name:'Morning Beacon',notes:[784,988,1174,1568,1174],wave:'sine'},
    {group:'Android-inspired',name:'Pixel Chime',notes:[587,784,1174,784,587],wave:'sine'},
    {group:'Android-inspired',name:'Material Rise',notes:[392,523,659,784,988],wave:'triangle'},
    {group:'Android-inspired',name:'Orbit Tones',notes:[880,660,880,1320,990],wave:'sine'},
    {group:'Android-inspired',name:'Droid Pulse',notes:[440,440,660,880,660],wave:'square'},
    {group:'Android-inspired',name:'Amber Echo',notes:[523,784,1046,784,523],wave:'triangle'}
  ];
  function makeWav(tone) {
    const sequence=tone.notes.concat(tone.notes),rate=22050,gap=.1,noteDuration=.3,count=Math.ceil((sequence.length*(noteDuration+gap))*rate),pcm=new Int16Array(count);
    let at=0;
    for(const frequency of sequence){const length=Math.floor(noteDuration*rate),attack=.018*rate,release=.07*rate;
      for(let i=0;i<length&&at+i<count;i++){const env=Math.min(1,i/attack,(length-i)/release),t=i/rate;let sample;
        if(tone.wave==='triangle')sample=(2/Math.PI)*Math.asin(Math.sin(2*Math.PI*frequency*t));
        else if(tone.wave==='square')sample=Math.tanh(2.5*Math.sin(2*Math.PI*frequency*t));
        else sample=Math.sin(2*Math.PI*frequency*t);
        pcm[at+i]=Math.max(-1,Math.min(1,sample*env*.62))*32767;
      }at+=length+Math.floor(gap*rate);
    }
    const wav=new ArrayBuffer(44+pcm.byteLength),view=new DataView(wav),write=(offset,text)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i))};
    write(0,'RIFF');view.setUint32(4,36+pcm.byteLength,true);write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,pcm.byteLength,true);new Int16Array(wav,44).set(pcm);
    return new Blob([wav],{type:'audio/wav'});
  }
  function getTone(index){let tone=ringtoneFiles.get(index);if(!tone){tone=makeWav(toneCatalog[index]);ringtoneFiles.set(index,tone)}return tone}
  const alertPlayers=new Map();
  function stopAlert(kind){const player=alertPlayers.get(kind);if(player){const url=player.src;player.pause();player.currentTime=0;player.src='';URL.revokeObjectURL(url);alertPlayers.delete(kind)}}
  window.sfnStopAlert=stopAlert;
  window.sfnPlayAlert=kind=>{const key=kind==='call'?'sfn_call_tone':'sfn_message_tone',index=Number(localStorage.getItem(key)??(kind==='call'?0:5));if(!toneCatalog[index])return;stopAlert(kind);const player=new Audio(URL.createObjectURL(getTone(index)));player.loop=kind==='call';alertPlayers.set(kind,player);player.play().catch(()=>{alertPlayers.delete(kind)});player.addEventListener('ended',()=>{if(alertPlayers.get(kind)===player){alertPlayers.delete(kind);URL.revokeObjectURL(player.src)}},{once:true})};
  document.addEventListener('change',event=>{const select=event.target.closest('[data-tone-setting]');if(!select)return;localStorage.setItem(select.dataset.toneSetting==='call'?'sfn_call_tone':'sfn_message_tone',select.value);toast('Alert sound saved.')});
  document.addEventListener('click',event=>{
    const settingPreview=event.target.closest('[data-tone-preview-setting]');if(settingPreview){const kind=settingPreview.dataset.tonePreviewSetting,index=Number(localStorage.getItem(kind==='call'?'sfn_call_tone':'sfn_message_tone')??(kind==='call'?0:5));const player=new Audio(URL.createObjectURL(getTone(index)));player.loop=false;player.play().catch(()=>toast('Tap Preview again to allow audio playback.'));return}
    const button=event.target.closest('[data-tone]');if(!button)return;const index=Number(button.dataset.index),tone=toneCatalog[index];if(!tone)return;
    const blob=getTone(index),url=URL.createObjectURL(blob);
    if(button.dataset.tone==='preview'){const audio=new Audio(url);audio.play().catch(()=>toast('Tap Preview again to allow audio playback.'));audio.addEventListener('ended',()=>URL.revokeObjectURL(url),{once:true})}
    else{const link=document.createElement('a');link.href=url;link.download='Scott-FN-'+tone.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.wav';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
  });
  document.addEventListener('sfn:render',()=>{document.querySelectorAll('[data-tone-setting]').forEach(select=>{select.value=localStorage.getItem(select.dataset.toneSetting==='call'?'sfn_call_tone':'sfn_message_tone')||(select.dataset.toneSetting==='call'?'0':'5')})});

  const extraStyle=document.createElement('style');
  extraStyle.textContent='.pdfscan-layout{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(280px,.9fr);gap:14px}.pdfscan-video-wrap{position:relative;min-height:300px;display:grid;place-items:center;overflow:hidden;border:1px solid var(--line);border-radius:12px;background:#02090a}.pdfscan-video-wrap video{display:none;width:100%;max-height:65vh;object-fit:contain}.pdfscan-placeholder{padding:35px 20px;text-align:center;color:var(--muted);font-size:13px}.pdfscan-controls{margin-top:12px}.pdfscan-upload{position:relative;overflow:hidden}.pdfscan-upload input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}.pdfscan-pages{display:grid;gap:8px;max-height:55vh;overflow:auto}.pdfscan-page{display:flex;align-items:center;gap:10px;min-width:0;padding:8px;border:1px solid var(--line);border-radius:11px;background:var(--panel)}.pdfscan-page img{width:54px;height:68px;object-fit:cover;border-radius:5px;background:white}.pdfscan-page-info{min-width:0;flex:1}.pdfscan-page-info strong,.pdfscan-page-info small{display:block}.pdfscan-page-info small{margin-top:4px;color:var(--muted);font-size:11px}.pdfscan-page-actions{display:flex;gap:4px}.pdfscan-save{margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}.ringtone-picks{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:end}.ringtone-picks select{width:100%;min-height:44px;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:8px}.ringtone-group-title{display:flex;justify-content:space-between;align-items:center;margin:22px 0 10px;font-size:18px}.ringtone-group-title span{font:11px var(--mono);color:var(--muted)}.ringtone-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.ringtone-card{display:grid;grid-template-columns:38px minmax(0,1fr);gap:10px;padding:13px;border:1px solid var(--line);border-radius:14px;background:var(--panel);min-width:0}.ringtone-icon{width:38px;height:38px;border:1px solid #397660;border-radius:12px;display:grid;place-items:center;color:var(--mint);font-size:18px}.ringtone-copy h3{margin:7px 0 3px;font-size:15px}.ringtone-copy p{margin:0;color:var(--muted);font-size:11px}.ringtone-actions{grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px}.pdfscan-page-actions .topicon{width:32px;height:32px}.sfn-nav-item[data-page="pdfscan"]{color:var(--mint)}@media(max-width:760px){.pdfscan-layout{grid-template-columns:1fr}.pdfscan-video-wrap{min-height:230px}.ringtone-list{grid-template-columns:1fr}.ringtone-picks{grid-template-columns:1fr}.ringtone-card{grid-template-columns:34px minmax(0,1fr)}.ringtone-icon{width:34px;height:34px}.ringtone-actions{justify-content:stretch}.ringtone-actions .btn{flex:1}.pdfscan-page-actions{gap:2px}.pdfscan-page-actions .topicon{width:30px;height:30px}}@media(max-width:380px){.pdfscan-controls .btn,.pdfscan-upload{font-size:11px;padding:8px}.pdfscan-page img{width:44px;height:58px}.pdfscan-page-actions .topicon{width:27px;height:28px}}';
  document.head.append(extraStyle);
  const arcadeStyle = document.createElement('style');
  arcadeStyle.textContent = '.sfn-arcade-card{overflow:hidden;padding:0}.sfn-arcade-card>.cardhead{padding:14px 16px}.sfn-arcade-frame{display:block;width:100%;height:clamp(360px,calc(100dvh - 245px),880px);border:0;background:#05070d;border-radius:0 0 14px 14px}.sfn-nav-item[data-page="arcade"]{color:#8be9ff}.hud-portal{width:100%;text-align:left;cursor:pointer;font:inherit;display:flex;align-items:center;gap:14px;margin:-5px 0 16px;padding:15px 18px;border:1px solid #38f2ff88;border-radius:17px;text-decoration:none;color:#e0f7fa;background:radial-gradient(circle at 10% 50%,#38f2ff22,transparent 40%),linear-gradient(105deg,#061a2a,#15152b 65%,#2c180d);box-shadow:0 0 28px #38f2ff20,inset 0 0 18px #38f2ff0d;transition:transform .2s,box-shadow .2s}.hud-portal:hover{transform:translateY(-2px);box-shadow:0 0 34px #38f2ff42,inset 0 0 20px #38f2ff14}.hud-portal-mark{display:grid;place-items:center;flex:0 0 48px;height:48px;border:1px solid #38f2ff99;border-radius:14px;color:#7df9ff;font-size:26px;text-shadow:0 0 14px #38f2ff;box-shadow:inset 0 0 14px #38f2ff33}.hud-portal>span:nth-child(2){display:grid;gap:4px;min-width:0}.hud-portal small{font:10px ui-monospace,monospace;letter-spacing:.12em;color:#ffbe55}.hud-portal strong{font:700 15px system-ui;letter-spacing:.03em}.hud-portal em{font:12px system-ui;color:#a7becb;font-style:normal}.hud-portal>b{margin-left:auto;color:#7df9ff;font:700 10px ui-monospace,monospace;white-space:nowrap}.outerworld-panel{margin:0 0 16px;padding:18px;border:1px solid #54eaff55;border-radius:22px;background:radial-gradient(circle at 90% 0,#3b1b7355,transparent 44%),linear-gradient(145deg,#071f38,#0b1025 55%,#1d0929);box-shadow:0 0 35px #4edfff12,inset 0 1px #ffffff18}.outerworld-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:15px}.outerworld-heading h2{margin:8px 0 0;font-size:23px}.outerworld-orb{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;color:#fff;background:linear-gradient(135deg,#5df6ff,#b88cff);box-shadow:0 0 25px #9e8dff99;font-size:25px}.outerworld-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.outerworld-game{position:relative;display:flex;align-items:center;gap:12px;min-height:122px;padding:14px;border:1px solid #ffffff22;border-radius:17px;color:#effaff;text-decoration:none;overflow:hidden;background:#ffffff09;transition:transform .2s,border-color .2s,box-shadow .2s}.outerworld-game:hover{transform:translateY(-3px);border-color:var(--accent);box-shadow:0 0 25px color-mix(in srgb,var(--accent),transparent 70%)}.outerworld-game:before{content:"";position:absolute;inset:-50%;background:radial-gradient(circle at 30% 30%,color-mix(in srgb,var(--accent),transparent 72%),transparent 32%);pointer-events:none}.outerworld-icon{position:relative;display:grid;place-items:center;width:49px;height:49px;flex:0 0 49px;border-radius:15px;font-size:27px;background:#0006;border:1px solid var(--accent);box-shadow:0 0 17px color-mix(in srgb,var(--accent),transparent 55%)}.outerworld-copy{position:relative;display:grid;gap:5px;min-width:0}.outerworld-copy strong{letter-spacing:.05em;font-size:14px}.outerworld-copy small{color:#bfd3df;font-size:12px;line-height:1.35}.outerworld-copy em{font-style:normal;color:var(--accent);font:10px ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase}.outerworld-launch{position:absolute;right:12px;bottom:10px;color:var(--accent);font:10px ui-monospace,monospace}.outerworld-launch b{font-size:15px}@media(max-width:650px){.hud-portal{align-items:flex-start;padding:13px;gap:10px}.hud-portal-mark{flex-basis:40px;height:40px}.hud-portal em{font-size:11px}.hud-portal>b{font-size:9px}.outerworld-grid{grid-template-columns:1fr}.outerworld-game{min-height:105px}.outerworld-heading h2{font-size:20px}}';
  arcadeStyle.textContent += '.sfn-holographic-view{position:fixed;inset:0;z-index:30;background:#020609}.sfn-holographic-view iframe{display:block;width:100%;height:100dvh;border:0;background:#020609}.sfn-nav-item[data-page="holographic"]{color:#7ef8ff}';
  document.head.append(arcadeStyle);
})();

/* Make the platform face unlock option clear in the security controls. */
(() => {
  const labelFaceUnlock = () => {
    document.querySelectorAll('[data-action="setup-biometric"]').forEach(button => {
      if (!button.dataset.faceLabelled) {
        button.dataset.faceLabelled = '1';
        button.textContent = button.textContent.toLowerCase().includes('again') ? 'Set up face unlock again' : 'Set up face unlock';
      }
    });
    document.querySelectorAll('[data-action="setup-native-biometric"]').forEach(button => {
      if (!button.dataset.faceLabelled) {
        button.dataset.faceLabelled = '1';
        button.textContent = 'Set up face / fingerprint unlock';
      }
    });
  };
  window.addEventListener('sfn:render', labelFaceUnlock);
  labelFaceUnlock();
})();

/* Keep the installed web app current and surface updates through the bell. */
(() => {
  if (!('serviceWorker' in navigator)) return;
  const updateStyle = document.createElement('style');
  updateStyle.textContent = '.notification-icon.has-update{color:#7dffc2!important;border-color:#65f2c1!important;box-shadow:0 0 0 3px #65f2c133,0 0 18px #65f2c166!important}.notification-icon.has-update::after{content:"";position:absolute;right:3px;top:3px;width:8px;height:8px;border-radius:50%;background:#ffcf67;box-shadow:0 0 8px #ffcf67}';
  document.head.append(updateStyle);
  const bell = () => document.querySelector('.notification-icon');
  const announce = message => {
    bell()?.classList.add('has-update');
    if (typeof window.toast === 'function') window.toast(message);
  };
  const check = registration => registration?.update?.().catch(() => {});
  const watch = registration => {
    if (!registration) return;
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) announce('App update ready. Refreshing securely…');
      });
    });
    check(registration);
    window.setInterval(() => check(registration), 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(registration); }, { passive: true });
    window.addEventListener('online', () => check(registration), { passive: true });
  };
  navigator.serviceWorker.ready.then(watch).catch(() => {});
})();

/* Futuristic control-room styling for the settings interface. */
(() => {
  const style = document.createElement('style');
  style.textContent = '.settings-hero{position:relative;overflow:hidden;background:linear-gradient(120deg,#071c20eF,#0b3329eF 52%,#111d3aeF)!important;border-color:#46e6c477!important;box-shadow:0 0 0 1px #55f3c01a,0 18px 50px #0007,inset 0 0 40px #24e5b512!important}.settings-hero:before{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 0 46%,#8bfff522 47%,transparent 48% 100%),repeating-linear-gradient(90deg,transparent 0 38px,#5df7cc0b 39px 40px);pointer-events:none;animation:sfnSettingsScan 8s linear infinite}.settings-hero>*{position:relative;z-index:1}.settings-hero h2{font-family:var(--mono)!important;letter-spacing:.03em!important;text-transform:uppercase;text-shadow:0 0 18px #71ffd577}.settings-overview>div{position:relative;overflow:hidden;border-color:#2e927766!important;background:linear-gradient(145deg,#0b2527,#09181f)!important;box-shadow:inset 0 0 18px #36e6ca0d;transition:transform .25s ease,box-shadow .25s ease}.settings-overview>div:hover{transform:translateY(-3px);box-shadow:0 10px 24px #0005,0 0 18px #37e7be25}.settings-dashboard .setting-card{position:relative;overflow:hidden;border-color:#2d7b6b99!important;background:linear-gradient(145deg,#0b2224,#09151e)!important;box-shadow:0 10px 25px #0004,inset 0 1px #b0fff51a;transition:transform .25s ease,border-color .25s ease,box-shadow .25s ease}.settings-dashboard .setting-card:before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:linear-gradient(90deg,transparent,var(--mint),#8ee8ff,transparent);transform:translateX(-100%);transition:transform .7s ease}.settings-dashboard .setting-card:hover{transform:translateY(-4px);border-color:#62f4cb!important;box-shadow:0 14px 30px #0007,0 0 24px #36e6bd22}.settings-dashboard .setting-card:hover:before{transform:translateX(100%)}.settings-card-icon{box-shadow:0 0 15px #36e6bd22;animation:sfnSettingsPulse 3s ease-in-out infinite}.settings-nav-item{transition:background .2s ease,border-color .2s ease,transform .2s ease}.settings-nav-item:hover{transform:translateX(3px);border-color:#54edc4!important;background:#12302d!important}@keyframes sfnSettingsScan{to{background-position:220px 0,80px 0}}@keyframes sfnSettingsPulse{50%{box-shadow:0 0 22px #36e6bd55}}@media(prefers-reduced-motion:reduce){.settings-hero:before,.settings-card-icon{animation:none}.settings-dashboard .setting-card,.settings-overview>div{transition:none}}body.reduce-motion .settings-hero:before,body.reduce-motion .settings-card-icon{animation:none!important}';
  document.head.append(style);
  const hideRegisteredPrompt = () => {
    if (localStorage.getItem('sfn-private-call-registered') === '1') document.querySelector('.call-banner')?.remove();
  };
  window.addEventListener('sfn:render', hideRegisteredPrompt);
  hideRegisteredPrompt();
})();

window.addEventListener('sfn:render', () => {
  if (window.sfnNative?.setTextZoom) window.sfnNative.setTextZoom(Number(state.textSize || 110));
});
document.addEventListener('input', event => {
  if (event.target.id === 'textSizePick' && window.sfnNative?.setTextZoom) window.sfnNative.setTextZoom(Number(event.target.value) || 110);
});

/* Quick PIN unlock is kept in the same cached feature bundle for the Android WebView. */
(() => {
  const KEY='sfn-local-pin-v1', bytes=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0)), b64=value=>btoa(String.fromCharCode(...new Uint8Array(value)));
  const rec=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null}};
  async function derive(pin,salt){const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:180000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
  async function setup(){if(!secureKey)return toast('Open the workspace with your password before setting a PIN.');const pin=prompt('Create a 4 to 8 digit quick PIN:');if(pin===null)return;if(!/^\d{4,8}$/.test(pin))return toast('Use 4 to 8 digits.');if(pin!==prompt('Enter the PIN again:'))return toast('The PINs do not match.');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),wrapped=await crypto.subtle.encrypt({name:'AES-GCM',iv},await derive(pin,salt),await crypto.subtle.exportKey('raw',secureKey));localStorage.setItem(KEY,JSON.stringify({salt:b64(salt),iv:b64(iv),wrapped:b64(wrapped)}));toast('Quick PIN unlock is ready');render()}
  async function unlock(pin){const saved=rec();if(!saved)throw Error('Set up a quick PIN after opening the workspace with your password.');try{const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(saved.iv)},await derive(pin,bytes(saved.salt)),bytes(saved.wrapped));await openVaultWithRawKey(b64(raw))}catch{throw Error('That PIN did not unlock this workspace.')}}
  function gate(){const el=document.querySelector('#accessGate');if(!el||el.dataset.pin==='1'||!rec())return;el.dataset.pin='1';const button=document.createElement('button');button.className='btn';button.type='button';button.textContent='⌕  Use quick PIN';button.style.marginTop='10px';el.querySelector('#accessForm')?.after(button);button.onclick=()=>{if(el.querySelector('.pin-entry'))return;const row=document.createElement('div');row.className='pin-entry';row.innerHTML='<input inputmode="numeric" maxlength="8" placeholder="4–8 digit PIN"><button class="access-main" type="button">Unlock with PIN ›</button><div class="access-error"></div>';button.after(row);const input=row.querySelector('input');input.focus();row.querySelector('button').onclick=async()=>{try{await unlock(input.value)}catch(error){row.querySelector('.access-error').textContent=error.message}}};}
  window.addEventListener('sfn:render',()=>{gate();if(state.view==='appearance'&&!document.querySelector('[data-action="setup-pin"]'))document.querySelector('#settingsGrid')?.insertAdjacentHTML('beforeend','<div class="setting-card"><h3>Quick PIN</h3><p>Use a short local PIN to reopen this encrypted workspace.</p><div class="settingline"><span>'+(rec()?'PIN enabled':'Not configured')+'</span><button class="btn small" data-action="setup-pin">'+(rec()?'Replace PIN':'Set up PIN')+'</button></div></div>')});
  document.addEventListener('click',event=>{if(event.target.closest('[data-action="setup-pin"]'))setup().catch(error=>toast(error.message||'Could not set up the PIN.'))});
  const style=document.createElement('style');style.textContent='.pin-entry{display:grid;gap:8px;margin-top:10px}.pin-entry input{width:100%;padding:14px;border:1px solid #65edff88;border-radius:12px;background:#071823;color:#fff;font-size:20px;letter-spacing:.35em;text-align:center}';document.head.append(style);
  gate();
})();

/* Pattern unlock wraps the existing local vault key and never stores the drawn pattern. */
(() => {
  const KEY = 'sfn-local-pattern-v1';
  const DOTS = Array.from({ length: 9 }, (_, index) => ({
    id: index,
    x: 50 + (index % 3) * 100,
    y: 50 + Math.floor(index / 3) * 100
  }));
  const NS = 'http://www.w3.org/2000/svg';
  const encoder = new TextEncoder();
  const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const toBase64 = value => btoa(String.fromCharCode(...new Uint8Array(value)));
  const record = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); }
    catch { return null; }
  };

  async function derivePatternKey(pattern, salt) {
    const material = await crypto.subtle.importKey(
      'raw', encoder.encode(`Scott.F.N pattern unlock v1:${pattern}`), 'PBKDF2', false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 240000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  function setPath(svg, ids, tail) {
    const line = svg.querySelector('.sfn-pattern-line');
    const coords = ids.map(id => {
      const dot = DOTS[id];
      return `${dot.x},${dot.y}`;
    });
    if (tail && coords.length) coords.push(`${tail.x},${tail.y}`);
    line.setAttribute('points', coords.join(' '));
  }

  function drawSurface(svg, onComplete, onInvalid) {
    svg.setAttribute('viewBox', '0 0 300 300');
    svg.innerHTML = '<polyline class="sfn-pattern-line" points="" />' + DOTS.map(dot =>
      `<g class="sfn-pattern-node" data-dot="${dot.id}"><circle class="sfn-pattern-hit" cx="${dot.x}" cy="${dot.y}" r="34"/><circle class="sfn-pattern-ring" cx="${dot.x}" cy="${dot.y}" r="14"/><circle class="sfn-pattern-core" cx="${dot.x}" cy="${dot.y}" r="4"/></g>`
    ).join('');

    const path = [];
    let pointerId = null;
    let previous = null;
    const position = event => {
      const rect = svg.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * 300 / rect.width, y: (event.clientY - rect.top) * 300 / rect.height };
    };
    const addDot = id => {
      if (path.includes(id)) return;
      path.push(id);
      svg.querySelector(`[data-dot="${id}"]`)?.classList.add('selected');
      setPath(svg, path);
    };
    const nearestDot = (point, limit = 38) => {
      let nearest = null;
      let distance = limit;
      for (const dot of DOTS) {
        const next = Math.hypot(point.x - dot.x, point.y - dot.y);
        if (next < distance) { nearest = dot.id; distance = next; }
      }
      return nearest;
    };
    const crossDots = (from, to) => {
      const dx = to.x - from.x, dy = to.y - from.y;
      const lengthSquared = dx * dx + dy * dy;
      if (!lengthSquared) return;
      DOTS.map(dot => {
        const t = Math.max(0, Math.min(1, ((dot.x - from.x) * dx + (dot.y - from.y) * dy) / lengthSquared));
        const distance = Math.hypot(dot.x - (from.x + t * dx), dot.y - (from.y + t * dy));
        return { id: dot.id, t, distance };
      }).filter(item => !path.includes(item.id) && item.t > 0 && item.t < 1 && item.distance < 19)
        .sort((a, b) => a.t - b.t)
        .forEach(item => addDot(item.id));
    };
    const reset = () => {
      path.length = 0;
      previous = null;
      svg.querySelectorAll('.sfn-pattern-node.selected').forEach(node => node.classList.remove('selected'));
      setPath(svg, []);
    };

    svg.onpointerdown = event => {
      if (pointerId !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      pointerId = event.pointerId;
      svg.setPointerCapture?.(pointerId);
      reset();
      previous = position(event);
      const start = nearestDot(previous);
      if (start !== null) addDot(start);
    };
    svg.onpointermove = event => {
      if (pointerId !== event.pointerId) return;
      event.preventDefault();
      const next = position(event);
      if (previous) crossDots(previous, next);
      setPath(svg, path, next);
      previous = next;
    };
    svg.onpointerup = event => {
      if (pointerId !== event.pointerId) return;
      event.preventDefault();
      const end = position(event);
      if (previous) crossDots(previous, end);
      const lastDot = nearestDot(end);
      if (lastDot !== null) addDot(lastDot);
      pointerId = null;
      const value = path.join('-');
      if (path.length < 4) {
        reset();
        onInvalid('Connect at least 4 different dots.');
        return;
      }
      reset();
      onComplete(value);
    };
    svg.onpointercancel = () => { pointerId = null; reset(); };
  }

  function patternStyle() {
    const style = document.createElement('style');
    style.textContent = `
      .sfn-pattern-entry{margin-top:12px;padding:13px;border:1px solid #65edff55;border-radius:18px;background:linear-gradient(145deg,#071923,#06131a);text-align:center}
      .sfn-pattern-entry p,.sfn-pattern-setup p{margin:0 0 10px;color:#a9c7d1;font-size:12px;line-height:1.5}
      .sfn-pattern-pad{display:block;width:min(100%,280px);height:auto;margin:0 auto;touch-action:none;user-select:none;-webkit-user-select:none}
      .sfn-pattern-line{fill:none;stroke:#58f1ff;stroke-width:7;stroke-linecap:round;stroke-linejoin:round;opacity:.9;filter:drop-shadow(0 0 7px #39ddeb)}
      .sfn-pattern-hit{fill:transparent}.sfn-pattern-ring{fill:#102c3b;stroke:#6b8b9a;stroke-width:3;transition:fill .08s,stroke .08s}
      .sfn-pattern-core{fill:#b8eaf0;pointer-events:none}.sfn-pattern-node.selected .sfn-pattern-ring{fill:#087d91;stroke:#8bfbff;stroke-width:5;filter:drop-shadow(0 0 8px #41efff)}
      .sfn-pattern-node.selected .sfn-pattern-core{fill:#fff}
      .sfn-pattern-error{min-height:20px;margin:7px 0;color:#ff9aab;font-size:12px}
      .sfn-pattern-overlay{position:fixed;inset:0;z-index:10020;display:grid;place-items:center;overflow:auto;padding:16px;background:#02080de8;backdrop-filter:blur(12px)}
      .sfn-pattern-setup{width:min(100%,390px);margin:auto;padding:21px;border:1px solid #54ecf577;border-radius:24px;background:linear-gradient(145deg,#102431,#07131c);box-shadow:0 22px 80px #000b,0 0 35px #19ced022;color:#effbff;text-align:center}
      .sfn-pattern-setup h2{margin:0 0 8px;font-size:21px}.sfn-pattern-setup .sfn-pattern-pad{width:min(100%,300px)}
      .sfn-pattern-actions{display:flex;justify-content:center;gap:9px;margin-top:10px}
      .sfn-pattern-actions button{min-height:43px;padding:9px 15px;border:1px solid #54ecf577;border-radius:12px;background:#0b2935;color:#e9fcff;font-size:13px;font-weight:600;font-family:inherit;touch-action:manipulation}
      @media(max-height:560px){.sfn-pattern-overlay{padding:8px}.sfn-pattern-setup{padding:13px}.sfn-pattern-setup .sfn-pattern-pad{width:min(36vh,220px)}}
      @media(prefers-reduced-motion:reduce){.sfn-pattern-ring{transition:none}}
    `;
    document.head.append(style);
  }

  async function savePattern(pattern) {
    if (!secureKey) throw Error('Unlock the workspace with your password before setting a pattern.');
    const salt = crypto.getRandomValues(new Uint8Array(24));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrappingKey = await derivePatternKey(pattern, salt);
    const rawKey = await crypto.subtle.exportKey('raw', secureKey);
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, rawKey);
    localStorage.setItem(KEY, JSON.stringify({ salt: toBase64(salt), iv: toBase64(iv), wrapped: toBase64(wrapped), dots: 7 }));
  }

  async function unlockPattern(pattern) {
    const saved = record();
    if (!saved) throw Error('No unlock pattern is configured on this device.');
    try {
      const wrappingKey = await derivePatternKey(pattern, bytes(saved.salt));
      const rawKey = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(saved.iv) }, wrappingKey, bytes(saved.wrapped));
      await openVaultWithRawKey(toBase64(rawKey));
    } catch {
      throw Error('That pattern did not unlock this workspace.');
    }
  }

  function setup() {
    if (!secureKey) return toast('Open the workspace with your password before setting a pattern.');
    const overlay = document.createElement('div');
    overlay.className = 'sfn-pattern-overlay';
    overlay.innerHTML = '<section class="sfn-pattern-setup" role="dialog" aria-modal="true" aria-labelledby="sfnPatternTitle"><h2 id="sfnPatternTitle">Pattern unlock</h2><p>Draw a pattern through at least 4 dots, then draw it again to confirm. Your pattern is never saved; it only unlocks this device’s encrypted key. Keep your password for stronger protection and recovery.</p><svg class="sfn-pattern-pad" aria-label="Draw an unlock pattern"></svg><div class="sfn-pattern-error" role="status" aria-live="polite">Draw your new pattern.</div><div class="sfn-pattern-actions"><button type="button" data-pattern-cancel>Cancel</button></div></section>';
    document.body.append(overlay);
    const svg = overlay.querySelector('svg');
    const status = overlay.querySelector('.sfn-pattern-error');
    let firstPattern = null;
    drawSurface(svg, async pattern => {
      if (!firstPattern) {
        firstPattern = pattern;
        status.textContent = 'Now draw the same pattern again to confirm.';
        return;
      }
      if (pattern !== firstPattern) {
        firstPattern = null;
        status.textContent = 'Patterns did not match. Draw a new pattern.';
        return;
      }
      status.textContent = 'Securing your pattern…';
      try {
        await savePattern(pattern);
        overlay.remove();
        toast('Pattern unlock is ready on this device.');
        render();
      } catch (error) {
        status.textContent = error.message || 'Could not set up pattern unlock.';
      }
    }, message => { status.textContent = message; });
    overlay.querySelector('[data-pattern-cancel]').onclick = () => overlay.remove();
    overlay.addEventListener('click', event => { if (event.target === overlay) overlay.remove(); });
  }

  function addGateOption() {
    const gate = document.querySelector('#accessGate');
    if (!gate || !record() || gate.dataset.patternOption === '1') return;
    gate.dataset.patternOption = '1';
    const button = document.createElement('button');
    button.className = 'btn';
    button.type = 'button';
    button.textContent = 'Draw unlock pattern';
    button.style.marginTop = '10px';
    const row = document.createElement('div');
    row.className = 'sfn-pattern-entry';
    row.hidden = true;
    row.innerHTML = '<p>Draw your pattern through at least 4 dots.</p><svg class="sfn-pattern-pad" aria-label="Draw your unlock pattern"></svg><div class="sfn-pattern-error" role="status" aria-live="polite"></div><button type="button" class="access-link" data-pattern-close>Cancel pattern entry</button>';
    button.onclick = () => {
      row.hidden = !row.hidden;
      if (!row.hidden && !row.dataset.ready) {
        row.dataset.ready = '1';
        const status = row.querySelector('.sfn-pattern-error');
        drawSurface(row.querySelector('svg'), async pattern => {
          status.textContent = 'Checking pattern…';
          try { await unlockPattern(pattern); }
          catch (error) { status.textContent = error.message || 'Pattern unlock failed.'; }
        }, message => { status.textContent = message; });
      }
    };
    row.querySelector('[data-pattern-close]').onclick = () => { row.hidden = true; };
    gate.querySelector('#accessForm')?.after(button, row);
  }

  function updateSettings() {
    if (state.view !== 'appearance') return;
    const grid = document.querySelector('#settingsGrid');
    if (!grid || grid.querySelector('[data-action="setup-pattern"]')) return;
    grid.insertAdjacentHTML('beforeend', '<section class="setting-card"><div class="settings-card-head"><div><h3>Pattern unlock</h3><p>Draw a local pattern to reopen the encrypted workspace on this device.</p></div><span class="settings-card-icon">⌘</span></div><div class="settings-security-row"><span><strong>' + (record() ? 'Pattern enabled' : 'Not configured') + '</strong><small>Uses at least 4 dots. Keep your password for stronger protection and recovery.</small></span><button class="btn small" data-action="setup-pattern">' + (record() ? 'Replace pattern' : 'Set up pattern') + '</button></div></section>');
  }

  // Keep the alarm controls quiet until the user intentionally double taps the clock.
  const interactionStyle = document.createElement('style');
  interactionStyle.textContent = `.sfn-clock-widget{cursor:pointer}.sfn-clock-widget.sfn-clock-alarm-open{cursor:default}.sfn-clock-alarm-row,.sfn-clock-alarm-status{display:none}.sfn-clock-widget.sfn-clock-alarm-open .sfn-clock-alarm-row{display:flex}.sfn-clock-widget.sfn-clock-alarm-open .sfn-clock-alarm-status{display:block}.sfn-clock-ring-button{padding:7px 9px;border:1px solid #377c70;border-radius:5px;background:#102d2c;color:#9affd4;font:700 8px var(--mono);cursor:pointer;white-space:nowrap}.sfn-clock-ring-input{display:none}.app-identity img,.profile-dot{transform-origin:50% 65%;filter:drop-shadow(0 0 8px #43ffab33)}.top-actions .profile-dot{box-shadow:0 0 0 2px #2da96755,0 0 16px #2fffa855}.profile-dot{position:relative;background-position:center;background-size:cover;background-repeat:no-repeat}.sfn-photo-button{width:34px!important;height:34px!important;padding:0!important;font-size:16px!important}.profile-dot.has-profile-photo{color:transparent!important;text-shadow:none!important}.sfn-bottom-nav .sfn-nav-item,.sfn-bottom-nav .sfn-nav-item svg{transition:none!important}.sfn-bottom-nav .sfn-nav-item.active{transform:none!important;box-shadow:none!important}.sfn-bottom-nav .sfn-nav-item.active svg{filter:none!important;transform:none!important}.sfn-bottom-nav .sfn-nav-item.active:before{box-shadow:none!important}@media(max-width:760px){.sfn-photo-button{width:31px!important;height:31px!important;font-size:14px!important}}@media(prefers-reduced-motion:reduce){.app-identity img,.profile-dot{animation:none}}body.reduce-motion .app-identity img,body.reduce-motion .profile-dot{animation:none!important}`;
  document.head.append(interactionStyle);
  const fastUiStyle = document.createElement('style');
  fastUiStyle.textContent = `.top-tool-group .topicon,.call-banner,.call-banner .btn,.overview-strip .system-secure{animation-duration:.16s!important;animation-delay:0s!important}.quick,.btn,.navbtn,.topicon,.side-action,.contact,.sfn-nav-item{transition-duration:.08s!important}.mainpane{contain:layout paint}.mainpane > #panel{animation:sfnFastPanel .12s ease-out both;will-change:opacity,transform}@keyframes sfnFastPanel{from{opacity:.7;transform:translate3d(0,4px,0)}to{opacity:1;transform:translate3d(0,0,0)}}@media(prefers-reduced-motion:reduce){.mainpane > #panel{animation:none}}body.reduce-motion .mainpane > #panel{animation:none}`;
  document.head.append(fastUiStyle);

  function installSmartGuide() {
    if (!secureKey || localStorage.getItem('sfn-smart-guide-seen') === '1' || document.querySelector('.sfn-guide-overlay')) return;
    const steps = [
      {eyebrow:'WELCOME TO SCOTT.F.N',title:'Your local smart guide is ready',copy:'I can show you around this private workspace and point you to the tasks you use most. Everything stays on this device.',action:'Start tour'},
      {eyebrow:'PLAN YOUR DAY',title:'Calendar and clock',copy:'Open Calendar to add events. Double tap the rectangular clock to set an alarm, then choose an audio ring from your phone.',action:'Show calendar',view:'calendar'},
      {eyebrow:'KEEP LIFE MOVING',title:'Workspace tools',copy:'Inventory, PDF Scanner, Finance, Camera, and your games are grouped in Workspace so the home view stays clear.',action:'Open workspace',view:'lifekeep'},
      {eyebrow:'YOU ARE IN CONTROL',title:'Smart shortcuts',copy:'Use Settings for security, appearance, notifications, and pattern or biometric unlock. I will remember that you have completed this tour.',action:'Finish guide',view:'appearance'}
    ];
    let index = 0;
    const overlay = document.createElement('div');
    overlay.className = 'sfn-guide-overlay';
    overlay.innerHTML = '<section class="sfn-guide-card" role="dialog" aria-modal="true" aria-labelledby="sfnGuideTitle"><div class="sfn-guide-orb" aria-hidden="true"><span>SFN</span></div><div class="eyebrow" data-guide-eyebrow></div><h2 id="sfnGuideTitle" data-guide-title></h2><p data-guide-copy></p><div class="sfn-guide-progress" data-guide-progress></div><div class="sfn-guide-actions"><button class="btn subtle" type="button" data-guide-skip>Skip</button><button class="btn primary" type="button" data-guide-next></button></div></section>';
    document.body.append(overlay);
    const eyebrow = overlay.querySelector('[data-guide-eyebrow]');
    const title = overlay.querySelector('[data-guide-title]');
    const copy = overlay.querySelector('[data-guide-copy]');
    const progress = overlay.querySelector('[data-guide-progress]');
    const next = overlay.querySelector('[data-guide-next]');
    const finish = () => { localStorage.setItem('sfn-smart-guide-seen','1'); overlay.remove(); toast('SFN Guide is ready whenever you need it.'); };
    const renderStep = () => { const step = steps[index]; eyebrow.textContent = step.eyebrow; title.textContent = step.title; copy.textContent = step.copy; next.textContent = step.action; progress.innerHTML = steps.map((_,i) => `<i class="${i === index ? 'active' : ''}"></i>`).join(''); };
    next.addEventListener('click', () => { const step = steps[index]; if (step.view && typeof navigate === 'function') navigate(step.view); if (index === steps.length - 1) return finish(); index += 1; renderStep(); });
    overlay.querySelector('[data-guide-skip]').addEventListener('click', finish);
    overlay.addEventListener('click', event => { if (event.target === overlay) finish(); });
    renderStep();
  }
  const guideStyle = document.createElement('style');
  guideStyle.textContent = `.sfn-guide-overlay{position:fixed;inset:0;z-index:10030;display:grid;place-items:center;padding:20px;background:#02090be8;backdrop-filter:blur(15px);animation:sfnGuideFade .25s ease}.sfn-guide-card{width:min(100%,430px);padding:28px;border:1px solid #4af5bb88;border-radius:28px;background:linear-gradient(145deg,#102c27,#07141b 72%);box-shadow:0 24px 90px #000b,0 0 42px #18e99e25;color:#effff8;animation:sfnGuideRise .35s ease}.sfn-guide-orb{display:grid;place-items:center;width:76px;height:76px;margin:0 0 18px;border:1px solid #63ffc1;border-radius:25px;background:radial-gradient(circle at 35% 25%,#b5ffe355,#0c392d);box-shadow:0 0 24px #31f4a844,inset 0 0 18px #8affd41f;font:900 14px var(--mono);color:#b8ffe1;animation:sfnProfileFloat 3s ease-in-out infinite}.sfn-guide-card h2{margin:7px 0 10px;font-size:25px;letter-spacing:-.7px}.sfn-guide-card p{min-height:66px;margin:0;color:#aac4bc;font-size:12px;line-height:1.65}.sfn-guide-progress{display:flex;gap:6px;margin:18px 0}.sfn-guide-progress i{width:24px;height:3px;border-radius:5px;background:#285348}.sfn-guide-progress i.active{background:#66ffc1;box-shadow:0 0 10px #66ffc1}.sfn-guide-actions{display:flex;justify-content:space-between;gap:10px}.sfn-guide-actions .btn{min-height:43px;padding:10px 15px}.sfn-guide-actions .btn.primary{min-width:130px}@keyframes sfnGuideFade{from{opacity:0}to{opacity:1}}@keyframes sfnGuideRise{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}@media(max-width:480px){.sfn-guide-card{padding:22px;border-radius:23px}.sfn-guide-card h2{font-size:21px}.sfn-guide-card p{min-height:86px}}@media(prefers-reduced-motion:reduce){.sfn-guide-overlay,.sfn-guide-card,.sfn-guide-orb{animation:none}}`;
  document.head.append(guideStyle);
  window.addEventListener('sfn:unlocked', () => window.setTimeout(installSmartGuide, 700), {once:true});
  window.setTimeout(installSmartGuide, 1200);

  patternStyle();
  addGateOption();
  if (typeof window.showAccessGate === 'function') {
    const originalShowAccessGate = window.showAccessGate;
    window.showAccessGate = function (...args) {
      const result = originalShowAccessGate.apply(this, args);
      addGateOption();
      return result;
    };
  }
  window.addEventListener('sfn:render', () => { addGateOption(); updateSettings(); });
  document.addEventListener('click', event => {
    if (event.target.closest('[data-action="setup-pattern"]')) setup();
  });
})();

// Load the supplied Scott Nexus settings experience as an integrated view.
const nexusSettingsScript = document.createElement('script');
nexusSettingsScript.src = './settings-center.js';
nexusSettingsScript.onload = () => { if (state.view === 'appearance') render(); };
document.body.append(nexusSettingsScript);
