const CONFIG = window.SFN_FIREBASE_CONFIG || {};
const EMAIL_ACTION_SETTINGS = {
  url: 'https://nsc9ab-ops.github.io/crypt-secure-workspace/',
  handleCodeInApp: false
};
const configured = Boolean(CONFIG.apiKey && CONFIG.authDomain && CONFIG.projectId && CONFIG.appId && !CONFIG.projectId.startsWith('REPLACE_'));
const appBridge = window.SFNApp;
const panel = document.querySelector('#panel');
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const handleFormat = /^SFN-[A-Z0-9]{4}-([A-Z0-9]{4}|[A-F0-9]{5,1025})$/;
const handleCallsigns = ['NOVA','VEGA','LYRA','ALTA','AURA','APOL','CYGN','DRAC','ORBI','ATOM','QUAS','NEON','LUMA','ONYX','ZETA','VELA','MIRA','ARGO','ARIA','ECHO','AXIS','OPAL','ORCA','SAGE','RUNE','HELI','SOLA','NEXU','PULS','KILO','HEXA','APEX'];
let sdk = null;
let firebaseAuth = null;
let db = null;
let currentUser = null;
let memberProfile = null;
let memberProfileState = 'idle';
let authMode = 'register';
let authMethod = 'phone';
let phoneConfirmation = null;
let phoneRecaptcha = null;
let moduleError = '';
let memberStatus = '';
let relationships = [];
let profileByUid = new Map();
let activeRelationshipId = '';
let messages = [];
let unsubAuth = null;
let unsubRelationships = null;
let unsubMessages = null;
let unsubIncomingCalls = null;
let unsubCallDoc = null;
let unsubRemoteCandidates = null;
let activeCallRef = null;
let activeCallRole = '';
let activeCallStatus = '';
let callText = 'Messages are private to this member thread.';
let callDocumentReady = false;
let pendingIceCandidates = [];
let callBusy = false;
let peer = null;
let microphone = null;
let remoteStream = null;
let callTimeout = null;
let incomingCall = null;
let incomingCallToneId = '';
let initialMessageSnapshot = true;
let callStartedAt = 0;
let callTimer = null;
let keypadOpen = false;
let callMuted = false;
let selectedAudioOutput = null;
let dtmfDigits = '';
let messageLanguage = localStorage.getItem('sfn_message_language') || 'en';
let messageHologram = localStorage.getItem('sfn_message_hologram') === '1';
let firebaseStarted = false;

appBridge.views.members = 'Members & calls';
appBridge.views.communications = 'SMS & calls';

