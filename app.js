// ET Dialer — Calling + Messaging App
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

const COLORS = ['#4f8cff','#7c5cff','#34c759','#ff9500','#ff3b30','#00c7be','#ff2d92','#5856d6','#ff6482','#32ade6'];
const colorFor = name => COLORS[(name||'A').charCodeAt(0) % COLORS.length];
const initials = name => (name||'?').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
const nowTime = () => new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
const fmtNum = n => n.replace(/(\d{5})(\d{5})/,'$1 $2').replace(/(\d{3})(\d{3})(\d{4})/,'$1 $2 $3');

// ---------- DATA ----------
const DEFAULT_CONTACTS = [
  {id:1,name:'Mom',phone:'9876543210',fav:true},
  {id:2,name:'Dad',phone:'9876543211',fav:true},
  {id:3,name:'Rahul Sharma',phone:'9876543212',fav:true},
  {id:4,name:'Priya Patel',phone:'9876543213',fav:true},
  {id:5,name:'Amit Kumar',phone:'9876543214'},
  {id:6,name:'Sneha Gupta',phone:'9876543215'},
  {id:7,name:'Vikram Singh',phone:'9876543216'},
  {id:8,name:'Anjali Verma',phone:'9876543217'},
  {id:9,name:'Rohan Mehta',phone:'9876543218'},
  {id:10,name:'Kavita Joshi',phone:'9876543219'},
  {id:11,name:'Arjun Nair',phone:'9876543220'},
  {id:12,name:'Pooja Reddy',phone:'9876543221'},
  {id:13,name:'Spam Caller',phone:'1800123456',spam:true},
  {id:14,name:'Bank Fraud',phone:'1800987654',spam:true},
];

const DEFAULT_RECENTS = [
  {id:1,name:'Rahul Sharma',phone:'9876543212',type:'incoming',time:'Today, 9:41 AM',dur:'2:34'},
  {id:2,name:'Mom',phone:'9876543210',type:'missed',time:'Today, 8:15 AM',dur:'—'},
  {id:3,name:'Priya Patel',phone:'9876543213',type:'outgoing',time:'Yesterday, 6:22 PM',dur:'5:10'},
  {id:4,name:'Spam Caller',phone:'1800123456',type:'incoming',time:'Yesterday, 2:05 PM',dur:'0:08',spam:true},
  {id:5,name:'Amit Kumar',phone:'9876543214',type:'missed',time:'Yesterday, 11:30 AM',dur:'—'},
  {id:6,name:'Sneha Gupta',phone:'9876543215',type:'outgoing',time:'Mon, 4:45 PM',dur:'1:22'},
  {id:7,name:'Dad',phone:'9876543211',type:'incoming',time:'Mon, 10:12 AM',dur:'8:45'},
];

const DEFAULT_CHATS = [
  {id:1,contactId:3,name:'Rahul Sharma',phone:'9876543212',unread:2,msgs:[
    {from:'them',text:'Bhai, kal NEET mock test hai, padh liya?',time:'9:30 AM'},
    {from:'them',text:'Physics ke formulas bhej de 📚',time:'9:31 AM'},
    {from:'me',text:'Haan bhai, bhej raha hu. All the best! 💪',time:'9:35 AM'},
  ]},
  {id:2,contactId:1,name:'Mom',phone:'9876543210',unread:1,msgs:[
    {from:'them',text:'Beta khana kha liya? 🍛',time:'1:15 PM'},
    {from:'me',text:'Haan Mom, kha liya 😊',time:'1:20 PM'},
  ]},
  {id:3,contactId:4,name:'Priya Patel',phone:'9876543213',unread:0,msgs:[
    {from:'me',text:'Notes mil gaye, thanks! 🙏',time:'Yesterday'},
    {from:'them',text:'Anytime! Biology ke diagrams dekh lena 👀',time:'Yesterday'},
  ]},
  {id:4,contactId:5,name:'Amit Kumar',phone:'9876543214',unread:0,msgs:[
    {from:'them',text:'Sunday cricket hai, aa raha hai na? 🏏',time:'Mon'},
  ]},
];

