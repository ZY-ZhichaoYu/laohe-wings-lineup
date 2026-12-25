/* Self-contained Star Cup arcade. No lineup, voting or cloud write operations. */
(() => {
  'use strict';
  const game=window.LaohePenalty;
  const studio=window.TeamStudio;
  let players=studio?[]:game.allPlayers(window.LaoheCompetition,window.LAOHE_PLAYER_DATA);
  let clubName='',red=false,challenge=null,draft=[],attempts=[],summary,shareCode='',lastMove=null;
  let friendSaves=null,flashPlan=null,returnAddress='',gameAddress='';
  const trophy=typeof uiIcon==='function'?uiIcon('trophy'):'';
  function loadTeam(){
    const team=studio.current();
    if(!team || team.players.length<2)return false;
    const previous=pair.map(p=>p.id);
    clubName=team.name;
    red=team.kit==='home';
    players=team.players.map(p=>({
      id:JSON.stringify([team.id,p.id]),custom:true,name:p.name,num:Number(p.num),club:'本队',
      src:p.away||p.home||'',home:p.home||p.away||'',
      special:[p.role||'球队成员','本场已结束，可以交换位置再踢一场。']
    }));
    const first=players.find(p=>p.id===previous[0])||players[0];
    pair=[first,players.find(p=>p.id===previous[1]&&p!==first)||players.find(p=>p!==first)];
    return true;
  }

  const dlg=document.getElementById('pk');
  const main=document.getElementById('pk-main');
  const title=document.getElementById('pk-title');
  const sound=document.getElementById('pk-sound');
  const find=selector=>main.querySelector(selector);
  const labels=['人机对战','双人同屏','闪电扑救'];
  const entry=new URL(location.href);
  const privateEntry=entry.searchParams.get('open')==='member-photo'||entry.hash.startsWith('#photo-invite=')||
    entry.searchParams.get('scope')==='team'||entry.searchParams.get('private')==='1'||entry.searchParams.get('edit')==='1'||
    (typeof memberPhotoRequested!=='undefined'&&memberPhotoRequested);
  const canShare=!studio && !privateEntry && /^https?:$/.test(location.protocol);
  const direct=!studio && !privateEntry && entry.searchParams.get('cup')==='penalty';
  const requested=direct?entry.searchParams.get('card'):'';
  let {pair,mode}=studio?{pair:[],mode:'solo'}:game.initial(players,requested);
  if(direct && requested===game.matchCode(pair,mode)){
    challenge=game.parseChallenge(entry.searchParams.get('play'),mode);
    if(entry.searchParams.getAll('saved').length===1)friendSaves=game.parseSharedSaves(challenge,entry.searchParams.get('saved'));
    red=entry.searchParams.get('kit')==='red';
  }

  const archive=studio?'team-studio.penalty.':'laohe-star-penalty-2026.';
  const memory=new Map();
  let persistent=true;
  let phase='',match,base,live,locked=null,cpu=null,shooting=0,pitch=null,exitAfterKick=null;
  let audio, sounds=false, flash=[], timer=0, clockFrame=0, cueTime, flashTarget;
  const audioAvailable=!!(window.AudioContext || window.webkitAudioContext);
  const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const arrow=`<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7" stroke="currentColor" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const randomIcon=`<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h3q3 0 5 4l2 4q2 4 5 4h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3" stroke="currentColor" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  function record(p) {
    if(persistent){
      try {
        const value=game.profile(JSON.parse(localStorage.getItem(archive+p.id)));
        memory.set(p.id,value);
        return value;
      } catch (e) {
        if(!(e instanceof SyntaxError))persistent=false;
      }
    }
    return game.profile(memory.get(p.id));
  }
  function save(p,r) {
    memory.set(p.id,game.profile(r));
    try { if(persistent)localStorage.setItem(archive+p.id,JSON.stringify(r)); }
    catch { persistent=false; }
  }
  function cardSrc(p) {
    const src=red?p.home:p.src;
    return studio || location.protocol==='file:'?src:(window.LAOHE_PORTRAIT_PREVIEWS?.[src]||src);
  }
  function photo(p,style='',r=record(p)) {
    const src=cardSrc(p),original=red?p.home:p.src;
    const level=!studio&&p.name==='张天乐'?r.light:0;
    const full=src===original?'':` data-portrait-original="${esc(original)}"`;
    const lazy=phase==='pick'?' loading="lazy"':'';
    const face=src?`<img src="${esc(src)}"${full}${lazy} alt="" decoding="async">`:`<b class="pk-shirt">${p.num}</b>`;
    return `<span class="pk-photo ${style}" style="--lit:${level}" data-level="${level}">${face}</span>`;
  }
  function button(action,text,cls='',attrs='') {
    return `<button type="button" data-pk="${action}" class="${cls}" ${attrs}>${text}</button>`;
  }
  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(clockFrame);
    if (pitch) pitch.stop();
  }
  function screen(key,heading,html) {
    stop();
    phase=key; dlg.dataset.screen=key;
    title.textContent=heading;
    main.innerHTML=html;
    main.scrollTop=0;
    title.focus({preventScroll:true});
  }
  function goHome() {
    stop();pitch=null;locked=null;challenge=null;shareCode='';draft=[];friendSaves=flashPlan=summary=null;
    const selected=pair.map((p,i)=>{
      const r=record(p);
      const role=mode==='flash'?(i?'射手':'你守门'):mode==='duo'?(i?'玩家二':'玩家一'):(i?'电脑':'你');
      return `<button type="button" data-pk="pick" data-side="${i}" class="pk-pick" aria-label="更换${role} · ${esc(p.name)}">
        <span class="pk-label">${role} · ${p.num==='领'?'领队':p.club+' '+p.num}</span>
        ${photo(p,'pk-cover',r)}
        <strong>${esc(p.name)} <span aria-hidden="true">⌄</span></strong>
        <span class="pk-badge">${p.historyCode?(p.jersey?'球衣卡':red?'主场红卡':'客场蓝卡'):esc(game.badge(p,r))}</span></button>`;
    });
    const rule=mode==='flash'?'看亮起的方向，连续扑 8 球，越往后越快。':
      mode==='duo'?'射手先选，再把手机交给门将。猜中就扑出。':'你先射门，下一球换你守门。猜中方向就能扑出。';
    const generations=!studio && pair.every(p=>p.num===14);
    const classic=studio?'':button('classic',generations?'18 对 77':'两代 14 号','pk-text pk-classic',
      'aria-label="'+(generations?'切换到 18 号对 77 号':'两代 14 号，队史 14 号对本届 14 号')+'"');
    screen('home',studio?clubName+' · 点球大战':'点球大战',`
      <div class="pk-modes" role="group" aria-label="选择玩法">${game.modes.map((v,i)=>button('mode',labels[i],'',`data-mode="${v}" aria-pressed="${v===mode}"`)).join('')}</div>
      <div class="pk-choices">
        ${selected[0]}<div class="pk-vs" aria-hidden="true"><i>VS</i></div>${selected[1]}
      </div>
      <div class="pk-tools">${button('swap',studio?'⇄　交换位置':'⇄ 换边','pk-text','aria-label="交换位置"')}${button('kit',studio?(red?'换客场':'换主场'):(red?'换蓝卡':'换红卡'),'pk-text',`aria-label="切换主客场球衣"`)}${button('shuffle',randomIcon+(studio?' 随机选人':' 随机'),'pk-text','aria-label="随机选人"')}${classic}</div>
      <div class="pk-how"><b>${mode==='flash'?'反应挑战 · 8 球': '每人 3 球 · 平局加赛'}</b><p>${rule}</p></div>
      ${button('start',(mode==='flash'?'开始扑救':'开球')+arrow,'pk-primary pk-start')}
      <div class="pk-bottom">${button('ledger',trophy+' 我的战绩','pk-text')}${button('create',canShare?'出 5 球给朋友':'同屏出 5 球','pk-text')}${canShare?button('share','复制对阵','pk-text'):''}</div>
      <div class="pk-note" role="status"></div>`);
    syncAddress();
  }
  function picker(side) {
    const other=pair[1-side];
    screen('pick','选择球员',`
      <div class="pk-tools">${button('home','‹ 返回','pk-text')}<span>对手　${esc(other.name)}</span></div>
      <input type="search" class="pk-search" aria-label="搜索球员" placeholder="${studio?'输入姓名或球衣号码':'搜姓名、称号或背号，例如 14'}" autocomplete="off">
      <div class="pk-modes" ${studio?'hidden style="display:none"':''} aria-label="筛选球队" role="group">${['全部','之翼','只因','队史'].map((s,i)=>button('team',s+' '+players.filter(p=>!i||p.side===i-1).length,'',`data-club="${i-1}" aria-pressed="${i===0}"`)).join('')}</div>
      <div class="pk-roster"></div>`);
    const filter=find('.pk-search');
    let club=-1;
    function refresh() {
      const term=filter.value.trim().replace(/^#/,'').toLowerCase();
      const found=players.filter(p=>(club===-1||club===p.side)&&game.matches(p,term,game.badge(p,record(p))));
      const grid=find('.pk-roster');
      grid.innerHTML=found.map(p=>{
        const tag=p===other?'对手':p.historyCode?(club===2?(p.jersey?'球衣卡':''):'队史'):'';
        return button('player',`${photo(p)}<span><b>${p.num}</b> ${esc(p.name)}</span>${tag?'<small>'+tag+'</small>':''}`,'pk-option',
          `data-side="${side}" data-num="${game.playerKey(p)}" aria-pressed="${p===pair[side]}" ${p===other?'disabled':''}`);
      }).join('') || '<p>没有找到，试试球衣号码。</p>';
      grid.scrollTop=0;
    }
    filter.addEventListener('input',refresh);
    find('.pk-modes').addEventListener('click',e=>{
      const target=e.target.closest('[data-club]');
      if(!target)return;
      club=Number(target.dataset.club);
      for(const item of main.querySelectorAll('[data-club]'))item.setAttribute('aria-pressed',String(item===target));
      refresh();
    });
    refresh();
  }
  function ledger() {
    const list=players.map(p=>[p,record(p)]).filter(([,r])=>r.games||r.runs)
      .sort((a,b)=>b[1].wins-a[1].wins||b[1].best-a[1].best||b[1].goals-a[1].goals);
    screen('ledger','我的战绩',`
      <div class="pk-tools">${button('home','‹ 返回','pk-text')}<span>${persistent?'仅保存在本机':'本次打开期间有效'}</span></div>
      ${studio?'':`<section class="pk-rules"><h3>77 号的江湖称号</h3>
        <div>${game.titles.map((s,i)=>`<span class="${record(players.find(p=>p.num===77)).rank===i?'current':''}">${s}</span>`).join('')}</div>
        <p>汪昌强进一球升一档，输掉整场降一档。张天乐每赢一场，游戏卡里的皮肤就白一度，最多六度。完成整场才会记分。</p>
      </section>`}
      <div class="pk-ledger">${list.length?list.map(([p,r])=>`<div class="pk-record">${photo(p,'',r)}<div><strong>${esc(p.name)}　<em>${esc(game.badge(p,r))}</em></strong><p>${r.games} 场 · ${r.wins} 胜 · ${r.goals} 球 · ${r.saves} 扑救</p>${r.runs?`<p>闪电扑救最佳　${r.best} / 8</p>`:''}</div></div>`).join(''):'<p class="pk-empty">还没留下战绩，去踢一场吧。</p>'}</div>
      ${button('home','回到选人','pk-outline pk-start')}`);
  }
  function note(text) {
    const n=find('.pk-note');if(n)n.textContent=text;
  }
  function publicLink() {
    if(!canShare)return '';
    const drill=challenge && !challenge.flash;
    const saved=drill && phase==='result'?summary.count:friendSaves;
    return game.shareLink(location.href,pair,shareCode && mode!=='flash'?'solo':mode,shareCode,red,saved);
  }
  // Keep the browser's share menu on the same round as our own buttons. On
  // close, restore the actual lineup tab, even when the shooter swapped teams.
  function rememberAddress(fromCard){
    returnAddress=gameAddress='';
    if(!canShare)return;
    const url=new URL(location.href);
    const gallery=fromCard && ['album','member','blue','red','memory'].includes(url.searchParams.get('cup'));
    if(url.username||url.password||url.hash.startsWith('#photo-invite=')||
      Array.from(url.searchParams.keys()).some(key=>!['team','cup','card','play','kit','saved'].includes(key) && !(gallery && key==='photo')))return;
    if(url.searchParams.has('cup') && url.searchParams.get('cup')!=='penalty' && !gallery)return;
    gameAddress=url.href;
    if(url.searchParams.get('cup')==='penalty'){
      for(const key of ['cup','card','play','kit','saved'])url.searchParams.delete(key);
    }
    returnAddress=url.href;
  }
  function syncAddress(closing=false){
    if(!gameAddress || location.href!==gameAddress)return;
    const address=closing?returnAddress:publicLink();
    if(!address || address===location.href)return;
    try{history.replaceState(history.state,'',address);gameAddress=address;}catch{/* Copy and QR still work. */}
  }
  function copyText(invitation){
    if(challenge && !challenge.flash && phase==='result'){
      const n=summary.count,total=attempts.length;
      return pair[challenge.keeper].name+' 扑出 '+n+'/'+total+'，'+(summary.passed?'挑战成功！':'还差 '+(challenge.need-n)+' 球过关。')+
        (canShare?'你也来扑这 '+total+' 球。':'');
    }
    if(mode==='flash'&&!canShare)return pair[0].name+' 扑出 '+flash.filter(p=>p.saved).length+' / 8 球';
    let text=pair[0].name+' 对阵 '+pair[1].name+' · 来踢一场点球！';
    if(invitation)text=game.challengeText(pair,invitation,phase==='invite');
    if(invitation && phase==='invite' && friendSaves!==null)text='好友扑出 '+friendSaves+'/'+invitation.shots.length+'。'+text;
    if((phase==='result'||phase==='poster')&&mode!=='flash')text=pair[0].name+' '+match.score.join('∶')+' '+pair[1].name+'。'+(canShare?text:'点球大战结束。');
    return text;
  }
  async function share(native=false) {
    const n=find('.pk-note');
    if(!n)return;
    const link=publicLink();
    syncAddress();
    const invitation=game.parseChallenge(shareCode,mode==='flash'?'flash':'solo');
    const label=studio?'':game.matchup(pair);
    const text=(label?label+' · ':'')+copyText(invitation);
    if(native && navigator.share && link){
      try{await navigator.share({title:'点球挑战',text,url:link});return;}
      catch(e){if(e.name==='AbortError'||!n.isConnected)return;}
    }
    const message=text+(link?'\n'+link:'');
    try{
      await navigator.clipboard.writeText(message);
      if(!n.isConnected)return;
      n.textContent=!link?'比分已复制。':invitation?'已复制，粘贴到微信就能挑战同一局。':'对阵已复制，对方可以用这两位球员开赛。';
    }catch{
      if(!n.isConnected)return;
      const t=document.createElement('textarea');
      t.value=message;t.readOnly=true;t.setAttribute('aria-label','长按复制');
      n.replaceChildren('长按下方文字复制，粘贴到微信',t);
      t.style.height=(t.scrollHeight+4)+'px';
      t.focus({preventScroll:true});t.select();
    }
    n.scrollIntoView({block:'nearest'});
  }
  function setupChallenge(){
    friendSaves=challenge=flashPlan=summary=null;
    const ready=draft.length===5;
    shareCode=ready?game.challengeCode(draft,0):'';
    screen('build','给朋友出 5 球',`
      <div class="pk-tools">${button('home','‹ 返回选人','pk-text')}<span>${draft.length} / 5</span></div>
      <div class="pk-drill">
        ${photo(pair[0],'pk-pass')}
        <h3>${esc(pair[0].name)} 出题</h3>
        <p>${ready?'方向已藏好，交给朋友来守门。':'依次选择 5 次射门方向，朋友扑出 3 球就过关。'}</p>
        <div class="pk-stamps">${Array.from({length:5},(_,i)=>`<i class="${draft[i]==null?'':'filled'}">${draft[i]==null?i+1:ready?'✓':['↖','↑','↗'][draft[i]]}</i>`).join('')}</div>
      </div>
      ${ready?`<div class="pk-result-actions">${canShare?button('send','发给朋友守门','pk-primary'):''}${button('accept','同屏接招',canShare?'pk-outline':'pk-primary')}</div>`:
        `<div class="pk-controls">${game.directions.map((d,i)=>button('set-shot',d,'pk-dir',`data-dir="${i}"`)).join('')}</div>`}
      <div class="pk-bottom">${button('undo','撤销一球','pk-text',draft.length?'':'disabled')}${ready&&canShare?button('share','复制链接','pk-text')+imageAction('挑战海报'):''}${button('create','重置','pk-text')}</div>
      <div class="pk-note" role="status"></div><div class="pk-poster-root"></div>`);
    syncAddress();
  }
  function imageAction(label){
    return canShare && window.LaoheChallengePoster?.open?button('drill-poster',label,'pk-text'):'';
  }
  async function drillPoster(btn){
    const root=find('.pk-poster-root');
    if(!root || !canShare || !window.LaoheChallengePoster?.open)return;
    const c=game.parseChallenge(shareCode,'solo');
    if(!c)return;
    const score=phase==='result'?summary.count:null;
    note('');
    if(btn)btn.disabled=true;
    try{
      await window.LaoheChallengePoster.open({root,mode:'drill',url:publicLink(),score,total:c.shots.length});
    }finally{
      if(btn && btn.isConnected)btn.disabled=false;
    }
  }
  function receive(){
    const c=challenge;
    shareCode=c.code;
    screen('invite',game.matchup(pair)||'好友挑战',`
      <div class="pk-drill">
        ${photo(pair[c.keeper],'pk-pass')}
        <h3>${esc(pair[c.keeper].name)} 守门</h3>
        ${friendSaves===null?'':`<strong class="pk-benchmark">好友扑出 ${friendSaves} / ${c.shots.length} 球</strong>`}
        <p>${esc(game.challengeText(pair,c,true))}</p>
        <p>${c.flash?'看亮起的位置，越到后面越快。':'猜左、中、右三个方向。好友挑战不改变称号和战绩。'}</p>
      </div>
      ${button('start','我来扑球 '+arrow,'pk-primary pk-start')}
      <div class="pk-bottom">${button('home','自由选人','pk-text')}${canShare?button('share','复制挑战','pk-text'):''}</div>
      <div class="pk-note" role="status"></div>`);
    syncAddress();
  }
  function tone(freq,seconds,vol=.06,delay=0,end=freq) {
    if(!sounds||!audio)return;
    const osc=audio.createOscillator(),gain=audio.createGain();
    const at=audio.currentTime+delay;
    osc.type='sine';osc.frequency.setValueAtTime(freq,at);osc.frequency.exponentialRampToValueAtTime(end,at+seconds);
    gain.gain.setValueAtTime(.001,at);gain.gain.linearRampToValueAtTime(vol,at+.009);
    gain.gain.exponentialRampToValueAtTime(.0001,at+seconds);
    osc.connect(gain);gain.connect(audio.destination);osc.start(at);osc.stop(at+seconds+.01);
  }
  function effect(kind) {
    if(kind==='kick') tone(190,.24,.34,0,38);
    if(kind==='save'){tone(260,.2,.2,0,75);tone(126,.2,.14,.1,53);}
    if(kind==='goal')[493.88,659.25,987.77].forEach((f,i)=>tone(f,.25,.075,i*.085));
    if(kind==='win')[392,493.88,587.33,784,987.77].forEach((f,i)=>tone(f,.44,.065,i*.095));
  }
  function toggleSound() {
    try{
      if(!audio)audio=new (window.AudioContext||window.webkitAudioContext)();
      sounds=!sounds;
      if(sounds){audio.resume();tone(650,.16);}
      else audio.suspend();
      sound.textContent=sounds?'音效开':'音效关';
      sound.setAttribute('aria-pressed',String(sounds));
    }catch{sounds=false;sound.hidden=true;}
  }
  function scoreboard() {
    const board=find('.pk-board');
    const isFlash=mode==='flash';
    const tallies=isFlash ? [flash.filter(t=>t.saved).length,flash.filter(t=>!t.saved).length] :match.score;
    const people=pair.map((p,i)=>{
      const kicks=match.played.filter(q=>q.kicker===i);
      const sudden=Math.max(0,Math.ceil(match.played.length/2)-game.rounds);
      const pips=Array.from({length:Math.min(game.rounds+sudden,5)},(_,k)=>{
        const idx=k+Math.max(0,game.rounds+sudden-5);
        const result=kicks[idx];
        return `<i class="${result?(result.goal?'yes':'no'):''}">${result?(result.goal?'●':'×'):''}</i>`;
      }).join('');
      return `<div class="pk-side pk-side-${i}">${photo(p,'',live[i])}<div class="pk-ident"><b>${esc(p.name)}</b><small>${esc(game.badge(p,live[i]))}</small>${isFlash||challenge?'<em>'+((isFlash?i===1:i===challenge.shooter)?'射进':'扑出')+'</em>':'<div class="pk-pips" aria-hidden="true">'+pips+'</div>'}</div></div>`;
    });
    board.innerHTML=`${people[0]}<div class="pk-numbers" aria-label="比分 ${tallies[0]} 比 ${tallies[1]}"><b>${tallies[0]}</b><span>:</span><b>${tallies[1]}</b></div>${people[1]}`;
  }
  function start() {
    exitAfterKick=null;attempts=[];lastMove=null;summary=null;
    if(mode==='flash'&&!flashPlan)flashPlan=challenge?.shots||game.flashGroup();
    if(mode!=='flash'||challenge)shareCode=challenge?.code||'';
    base=pair.map(record);live=base.map(game.profile);match=game.create();flash=[];
    screen('game',challenge?'好友挑战':mode==='flash'?'闪电扑救':'点球大战',`
      <div class="pk-board"></div>
      <div class="pk-stage"><canvas aria-label="点球区" width="960" height="540"></canvas>
        <div class="pk-shout" hidden aria-hidden="true"></div>
        <div class="pk-aim" hidden>${game.directions.map((d,i)=>button('direction','','',`data-dir="${i}" aria-label="点球门${d}" tabindex="-1"`)).join('')}</div>
        <div class="pk-overlay" hidden></div>
      </div>
      <div class="pk-time" hidden><i></i></div>
      <div class="pk-message" role="status" aria-live="polite"></div>
      <div class="pk-controls"></div>
      <div class="pk-under"><span class="pk-round"></span>${button('quit','退出本场','pk-text')}</div>`);
    pitch=new window.LaohePitch(find('canvas'),{club:clubName});
    syncAddress();
    scoreboard();
    if(mode==='flash')prepareFlash();else next();
  }
  function message(heading,info='') {
    find('.pk-message').innerHTML=`<strong>${esc(heading)}</strong><p>${esc(info)}</p>`;
  }
  function controls(html='') {
    const c=find('.pk-controls');
    c.innerHTML=html;
    find('.pk-aim').hidden=true;
    const active=c.querySelector('.pk-primary');
    if(active)active.focus({preventScroll:true});
  }
  function choices(enabled=true) {
    controls(game.directions.map((d,i)=>button('direction',
      `<span aria-hidden="true">${['↖','↑','↗'][i]}</span>${d}`,'pk-dir',`data-dir="${i}" ${enabled?'':'disabled'}`)).join(''));
    find('.pk-aim').hidden=!enabled;
  }
  function curtain(html='') {
    const layer=find('.pk-overlay');
    layer.hidden=!html;layer.innerHTML=html;
  }
  function next() {
    locked=null;shooting=match.played.length%2;
    find('.pk-shout').hidden=true;
    if(challenge){
      shooting=challenge.shooter;
      cpu=challenge.shots[attempts.length];
      find('.pk-round').textContent='第 '+(attempts.length+1)+' / '+challenge.shots.length+' 球 · 扑出 '+challenge.need+' 球过关';
      curtain();scoreboard();promptMove(true);return;
    }
    cpu=mode==='solo'?game.cpu(match):null;
    find('.pk-round').textContent=game.roundText(match)+(mode==='duo'?' · 双人同屏':' · 人机对战');
    curtain();scoreboard();
    promptMove(mode==='solo'&&shooting===1);
  }
  function promptMove(defending) {
    phase=defending?'defend':'shoot';
    const user=pair[defending?1-shooting:shooting];
    const role=mode==='solo'?'你来':'';
    curtain();
    message(role+(defending?'扑救':'射门')+' · '+user.name,
      defending?'猜对方会往哪里踢，点球门或下方方向。':
        mode==='duo'?'门将先别看，射手偷偷选一个方向。':'点球门或下方方向，避开门将的扑救。');
    pitch.idle(pair[1-shooting],1-shooting);
    choices();title.focus({preventScroll:true});
  }
  function direction(dir) {
    if(phase==='flash-live'){flashMove(dir);return;}
    if(phase!=='shoot'&&phase!=='defend')return;
    if(mode==='duo'&&phase==='shoot'){
      locked=dir;phase='handoff';pitch.stop();
      const keeper=pair[1-shooting];
      // Rebuild both sets of controls so no focus, colour, or ball position
      // reveals the private choice to the next player.
      curtain(`${photo(keeper,'pk-pass',live[1-shooting])}<b>交给${esc(keeper.name)}</b><span>射门方向已隐藏</span>`);
      message('轮到门将了','接过手机后再点下面的按钮。');
      controls(button('ready','我是'+esc(keeper.name)+'，准备扑救','pk-primary'));
      return;
    }
    const shot=phase==='shoot'?dir:mode==='duo'?locked:cpu;
    const dive=phase==='defend'?dir:cpu;
    locked=null;
    phase='flying';
    controls();message('起脚！',pair[shooting].name+' 对阵 '+pair[1-shooting].name);
    effect('kick');
    const shooter=pair[shooting],keeper=pair[1-shooting];
    const old=live[shooting].rank;
    const goal=shot!==dive;
    let reaction='';
    if(challenge){
      const step=game.drillStep(challenge,attempts,dive);
      attempts=step.plays;
      match.score=step.score;
      if(step.complete){
        match.winner=step.passed?challenge.keeper:challenge.shooter;
        summary={count:step.saves,passed:step.passed};
      }
      reaction='已扑出 '+step.saves+' 球，过关需要 '+challenge.need+' 球';
    }else{
      match=game.resolve(match,shot,dive);
      live[shooting].rank=game.rankAfterGoal(shooter,live[shooting],goal);
      reaction=game.reaction(shot,dive,shooter,keeper,old,live[shooting].rank,game.badge(keeper,live[1-shooting]));
      // Score before flight. Closing the tab now cannot undo a finished game.
      if(match.winner!==null){
        summary=game.report(pair,base,match);
        live=summary.records;
        pair.forEach((p,i)=>save(p,live[i]));
        shareCode=game.invite(mode,match,[]);
        const wang=pair.findIndex(p=>!p.custom && p.name==='汪昌强');
        if(wang>=0 && wang!==match.winner)reaction=summary.changes.find(l=>l.includes('输球'))||reaction;
      }
    }
    lastMove={shot,dive};
    pitch.play(keeper,1-shooting,lastMove,()=>{
      if(!studio && !challenge && goal && shooter.name==='汪昌强'){
        const badge=find('.pk-shout');
        badge.textContent='全场高喊　'+game.badge(shooter,live[shooting])+'！';
        badge.hidden=false;
      }
      effect(goal?'goal':'save');
      scoreboard();
      message((goal?shooter.name+' 进球！':keeper.name+' 扑出！')+'　'+reaction,
        `射向${game.directions[shot]} · 门将扑${game.directions[dive]}`+(summary?' · 已结束':''));
    },reveal);
  }
  function reveal(){
    phase='reveal';
    const more=summary?'看战报':challenge?'下一球 · 继续扑救':mode==='duo'?'下一球 · '+pair[1-shooting].name+'射门':shooting?'下一球 · 我来射门':'下一球 · 我来扑救';
    controls(button('next',esc(more)+arrow,'pk-primary')+button('replay','回放','pk-outline'));
    pendingExit();
  }
  function replay(){
    if(phase!=='reveal'||!lastMove)return;
    phase='flying';controls();find('.pk-shout').hidden=true;
    pitch.play(pair[1-shooting],1-shooting,lastMove,()=>effect(lastMove.shot!==lastMove.dive?'goal':'save'),reveal);
  }
  function flashPips() {
    return `<div class="pk-flash-pips">${Array.from({length:game.flashRounds},(_,i)=>`<i class="${!flash[i]?'':flash[i].saved?'yes':'no'}"></i>`).join('')}</div>`;
  }
  function prepareFlash() {
    stop();phase='flash-wait';curtain();
    scoreboard();
    const count=flash.length;
    find('.pk-round').innerHTML='第 '+(count+1)+' / '+game.flashRounds+' 球 '+flashPips();
    find('.pk-time').hidden=false;find('.pk-time i').style.transform='scaleX(1)';
    pitch.idle(pair[0],0,0,true);choices(false);
    message(count?'准备下一球':'看亮起的方向，快速扑救','等球门出现提示，再点相同方向。');
    timer=setTimeout(()=>{
      if(document.hidden){pauseFlash();return;}
      phase='flash-live';flashTarget=flashPlan[count];
      const windowMs=game.flashWindow(count);
      choices();pitch.idle(pair[0],0,flashTarget+1,true);
      // The previously tapped button was removed between rounds. Keep
      // directional keyboard events inside the active modal after a tap.
      title.focus({preventScroll:true});
      message('扑'+game.directions[flashTarget]+'！','反应时间 '+(windowMs/1000).toFixed(2)+' 秒');
      cueTime=performance.now();tone(590,.1);
      const clock=now=>{
        if(phase!=='flash-live')return;
        const left=1-Math.max(0,now-cueTime)/windowMs;
        find('.pk-time i').style.transform='scaleX('+Math.max(left,0)+')';
        if(left<=0)flashMove(null);
        else clockFrame=requestAnimationFrame(clock);
      };
      clockFrame=requestAnimationFrame(clock);
    },(count===0?1250:480)+Math.random()*500);
  }
  function pauseFlash() {
    if(!['flash-live','flash-wait'].includes(phase))return;
    stop();phase='paused';curtain('<b>已暂停</b>');
    message('暂停时不计时','继续后重新出这一球。');
    controls(button('resume','继续扑救','pk-primary'));
  }
  function flashMove(dir) {
    if(phase!=='flash-live')return;
    phase='flying';
    cancelAnimationFrame(clockFrame);
    const attempt=game.flashAttempt(flash.length,flashTarget,dir,performance.now()-cueTime);
    choices(false);effect('kick');
    flash.push(attempt);
    if(flash.length===game.flashRounds){
      summary=game.flashReport(live[0],flash,challenge);
      live[0]=summary.record;save(pair[0],live[0]);
      shareCode=game.invite('flash',match,flash);
    }
    pitch.play(pair[0],0,{shot:flashTarget,dive:attempt.guess},()=>{
      scoreboard();
      effect(attempt.saved?'goal':'save');
      message(attempt.saved?'神扑！ '+attempt.ms+' 毫秒':attempt.guess===null?'慢了一步！':'扑错方向了！',
        '来球在'+game.directions[flashTarget]+' · 已扑出 '+flash.filter(p=>p.saved).length+' 球');
      find('.pk-round').innerHTML='第 '+flash.length+' / '+game.flashRounds+' 球 '+flashPips();
    },()=>{
      if(flash.length===game.flashRounds){
        result();
      } else {
        phase='flash-wait';
        timer=setTimeout(prepareFlash,330);
      }
      pendingExit();
    });
  }
  function recap() {
    const rows=attempts.length?attempts.map((q,i)=>({label:'第 '+(i+1)+' 球',result:q.saved?'扑出':'射进',
      details:'射'+game.directions[q.shot]+' / 扑'+game.directions[q.dive]})):game.recap(pair,match,flash);
    return rows.map(q=>`<li><span>${esc(q.label)}</span><b>${q.result}</b><small>${q.details}</small></li>`).join('');
  }
  function drillResult(){
    const star=pair[challenge.keeper];
    const gap=summary.count-friendSaves;
    const compare=friendSaves===null?'':(gap===0?'和好友打平':gap>0?'比好友多扑 '+gap+' 球':'比好友少扑 '+(-gap)+' 球');
    screen('result','好友挑战',`
      <section class="pk-podium">
        <div class="pk-achieved">${summary.passed?'挑战成功':'还差 '+(challenge.need-summary.count)+' 球'}</div>
        ${photo(star,'pk-champ')}
        <h3>${esc(star.name)} 扑出 ${summary.count} 球</h3>
        <div class="pk-final-score">${summary.count} / ${attempts.length}</div>
        <p>${compare||'这次挑战不计入常规比赛战绩。'}</p>
      </section>
      ${canShare?`<div class="pk-invite">${button('send','把 '+summary.count+'/'+attempts.length+' 发回群','pk-primary pk-start')}</div>`:''}
      <div class="pk-result-actions">${button('return-shot','我也出 5 球',canShare?'pk-outline':'pk-primary')}${button('start','再扑一次','pk-outline')}</div>
      <div class="pk-bottom">${button('home','自由选人','pk-text')}${imageAction('成绩海报')}${canShare?button('share','复制战报','pk-text'):''}</div>
      <div class="pk-note" role="status"></div><div class="pk-poster-root"></div>
      <details class="pk-recap"><summary>逐球回顾</summary><ol>${recap()}</ol></details>`);
    syncAddress();
    if(summary.passed)effect('win');
  }
  async function poster(btn,achievement,comment) {
    const publicSite=!studio && location.protocol==='https:' &&
      (typeof isCloudBaseSyncHost==='function' && isCloudBaseSyncHost() || location.hostname==='zy-zhichaoyu.github.io');
    const url=publicSite ? publicLink() : '';
    const sources=pair.map(cardSrc);
    btn.disabled=true;btn.textContent='正在出图…';
    try {
      const src=await window.penaltyScorecard({pair,live,mode,match,flash,achievement,comment,url,sources,club:clubName});
      if(!btn.isConnected)return;
      screen('poster','分享战报',`
        <div class="pk-tools">${button('back','‹ 返回战报','pk-text')}<span>长按图片可保存</span></div>
        <img class="pk-print" alt="${esc(pair[0].name)}与${esc(pair[1].name)}的${mode==='flash'?'扑救':'点球'}战报">
        <div class="pk-result-actions"><a class="pk-primary" download="战报.png">保存图片</a>${button('share','复制战报','pk-outline')}</div>
        <div class="pk-note" role="status"></div>`);
      find('.pk-print').src=src;
      find('a[download]').download=((clubName||'老和山')+'-'+pair[0].name+'-'+pair[1].name+'-战报.png').replace(/[\\/:*?"<>|]/g,'_');
      find('a[download]').href=src;
    } catch {
      if(btn.isConnected){
        btn.disabled=false;btn.textContent='生成战报图';
        note('图片生成失败，请重试，或点「复制战报」分享比分和对战链接。');
      }
    }
  }
  function result(announce=true) {
    if(challenge && !challenge.flash)return drillResult();
    const quick=mode==='flash';
    const winner=quick?0:match.winner;
    const star=pair[winner],r=live[winner];
    const saves=flash.filter(a=>a.saved);
    const boosts=summary.changes;
    const finalScore=quick?saves.length+' / '+game.flashRounds:match.score.join(' : ');
    const achievement=studio && quick?'闪电扑救':summary.achievement;
    let comment=star.special[1];
    if(quick)comment=studio?'本机最佳 '+r.best+' / 8':saves.length===8?'八球全挡！这扇门今天不营业。':'再快一点，下一球就是你的。';
    if(!studio&&!quick&&star.name==='汪昌强')comment='全场跟我念一遍，'+game.titles[r.rank]+'！';
    if(!studio&&!quick&&star.name==='张天乐'&&base[winner].light===6)comment='亮度已经满格，银泉的夜里也要戴墨镜。';
    const scoreNote=quick?'最快 '+(saves.length?Math.min(...saves.map(p=>p.ms))+' ms':'—')+'　·　本机最佳 '+r.best+' 球':
      pair[0].name+'　对　'+pair[1].name;
    const heroName=quick?star.name+' · 扑出 '+saves.length+' 球':star.name+' 赢了！';
    screen('result',quick?'扑救战报':'点球战报',`
      <section class="pk-podium">
        <div class="pk-achieved">${trophy} ${achievement}</div>
        ${photo(star,'pk-champ',r)}
        <h3>${esc(heroName)}</h3>
        <div class="pk-final-score">${finalScore}</div>
        <p>${esc(scoreNote)}</p>
      </section>
      <div class="pk-celebrate">${boosts.map(l=>`<strong>${l}</strong>`).join('')}
      <p>${esc(comment)}</p>
      ${!studio&&!quick&&star.name==='张天乐'?button('compare','看看原卡','pk-compare','aria-pressed="false"'):''}</div>
      ${canShare?`<div class="pk-invite">${button('send',quick?'比一比这 8 球':'让朋友扑这局的球','pk-primary pk-start')}</div>`:''}
      <div class="pk-result-actions">${quick?button('repeat-flash','重扑这 8 球','pk-outline')+button('new-flash','换一组','pk-outline'):button('start','再战一场','pk-primary')+button('poster','生成战报图','pk-outline')}</div>
      <div class="pk-bottom">${button('home','重新选人','pk-text')}${quick?button('poster','生成战报图','pk-text'):''}${button('share','复制战报','pk-text')}${button('ledger','我的战绩','pk-text')}</div>
      <div class="pk-note" role="status">${persistent?'':'浏览器限制存储，本次记录仅临时保留。'}</div>
      <details class="pk-recap"><summary>逐球回顾</summary><ol>${recap()}</ol></details>`);
    locked=null;pitch=null;
    syncAddress();
    const exportButton=find('[data-pk=poster]');
    exportButton.addEventListener('click',()=>poster(exportButton,achievement,comment));
    if(announce)effect('win');
  }
  function pendingExit() {
    if(exitAfterKick===null)return;
    const close=exitAfterKick;
    exitAfterKick=null;
    requestExit(close);
  }
  function requestExit(close) {
    if(find('.pk-exit')){cancelExit();return;}
    if(dlg.dataset.screen!=='game'||(phase==='reveal'&&match.winner!==null)) {
      if(close)dlg.close();else goHome();
      return;
    }
    if(phase==='flying'){exitAfterKick=close;return;}
    if(mode==='flash')pauseFlash();
    const box=document.createElement('div');
    box.className='pk-exit';
    box.setAttribute('role','group');
    box.innerHTML=`<div><strong>退出这场比赛？</strong><p>未结束的比赛不会记入战绩。</p>
      ${button('stay','继续比赛','pk-primary')}
      ${button(close?'close':'home','退出本场','pk-outline')}</div>`;
    main.append(box);
    for(const child of main.children)if(child!==box)child.inert=true;
    box.querySelector('button').focus({preventScroll:true});
  }
  function cancelExit() {
    find('.pk-exit')?.remove();
    for(const child of main.children)child.inert=false;
    title.focus({preventScroll:true});
  }
  let opener=null;
  function showGame(fromCard=false){
    if(dlg.open || studio && !loadTeam())return;
    opener=document.activeElement;
    rememberAddress(fromCard);
    dlg.showModal();
    if(challenge && !studio)receive();else goHome();
  }
  // Keep the card dialog underneath the game so closing the game restores
  // the exact player, photograph, search and scroll position.
  if(!studio && !privateEntry && game.cardMatch){
    const published=new Map();
    window.LaoheCardDuel=(team,kind,card,kit)=>{
      if(![...game.teams,'legacy-11'].includes(team))return null;
      if(!published.has(team))published.set(team,window.LaoheCompetition.buildPlayerData(team,window.LAOHE_PLAYER_DATA));
      const squad=published.get(team);
      let roster,staff=false;
      if(kind==='player')roster=squad.starters.concat(squad.bench);
      else if(kind==='legend' && team==='legacy-11')roster=squad.legends;
      else if(kind==='memory' && team==='legacy-11')roster=squad.alumni;
      else if(['staff','coach','manager'].includes(kind)){
        staff=true;
        roster=(kind==='staff'?[squad.coach,squad.manager]:[squad[kind]]).filter(p=>p && p.show!==false);
      }
      const match=game.cardMatch(players,roster,card,staff);
      if(!match)return null;
      return {label:match.label,open(){
        if(dlg.open)return;
        const gameStart=game.initial(players,match.code);
        pair=gameStart.pair;
        mode=gameStart.mode;
        red=kit==='home';
        challenge=null;
        showGame(true);
      }};
    };
  }
  main.addEventListener('click',e=>{
    const btn=e.target.closest('[data-pk]');
    if(!btn||btn.disabled||btn.closest('[inert]'))return;
    const d=btn.dataset;
    switch(d.pk){
      case 'mode': if(game.modes.includes(d.mode)){mode=d.mode;goHome();}break;
      case 'pick': picker(Number(d.side));break;
      case 'player': {
        const choice=players.find(p=>game.playerKey(p)===d.num);
        if(choice && choice!==pair[1-Number(d.side)]) { pair[Number(d.side)]=choice;goHome(); }
        break;
      }
      case 'classic': {
        if(studio)break;
        pair=game.initial(players,pair.every(p=>p.num===14)?'18-77-solo':'h14-14-solo').pair;
        goHome();break;
      }
      case 'shuffle': {
        const a=Math.floor(Math.random()*players.length);
        pair=[players[a],players[(a+1+Math.floor(Math.random()*(players.length-1)))%players.length]];
        goHome();break;
      }
      case 'kit': red=!red;goHome();break;
      case 'create': draft=[];mode='solo';setupChallenge();break;
      case 'set-shot': if(draft.length<5){draft.push(Number(d.dir));setupChallenge();}break;
      case 'undo': draft.pop();setupChallenge();break;
      case 'accept': challenge=game.parseChallenge(shareCode,'solo');if(challenge)receive();break;
      case 'send': share(true);break;
      case 'drill-poster': drillPoster(btn);break;
      case 'repeat-flash':
        if(mode!=='flash'||phase!=='result')break;
        start();break;
      case 'new-flash':
        if(mode!=='flash'||phase!=='result')break;
        flashPlan=game.flashGroup(flashPlan);
        challenge=friendSaves=null;shareCode='';start();break;

      case 'swap': pair.reverse();goHome();break;
      case 'home': goHome();break;
      case 'ledger': ledger();break;
      case 'back': result(false);break;
      case 'share': share();break;
      case 'start': start();break;
      case 'direction': direction(Number(d.dir));break;
      case 'ready': if(phase==='handoff')promptMove(true);break;
      case 'resume': if(phase==='paused')prepareFlash();break;
      case 'return-shot': if(challenge && challenge.keeper===1)pair.reverse();challenge=null;draft=[];mode='solo';setupChallenge();break;
      case 'replay': replay();break;
      case 'next': if(phase==='reveal'){ if(match.winner!==null)result();else next(); }break;
      case 'quit': requestExit(false);break;
      case 'stay': cancelExit();break;
      case 'close': dlg.close();break;
      case 'compare': {
        const show=find('.pk-champ').classList.toggle('pk-original');
        btn.textContent=show?'看赢球效果':'看看原卡';btn.setAttribute('aria-pressed',String(show));break;
      }
    }
  });
  dlg.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.repeat||find('.pk-exit')||event.target.matches('input,textarea'))return;
    const map={ArrowLeft:0,ArrowUp:1,ArrowRight:2,'1':0,'2':1,'3':2};
    if(Object.hasOwn(map,event.key) && ['shoot','defend','flash-live'].includes(phase)){
      event.preventDefault();direction(map[event.key]);
    }
  });
  dlg.addEventListener('cancel',e=>{e.preventDefault();requestExit(true);});
  dlg.addEventListener('close',()=>{
    if(dlg.open)return;
    stop();locked=null;pitch=null;phase='';challenge=null;draft=[];shareCode='';main.replaceChildren();
    flashPlan=friendSaves=summary=null;
    if(audio && sounds){audio.suspend();sounds=false;sound.textContent='音效关';sound.setAttribute('aria-pressed','false');}
    syncAddress(true);
    gameAddress=returnAddress='';
    const prev=opener;opener=null;
    if(prev && prev.isConnected && typeof prev.focus==='function')prev.focus({preventScroll:true});
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden && dlg.open)pauseFlash();});
  document.getElementById('pk-close').addEventListener('click',()=>requestExit(true));
  document.getElementById('penalty-btn').addEventListener('click',()=>showGame());
  sound.hidden=!audioAvailable;sound.addEventListener('click',toggleSound);
  if(direct)showGame();
})();