function pageHeader(){
  return '<div class="pagehead"><div><div class="eyebrow">SCOTT.F.N NETWORK</div><h1>Members & calls</h1><p>Find members by their generated Scott.F.N username, then message or call after they accept your request.</p>'+(navigator.onLine?'':'<div class="data-note" id="memberOfflineNotice" role="status">Offline: locally saved sections stay available. Previously loaded member data may be cached and updates will sync after reconnecting. New sign-in and live calls need internet.</div>')+'</div></div>';
}
function syncOfflineNotice(){
  const header=panel?.querySelector('.pagehead > div');
  const notice=panel?.querySelector('#memberOfflineNotice');
  if(!navigator.onLine&&!notice)header?.insertAdjacentHTML('beforeend','<div class="data-note" id="memberOfflineNotice" role="status">Offline: locally saved sections stay available. Previously loaded member data may be cached and updates will sync after reconnecting. New sign-in and live calls need internet.</div>');
  if(navigator.onLine)notice?.remove();
}
function statusBox(text=memberStatus){
  const message=text||'';
  return '<div id="memberStatus" role="status" aria-live="polite" class="data-note" style="margin:12px 0"'+(message?'':' hidden')+'>'+esc(message)+'</div>';
}
function setStatus(text, isError=false){
  memberStatus=text||'';
  const el=document.querySelector('#memberStatus');
  if(el){el.hidden=!memberStatus;el.textContent=memberStatus;el.style.borderColor=isError?'#70434a':'';el.style.color=isError?'#ffb2b3':'';}
}
function friendlyError(error){
  const code=error?.code||'';
  if(code.includes('operation-not-allowed')||String(error?.message||'').includes('OPERATION_NOT_ALLOWED'))return authMethod==='email'?'Email and password sign-in is disabled in Firebase. Enable the Email/Password provider in Authentication settings.':'Firebase is blocking SMS sign-in. In Authentication settings, enable Phone, allow your SMS region, add this site as an authorized domain, and link billing if Firebase requests it.';
  if(code.includes('unauthorized-continue-uri'))return 'Firebase rejected the email verification link because this site is not authorized. In Firebase Console → Authentication → Settings → Authorized domains, add nsc9ab-ops.github.io, save, then resend the verification email.';
  if(code.includes('unauthorized-domain'))return 'Firebase blocked sign-in because this site is not authorized. In Firebase Console → Authentication → Settings → Authorized domains, add nsc9ab-ops.github.io and save.';
  if(code.includes('popup-blocked'))return 'Allow pop-ups for this site to finish Google sign-in, then try again.';
  if(code.includes('popup-closed-by-user')||code.includes('cancelled-popup-request'))return 'Google sign-in was cancelled.';
  if(code.includes('configuration-not-found')||String(error?.message||'').includes('CONFIGURATION_NOT_FOUND'))return 'Firebase is blocking SMS sign-in. In Authentication settings, enable Phone, allow your SMS region, add this site as an authorized domain, and link billing if Firebase requests it.';
  if(code.includes('invalid-credential')||code.includes('user-not-found')||code.includes('wrong-password'))return 'Email or password was not accepted.';
  if(code.includes('weak-password'))return 'Choose a stronger password with at least 12 characters.';
  if(code.includes('invalid-email'))return 'Enter a valid email address.';
  if(code.includes('email-already-in-use'))return 'That email already has an account. Choose Sign in.';
  if(code.includes('user-disabled'))return 'This account has been disabled. Contact the app administrator.';
  if(code.includes('requires-recent-login'))return 'For security, sign out and sign in again before retrying.';
  if(code.includes('too-many-requests'))return 'Too many attempts. Wait a while and try again.';
  if(code.includes('internal-error'))return 'Phone verification could not start. Refresh the page and confirm this site is an authorized Firebase domain.';
  if(code.includes('permission-denied'))return 'Firebase blocked this member action. The project owner must deploy the latest firestore.rules from this app; until then, username search and connection requests can fail.';
  if(code.includes('unavailable'))return 'Firebase is temporarily unavailable. Your Internet connection is still detected; tap Retry in a moment.';
  if(code.includes('network-request-failed'))return 'The sign-in service could not be reached. Your browser may still be online; check that Firebase allows this site, then retry.';
  return error?.message||'The action could not be completed.';
}
function configView(){
  return pageHeader()+'<div class="two-col"><div class="card"><div class="cardhead"><h2>Connect Firebase</h2><span class="tag warn">SETUP NEEDED</span></div><p class="hint">The member service is prepared, but this website is not connected to a Firebase project yet. A project supplies Google, phone, and email sign-in plus the live message database.</p><ol class="hint" style="line-height:1.9;padding-left:20px"><li>Create a Firebase project and register a Web app.</li><li>Enable Google, Email/Password, and Phone providers. Configure the SMS region policy and link billing if the project asks for it. New projects allow no SMS regions until a policy is set.</li><li>Add <code>nsc9ab-ops.github.io</code> to Authentication authorized domains.</li><li>Create a Cloud Firestore database.</li><li>Paste the public Web app configuration into <code>firebase-config.js</code>.</li><li>Deploy this project’s <code>firestore.rules</code> and indexes.</li></ol><p class="hint">Phone sign-in uses SMS and reCAPTCHA. Standard messaging rates may apply. The Firebase Web config is public client configuration; never put Admin SDK keys in this website.</p><a class="btn primary" href="https://console.firebase.google.com/project/scottfx-44d9b/authentication/providers" target="_blank" rel="noopener noreferrer">Open Firebase sign-in setup ↗</a></div><div class="card"><div class="cardhead"><h2>Voice call setup</h2><span class="tag">WEBRTC</span></div><p class="hint">Voice calling uses WebRTC. A TURN relay is recommended so calls can connect when the two devices cannot reach each other directly. TURN credentials should come from a protected service and should not be committed into the public website.</p><p class="hint">Current placeholder configuration includes public STUN only, so calls may fail on some networks until a TURN service is configured.</p></div></div>';
}
function authView(){
  const registering=authMode==='register';
  const setupLink='<a class="btn subtle" href="https://console.firebase.google.com/project/scottfx-44d9b/authentication/providers" target="_blank" rel="noopener noreferrer">Open Firebase sign-in setup ↗</a>';
  const phone=phoneConfirmation?.phone||'';
  const form=authMethod==='email'?'<div class="field"><label for="memberEmail">Email address</label><input id="memberEmail" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></div><div class="field"><label for="memberPassword">Password</label><input id="memberPassword" type="password" autocomplete="'+(registering?'new-password':'current-password')+'" required minlength="12" maxlength="128" placeholder="At least 12 characters"></div>'+(registering?'<div class="field"><label for="memberPasswordConfirm">Confirm password</label><input id="memberPasswordConfirm" type="password" autocomplete="new-password" required minlength="12" maxlength="128" placeholder="Enter your password again"></div>':'')+'<button class="btn primary" style="width:100%" id="memberAuthSubmit" type="submit">'+(registering?'Create account and send verification':'Sign in with email')+'</button>':phoneConfirmation?'<div class="field"><label for="memberPhone">Phone number</label><input id="memberPhone" type="tel" value="'+esc(phone)+'" readonly></div><div class="field"><label for="memberCode">SMS verification code</label><input id="memberCode" inputmode="numeric" autocomplete="one-time-code" required maxlength="8" placeholder="Enter the code sent by SMS"></div><button class="btn primary" style="width:100%" id="memberAuthSubmit" type="submit">Verify phone and continue</button>':'<div class="field"><label for="memberPhone">Phone number</label><input id="memberPhone" type="tel" autocomplete="tel" required maxlength="20" placeholder="+1 555 123 4567"></div><div id="memberRecaptcha"></div><button class="btn primary" style="width:100%" id="memberAuthSubmit" type="submit">Send SMS verification code</button>';
  return pageHeader()+'<div class="two-col"><div class="card"><div class="cardhead"><h2>'+(authMethod==='email'?'Email and password':'Sign in with your phone')+'</h2><span class="tag">'+(authMethod==='email'?'EMAIL VERIFIED':'SMS VERIFIED')+'</span></div><p class="hint">'+(authMethod==='email'?'Use an email address and password. New accounts must verify the address before member features are enabled.':'Use your phone number in international format. Firebase will send a one-time SMS code, then Scott.F.N will generate your member username.')+'</p><div class="button-row" style="margin:10px 0"><button class="btn '+(authMethod==='phone'?'primary':'subtle')+'" type="button" data-member="auth-method" data-method="phone">Phone</button><button class="btn '+(authMethod==='email'?'primary':'subtle')+'" type="button" data-member="auth-method" data-method="email">Email & password</button></div>'+statusBox()+'<form id="memberAuthForm">'+form+'</form><div class="button-row" style="margin-top:12px">'+(phoneConfirmation?'<button class="btn subtle" type="button" data-member="phone-start-over">Use a different number</button>':'<button class="btn subtle" type="button" data-member="toggle-auth">'+(registering?'Already a member? Sign in':'Create a member account')+'</button>')+(authMethod==='email'&&!registering?'<button class="btn subtle" type="button" data-member="reset-password">Forgot password?</button>':'')+'</div></div><div class="card"><div class="cardhead"><h2>Member safety</h2><span class="tag">PRIVATE THREADS</span></div><p class="hint">Verified accounts can search usernames. A member must accept your request before you can message or call.</p><p class="hint">Messages use Firebase Authentication and the supplied Firestore rules once those rules are deployed. They are not end-to-end encrypted like WhatsApp. Never share your password or SMS code.</p><p class="hint">Offline member data is stored in this browser&#39;s persistent cache and may remain after sign-out. Use a trusted, private device.</p><p class="hint">Email and phone sign-ins may create separate accounts unless explicitly linked in Firebase.</p><p class="hint">Voice calls request microphone access only after you tap Call.</p><div class="button-row" style="margin-top:14px">'+setupLink+'</div></div></div>';
}
function profileHandle(){
  const loading=memberProfileState==='loading',failed=memberProfileState==='error',local=memberProfileState==='local';
  const title=memberProfile?esc(memberProfile.handle):loading?'Generating your unique ID…':failed?'Username unavailable':'Sign in to get your username';
  const hint=memberProfile?(local?'Generated from your signed-in account on this device. It will become searchable after syncing online.':'Share this unique code so trusted members can find you.'):loading?'Creating your unique Scott.F.N identity…':failed?'The account service could not load your profile. Check your connection, then retry.':'Sign in to create or view your member username.';
  const action=memberProfile?(local?'<button class="btn small" data-member="retry-profile">Sync now</button><button class="btn small" data-member="copy-handle">Copy ID</button>':'<button class="btn small" data-member="copy-handle">Copy ID</button>'):failed&&currentUser?'<button class="btn small" type="button" data-member="retry-profile">Retry</button>':'<button class="btn small" type="button" disabled>Copy ID</button>';
  return '<div class="card sfn-identity-card" style="margin-bottom:14px" aria-live="polite"><div class="sfn-identity-topline"><span>SCOTT.F.N · MEMBER ID</span><span class="sfn-identity-status"><i aria-hidden="true"></i>'+(memberProfile?(local?'SYNC PENDING':'RESERVED'):loading?'SYNCING':failed?'OFFLINE':'SECURE')+'</span></div><div class="cardhead"><div><div class="smalllabel">YOUR UNIQUE USERNAME</div><strong class="sfn-identity-handle">'+title+'</strong></div>'+action+'</div><div class="button-row"><span class="hint">'+hint+'</span>'+(memberProfile?'<button class="btn small subtle" data-member="sign-out">Sign out</button>':'')+'</div></div>';
}
function statusLabel(rel){
  if(rel.status==='accepted')return 'Connected';
  if(rel.status==='pending'&&rel.recipientUid===currentUser?.uid)return 'Wants to connect';
  if(rel.status==='pending')return 'Request sent';
  return 'Request declined';
}
function relationshipList(){
  if(!relationships.length)return '<div class="empty">No members yet. Add someone by their generated username.</div>';
  return relationships.map(rel=>{
    const otherUid=(rel.members||[]).find(uid=>uid!==currentUser?.uid)||'';
    const other=profileByUid.get(otherUid)||{handle:'Loading member…'};
    let controls='';
    if(rel.status==='accepted')controls='<button class="btn small" data-member="open-thread" data-rel="'+esc(rel.id)+'">Open chat</button>';
    else if(rel.status==='pending'&&rel.recipientUid===currentUser?.uid)controls='<button class="btn small primary" data-member="accept-request" data-rel="'+esc(rel.id)+'">Accept</button>';
    return '<div class="eventrow"><span class="staticon">'+(rel.status==='accepted'?'✓':'◌')+'</span><div class="rowmain"><strong>'+esc(other.handle||otherUid)+'</strong><small>'+esc(statusLabel(rel))+'</small></div>'+controls+'</div>';
  }).join('');
}
function incomingCallCard(){
  if(!incomingCall)return '';
  const profile=profileByUid.get(incomingCall.data.callerUid)||{};
  return '<div class="data-note" style="margin:12px 0"><strong>Incoming voice call from '+esc(profile.handle||'Scott.F.N member')+'</strong><div class="button-row" style="margin-top:10px"><button class="btn primary" data-member="accept-call" data-call="'+esc(incomingCall.id)+'" '+(callBusy?'disabled':'')+'>Answer</button><button class="btn" data-member="decline-call" data-call="'+esc(incomingCall.id)+'" '+(callBusy?'disabled':'')+'>Decline</button></div></div>';
}
function messageBubbles(){
  return messages.map(message=>{
    const own=message.senderUid===currentUser?.uid;
    const sender=own?(memberProfile?.handle||'You'):(profileByUid.get(message.senderUid)?.handle||'Member');
    const date=message.createdAt?.toDate?.();
    return '<div class="bubble '+(own?'mine':'')+'"><span class="sfn-message-sender">'+esc(sender)+'</span>'+esc(message.text)+'<time>'+esc(date?date.toLocaleString():'Sending…')+'</time></div>';
  }).join('');
}
function threadView(){
  const rel=relationships.find(item=>item.id===activeRelationshipId&&item.status==='accepted');
  if(!rel)return '<div class="empty">Select an accepted member to open your private thread.</div>';
  const otherUid=rel.members.find(uid=>uid!==currentUser.uid);
  const other=profileByUid.get(otherUid)||{handle:'Member'};
  const items=messageBubbles();
  const callAction=activeCallRef?.id&&activeCallStatus!=='ended'?'end-call':'start-call';
  const callLabel=callAction==='end-call'?'End call':'☎ Call';
  const latest=messages[messages.length-1]?.text||'';const tone=/\b(thank|great|love|happy|safe|good)\b/i.test(latest)?'Warm tone':/\b(help|urgent|sorry|problem)\b/i.test(latest)?'Needs attention':'Neutral tone';
  return (activeCallRef&&activeCallStatus!=='ended'?callHud(other):'')+'<div class="card sfn-message-shell '+(messageHologram?'sfn-hologram-mode':'')+'"><div class="sfn-message-header"><button type="button" class="sfn-message-back" data-communication="back-communications" aria-label="Back to communications">‹</button><div class="sfn-contact-orb">'+esc((other.handle||'M').slice(0,2).toUpperCase())+'</div><div class="sfn-message-title"><h2>'+esc(other.handle||'Member')+'</h2><small><span class="sfn-online-dot"></span>Verified member · Private thread</small></div><div class="sfn-message-actions"><span class="tag">AUTHENTICATED</span><button class="btn small" data-member="'+callAction+'" '+(callBusy?'disabled':'')+'>'+callLabel+'</button></div></div><div id="memberCallStatus" class="hint sfn-message-status" role="status">'+esc(callText)+'</div><div class="sfn-message-strip"><span>✦ SCOTT.F.N SECURE MESSAGING</span><span>Firebase rules active</span></div><div class="sfn-message-tools"><div><strong>Neural conversation layer</strong><small>'+tone+' · local signal</small></div><div class="sfn-tool-actions"><button type="button" data-message-tool="language" title="Choose message language">'+(messageLanguage==='sw'?'SW':messageLanguage==='zh'?'中':'EN')+'</button><button type="button" data-message-tool="hologram" aria-pressed="'+messageHologram+'">◇ '+(messageHologram?'Holo on':'Holo view')+'</button></div></div><div class="sfn-language-row" '+(messageLanguage==='en'?'hidden':'')+'><span>Message language</span><button type="button" data-message-language="en">English</button><button type="button" data-message-language="sw">Kiswahili</button><button type="button" data-message-language="zh">中文</button></div><div id="memberMessages" class="chatmessages sfn-neural-feed" style="height:300px;min-height:200px;border:1px solid var(--line);border-radius:12px;margin:12px 0">'+(items||'<div class="chatwelcome">Start a private conversation with '+esc(other.handle||'this member')+'.</div>')+'</div><div class="sfn-smart-replies"><button type="button" data-message-suggestion="I’m available to talk.">I’m available to talk</button><button type="button" data-message-suggestion="Thanks, I’ll get back to you soon.">Thanks, I’ll reply soon</button><button type="button" data-message-suggestion="Can we call now?">Can we call now?</button></div><form id="memberMessageForm" class="composer sfn-message-composer" style="padding:0;border:0"><button type="button" class="icon-control" data-message-action="voice" title="Voice input">◉</button><textarea id="memberMessageInput" maxlength="3000" placeholder="Write a private message…" required></textarea><button class="btn primary" type="submit">Send ↗</button></form></div>';
}
function callHud(other){
  const elapsed=callStartedAt?Math.floor((Date.now()-callStartedAt)/1000):0;
  const duration=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0');
  const state=activeCallStatus==='active'?'Connected':activeCallStatus==='ringing'?'Calling…':'Connecting…';
  return '<section class="sfn-call-hud" aria-label="Voice call controls"><div class="sfn-call-head"><span class="sfn-live-dot"></span><span>'+state+'</span><time id="sfnCallTimer">'+duration+'</time><span class="tag">SECURE VOICE</span></div><div class="sfn-call-person"><div class="sfn-call-avatar" aria-hidden="true">'+esc((other.handle||'M').slice(0,2).toUpperCase())+'</div><h2>'+esc(other.handle||'Member')+'</h2><p>Scott.F.N voice call · You: '+esc(memberProfile?.handle||'Member')+'</p></div><div class="sfn-call-wave" aria-hidden="true">'+Array.from({length:30},(_,i)=>'<i style="--bar:'+((i*7)%18+8)+'px;--delay:'+(-i*45)+'ms"></i>').join('')+'</div><div class="sfn-call-controls"><button type="button" class="sfn-call-control '+(callMuted?'selected':'')+'" data-call-control="mute" aria-pressed="'+callMuted+'"><b>◖</b><span>'+(callMuted?'Unmute':'Mute')+'</span></button><button type="button" class="sfn-call-control '+(keypadOpen?'selected':'')+'" data-call-control="keypad" aria-pressed="'+keypadOpen+'"><b>▦</b><span>Keypad</span></button><button type="button" class="sfn-call-control '+(selectedAudioOutput?'selected':'')+'" data-call-control="bluetooth" aria-pressed="'+Boolean(selectedAudioOutput)+'"><b>♬</b><span>'+(selectedAudioOutput?'Audio selected':'Bluetooth audio')+'</span></button><button type="button" class="sfn-call-control sfn-call-end" data-call-control="hangup"><b>☎</b><span>End call</span></button></div>'+(keypadOpen?'<div class="sfn-call-keypad"><div id="sfnDtmfDisplay">'+esc(dtmfDigits||'Enter tone')+'</div>'+['1','2','3','4','5','6','7','8','9','*','0','#'].map(digit=>'<button type="button" data-dtmf="'+digit+'">'+digit+'</button>').join('')+'</div>':'')+'<p class="sfn-call-note">Member calls use the Internet. Connect your Bluetooth headset in Android settings, then choose Bluetooth audio here when supported.</p></section>';
}