let contacts = JSON.parse(localStorage.getItem('et_contacts') || 'null') || DEFAULT_CONTACTS;
let recents = JSON.parse(localStorage.getItem('et_recents') || 'null') || DEFAULT_RECENTS;
let chats = JSON.parse(localStorage.getItem('et_chats') || 'null') || DEFAULT_CHATS;
let blocked = JSON.parse(localStorage.getItem('et_blocked') || '[]');
let recordings = JSON.parse(localStorage.getItem('et_recordings') || '[]');
let settings = JSON.parse(localStorage.getItem('et_settings') || '{"dark":true,"spam":true,"record":false,"dnd":false,"font":16}');

const save = () => {
  localStorage.setItem('et_contacts', JSON.stringify(contacts));
  localStorage.setItem('et_recents', JSON.stringify(recents));
  localStorage.setItem('et_chats', JSON.stringify(chats));
  localStorage.setItem('et_blocked', JSON.stringify(blocked));
  localStorage.setItem('et_recordings', JSON.stringify(recordings));
  localStorage.setItem('et_settings', JSON.stringify(settings));
};

let typed = '';
let currentFilter = 'all';
let activeChat = null;
let selectedContact = null;
let callTimer = null, callSeconds = 0, isMuted=false, isSpeaker=false, isHeld=false, isRecording=false;

// ---------- CLOCK ----------
function tickClock(){ $('#clock').textContent = new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}).replace(/\s?[AP]M/i,''); }
tickClock(); setInterval(tickClock, 10000);

// ---------- TOAST ----------
let toastT;
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.add('hidden'),2200); }

// ---------- THEME / SETTINGS ----------
function applySettings(){
  document.body.classList.toggle('light', !settings.dark);
  $('#darkToggle').checked = settings.dark;
  $('#spamToggle').checked = settings.spam;
  $('#recordToggle').checked = settings.record;
  $('#dndToggle').checked = settings.dnd;
  $('#fontSizeSel').value = String(settings.font);
  document.body.style.fontSize = settings.font + 'px';
  $('#themeBtn').textContent = settings.dark ? '🌙' : '☀️';
  $('#blockedCount').textContent = blocked.length + ' blocked';
}
$('#themeBtn').onclick = () => { settings.dark=!settings.dark; save(); applySettings(); toast(settings.dark?'Dark mode on 🌙':'Light mode on ☀️'); };
$('#darkToggle').onchange = e => { settings.dark=e.target.checked; save(); applySettings(); };
$('#spamToggle').onchange = e => { settings.spam=e.target.checked; save(); applySettings(); toast(e.target.checked?'Spam Shield ON 🛡️':'Spam Shield OFF'); };
$('#recordToggle').onchange = e => { settings.record=e.target.checked; save(); applySettings(); toast(e.target.checked?'Auto-record ON ⏺️':'Auto-record OFF'); };
$('#dndToggle').onchange = e => { settings.dnd=e.target.checked; save(); applySettings(); toast(e.target.checked?'DND ON 🔕 (10PM-7AM)':'DND OFF'); };
$('#fontSizeSel').onchange = e => { settings.font=+e.target.value; save(); applySettings(); };
$('#blockedItem').onclick = () => toast(blocked.length ? 'Blocked: '+blocked.join(', ') : 'No blocked numbers 🚫');
$('#recordingsItem').onclick = () => toast(recordings.length ? recordings.length+' recording(s) saved 🎙️' : 'No recordings yet 🎙️');

// ---------- TABS ----------
const TITLES = {dialer:['Dialer','ET Dialer • Smart Calling'],recents:['Recents','Call History'],contacts:['Contacts','Your Address Book'],messages:['Messages','Chats & SMS'],settings:['Settings','Customize ET Dialer']};
$$('.nav-item').forEach(btn => btn.onclick = () => switchTab(btn.dataset.tab));
function switchTab(tab){
  $$('.nav-item').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  $$('.tab-page').forEach(p=>p.classList.toggle('active', p.id==='page-'+tab));
  $('#headerTitle').textContent = TITLES[tab][0];
  $('#headerSub').textContent = TITLES[tab][1];
  if(tab==='recents') renderRecents();
  if(tab==='contacts') renderContacts();
  if(tab==='messages') renderChats();
}

