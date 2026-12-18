/* Self-contained Star Cup arcade. No lineup, voting or cloud write operations. */
(() => {
  'use strict';
  const game=window.LaohePenalty;
  const players=game.roster(window.LaoheCompetition,window.LAOHE_PLAYER_DATA);
  const dlg=document.getElementById('pk');
  const main=document.getElementById('pk-main');
  const title=document.getElementById('pk-title');
  const sound=document.getElementById('pk-sound');
  const find=selector=>main.querySelector(selector);
  const labels=['人机对战','双人同屏','闪电扑救'];
  const entry=new URL(location.href);
  const direct=entry.searchParams.get('cup')==='penalty';
  let {pair,mode}=game.initial(players,direct?entry.searchParams.get('card'):null);
  const archive='laohe-star-penalty-2026.';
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
    memory.set(p.id,r);
    try { if(persistent)localStorage.setItem(archive+p.id,JSON.stringify(r)); }
    catch { persistent=false; }
  }
  function cardSrc(p) {
    return location.protocol==='file:'?p.src:(window.LAOHE_PORTRAIT_PREVIEWS?.[p.src]||p.src);
  }
  function photo(p,style='',r=record(p)) {
    const src=cardSrc(p);
    const level=p.name==='张天乐'?r.light:0;
    const full=src===p.src?'':` data-portrait-original="${esc(p.src)}"`;
    return `<span class="pk-photo ${style}" style="--lit:${level}" data-level="${level}"><img src="${esc(src)}"${full} alt="" decoding="async"></span>`;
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
    stop();pitch=null;locked=null;
    const selected=pair.map((p,i)=>{
      const r=record(p);
      const role=mode==='flash'?(i?'射手':'你守门'):mode==='duo'?(i?'玩家二':'玩家一'):(i?'电脑':'你');
      return `<button type="button" data-pk="pick" data-side="${i}" class="pk-pick" aria-label="更换${role} · ${p.name}">
        <span class="pk-label">${role} · ${p.club} ${p.num}</span>
        ${photo(p,'pk-cover',r)}
        <strong>${p.name} <span aria-hidden="true">⌄</span></strong>
        <span class="pk-badge">${game.badge(p,r)}</span></button>`;
    });
    const rule=mode==='flash'?'看亮起的方向，连续扑 8 球，越往后越快。':
      mode==='duo'?'射手先选，再把手机交给门将。猜中就扑出。':'你先射门，下一球换你守门。猜中方向就能扑出。';
    screen('home','点球大战',`
      <div class="pk-modes" role="group" aria-label="选择玩法">${game.modes.map((v,i)=>button('mode',labels[i],'',`data-mode="${v}" aria-pressed="${v===mode}"`)).join('')}</div>
      <div class="pk-choices">
        ${selected[0]}<div class="pk-vs" aria-hidden="true"><i>VS</i></div>${selected[1]}
      </div>
      <div class="pk-tools">${button('swap','⇄　交换位置','pk-text')}${button('shuffle',randomIcon+' 随机选人','pk-text')}</div>
      <div class="pk-how"><b>${mode==='flash'?'反应挑战 · 8 球': '每人 3 球 · 平局加赛'}</b><p>${rule}</p></div>
      ${button('start',(mode==='flash'?'开始扑救':'开球')+arrow,'pk-primary pk-start')}
      <div class="pk-bottom">${button('ledger',uiIcon('trophy')+' 战绩与彩蛋','pk-text')}${button('share','复制对战链接','pk-text')}</div>
      <div class="pk-note" role="status"></div>`);
  }
  function picker(side) {
    const other=pair[1-side];
    screen('pick','选择球员',`
      <div class="pk-tools">${button('home','‹ 返回','pk-text')}<span>对手　${other.name}</span></div>
      <input type="search" class="pk-search" aria-label="搜索球员" placeholder="输入姓名或球衣号码" autocomplete="off">
      <div class="pk-modes" aria-label="筛选球队" role="group">${['全部','之翼','只因'].map((s,i)=>button('team',s+' '+players.filter(p=>!i||p.side===i-1).length,'',`data-club="${i-1}" aria-pressed="${i===0}"`)).join('')}</div>
      <div class="pk-roster"></div>`);
    const filter=find('.pk-search');
    let club=-1;
    function refresh() {
      const term=filter.value.trim().replace(/^#/,'').toLowerCase();
      const found=players.filter(p=>(club===-1||club===p.side) && (!term||p.name.includes(term)||String(p.num).includes(term)||game.badge(p,record(p)).toLowerCase().includes(term)||
        (p.name==='汪昌强'&&game.titles.some(title=>title.includes(term.replaceAll('強','强'))))));
      find('.pk-roster').innerHTML=found.map(p=>button('player',`${photo(p)}<span><b>${p.num}</b> ${p.name}</span>${p===other?'<small>对手</small>':''}`,'pk-option',
        `data-side="${side}" data-num="${p.num}" aria-pressed="${p===pair[side]}" ${p===other?'disabled':''}`)).join('') || '<p>没有找到，试试球衣号码。</p>';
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
      <section class="pk-rules"><h3>77 号的江湖称号</h3>
        <div>${game.titles.map((s,i)=>`<span class="${record(players.find(p=>p.num===77)).rank===i?'current':''}">${s}</span>`).join('')}</div>
        <p>汪昌强进一球升一档，输掉整场降一档。张天乐每赢一场，游戏卡里的皮肤就白一度，最多六度。完成整场才会记分。</p>
      </section>
      <div class="pk-ledger">${list.length?list.map(([p,r])=>`<div class="pk-record">${photo(p,'',r)}<div><strong>${p.name}　<em>${game.badge(p,r)}</em></strong><p>${r.games} 场 · ${r.wins} 胜 · ${r.goals} 球 · ${r.saves} 扑救</p>${r.runs?`<p>闪电扑救最佳　${r.best} / 8</p>`:''}</div></div>`).join(''):'<p class="pk-empty">还没留下战绩，去踢一场吧。</p>'}</div>
      ${button('home','回到选人','pk-outline pk-start')}`);
  }
  function note(text) {
    const n=find('.pk-note');if(n)n.textContent=text;
  }
  async function share() {
    const link=game.shareLink(location.href,pair,mode);
    let message=link;
    if(phase==='result'||phase==='poster'){
      if(mode==='flash') message=`${pair[0].name}面对${pair[1].name}，闪电扑救 ${flash.filter(f=>f.saved).length}/8！来试试你的反应。\n${link}`;
      else message=`${pair[0].name} ${match.score.join('∶')} ${pair[1].name}，${pair[match.winner].name}拿下点球大战！${game.badge(pair[match.winner],live[match.winner])}，再战一场？\n${link}`;
    }
    const n=find('.pk-note');
    try{
      await navigator.clipboard.writeText(message);
      n.textContent=phase==='home'?'已复制链接，对方打开就能用同一组球员开赛。':'战报和同阵容挑战链接已复制。';
    } catch {
      const t=document.createElement('textarea');
      t.value=message;t.readOnly=true;t.setAttribute('aria-label','长按复制对战链接');
      n.replaceChildren(t);t.select();
    }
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
      return `<div class="pk-side pk-side-${i}">${photo(p,'',live[i])}<div class="pk-ident"><b>${p.name}</b><small>${game.badge(p,live[i])}</small>${isFlash?'<em>'+(i?'射进':'扑出')+'</em>':'<div class="pk-pips" aria-hidden="true">'+pips+'</div>'}</div></div>`;
    });
    board.innerHTML=`${people[0]}<div class="pk-numbers" aria-label="比分 ${tallies[0]} 比 ${tallies[1]}"><b>${tallies[0]}</b><span>:</span><b>${tallies[1]}</b></div>${people[1]}`;
  }
  function start() {
    exitAfterKick=null;
    base=pair.map(record);live=base.map(game.profile);match=game.create();flash=[];
    screen('game',mode==='flash'?'闪电扑救':'点球大战',`
      <div class="pk-board"></div>
      <div class="pk-stage"><canvas aria-label="银泉足球场点球区" width="960" height="540"></canvas>
        <div class="pk-shout" hidden aria-hidden="true"></div>
        <div class="pk-aim" hidden>${game.directions.map((d,i)=>button('direction','','',`data-dir="${i}" aria-label="点球门${d}" tabindex="-1"`)).join('')}</div>
        <div class="pk-overlay" hidden></div>
      </div>
      <div class="pk-time" hidden><i></i></div>
      <div class="pk-message" role="status" aria-live="polite"></div>
      <div class="pk-controls"></div>
      <div class="pk-under"><span class="pk-round"></span>${button('quit','退出本场','pk-text')}</div>`);
    pitch=new window.LaohePitch(find('canvas'));
    scoreboard();
    if(mode==='flash')prepareFlash();else next();
  }
  function message(heading,info='') {
    find('.pk-message').innerHTML=`<strong>${heading}</strong><p>${info}</p>`;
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
    cpu=mode==='solo'? game.cpu(match):null;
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
      curtain(`${photo(keeper,'pk-pass',live[1-shooting])}<b>交给${keeper.name}</b><span>射门方向已隐藏</span>`);
      message('轮到门将了','接过手机后再点下面的按钮。');
      controls(button('ready','我是'+keeper.name+'，准备扑救','pk-primary'));
      return;
    }
    const shot=phase==='shoot'?dir:mode==='duo'?locked:cpu;
    const dive=phase==='defend'?dir:cpu;
    locked=null;
    phase='flying';
    controls();message('起脚！',pair[shooting].name+' 对阵 '+pair[1-shooting].name);
    effect('kick');
    const after=game.resolve(match,shot,dive);
    const play=after.played.at(-1);
    pitch.play(pair[1-shooting],1-shooting,{shot,dive},()=>{
      match=after;
      const shooter=pair[shooting],keeper=pair[1-shooting];
      const old=live[shooting].rank;
      live[shooting].rank=game.rankAfterGoal(shooter,live[shooting],play.goal);
      let shout='';
      if(play.goal && shooter.name==='汪昌强'){
        shout=old===live[shooting].rank?'强神继续封神！':game.titles[old]+' → '+game.titles[live[shooting].rank]+'！';
        const badge=find('.pk-shout');
        badge.textContent='全场高喊　'+game.titles[live[shooting].rank]+'！';
        badge.hidden=false;
      }else if(!play.goal && keeper.name==='汪昌强'){
        shout=game.badge(keeper,live[1-shooting])+' 把这条路封了！';
      }else if(play.goal && shooter.name==='张天乐'){
        shout='天乐进球，灯光师就位！';
      }else if(!play.goal && play.shot===1){
        shout='站着不动，也是一种预判。';
      }else if(play.goal && play.shot===1){
        shout='一记勺子，骗过了门将！';
      }else {
        shout=(play.goal?shooter:keeper).special[0]+'！';
      }
      effect(play.goal?'goal':'save');
      scoreboard();
      message((play.goal?shooter.name+' 进球！':keeper.name+' 扑出！')+'　'+shout,
        `射向${game.directions[shot]} · 门将扑${game.directions[dive]}`+(after.winner!==null?' · 比赛结束':''));
    },()=>{
      phase='reveal';
      if(match.winner!==null){
        // Completion commits exactly once even when the result is dismissed.
        live=game.finish(pair,base,match);
        pair.forEach((p,i)=>save(p,live[i]));
        scoreboard();
      }
      const more=match.winner!==null?'看战报':mode==='duo'?'下一球 · '+pair[1-shooting].name+'射门':shooting?'下一球 · 我来射门':'下一球 · 我来扑救';
      controls(button('next',more+arrow,'pk-primary'));
      pendingExit();
    });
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
      phase='flash-live';flashTarget=Math.floor(Math.random()*3);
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
    pitch.play(pair[0],0,{shot:flashTarget,dive:attempt.guess},()=>{
      flash.push(attempt);
      scoreboard();
      effect(attempt.saved?'goal':'save');
      message(attempt.saved?'神扑！ '+attempt.ms+' 毫秒':attempt.guess===null?'慢了一步！':'扑错方向了！',
        '来球在'+game.directions[flashTarget]+' · 已扑出 '+flash.filter(p=>p.saved).length+' 球');
      find('.pk-round').innerHTML='第 '+flash.length+' / '+game.flashRounds+' 球 '+flashPips();
    },()=>{
      if(flash.length===game.flashRounds){
        live[0].runs++;
        live[0].best=Math.max(live[0].best,flash.filter(t=>t.saved).length);
        save(pair[0],live[0]);result();
      } else {
        phase='flash-wait';
        timer=setTimeout(prepareFlash,330);
      }
      pendingExit();
    });
  }
  function recap() {
    if(mode==='flash')return flash.map((q,i)=>`<li><span>第 ${i+1} 球 · ${game.directions[q.target]}</span><b>${q.saved?'扑出':q.guess===null?'超时':'扑错'}</b><small>${q.ms==null?'—':q.ms+' ms'}</small></li>`).join('');
    return match.played.map(q=>`<li><span>${q.round>3?'加赛 '+(q.round-3):'第 '+q.round+' 轮'} · ${pair[q.kicker].name}</span><b>${q.goal?'进球':'被扑'}</b><small>射${game.directions[q.shot]} / 扑${game.directions[q.dive]}</small></li>`).join('');
  }
  async function poster(btn,achievement,comment) {
    const publicSite=location.protocol==='https:' &&
      (isCloudBaseSyncHost() || location.hostname==='zy-zhichaoyu.github.io');
    const url=publicSite ? game.shareLink(new URL('./',location.href),pair,mode) : '';
    const sources=pair.map(cardSrc);
    btn.disabled=true;btn.textContent='正在出图…';
    try {
      const src=await window.penaltyScorecard({pair,live,mode,match,flash,achievement,comment,url,sources});
      if(!btn.isConnected)return;
      screen('poster','分享战报',`
        <div class="pk-tools">${button('back','‹ 返回战报','pk-text')}<span>长按图片可保存</span></div>
        <img class="pk-print" alt="${pair[0].name}与${pair[1].name}的${mode==='flash'?'扑救':'点球'}战报">
        <div class="pk-result-actions"><a class="pk-primary" download="老和山-${pair[0].name}-${pair[1].name}-战报.png">保存图片</a>${button('share','复制战报','pk-outline')}</div>
        <div class="pk-note" role="status"></div>`);
      find('.pk-print').src=src;
      find('a[download]').href=src;
    } catch {
      if(btn.isConnected){
        btn.disabled=false;btn.textContent='生成战报图';
        note('图片生成失败，请重试，或点「复制战报」分享比分和对战链接。');
      }
    }
  }
  function result(announce=true) {
    const quick=mode==='flash';
    const winner=quick?0:match.winner;
    const star=pair[winner],r=live[winner];
    const saves=flash.filter(a=>a.saved);
    const boosts=[];
    if(!quick) {
      for(const [i,p] of pair.entries()){
        const line=game.change(p,base[i],live[i],match.score[i],winner!==i);
        if(line)boosts.push(line);
      }
    }
    const finalScore=quick?saves.length+' / '+game.flashRounds:match.score.join(' : ');
    const achievement=quick?saves.length===8?'八臂门神':saves.length>=5?'银泉铁闸':'反应训练':
      match.taken[0]>game.rounds?'加赛绝杀':match.score[1-winner]===0?'零封对手':
      match.score[winner]===match.taken[winner]?'弹无虚发':'点球胜者';
    let comment=star.special[1];
    if(quick)comment=saves.length===8?'八球全挡！这扇门今天不营业。':'再快一点，下一球就是你的。';
    if(!quick&&star.name==='汪昌强')comment='全场跟我念一遍，'+game.titles[r.rank]+'！';
    if(!quick&&star.name==='张天乐'&&base[winner].light===6)comment='亮度已经满格，银泉的夜里也要戴墨镜。';
    const scoreNote=quick?'最快 '+(saves.length?Math.min(...saves.map(p=>p.ms))+' ms':'—')+'　·　本机最佳 '+r.best+' 球':
      pair[0].name+'　对　'+pair[1].name;
    const heroName=quick?star.name+' · 扑出 '+saves.length+' 球':star.name+' 赢了！';
    screen('result',quick?'扑救战报':'点球战报',`
      <section class="pk-podium">
        <div class="pk-achieved">${uiIcon('trophy')} ${achievement}</div>
        ${photo(star,'pk-champ',r)}
        <h3>${heroName}</h3>
        <div class="pk-final-score">${finalScore}</div>
        <p>${scoreNote}</p>
      </section>
      <div class="pk-celebrate">${boosts.map(l=>`<strong>${l}</strong>`).join('')}
      <p>${comment}</p>
      ${!quick&&star.name==='张天乐'?button('compare','看看原卡','pk-compare','aria-pressed="false"'):''}</div>
      <div class="pk-result-actions">${button('start','再战一场','pk-primary')}${button('poster','生成战报图','pk-outline')}</div>
      <div class="pk-bottom">${button('home','重新选人','pk-text')}${button('share','复制战报','pk-text')}${button('ledger','我的战绩','pk-text')}</div>
      <div class="pk-note" role="status">${persistent?'':'浏览器限制存储，本次记录仅临时保留。'}</div>
      <details class="pk-recap"><summary>逐球回顾</summary><ol>${recap()}</ol></details>`);
    locked=null;pitch=null;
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
  function open(){
    if(dlg.open)return;
    dlg.showModal();
    goHome();
  }
  main.addEventListener('click',e=>{
    const btn=e.target.closest('[data-pk]');
    if(!btn||btn.disabled||btn.closest('[inert]'))return;
    const d=btn.dataset;
    switch(d.pk){
      case 'mode': if(game.modes.includes(d.mode)){mode=d.mode;goHome();}break;
      case 'pick': picker(Number(d.side));break;
      case 'player': {
        const choice=players.find(p=>String(p.num)===d.num);
        if(choice && choice!==pair[1-Number(d.side)]) { pair[Number(d.side)]=choice;goHome(); }
        break;
      }
      case 'shuffle': pair=cupShuffle(players).slice(0,2);goHome();break;
      case 'swap': pair.reverse();goHome();break;
      case 'home': goHome();break;
      case 'ledger': ledger();break;
      case 'back': result(false);break;
      case 'share': share();break;
      case 'start': start();break;
      case 'direction': direction(Number(d.dir));break;
      case 'ready': if(phase==='handoff')promptMove(true);break;
      case 'resume': if(phase==='paused')prepareFlash();break;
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
    stop();locked=null;pitch=null;phase='';main.replaceChildren();
    if(audio && sounds){audio.suspend();sounds=false;sound.textContent='音效关';sound.setAttribute('aria-pressed','false');}
    const clean=new URL(location.href);
    if(clean.searchParams.get('cup')==='penalty'){
      clean.searchParams.delete('cup');clean.searchParams.delete('card');
      history.replaceState(history.state,'',clean.href);
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden && dlg.open)pauseFlash();});
  document.getElementById('pk-close').addEventListener('click',()=>requestExit(true));
  document.getElementById('penalty-btn').addEventListener('click',open);
  sound.hidden=!audioAvailable;sound.addEventListener('click',toggleSound);
  if(direct && !memberPhotoRequested)open();
})();