async function chooseCallAudioOutput(){
  const media=navigator.mediaDevices,audio=document.querySelector('#memberRemoteAudio');
  if(!media?.selectAudioOutput||typeof audio?.setSinkId!=='function'){
    if(typeof window.sfnNative?.openBluetoothSettings==='function'){
      window.sfnNative.openBluetoothSettings();
      return callStatus('Bluetooth settings opened. Connect your headset, then return to the call; Android will route call audio to it.');
    }
    return callStatus('Pair your Bluetooth headset in device settings. The call uses your device’s current audio route.');
  }
  try{
    const device=await media.selectAudioOutput();
    await audio.setSinkId(device.deviceId);
    selectedAudioOutput={deviceId:device.deviceId,label:device.label||'Selected audio device'};
    callStatus('Call audio routed to '+selectedAudioOutput.label+'.');appBridge.render();
  }catch(error){if(error?.name!=='NotAllowedError'&&error?.name!=='AbortError')callStatus(error.message||'Could not change call audio output.');}
}
function signedInView(){
  return pageHeader()+statusBox()+'<div class="data-note">Messages are protected by Firebase Authentication and Firestore rules after setup. They are not end-to-end encrypted. Offline member data stays in this browser after sign-out, so use a trusted device. Calls may need a TURN relay for some networks.</div>'+profileHandle()+incomingCallCard()+'<div class="two-col" style="margin-top:14px"><div><div class="card"><div class="cardhead"><h2>Find a member</h2><span class="tag">EXACT USERNAME</span></div><p class="hint">Paste the other member’s complete username from their account card. Older usernames may have a shorter format.</p><form id="memberLookupForm" class="button-row"><input style="flex:1;min-width:180px;border:1px solid var(--line);border-radius:9px;padding:10px;background:#0b191d;color:var(--text)" id="memberLookup" maxlength="1034" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Enter or paste complete username" required><button class="btn" type="button" data-member="paste-username">Paste</button><button class="btn primary" type="submit">Find / request</button></form></div><div class="card" style="margin-top:14px"><div class="cardhead"><h2>Your members</h2><span class="tag">'+relationships.filter(rel=>rel.status==='accepted').length+' CONNECTED</span></div><div class="inventory-list">'+relationshipList()+'</div></div></div><div>'+threadView()+'</div></div><p class="hint" style="margin-top:14px">Use verified Firebase accounts only. Never share reset codes, passwords, or one-time sign-in codes with another member.</p>';
}
function communicationsView(){const accepted=relationships.filter(x=>x.status==='accepted'),pending=relationships.filter(x=>x.status==='pending'),active=activeRelationshipId&&relationships.find(x=>x.id===activeRelationshipId);return pageHeader().replace('Members & calls','Messages & calls')+profileHandle()+'<div class="welcome"><div><div class="eyebrow">SCOTT.F.N COMMUNICATIONS</div><h2>Your private communication room</h2><p>Send in-app messages and make voice calls over the internet. Wi-Fi or a hotspot with internet works; data charges may apply. Calls use internet data, not cellular voice minutes or SMS.</p></div><div class="button-row"><button class="btn primary" data-communication="add-friend">＋ Add friend</button><button class="btn" data-communication="open-members">Manage members</button><button class="btn" data-communication="open-arcade">Play Arcade</button></div></div><div class="grid stats"><div class="card"><div class="statlabel">Connected friends</div><div class="statnum">'+accepted.length+'</div><div class="statfoot">ready for messages and calls</div></div><div class="card"><div class="statlabel">Requests</div><div class="statnum">'+pending.length+'</div><div class="statfoot">waiting for action</div></div><div class="card"><div class="statlabel">Messages</div><div class="statnum">'+messages.length+'</div><div class="statfoot">in the active thread</div></div><div class="card"><div class="statlabel">Call status</div><div class="statnum" style="font-size:18px">'+(activeCallRef?'ACTIVE':'READY')+'</div><div class="statfoot">microphone starts only after Call</div></div></div><div class="two-col"><div class="card"><div class="cardhead"><h2>Internet messages</h2><span class="tag">FIREBASE THREADS</span></div>'+(accepted.length?accepted.map(rel=>{const uid=rel.members.find(x=>x!==currentUser.uid),profile=profileByUid.get(uid)||{handle:'Member'};return '<div class="eventrow"><span class="staticon">◌</span><div class="rowmain"><strong>'+esc(profile.handle)+'</strong><small>Verified connection · private thread</small></div><button class="btn small" data-communication="open-thread" data-rel="'+esc(rel.id)+'">Open chat</button></div>'}).join(''):'<div class="empty">No accepted friends yet. Add a friend using their generated username.</div>')+'</div><div class="card"><div class="cardhead"><h2>Internet calls</h2><span class="tag">WEBRTC</span></div><p class="hint">Calls use your microphone over the internet. A Wi-Fi hotspot works when it has internet access. On Android, pair a Bluetooth headset and use Bluetooth audio during a call. Calls do not use carrier voice minutes; your internet provider may charge for data.</p>'+(accepted.length?accepted.map(rel=>{const uid=rel.members.find(x=>x!==currentUser.uid),profile=profileByUid.get(uid)||{handle:'Member'};return '<div class="eventrow"><span class="staticon">☎</span><div class="rowmain"><strong>'+esc(profile.handle)+'</strong><small>Voice call available</small></div><button class="btn small primary" data-communication="call" data-rel="'+esc(rel.id)+'">Call</button></div>'}).join(''):'<div class="empty">Connect with a friend before starting a call.</div>')+'</div></div><div class="card" style="margin-top:14px"><div class="cardhead"><h2>Communication safety</h2><span class="tag">PRIVATE BY DEFAULT</span></div><p class="hint">Only accepted members can exchange messages or call. Never share passwords, recovery codes, or SMS verification codes.</p></div>'}
function renderMembers(){
  if(!panel)return;
  document.querySelector('#crumbTitle').textContent='Members & calls';
  if(!configured){panel.innerHTML=configView();return;}
  if(!currentUser){panel.innerHTML=authView();installGoogleAuthButton();return;}
  if(appBridge.getState().view==='communications'){panel.innerHTML=communicationsView();return;}
  if(currentUser.email&&!currentUser.emailVerified){panel.innerHTML=pageHeader()+'<div class="card"><div class="cardhead"><h2>Verify your email</h2><span class="tag warn">ACTION NEEDED</span></div>'+statusBox('We sent a verification link to '+currentUser.email+'. Open it, then return here and check verification status.')+'<div class="button-row"><button class="btn primary" data-member="refresh-email">I verified my email</button><button class="btn" data-member="resend-verification">Resend verification email</button><button class="btn subtle" data-member="sign-out">Sign out</button></div></div>';return;}
  panel.innerHTML=signedInView();
  const lookupForm=document.querySelector('#memberLookupForm');
  const lookupInput=lookupForm?.querySelector('#memberLookup');
  if(lookupInput)lookupInput.placeholder='Paste complete username';
  if(lookupForm?.previousElementSibling)lookupForm.previousElementSibling.textContent='Paste the other member’s complete username from their account card. Older usernames may have a shorter format.';
  const remoteAudio=document.querySelector('#memberRemoteAudio');
  if(remoteAudio&&remoteStream)remoteAudio.srcObject=remoteStream;
  const messageBox=document.querySelector('#memberMessages');
  if(messageBox)messageBox.scrollTop=messageBox.scrollHeight;
}