// ---------- SEARCH ----------
$('#searchBtn').onclick = () => { $('#searchBar').classList.remove('hidden'); $('#globalSearch').focus(); };
$('#closeSearch').onclick = () => { $('#searchBar').classList.add('hidden'); $('#globalSearch').value=''; renderAll(); };
$('#globalSearch').addEventListener('input', e => {
  const q = e.target.value.trim().toLowerCase();
  if(!q){ renderAll(); return; }
  const found = contacts.filter(c => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  $('#contactsList').innerHTML = found.length ? found.map(contactRow).join('') : `<div class="empty-state"><div class="big">🔍</div>No results for "${q}"</div>`;
  bindContactRows();
});
$('#moreBtn').onclick = () => toast('ET Dialer v2.0 — Better than Google Dialer ✨');

// ---------- KEYPAD ----------
const KEYS = [
  ['1',''],['2','ABC'],['3','DEF'],['4','GHI'],['5','JKL'],['6','MNO'],
  ['7','PQRS'],['8','TUV'],['9','WXYZ'],['*',''],['0','+'],['#','']
];
const keypad = $('#keypad');
KEYS.forEach(([num,let_]) => {
  const b = document.createElement('button');
  b.className='key'; b.dataset.key=num;
  b.innerHTML = `<span class="k-num">${num}</span><span class="k-let">${let_}</span>`;
  let pressT;
  b.addEventListener('click', () => pressKey(num));
  b.addEventListener('mousedown', () => { pressT=setTimeout(()=>{ if(num==='0') pressKey('+'); if(num==='1') toast('📞 Voicemail: No new messages'); },600); });
  b.addEventListener('mouseup', ()=>clearTimeout(pressT));
  b.addEventListener('touchstart', ()=>{ pressT=setTimeout(()=>{ if(num==='0') pressKey('+'); },600); }, {passive:true});
  b.addEventListener('touchend', ()=>clearTimeout(pressT));
  keypad.appendChild(b);
});
function pressKey(k){
  if(typed.length>=15) return;
  typed += k;
  updateTyped();
  if(navigator.vibrate) navigator.vibrate(8);
}
function updateTyped(){
  $('#typedNumber').textContent = fmtNum(typed);
  $('#deleteBtn').classList.toggle('hidden', !typed);
  // Smart T9 / number match
  const box = $('#suggestions');
  if(typed.length>=2){
    const matches = contacts.filter(c => c.phone.includes(typed) || c.name.toLowerCase().includes(typed.toLowerCase())).slice(0,3);
    box.innerHTML = matches.map(c=>`
      <div class="suggest-item" data-id="${c.id}">
        <div class="avatar" style="background:${colorFor(c.name)}">${initials(c.name)}</div>
        <div><strong>${c.name}</strong><span>${fmtNum(c.phone)}</span></div>
        <div class="s-actions"><button data-act="call">📞</button><button data-act="msg">💬</button></div>
      </div>`).join('');
    box.querySelectorAll('.suggest-item').forEach(el=>{
      const c = contacts.find(x=>x.id==el.dataset.id);
      el.onclick = ()=>{ typed=c.phone; updateTyped(); };
      el.querySelector('[data-act="call"]').onclick = e=>{ e.stopPropagation(); startCall(c.name,c.phone); };
      el.querySelector('[data-act="msg"]').onclick = e=>{ e.stopPropagation(); openChat(c); };
    });
  } else box.innerHTML='';
}
$('#deleteBtn').onclick = () => { typed=typed.slice(0,-1); updateTyped(); };
$('#deleteBtn').addEventListener('contextmenu', e=>{ e.preventDefault(); typed=''; updateTyped(); });

// ---------- SPEED DIAL ----------
function renderSpeedDial(){
  const favs = contacts.filter(c=>c.fav).slice(0,6);
  $('#speedDial').innerHTML = favs.map(c=>`
    <div class="speed-item" data-id="${c.id}">
      <div class="avatar" style="background:${colorFor(c.name)}">${initials(c.name)}</div>
      <span>${c.name.split(' ')[0]}</span>
    </div>`).join('');
  $('#speedDial').querySelectorAll('.speed-item').forEach(el=>{
    el.onclick = ()=>{ const c=contacts.find(x=>x.id==el.dataset.id); typed=c.phone; updateTyped(); toast('Calling '+c.name+'...'); setTimeout(()=>startCall(c.name,c.phone),400); };
  });
}

// ---------- CALL ----------
function resolveName(phone){
  const c = contacts.find(x=>x.phone===phone);
  return c ? c.name : 'Unknown';
}
function isSpam(phone){ return contacts.some(c=>c.phone===phone && c.spam); }

function startCall(name, phone){
  if(!phone){ toast('Number daalo pehle 📞'); return; }
  if(blocked.includes(phone)){ toast('🚫 Ye number blocked hai'); return; }
  if(settings.dnd){ toast('🔕 DND mode — call silent ho gayi'); }
  typed='';
  updateTyped();
  callSeconds=0; isMuted=false; isSpeaker=false; isHeld=false; isRecording=settings.record;
  $('#incallName').textContent = name || resolveName(phone);
  $('#incallNumber').textContent = fmtNum(phone);
  $('#incallAvatar').textContent = initials(name || resolveName(phone));
  const baseColor = colorFor(name||'A');
  const idx = COLORS.indexOf(baseColor);
  const secondColor = COLORS[(idx+2) % COLORS.length];
  $('#incallAvatar').style.background = `linear-gradient(135deg, ${baseColor}, ${secondColor})`;
  $('#incallStatus').textContent = 'Calling...';
  $('#incallTimer').textContent = '00:00';
  $('#spamTag').classList.toggle('hidden', !(settings.spam && isSpam(phone)));
  $('#muteBtn').classList.remove('active'); $('#speakerBtn').classList.remove('active'); $('#holdBtn').classList.remove('active');
  $('#recordBtn').classList.toggle('active', isRecording);
  $('#incallScreen').classList.remove('hidden');
  if(navigator.vibrate) navigator.vibrate([100,50,100]);
  setTimeout(()=>{ $('#incallStatus').textContent='Connected • ET Secure'; startTimer(); }, 1600);
}
function startTimer(){
  clearInterval(callTimer);
  callTimer = setInterval(()=>{
    callSeconds++;
    const m=String(Math.floor(callSeconds/60)).padStart(2,'0'), s=String(callSeconds%60).padStart(2,'0');
    $('#incallTimer').textContent = `${m}:${s}`;
  },1000);
}
function endCall(){
  clearInterval(callTimer);
  $('#incallScreen').classList.add('hidden');
  const phone = $('#incallNumber').textContent.replace(/\s/g,'');
  const name = $('#incallName').textContent;
  const dur = `${Math.floor(callSeconds/60)}:${String(callSeconds%60).padStart(2,'0')}`;
  recents.unshift({id:Date.now(), name, phone, type:'outgoing', time:'Today, '+nowTime(), dur: callSeconds>0?dur:'—'});
  if(isRecording && callSeconds>2){ recordings.unshift({name,phone,dur,time:nowTime()}); toast('🎙️ Recording saved: '+name); }
  else toast('Call ended • '+dur);
  save(); renderAll();
}
$('#callBtn').onclick = () => startCall(resolveName(typed), typed);
$('#videoCallBtn').onclick = () => { if(!typed){toast('Number daalo pehle 📹');return;} toast('📹 Video call starting...'); startCall(resolveName(typed), typed); };
$('#msgBtn').onclick = () => {
  if(!typed){ toast('Number daalo pehle 💬'); return; }
  let c = contacts.find(x=>x.phone===typed);
  if(!c){ c={id:Date.now(),name:typed,phone:typed}; contacts.push(c); save(); }
  openChat(c);
};
$('#endCallBtn').onclick = endCall;
$('#muteBtn').onclick = e => { isMuted=!isMuted; e.currentTarget.classList.toggle('active',isMuted); e.currentTarget.innerHTML=`<span>${isMuted?'🔇':'🎙️'}</span>${isMuted?'Muted':'Mute'}`; };
$('#speakerBtn').onclick = e => { isSpeaker=!isSpeaker; e.currentTarget.classList.toggle('active',isSpeaker); toast(isSpeaker?'Speaker ON 🔊':'Speaker OFF'); };
$('#holdBtn').onclick = e => { isHeld=!isHeld; e.currentTarget.classList.toggle('active',isHeld); $('#incallStatus').textContent = isHeld?'On Hold ⏸️':'Connected • ET Secure'; };
$('#recordBtn').onclick = e => { isRecording=!isRecording; e.currentTarget.classList.toggle('active',isRecording); toast(isRecording?'⏺️ Recording started':'Recording stopped'); };
$('#keypadBtn').onclick = () => toast('Keypad: '+ (typed||'—'));
$('#addCallBtn').onclick = () => toast('➕ Add call — conference coming soon');

// ---------- RECENTS ----------
$$('.chip[data-filter]').forEach(ch => ch.onclick = () => {
  $$('.chip[data-filter]').forEach(c=>c.classList.remove('active'));
  ch.classList.add('active'); currentFilter=ch.dataset.filter; renderRecents();
});
$('#clearHistoryBtn').onclick = () => { recents=[]; save(); renderRecents(); toast('History cleared 🗑️'); };

function renderRecents(){
  let list = recents;
  if(currentFilter!=='all') list = recents.filter(r=>r.type===currentFilter);
  $('#recentsList').innerHTML = list.length ? list.map(r=>{
    const icon = r.type==='missed'?'↙':r.type==='incoming'?'↘':'↗';
    const cls = r.type;
    return `<div class="list-item" data-phone="${r.phone}" data-name="${r.name}">
      <div class="avatar" style="background:${colorFor(r.name)}">${initials(r.name)}</div>
      <div class="li-main">
        <div class="li-name" style="${r.type==='missed'?'color:var(--red)':''}">${r.name} ${r.spam&&settings.spam?'<span class="spam-badge">SPAM</span>':''}</div>
        <div class="li-sub"><span class="call-icon ${cls}">${icon}</span> ${fmtNum(r.phone)} • ${r.dur}</div>
      </div>
      <div class="li-right"><div class="li-time">${r.time}</div>
        <div class="li-actions"><button class="mini-btn" data-a="call">📞</button><button class="mini-btn" data-a="msg">💬</button><button class="mini-btn" data-a="del">🗑️</button></div>
      </div></div>`;
  }).join('') : `<div class="empty-state"><div class="big">🕐</div>No calls here yet</div>`;
  $('#recentsList').querySelectorAll('.list-item').forEach(el=>{
    el.onclick = ()=> startCall(el.dataset.name, el.dataset.phone);
    el.querySelector('[data-a="call"]').onclick = e=>{e.stopPropagation(); startCall(el.dataset.name, el.dataset.phone);};
    el.querySelector('[data-a="msg"]').onclick = e=>{e.stopPropagation(); let c=contacts.find(x=>x.phone===el.dataset.phone)||{id:Date.now(),name:el.dataset.name,phone:el.dataset.phone}; openChat(c);};
    el.querySelector('[data-a="del"]').onclick = e=>{e.stopPropagation(); recents=recents.filter(r=>r.phone!==el.dataset.phone); save(); renderRecents(); toast('Deleted');};
  });
  const missed = recents.filter(r=>r.type==='missed').length;
  $('#missedBadge').textContent = missed; $('#missedBadge').classList.toggle('hidden', !missed);
}

// ---------- CONTACTS ----------
function contactRow(c){
  return `<div class="list-item" data-id="${c.id}">
    <div class="avatar" style="background:${colorFor(c.name)}">${initials(c.name)}</div>
    <div class="li-main"><div class="li-name">${c.name} ${c.fav?'⭐':''} ${c.spam&&settings.spam?'<span class="spam-badge">SPAM</span>':''}</div>
    <div class="li-sub">${fmtNum(c.phone)}</div></div>
    <button class="mini-btn" data-a="call">📞</button></div>`;
}
function renderContacts(){
  $('#contactCount').textContent = contacts.length + ' contacts';
  $('#favRow').innerHTML = contacts.filter(c=>c.fav).map(c=>`
    <div class="fav-item" data-id="${c.id}"><div class="avatar" style="background:${colorFor(c.name)}">${initials(c.name)}</div><span>${c.name.split(' ')[0]}</span></div>`).join('') || '<span class="muted">No favorites yet</span>';
  $('#favRow').querySelectorAll('.fav-item').forEach(el=> el.onclick=()=> openSheet(contacts.find(x=>x.id==el.dataset.id)));
  const sorted = [...contacts].sort((a,b)=>a.name.localeCompare(b.name));
  $('#contactsList').innerHTML = sorted.map(contactRow).join('');
  bindContactRows();
}
function bindContactRows(){
  $$('#contactsList .list-item').forEach(el=>{
    el.onclick = ()=> openSheet(contacts.find(x=>x.id==el.dataset.id));
    const b = el.querySelector('[data-a="call"]');
    if(b) b.onclick = e=>{ e.stopPropagation(); const c=contacts.find(x=>x.id==el.dataset.id); startCall(c.name,c.phone); };
  });
}

// Contact sheet
function openSheet(c){
  selectedContact=c;
  $('#sheetAvatar').textContent=initials(c.name); $('#sheetAvatar').style.background=colorFor(c.name);
  $('#sheetName').textContent=c.name; $('#sheetPhone').textContent=fmtNum(c.phone);
  $('#sheetFav').textContent = c.fav?'⭐ Unfavorite':'⭐ Favorite';
  $('#contactSheet').classList.remove('hidden');
}
$('#sheetClose').onclick = ()=> $('#contactSheet').classList.add('hidden');
$('#contactSheet').addEventListener('click', e=>{ if(e.target.id==='contactSheet') $('#contactSheet').classList.add('hidden'); });
$('#sheetCall').onclick = ()=>{ $('#contactSheet').classList.add('hidden'); startCall(selectedContact.name, selectedContact.phone); };
$('#sheetVideo').onclick = ()=>{ $('#contactSheet').classList.add('hidden'); toast('📹 Video call to '+selectedContact.name); startCall(selectedContact.name, selectedContact.phone); };
$('#sheetMsg').onclick = ()=>{ $('#contactSheet').classList.add('hidden'); openChat(selectedContact); };
$('#sheetFav').onclick = ()=>{ selectedContact.fav=!selectedContact.fav; save(); renderAll(); $('#contactSheet').classList.add('hidden'); toast(selectedContact.fav?'⭐ Added to favorites':'Removed from favorites'); };
$('#sheetBlock').onclick = ()=>{ blocked.push(selectedContact.phone); save(); applySettings(); $('#contactSheet').classList.add('hidden'); toast('🚫 '+selectedContact.name+' blocked'); };
$('#sheetDelete').onclick = ()=>{ contacts=contacts.filter(c=>c.id!==selectedContact.id); save(); renderAll(); $('#contactSheet').classList.add('hidden'); toast('Contact deleted 🗑️'); };

// Add contact
$('#addContactBtn').onclick = ()=> $('#contactModal').classList.remove('hidden');
$('#cancelContact').onclick = ()=> $('#contactModal').classList.add('hidden');
$('#saveContact').onclick = ()=>{
  const name=$('#newName').value.trim(), phone=$('#newPhone').value.trim().replace(/\D/g,'');
  if(!name||phone.length<7){ toast('Name aur sahi number daalo ⚠️'); return; }
  contacts.push({id:Date.now(),name,phone});
  save(); renderAll();
  $('#newName').value=''; $('#newPhone').value=''; $('#newEmail').value='';
  $('#contactModal').classList.add('hidden');
  toast('✅ Contact saved: '+name);
};

// ---------- MESSAGES ----------
function renderChats(){
  $('#chatList').innerHTML = chats.length ? chats.map(ch=>{
    const last = ch.msgs[ch.msgs.length-1];
    return `<div class="list-item" data-id="${ch.id}">
      <div class="avatar" style="background:${colorFor(ch.name)}">${initials(ch.name)}</div>
      <div class="li-main">
        <div class="li-name">${ch.name} ${ch.unread?'<span class="unread-dot"></span>':''}</div>
        <div class="chat-preview">${last? (last.from==='me'?'You: ':'')+last.text : 'Say hello 👋'}</div>
      </div>
      <div class="li-right"><div class="li-time">${last?last.time:''}</div>${ch.unread?`<span class="badge" style="position:static">${ch.unread}</span>`:''}</div>
    </div>`;
  }).join('') : `<div class="empty-state"><div class="big">💬</div>No chats yet<br><span class="muted">New Message dabao</span></div>`;
  $('#chatList').querySelectorAll('.list-item').forEach(el=> el.onclick=()=>{
    const ch = chats.find(x=>x.id==el.dataset.id);
    openChat({id:ch.contactId,name:ch.name,phone:ch.phone});
  });
  const totalUnread = chats.reduce((s,c)=>s+c.unread,0);
  $('#msgBadge').textContent=totalUnread; $('#msgBadge').classList.toggle('hidden',!totalUnread);
}
$('#newChatBtn').onclick = ()=>{ switchTab('contacts'); toast('Contact choose karo 💬'); };

const AUTO_REPLIES = ['Haan bilkul! 😊','Theek hai, milte hain kal 👍','Samajh gaya, thanks! 🙏','Ok done ✅','Kya baat hai! 😄','Padhai chal rahi hai? 📚','All the best! 💪','Haha sahi hai 😂'];
const EMOJIS = ['😊','😂','😍','😎','🤔','👍','🙏','💪','🔥','❤️','🎉','😴','🤗','👏','💯','🌟','🍕','🏏','📚','🚀'];

function openChat(contact){
  let ch = chats.find(x=>x.phone===contact.phone);
  if(!ch){ ch={id:Date.now(),contactId:contact.id,name:contact.name,phone:contact.phone,unread:0,msgs:[]}; chats.push(ch); save(); }
  activeChat = ch;
  ch.unread=0; save(); renderChats();
  $('#chatName').textContent=ch.name;
  $('#chatAvatar').textContent=initials(ch.name); $('#chatAvatar').style.background=colorFor(ch.name);
  $('#chatStatus').textContent='online';
  renderMsgs();
  $('#chatWindow').classList.remove('hidden');
  setTimeout(()=> $('#chatInput').focus(),100);
}
function renderMsgs(){
  if(!activeChat) return;
  const box = $('#chatMessages');
  box.innerHTML = activeChat.msgs.length ? activeChat.msgs.map(m=>`<div class="msg ${m.from}">${m.text}<span class="msg-time">${m.time}</span></div>`).join('')
    : `<div class="typing">👋 Say hello to ${activeChat.name}!</div>`;
  box.scrollTop = box.scrollHeight;
}
$('#chatBack').onclick = ()=> $('#chatWindow').classList.add('hidden');
$('#chatCallBtn').onclick = ()=> startCall(activeChat.name, activeChat.phone);
$('#chatVideoBtn').onclick = ()=>{ toast('📹 Video call to '+activeChat.name); startCall(activeChat.name, activeChat.phone); };
$('#emojiBtn').onclick = ()=>{
  const p=$('#emojiPicker'); p.classList.toggle('hidden');
  p.innerHTML = EMOJIS.map(e=>`<button>${e}</button>`).join('');
  p.querySelectorAll('button').forEach(b=> b.onclick=()=>{ $('#chatInput').value+=b.textContent; $('#chatInput').focus(); });
};
function sendMsg(){
  const inp=$('#chatInput'); const text=inp.value.trim(); if(!text||!activeChat) return;
  activeChat.msgs.push({from:'me',text,time:nowTime()});
  inp.value=''; renderMsgs(); save(); renderChats();
  // Typing + auto reply
  const box=$('#chatMessages');
  const t=document.createElement('div'); t.className='typing'; t.textContent='typing...'; box.appendChild(t); box.scrollTop=box.scrollHeight;
  $('#chatStatus').textContent='typing...';
  setTimeout(()=>{
    t.remove();
    $('#chatStatus').textContent='online';
    activeChat.msgs.push({from:'them',text:AUTO_REPLIES[Math.floor(Math.random()*AUTO_REPLIES.length)],time:nowTime()});
    renderMsgs(); save(); renderChats();
    if(navigator.vibrate) navigator.vibrate(30);
  }, 1400);
}
$('#sendBtn').onclick = sendMsg;
$('#chatInput').addEventListener('keydown', e=>{ if(e.key==='Enter') sendMsg(); });

// ---------- KEYBOARD SUPPORT (desktop) ----------
document.addEventListener('keydown', e => {
  const typing = ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName);
  if (typing) return;
  if (!$('#page-dialer').classList.contains('active')) return;
  if (!$('#incallScreen').classList.contains('hidden')) return;
  if (!$('#chatWindow').classList.contains('hidden')) return;
  if (/^[0-9*#+]$/.test(e.key)) { pressKey(e.key); }
  else if (e.key === 'Backspace') { typed = typed.slice(0,-1); updateTyped(); }
  else if (e.key === 'Enter') { startCall(resolveName(typed), typed); }
  else if (e.key === 'Escape') { typed=''; updateTyped(); }
});

// ---------- INIT ----------
function renderAll(){ renderSpeedDial(); renderRecents(); renderContacts(); renderChats(); }
applySettings();
renderAll();
updateTyped();