function installGoogleAuthButton(){
  if(phoneConfirmation||panel.querySelector('[data-member="google-signin"]'))return;
  const methods=panel.querySelector('.button-row[style*="margin:10px 0"]');
  if(!methods)return;
  const button=document.createElement('button');
  button.type='button';
  button.className='btn';
  button.dataset.member='google-signin';
  button.setAttribute('aria-label','Continue with Google');
  button.style.cssText='display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:44px;margin:0 0 14px;background:#fff;border:1px solid #dadce0;border-radius:8px;color:#3c4043;font:500 14px Arial,sans-serif;box-shadow:0 1px 2px #0002';
  button.innerHTML='<img src="assets/google-g.svg" alt="" width="20" height="20">Continue with Google';
  methods.after(button);
}

async function signInWithGoogle(){
  if(!firebaseAuth){setStatus('Firebase is still connecting. Check the Internet and retry.',true);return;}
  try{
    setStatus('Opening Google sign-in…');
    const provider=new sdk.GoogleAuthProvider();
    provider.setCustomParameters({prompt:'select_account'});
    const credential=await sdk.signInWithPopup(firebaseAuth,provider);
    await loadVerifiedUser(credential.user);
  }catch(error){
    if(error?.code?.includes('operation-not-allowed'))setStatus('Google sign-in is disabled. Enable Google in Firebase Authentication, then try again.',true);
    else setStatus(friendlyError(error),true);
  }
}

function installMemberNavigation(){
  const nav=document.querySelector('#railnav');
  const button=nav?.querySelector('[data-view="members"]');
  if(button){button.title='Members and calls';button.setAttribute('aria-label','Members and calls');}
}
function stopCloudListeners(){
  unsubRelationships?.();unsubRelationships=null;
  unsubIncomingCalls?.();unsubIncomingCalls=null;
  unsubMessages?.();unsubMessages=null;
  unsubCallDoc?.();unsubCallDoc=null;
  unsubRemoteCandidates?.();unsubRemoteCandidates=null;
}
function clearMemberSession(){
  stopCloudListeners();
  if(activeCallRef)void closeCall(true);
  currentUser=null;memberProfile=null;memberProfileState='idle';relationships=[];profileByUid=new Map();activeRelationshipId='';messages=[];incomingCall=null;
}
function generatedHandle(user){
  const uid=String(user?.uid||'');
  if(!uid.length)throw Error('A signed-in account is required to generate your username.');
  const bytes=new TextEncoder().encode(uid);
  let hash=2166136261;
  for(const byte of bytes)hash=Math.imul(hash^byte,16777619);
  const callsign=handleCallsigns[(hash>>>0)%handleCallsigns.length];
  const suffix='F'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('').toUpperCase();
  return 'SFN-'+callsign+'-'+suffix;
}
function cachedProfileKey(uid){return 'sfn_member_profile_'+uid;}
function readCachedProfile(uid){
  try{
    const value=JSON.parse(localStorage.getItem(cachedProfileKey(uid))||'null');
    return value&&value.uid===uid&&handleFormat.test(String(value.handle||''))?value:null;
  }catch{return null}
}
function cacheProfile(profile){
  if(!profile?.uid||!handleFormat.test(String(profile.handle||'')))return;
  try{localStorage.setItem(cachedProfileKey(profile.uid),JSON.stringify({uid:profile.uid,handle:profile.handle,displayName:profile.displayName||profile.handle}));}catch{}
}
async function ensureProfile(user){
  const handle=generatedHandle(user);
  const userRef=sdk.doc(db,'users',user.uid);
  const handleRef=sdk.doc(db,'handles',handle);
  const result=await sdk.runTransaction(db,async tx=>{
    const [handleSnap,profileSnap]=await Promise.all([tx.get(handleRef),tx.get(userRef)]);
    if(handleSnap.exists()&&handleSnap.data().uid!==user.uid)throw Error('This generated ID is already mapped to another account. Contact support.');
    const oldProfile=profileSnap.exists()?profileSnap.data():null;
    const profile=oldProfile?{...oldProfile,uid:user.uid,handle,displayName:handle}:{uid:user.uid,handle,displayName:handle,createdAt:sdk.serverTimestamp()};
    if(!handleSnap.exists())tx.set(handleRef,{uid:user.uid,handle,createdAt:sdk.serverTimestamp()});
    if(!oldProfile||oldProfile.handle!==handle||oldProfile.displayName!==handle)tx.set(userRef,profile);
    return {...profile,createdAt:oldProfile?.createdAt||null};
  });
  cacheProfile(result);
  return result;
}
async function loadRelationships(user){
  unsubRelationships?.();
  const q=sdk.query(sdk.collection(db,'relationships'),sdk.where('members','array-contains',user.uid));
  unsubRelationships=sdk.onSnapshot(q,async snapshot=>{
    relationships=snapshot.docs.map(doc=>({id:doc.id,...doc.data()}));
    const otherUids=[...new Set(relationships.flatMap(rel=>rel.members||[]).filter(uid=>uid!==user.uid))];
    const entries=await Promise.all(otherUids.map(async uid=>{
      try{const profile=await sdk.getDoc(sdk.doc(db,'users',uid));return [uid,profile.exists()?profile.data():null]}catch{return [uid,null]}
    }));
    profileByUid=new Map(entries.filter(([,profile])=>profile));
    if(activeRelationshipId&&!relationships.some(rel=>rel.id===activeRelationshipId&&rel.status==='accepted')){
      activeRelationshipId='';messages=[];unsubMessages?.();unsubMessages=null;
    }
    appBridge.render();
  },error=>setStatus(friendlyError(error),true));
}
function listenMessages(relationshipId){
  unsubMessages?.();unsubMessages=null;messages=[];activeRelationshipId=relationshipId;initialMessageSnapshot=true;
  const q=sdk.query(sdk.collection(db,'relationships',relationshipId,'messages'),sdk.orderBy('createdAt','desc'),sdk.limit(100));
  unsubMessages=sdk.onSnapshot(q,snapshot=>{
    const next=snapshot.docs.map(doc=>({id:doc.id,...doc.data()})).reverse();
    if(!initialMessageSnapshot&&next.some(message=>message.senderUid!==currentUser?.uid&&!messages.some(old=>old.id===message.id))){window.sfnPlayAlert?.('message');const newest=next.find(message=>message.senderUid!==currentUser?.uid&&!messages.some(old=>old.id===message.id));window.dispatchEvent(new CustomEvent('sfn:notification',{detail:{kind:'message',title:'New member message',body:newest?.text||'You received a new message.'}}));}
    initialMessageSnapshot=false;messages=next;
    const messageBox=document.querySelector('#memberMessages');
    if(messageBox){const items=messageBubbles();messageBox.innerHTML=items||'<div class="chatwelcome">Start a conversation with this member.</div>';messageBox.scrollTop=messageBox.scrollHeight;}
  },error=>setStatus(friendlyError(error),true));
}
function listenIncomingCalls(user){
  unsubIncomingCalls?.();
  const q=sdk.query(sdk.collection(db,'calls'),sdk.where('members','array-contains',user.uid),sdk.where('status','==','ringing'));
  unsubIncomingCalls=sdk.onSnapshot(q,snapshot=>{
    const hit=snapshot.docs.map(item=>({id:item.id,data:item.data(),ref:item.ref})).find(item=>{
      const createdAt=item.data().createdAt?.toDate?.()?.getTime();
      return item.data().calleeUid===user.uid&&item.id!==activeCallRef?.id&&createdAt&&Date.now()-createdAt<120000;
    })||null;
    if(hit?.id!==incomingCall?.id){incomingCall=hit;if(hit){incomingCallToneId=hit.id;window.sfnPlayAlert?.('call');window.dispatchEvent(new CustomEvent('sfn:notification',{detail:{kind:'call',title:'Incoming voice call',body:'A connected member is calling you.'}}));}else{incomingCallToneId='';window.sfnStopAlert?.('call')}appBridge.render();}
  },error=>setStatus(friendlyError(error),true));
}
async function loadVerifiedUser(user){
  if(currentUser?.uid&&user?.uid&&currentUser.uid!==user.uid)clearMemberSession();
  currentUser=user;
  if(!user){clearMemberSession();if(!memberStatus)memberStatus='Signed out.';appBridge.render();return;}
  if(!appBridge.isUnlocked?.())return;
  if(user.email&&!user.phoneNumber&&!user.emailVerified){memberProfile=null;memberProfileState='idle';relationships=[];setStatus('Verify your email before using member search or messaging.');appBridge.render();return;}
  // A verified member has completed private-call registration. Keep the home
  // prompt out of the way on this device after the first successful sign-in.
  try{localStorage.setItem('sfn-private-call-registered','1');window.dispatchEvent(new Event('sfn:member-registered'))}catch{}
  const handle=generatedHandle(user);
  const localProfile={uid:user.uid,handle,displayName:handle};
  cacheProfile(localProfile);
  memberProfile=localProfile;memberProfileState='local';memberStatus='Your unique username is ready on this device. It will become searchable after your account syncs online.';appBridge.render();
  try{
    memberProfile=await ensureProfile(user);
    memberProfileState='ready';
    memberStatus='Signed in as '+memberProfile.handle+'.';
    await loadRelationships(user);
    listenIncomingCalls(user);
    if(appBridge.getState().view==='members')appBridge.navigate('communications');
    appBridge.render();
  }catch(error){
    memberProfile=localProfile;memberProfileState='local';
    const browserOffline=navigator.onLine===false;
    setStatus(browserOffline?'Your unique username is generated on this device. The browser reports no network, so it will sync when the connection returns.':'Your Internet connection is available, but Firebase could not sync this username yet. '+friendlyError(error),true);
    appBridge.render();
  }
}
async function startFirebase(){
  if(!configured||firebaseStarted||!appBridge.isUnlocked?.())return;
  firebaseStarted=true;
  try{
    sdk=await import('./vendor/firebase-13.4.0/firebase-sdk.js');
    const firebaseApp=sdk.initializeApp(CONFIG);
    try{
      if(await sdk.isSupported())sdk.getAnalytics(firebaseApp);
    }catch{}
    firebaseAuth=sdk.getAuth(firebaseApp);
    try{
      db=sdk.initializeFirestore(firebaseApp,{localCache:sdk.persistentLocalCache({tabManager:sdk.persistentMultipleTabManager()})});
    }catch{
      db=sdk.getFirestore(firebaseApp);
    }
    await sdk.setPersistence(firebaseAuth,sdk.browserLocalPersistence);
    unsubAuth=sdk.onAuthStateChanged(firebaseAuth,user=>{
      if(!appBridge.isUnlocked?.())return;
      void loadVerifiedUser(user);
    },error=>setStatus(friendlyError(error),true));
    if(firebaseAuth.currentUser)await loadVerifiedUser(firebaseAuth.currentUser);
  }catch(error){firebaseStarted=false;moduleError=friendlyError(error);setStatus(moduleError,true);}
}
async function reserveGeneratedProfile(user){return ensureProfile(user);}
async function submitMemberAuth(event){
  event.preventDefault();
  if(!firebaseAuth)return setStatus('Firebase is still connecting. Check the Internet and retry.',true);
  try{
    if(authMethod==='email'){
      const email=document.querySelector('#memberEmail')?.value.trim();
      const password=document.querySelector('#memberPassword')?.value||'';
      if(!email||!password)throw Error('Enter your email address and password.');
      setStatus(authMode==='register'?'Creating your account…':'Signing in…');
      if(authMode==='register'){
        if(password.length<12)throw Error('Choose a password with at least 12 characters.');
        if(password!==document.querySelector('#memberPasswordConfirm')?.value)throw Error('The passwords do not match.');
        const credential=await sdk.createUserWithEmailAndPassword(firebaseAuth,email,password);
        await sdk.sendEmailVerification(credential.user,EMAIL_ACTION_SETTINGS);
        try{localStorage.setItem('sfn-private-call-registered','1');window.dispatchEvent(new Event('sfn:member-registered'))}catch{}
        memberStatus='Account created. Check your email for a verification link, then return here.';
        await loadVerifiedUser(credential.user);
      }else{
        const credential=await sdk.signInWithEmailAndPassword(firebaseAuth,email,password);
        await loadVerifiedUser(credential.user);
      }
      return;
    }
    if(phoneConfirmation){
      const code=document.querySelector('#memberCode')?.value.trim();
      if(!code)throw Error('Enter the SMS verification code.');
      setStatus('Verifying your phone…');
      const credential=await phoneConfirmation.confirm(code);
      phoneConfirmation=null;phoneRecaptcha=null;
      try{localStorage.setItem('sfn-private-call-registered','1');window.dispatchEvent(new Event('sfn:member-registered'))}catch{}
      await loadVerifiedUser(credential.user);
      return;
    }
    const phone=document.querySelector('#memberPhone')?.value.trim();
    if(!/^\+[1-9]\d{7,14}$/.test(phone))throw Error('Enter a valid phone number with country code, for example +1 555 123 4567.');
    setStatus('Preparing SMS verification…');
    if(!phoneRecaptcha){
      phoneRecaptcha=new sdk.RecaptchaVerifier(firebaseAuth,'memberRecaptcha',{size:'normal',callback:()=>{}});
      await phoneRecaptcha.render();
    }
    const confirmation=await sdk.signInWithPhoneNumber(firebaseAuth,phone,phoneRecaptcha);
    phoneConfirmation={phone,confirm:code=>confirmation.confirm(code)};
    setStatus('SMS code sent. Enter it below to continue.');
    appBridge.render();
  }catch(error){setStatus(friendlyError(error),true);}
}
async function lookupMember(event){
  event.preventDefault();
  const input=document.querySelector('#memberLookup');
  const handle=input.value.trim().toUpperCase();
  if(!handleFormat.test(handle))return setStatus('That username format is incomplete. Copy the full code from the other member’s account card.',true);
  try{
    setStatus('Looking up '+handle+'…');
    const handleDoc=await sdk.getDoc(sdk.doc(db,'handles',handle));
    if(!handleDoc.exists())return setStatus('No synced account was found for that username. Ask the other member to open the app while online, wait until their username shows as ready, then copy and share it again.',true);
    const targetUid=handleDoc.data().uid;
    if(targetUid===currentUser.uid)return setStatus('That is your own username.',true);
    const members=[currentUser.uid,targetUid].sort();
    const relationshipId=members.join('__');
    const relRef=sdk.doc(db,'relationships',relationshipId);
    const existing=await sdk.getDoc(relRef);
    if(existing.exists()){
      const rel={id:existing.id,...existing.data()};
      if(rel.status==='accepted'){listenMessages(rel.id);appBridge.render();return setStatus('You are already connected. Chat is open.')}
      if(rel.status==='pending')return setStatus(rel.requesterUid===currentUser.uid?'Your request is waiting for acceptance.':'This member already requested to connect. Accept their request in Your members.')
      if(rel.status==='declined'){
        await sdk.updateDoc(relRef,{status:'pending',requesterUid:currentUser.uid,recipientUid:targetUid});
        return setStatus('Connection request sent again to '+handle+'.');
      }
      return setStatus('This connection request cannot be changed.',true);
    }
    await sdk.setDoc(relRef,{members,requesterUid:currentUser.uid,recipientUid:targetUid,status:'pending',createdAt:sdk.serverTimestamp()});
    setStatus('Connection request sent to '+handle+'.');
  }catch(error){setStatus(friendlyError(error),true);}
}
async function acceptRequest(relationshipId){
  try{await sdk.updateDoc(sdk.doc(db,'relationships',relationshipId),{status:'accepted'});setStatus('Member request accepted. You can now text or call.');}
  catch(error){setStatus(friendlyError(error),true);}
}
function selectedRelationship(){return relationships.find(rel=>rel.id===activeRelationshipId&&rel.status==='accepted')||null;}
async function sendMemberMessage(event){
  event.preventDefault();
  const rel=selectedRelationship();
  if(!rel)return setStatus('Choose a connected member before sending.',true);
  const field=document.querySelector('#memberMessageInput');
  const text=field?.value.trim();
  if(!text)return;
  try{
    field.value='';
    await sdk.addDoc(sdk.collection(db,'relationships',rel.id,'messages'),{senderUid:currentUser.uid,text:text.slice(0,3000),createdAt:sdk.serverTimestamp()});
  }catch(error){if(field)field.value=text;setStatus(friendlyError(error),true);}
}
function callStatus(text){callText=text;const el=document.querySelector('#memberCallStatus');if(el)el.textContent=text;}
function iceServers(){
  const configuredServers=window.SFN_CALL_ICE_SERVERS;
  return Array.isArray(configuredServers)&&configuredServers.length?configuredServers:[{urls:'stun:stun.l.google.com:19302'}];
}
async function publishIceCandidate(role,candidate){
  if(!activeCallRef)return;
  const collectionName=role==='caller'?'callerCandidates':'calleeCandidates';
  await sdk.addDoc(sdk.collection(db,'calls',activeCallRef.id,collectionName),{candidate,createdAt:sdk.serverTimestamp()});
}
function makePeer(callRef,role){
  peer=new RTCPeerConnection({iceServers:iceServers()});
  peer.ontrack=event=>{remoteStream=event.streams[0];const audio=document.querySelector('#memberRemoteAudio');if(audio)audio.srcObject=remoteStream;callStatus('Voice connected. Your call audio uses WebRTC.');};
  peer.onconnectionstatechange=()=>{
    if(peer?.connectionState==='connected'){activeCallStatus='active';if(!callStartedAt){callStartedAt=Date.now();callTimer=setInterval(()=>{const timer=document.querySelector('#sfnCallTimer');if(timer&&callStartedAt){const seconds=Math.floor((Date.now()-callStartedAt)/1000);timer.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')}},1000)}callStatus('Voice connected.');appBridge.render();}
    else if(peer?.connectionState==='failed')callStatus('Call connection failed. A TURN relay may be needed on this network.');
    else if(peer?.connectionState==='disconnected')callStatus('Call network disconnected. Trying to reconnect…');
  };
  peer.onicecandidate=event=>{
    if(!event.candidate||!activeCallRef)return;
    const candidate=event.candidate.toJSON();
    if(!callDocumentReady){pendingIceCandidates.push({role,candidate});return;}
    void publishIceCandidate(role,candidate).catch(error=>setStatus(friendlyError(error),true));
  };
  return peer;
}
function watchRemoteCandidates(role){
  unsubRemoteCandidates?.();
  const other=role==='caller'?'calleeCandidates':'callerCandidates';
  unsubRemoteCandidates=sdk.onSnapshot(sdk.collection(db,'calls',activeCallRef.id,other),snapshot=>{
    for(const change of snapshot.docChanges())if(change.type==='added'&&change.doc.data().candidate&&peer){void peer.addIceCandidate(new RTCIceCandidate(change.doc.data().candidate)).catch(()=>{});}
  },error=>setStatus(friendlyError(error),true));
}
function watchCallDocument(){
  unsubCallDoc?.();
  unsubCallDoc=sdk.onSnapshot(activeCallRef,async snapshot=>{
    if(!snapshot.exists())return;
    const data=snapshot.data();
    if(activeCallRole==='caller'&&data.answer&&peer&&!peer.currentRemoteDescription){
      try{await peer.setRemoteDescription(new RTCSessionDescription(data.answer));watchRemoteCandidates('caller');callStatus('Ringing…');}catch(error){callStatus(friendlyError(error));}
    }
    if(data.status==='active'){activeCallStatus='active';callStatus('Call connected.');}
    if(['ended','declined'].includes(data.status)&&activeCallStatus!=='ended'){
      activeCallStatus=data.status;callStatus(data.status==='declined'?'Call declined.':'Call ended.');
      void closeCall(false).then(()=>appBridge.render());
    }
  },error=>setStatus(friendlyError(error),true));
}
async function startVoiceCall(){
  const rel=selectedRelationship();
  if(!rel)return setStatus('Choose an accepted member before calling.',true);
  if(callBusy)return;
  if(activeCallRef&&activeCallStatus!=='ended')return setStatus('Finish the current call first.',true);
  if(!navigator.mediaDevices?.getUserMedia)return setStatus('This browser does not support microphone calls. Use the secure HTTPS website or APK.',true);
  callBusy=true;
  try{
    callStatus('Requesting microphone…');
    appBridge.render();
    microphone=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(!appBridge.isUnlocked?.()||!currentUser)throw Error('Unlock Scott.F.N and sign in again before starting a call.');
    const calleeUid=rel.members.find(uid=>uid!==currentUser.uid);
    activeCallRef=sdk.doc(sdk.collection(db,'calls'));
    activeCallRole='caller';activeCallStatus='ringing';
    const connection=makePeer(activeCallRef,'caller');
    for(const track of microphone.getTracks())connection.addTrack(track,microphone);
    const offer=await connection.createOffer();
    await connection.setLocalDescription(offer);
    await sdk.setDoc(activeCallRef,{relationshipId:rel.id,members:rel.members,callerUid:currentUser.uid,calleeUid,status:'ringing',offer:{type:connection.localDescription.type,sdp:connection.localDescription.sdp},createdAt:sdk.serverTimestamp()});
    callDocumentReady=true;
    const queuedCandidates=pendingIceCandidates.splice(0);
    await Promise.all(queuedCandidates.map(item=>publishIceCandidate(item.role,item.candidate)));
    appBridge.render();
    watchCallDocument();
    callStatus('Calling '+(profileByUid.get(calleeUid)?.handle||'member')+'…');
    callTimeout=setTimeout(()=>{if(activeCallRef&&activeCallRole==='caller'&&activeCallStatus==='ringing')void endCall();},45000);
  }catch(error){callStatus(friendlyError(error));await closeCall(false);}
  finally{callBusy=false;appBridge.render();}
}
async function acceptVoiceCall(callId){
  const incoming=callId===incomingCall?.id?incomingCall:null;
  if(!incoming)return setStatus('This call has expired.',true);
  if(callBusy)return;
  callBusy=true;
  try{
    callStatus('Requesting microphone…');
    appBridge.render();
    microphone=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(!appBridge.isUnlocked?.()||!currentUser)throw Error('Unlock Scott.F.N and sign in again before answering.');
    window.sfnStopAlert?.('call');incomingCallToneId='';activeCallRef=incoming.ref;activeCallRole='callee';activeCallStatus='active';callDocumentReady=true;incomingCall=null;
    const connection=makePeer(activeCallRef,'callee');
    for(const track of microphone.getTracks())connection.addTrack(track,microphone);
    const callData=incoming.data;
    await connection.setRemoteDescription(new RTCSessionDescription(callData.offer));
    watchRemoteCandidates('callee');
    const answer=await connection.createAnswer();
    await connection.setLocalDescription(answer);
    await sdk.updateDoc(activeCallRef,{answer:{type:answer.type,sdp:answer.sdp},status:'active'});
    watchCallDocument();
    callStatus('Connecting voice…');appBridge.render();
  }catch(error){callStatus(friendlyError(error));await closeCall(false);}
  finally{callBusy=false;appBridge.render();}
}
async function declineVoiceCall(callId){
  const incoming=callId===incomingCall?.id?incomingCall:null;
  if(!incoming)return;
  try{await sdk.updateDoc(incoming.ref,{status:'declined'});window.sfnStopAlert?.('call');incomingCallToneId='';incomingCall=null;setStatus('Call declined.');appBridge.render();}
  catch(error){setStatus(friendlyError(error),true);}
}
async function endCall(){
  if(!activeCallRef)return;
  const ref=activeCallRef;
  try{await sdk.updateDoc(ref,{status:'ended'});}catch{}
  await closeCall(false);
  activeCallStatus='ended';callStatus('Call ended.');
  appBridge.render();
}
async function closeCall(updateStatus){
  clearTimeout(callTimeout);callTimeout=null;
  clearInterval(callTimer);callTimer=null;callStartedAt=0;keypadOpen=false;callMuted=false;selectedAudioOutput=null;dtmfDigits='';
  if(updateStatus&&activeCallRef)try{await sdk.updateDoc(activeCallRef,{status:'ended'});}catch{}
  unsubCallDoc?.();unsubCallDoc=null;unsubRemoteCandidates?.();unsubRemoteCandidates=null;
  if(peer){peer.ontrack=null;peer.onicecandidate=null;peer.close();peer=null;}
  if(microphone){microphone.getTracks().forEach(track=>track.stop());microphone=null;}
  const audio=document.querySelector('#memberRemoteAudio');if(audio)audio.srcObject=null;
  remoteStream=null;
  activeCallRef=null;activeCallRole='';callDocumentReady=false;pendingIceCandidates=[];
}
async function handleMemberAction(button){
  const action=button.dataset.member;
  try{
    if(action==='toggle-auth'){authMode=authMode==='register'?'login':'register';memberStatus='';appBridge.render();}
    else if(action==='google-signin')await signInWithGoogle();
    else if(action==='auth-method'){authMethod=button.dataset.method==='email'?'email':'phone';phoneConfirmation=null;phoneRecaptcha?.clear?.();phoneRecaptcha=null;memberStatus='';appBridge.render();}
    else if(action==='reset-password'){
      const email=document.querySelector('#memberEmail')?.value.trim();
      if(!email)return setStatus('Enter your email address first.',true);
      await sdk.sendPasswordResetEmail(firebaseAuth,email);setStatus('Password reset link sent to '+email+'.');
    }
    else if(action==='phone-start-over'){phoneConfirmation=null;phoneRecaptcha?.clear?.();phoneRecaptcha=null;memberStatus='';appBridge.render();}
    else if(action==='resend-verification'){
      if(!firebaseAuth?.currentUser)return setStatus('Sign in again, then resend the verification email.',true);
      await sdk.sendEmailVerification(firebaseAuth.currentUser,EMAIL_ACTION_SETTINGS);setStatus('Verification email sent.');
    }
    else if(action==='refresh-email'){
      if(!firebaseAuth?.currentUser)return setStatus('Sign in again to check your email verification.',true);
      await sdk.reload(firebaseAuth.currentUser);
      currentUser=firebaseAuth.currentUser;
      if(currentUser.emailVerified){await loadVerifiedUser(currentUser);setStatus('Email verified. Your member account is ready.');}
      else setStatus('Email is not verified yet. Open the link in your inbox, then check again.',true);
    }
    else if(action==='sign-out'){if(activeCallRef)await endCall();memberStatus='Signed out.';authMode='login';await sdk.signOut(firebaseAuth);appBridge.render();}
    else if(action==='retry-profile'){if(currentUser)await loadVerifiedUser(currentUser);}
    else if(action==='copy-handle'){
      await navigator.clipboard.writeText(memberProfile.handle);setStatus('Username copied.');
    }
    else if(action==='paste-username'){
      const input=document.querySelector('#memberLookup');
      let pasted='';
      try{
        if(typeof window.sfnNative?.readClipboard==='function')pasted=await window.sfnNative.readClipboard()||'';
        else if(navigator.clipboard?.readText)pasted=await navigator.clipboard.readText();
        else throw Error('Clipboard access is unavailable.');
      }catch{throw Error('Clipboard access was blocked. Tap the username field and choose Paste on the keyboard.');}
      if(!pasted.trim())throw Error('Clipboard access was denied or the clipboard is empty. Tap the username field and choose Paste on the keyboard.');
      input.value=pasted.trim();input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));setStatus('Username pasted.');
    }
    else if(action==='accept-request')await acceptRequest(button.dataset.rel);
    else if(action==='open-thread'){
      const rel=relationships.find(item=>item.id===button.dataset.rel);
      if(rel){listenMessages(rel.id);appBridge.render();}
    }
    else if(action==='accept-call')await acceptVoiceCall(button.dataset.call);
    else if(action==='decline-call')await declineVoiceCall(button.dataset.call);
    else if(action==='start-call')await startVoiceCall();
    else if(action==='end-call')await endCall();
  }catch(error){setStatus(friendlyError(error),true);}
}

panel?.addEventListener('submit',event=>{
  if(event.target.id==='memberAuthForm')void submitMemberAuth(event);
  else if(event.target.id==='memberLookupForm')void lookupMember(event);
  else if(event.target.id==='memberMessageForm')void sendMemberMessage(event);
});
panel?.addEventListener('click',event=>{
  const tool=event.target.closest('[data-message-tool]');if(tool){if(tool.dataset.messageTool==='language'){const row=document.querySelector('.sfn-language-row');if(row)row.hidden=!row.hidden;return}if(tool.dataset.messageTool==='hologram'){messageHologram=!messageHologram;localStorage.setItem('sfn_message_hologram',messageHologram?'1':'0');appBridge.render();return}}
  const language=event.target.closest('[data-message-language]');if(language){messageLanguage=language.dataset.messageLanguage;localStorage.setItem('sfn_message_language',messageLanguage);appBridge.render();return}
  const suggestion=event.target.closest('[data-message-suggestion]');if(suggestion){const input=document.querySelector('#memberMessageInput');if(input){input.value=suggestion.dataset.messageSuggestion;input.focus()}return}
  const messageAction=event.target.closest('[data-message-action]');if(messageAction?.dataset.messageAction==='voice'){const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SpeechRecognition)return setStatus('Voice input is not supported in this browser.',true);const recognition=new SpeechRecognition();recognition.lang=navigator.language||'en-US';recognition.interimResults=false;recognition.onresult=event=>{const input=document.querySelector('#memberMessageInput');if(input){input.value+=(input.value?' ':'')+event.results[0][0].transcript;input.focus()}};recognition.onerror=()=>setStatus('Voice input could not start.',true);recognition.start();return}
  const callControl=event.target.closest('[data-call-control]');
  if(callControl){const action=callControl.dataset.callControl;if(action==='hangup'){void endCall();return}if(action==='mute'){callMuted=!callMuted;microphone?.getAudioTracks().forEach(track=>track.enabled=!callMuted);appBridge.render();return}if(action==='bluetooth'){void chooseCallAudioOutput();return}if(action==='keypad'){keypadOpen=!keypadOpen;appBridge.render();return}}
  const digit=event.target.closest('[data-dtmf]');if(digit){dtmfDigits=(dtmfDigits+digit.dataset.dtmf).slice(-24);const sender=peer?.getSenders().find(item=>item.track?.kind==='audio');if(sender?.dtmf?.canInsertDTMF)sender.dtmf.insertDTMF(digit.dataset.dtmf);const display=document.querySelector('#sfnDtmfDisplay');if(display)display.textContent=dtmfDigits;return}
  const button=event.target.closest('[data-member]');
  if(button)void handleMemberAction(button);
});
panel?.addEventListener('click',event=>{const button=event.target.closest('[data-communication]');if(!button)return;const action=button.dataset.communication;if(action==='back-communications'){appBridge.navigate('communications');return}if(action==='add-friend'||action==='open-members'){appBridge.navigate('members');setTimeout(()=>document.querySelector('#memberLookup')?.focus(),0);return}if(action==='open-arcade'){appBridge.navigate('arcade');return}if(action==='open-thread'){listenMessages(button.dataset.rel);appBridge.navigate('members');return}if(action==='call'){listenMessages(button.dataset.rel);appBridge.navigate('members');setTimeout(()=>startVoiceCall(),0)}});
window.addEventListener('sfn:render',()=>{const view=appBridge.getState().view;if(view==='members'||view==='communications'){renderMembers();if(configured&&appBridge.isUnlocked?.()&&!firebaseStarted)void startFirebase();}});
window.addEventListener('sfn:unlocked',()=>{
  if(appBridge.getState().view==='members')void startFirebase();
  if(firebaseAuth?.currentUser)void loadVerifiedUser(firebaseAuth.currentUser);
});
window.addEventListener('sfn:locked',()=>{
  clearMemberSession();
  memberStatus='';
});
installMemberNavigation();
if(!document.querySelector('#memberRemoteAudio')){
  const remoteAudio=document.createElement('audio');
  remoteAudio.id='memberRemoteAudio';remoteAudio.autoplay=true;remoteAudio.playsInline=true;remoteAudio.style.display='none';
  document.body.append(remoteAudio);
}
const callStyle=document.createElement('style');callStyle.textContent='.sfn-call-hud{margin:12px 0;padding:18px;border:1px solid rgba(41,218,255,.48);border-radius:24px;background:radial-gradient(ellipse at 50% 0,rgba(35,183,226,.18),transparent 58%),linear-gradient(145deg,#0b1d29,#071218 72%);box-shadow:0 0 28px rgba(27,204,237,.13),inset 0 1px rgba(255,255,255,.08);color:#e9fbff}.sfn-call-head{display:flex;align-items:center;gap:8px;font:12px var(--mono);color:#9eeeff}.sfn-call-head time{margin-left:auto;color:#f3fcff;font-size:14px}.sfn-live-dot{width:8px;height:8px;border-radius:50%;background:#38f4b2;box-shadow:0 0 12px #38f4b2;animation:sfnCallPulse 1.5s infinite}.sfn-call-person{text-align:center;padding:18px 0 0}.sfn-call-avatar{display:grid;place-items:center;width:76px;height:76px;margin:auto;border-radius:50%;background:linear-gradient(145deg,#146c7b,#111e39);border:2px solid #35dafa;box-shadow:0 0 25px #18c9ec44;font-size:25px;font-weight:700}.sfn-call-person h2{margin:10px 0 2px;font-size:22px}.sfn-call-person p,.sfn-call-note{margin:0;color:#93aeb7;font-size:12px}.sfn-call-wave{height:48px;display:flex;align-items:center;justify-content:center;gap:3px;margin:6px auto 16px;max-width:340px;overflow:hidden}.sfn-call-wave i{height:var(--bar);width:3px;border-radius:8px;background:linear-gradient(#a9f5ff,#30dafa 55%,#846fff);animation:sfnCallWave 950ms ease-in-out var(--delay) infinite alternate;opacity:.8}.sfn-call-controls{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.sfn-call-control{min-height:68px;border:1px solid #52737c;border-radius:16px;background:#10242d;color:#d7e8ed;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;cursor:pointer}.sfn-call-control b{font-size:19px}.sfn-call-control span{font-size:11px}.sfn-call-control.selected{border-color:#37dafa;color:#9df2ff;background:#123a47}.sfn-call-control.sfn-call-end{background:linear-gradient(145deg,#ec5d6c,#bd263d);border-color:#ff8390;color:white}.sfn-call-note{text-align:center;margin-top:14px}.sfn-call-keypad{margin:14px auto 0;max-width:260px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.sfn-call-keypad>div{grid-column:1/-1;text-align:center;padding:10px;border:1px solid #33545f;border-radius:10px;color:#9df2ff;font:13px var(--mono)}.sfn-call-keypad button{min-height:42px;border:1px solid #33545f;border-radius:12px;background:#0d202a;color:#f4fcff;font-size:16px}@keyframes sfnCallPulse{50%{opacity:.35;transform:scale(.8)}}@keyframes sfnCallWave{to{transform:scaleY(.28);opacity:.45}}@media(max-width:380px){.sfn-call-hud{padding:13px}.sfn-call-controls{gap:5px}.sfn-call-control{min-height:62px}.sfn-call-control span{font-size:10px}}';document.head.append(callStyle);
const messageStyle=document.createElement('style');messageStyle.textContent='.sfn-message-shell{background:linear-gradient(145deg,rgba(12,32,43,.9),rgba(7,19,24,.96));border-color:rgba(49,191,218,.35);box-shadow:0 0 32px rgba(21,187,218,.08),inset 0 1px rgba(255,255,255,.06)}.sfn-message-header{display:flex;align-items:center;gap:10px;padding-bottom:12px;border-bottom:1px solid rgba(82,153,166,.22)}.sfn-message-back{width:32px;height:32px;border:1px solid #31545d;background:#10252d;border-radius:10px;font-size:25px;line-height:20px;color:#a9e9f4}.sfn-contact-orb{width:42px;height:42px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(145deg,#164f65,#32255b);border:1px solid #48d8ec;color:#e8fdff;font-weight:700;box-shadow:0 0 18px #1dd8ef42}.sfn-message-title{min-width:0;flex:1}.sfn-message-title h2{margin:0;font-size:16px}.sfn-message-title small{display:flex;align-items:center;gap:5px;color:#91b4b7;font-size:10px;margin-top:4px}.sfn-online-dot{width:6px;height:6px;border-radius:50%;background:#45f2b1;box-shadow:0 0 8px #45f2b1}.sfn-message-actions{display:flex;align-items:center;gap:7px}.sfn-message-status{padding:10px 0 2px}.sfn-message-strip{display:flex;justify-content:space-between;gap:8px;margin:5px 0 8px;color:#5de1ed;font:8px var(--mono);letter-spacing:.35px}.sfn-message-strip span:last-child{color:#849ea3}.sfn-neural-feed{background:radial-gradient(ellipse at 50% 0,#16465b35,transparent 62%),#08161d!important;border-color:#244d5b!important}.sfn-neural-feed .bubble{background:linear-gradient(145deg,#132d3a,#0d2029);border:1px solid #2c5965;box-shadow:0 8px 22px #0003}.sfn-neural-feed .bubble.mine{background:linear-gradient(145deg,#12485a,#26315d);border-color:#37bed5;box-shadow:0 8px 25px #16cce936}.sfn-smart-replies{display:flex;gap:6px;overflow:auto;padding:0 0 10px}.sfn-smart-replies button{white-space:nowrap;border:1px solid #2d7380;background:#0d2a34;color:#9ceef2;border-radius:99px;padding:7px 10px;font-size:10px}.sfn-message-composer{align-items:flex-end;border-top:1px solid rgba(82,153,166,.22)!important;padding-top:12px!important}.sfn-message-composer textarea{background:#071a22;border-color:#2a5964}.sfn-message-composer .icon-control{color:#84e9ef;border-color:#2c6570}@media(max-width:620px){.sfn-message-actions .tag{display:none}.sfn-message-actions .btn{font-size:10px;padding:8px}.sfn-message-header{gap:7px}}';document.head.append(messageStyle);
const messageEnhancementStyle=document.createElement('style');messageEnhancementStyle.textContent='.sfn-message-tools{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 10px;margin:7px 0;border:1px solid #245362;border-radius:12px;background:linear-gradient(105deg,#0a222c,#151b38);color:#c9f9ff}.sfn-message-tools strong,.sfn-message-tools small{display:block}.sfn-message-tools strong{font-size:10px}.sfn-message-tools small{margin-top:3px;color:#80a8af;font:8px var(--mono)}.sfn-tool-actions{display:flex;gap:6px}.sfn-tool-actions button,.sfn-language-row button{border:1px solid #2b6874;border-radius:9px;background:#0b2a35;color:#9feef4;padding:7px 9px;font-size:9px;white-space:nowrap}.sfn-tool-actions button[aria-pressed="true"]{background:#164e5b;border-color:#4fe3ee;box-shadow:0 0 12px #31d9e533}.sfn-language-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 8px;color:#88aeb3;font:9px var(--mono)}.sfn-language-row[hidden]{display:none}.sfn-hologram-mode{background:linear-gradient(145deg,rgba(12,45,62,.92),rgba(24,13,52,.94));border-color:#4fe1ef;box-shadow:0 0 28px #27d9ef24,0 0 40px #9d54f51a,inset 0 1px #b8fbff22}.sfn-hologram-mode .sfn-neural-feed{background:radial-gradient(ellipse at 50% 0,#216e8538,transparent 62%),#081827!important}@media(max-width:480px){.sfn-message-tools{align-items:flex-start;flex-direction:column}.sfn-tool-actions{width:100%}.sfn-tool-actions button{flex:1}}';document.head.append(messageEnhancementStyle);
const messageIdentityStyle=document.createElement('style');messageIdentityStyle.textContent='.sfn-message-sender{display:block;margin-bottom:5px;color:#8ce9f0;font:8px var(--mono);letter-spacing:.3px}.sfn-neural-feed .bubble.mine .sfn-message-sender{text-align:right;color:#aed5ff}';document.head.append(messageIdentityStyle);
if(configured&&appBridge.isUnlocked?.()&&appBridge.getState().view==='members')void startFirebase();
window.addEventListener('online',()=>{syncOfflineNotice();const view=appBridge.getState().view;if(currentUser&&(memberProfileState==='error'||memberProfileState==='local')&&appBridge.isUnlocked?.())void loadVerifiedUser(currentUser);else if(configured&&appBridge.isUnlocked?.()&&(view==='members'||view==='communications')&&!firebaseStarted)void startFirebase();});
window.addEventListener('offline',syncOfflineNotice);
