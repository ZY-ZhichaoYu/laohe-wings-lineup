/* Public, local-only invitations. Rebuild the score and the artwork from a
   canonical challenge link. No screen captures, remote QR service or user photos. */
(function (root,factory) {
  'use strict';
  if (typeof module==='object' && module.exports) {
    module.exports=factory(require('./penalty'));
  } else if (!root.TeamStudio && location.protocol==='https:' &&
      (location.hostname==='zy-zhichaoyu.github.io' ||
       (typeof isCloudBaseSyncHost==='function' && isCloudBaseSyncHost()))) {
    root.LaoheChallengePoster=factory(root.LaohePenalty);
  }
})(typeof window==='undefined'?null:window,function (game) {
  'use strict';
  const navy='#081c33',white='#f5faff',muted='#bfd6e9',gold='#ffda80',green='#ccff88';

  function describe(options,href,players) {
    const {url,mode,score,total,pool}=options;
    const current=new URL(href),candidate=new URL(url);
    if(current.protocol!=='https:' || candidate.origin!==current.origin || candidate.pathname!==current.pathname ||
      candidate.hash || candidate.username || candidate.password || candidate.href!==url) return null;
    const params=candidate.searchParams;
    if(mode==='drill'){
      const {pair,mode:kind}=game.initial(players,params.get('card'));
      const c=game.parseChallenge(params.get('play'),kind);
      const red=params.get('kit')==='red';
      if(!c || c.flash || total!==c.shots.length || (score!==null && game.parseSharedSaves(c,score)!==score) ||
        game.shareLink(href,pair,kind,c.code,red,score)!==url)return null;
      const keeper=pair[c.keeper],shooter=pair[c.shooter];
      const inviting=score===null;
      return {mode,score,total,red,pair:[shooter,keeper],history:pair.some(p=>!!p.historyCode),matchup:game.matchup(pair),
        heading:inviting?'点球挑战':'扑救战报',metric:inviting?total+' 球':score+' / '+total,
        intro:inviting?shooter.name+' 主罚，你替 '+keeper.name+' 守门。':
          keeper.name+' 扑出 '+score+' 球，'+(score>=c.need?'挑战成功！':'还差 '+(c.need-score)+' 球过关。'),
        ask:inviting?'扑出 '+c.need+' 球就过关':score===total?'你也能全部扑出吗？':'换你来守这 '+total+' 球',
        hint:'左、中、右，猜中就能扑出。'};
    }
    const pairs=mode==='pairs',passes=mode==='passes',history=pool==='history';
    if(options.daily===true){
      const daily=new URL(current.pathname,current.origin);
      daily.search='cup=arcade&game=passes'+(history?'&pool=history':'');
      if(!passes || score!==null || total!==25 || (!history && pool!=='current') || daily.href!==url)return null;
      return {mode,score,total,history,daily:true,seed:2,heading:'传球接力',metric:'每日一局',
        intro:'看球传给谁，再按顺序点队友。',ask:'你能拿满 25 分吗？',hint:'每天换题，发战报比同一局。'};
    }
    const seed=Number(params.get('seed'));
    if((!pairs && !passes && mode!=='faces') || (!history && pool!=='current') || !Number.isInteger(seed) ||
      seed<1 || seed>2147483646 || !Number.isInteger(score) || total!==(pairs?6:passes?25:8) ||
      (pairs?score<total||score>999999:score<0||score>total))return null;
    const safe=new URL(current.pathname,current.origin);
    safe.search='cup=arcade&game='+(pairs?'memory':mode)+'&seed='+seed+'&target='+score+(history?'&pool=history':'');
    if(safe.href!==url)return null;
    if(passes)return {mode,score,total,history,seed,heading:'传球接力',metric:score+' / '+total,
      intro:'看一遍，按顺序点队友',ask:score===total?'你也能拿满分吗？':'换你来接力',
      hint:'5 轮，从 3 次触球记到 7 次。'};
    return {mode,score,total,history,seed,heading:pairs?'阵容翻牌':'看脸猜队友',
      metric:pairs?score+' 步':score+' / '+total,
      intro:pairs?'红蓝两套球衣，找出同一个人的两张卡。':'这 8 张球员卡，你能认出几个？',
      ask:pairs?(score===6?'你也能一步不差吗？':'你能用更少的步数吗？'):
        (score===8?'你也能全对吗？':'等你来刷新成绩'),
      hint:pairs?'同样的 6 对牌，步数越少越好。':'同一组题，比比谁认得更多。'};
  }

  function drawCode(g,url,x,y,size,level='M') {
    if(!url || typeof QRCode!=='function')return false;
    try{
      const node=document.createElement('div');
      const qr=new QRCode(node,{text:url,width:256,height:256,correctLevel:QRCode.CorrectLevel[level]});
      // Use the matrix in the bundled encoder to avoid blurring modules on export.
      const model=qr._oQRCode;
      const n=model.getModuleCount(),capacity=Math.floor(size/(n+8));
      // Keep compact match reports on the module grid. The larger invitations
      // have room to align the origin for 3/4 previews without losing padding.
      const step=capacity>=6 ? capacity-(capacity%2) : capacity;
      if(step<3)return false;
      const offset=(size-n*step)/2;
      const grid=size>=396?4:step;
      const align=start=>Math.max(start+4*step,Math.min(start+size-(n+4)*step,Math.round((start+offset)/grid)*grid));
      const left=align(x),top=align(y);
      g.fillStyle='#ffffff';g.fillRect(x,y,size,size);
      g.fillStyle='#000000';
      for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(model.isDark(r,c)){
        g.fillRect(left+c*step,top+r*step,step,step);
      }
      return true;
    }catch{return false;}
  }

  function art(details,players) {
    const face=(p,red,caption='')=>({src:red?p.home:p.src,num:p.num,red,caption});
    if(details.mode==='drill'){
      return details.pair.map((p,i)=>face(p,details.red,(i?'守门  ':'主罚  ')+p.name));
    }
    const alumni=window.LAOHE_PLAYER_DATA.alumni.map(p=>({num:p.num,home:p.avatarHome,src:p.avatarAway}));
    // Use display art independent of the questions, so the cover never gives a hint.
    const cover=details.history?alumni:players;
    const player=cover[details.seed%cover.length];
    if(details.mode==='pairs')return [face(player,true,'主场红卡'),face(player,false,'客场蓝卡')];
    if(details.mode==='passes')return [face(player,false),face(cover[(details.seed+1)%cover.length],true)];
    return [face(cover[(details.seed+1)%cover.length],false),
      face(cover[(details.seed+3)%cover.length],false),face(player,true)];
  }

  async function load(source) {
    if(typeof source!=='string' || !/^assets\/(cup26|players|legends|staff|alumni|special)\/[^/\\?#]+\.(png|jpe?g|webp)$/i.test(source))return null;
    const preview=window.LAOHE_PORTRAIT_PREVIEWS?.[source];
    for(const path of [preview,source]){
      if(!path)continue;
      const tile=/^media\/pages\/[a-f0-9]{16}\.svg$/.test(path);
      if(path!==source && !tile && !/^assets\/previews\/[^/]+\/[^/\\?#]+\.webp$/.test(path))continue;
      try{
        const img=new Image(), photos=window.LaoheSourcePhotos;
        if(tile && photos?.preview)img.src=await photos.preview(path);
        else if(path===source && photos?.matches(path))img.src=(await photos.load(path)).url;
        else img.src=path;
        await img.decode();return img;
      }catch{/* A missing preview can use the original. */}
    }
    return null;
  }

  function render(d,cards,images,url){
    const board=document.createElement('canvas');
    board.width=1080;board.height=1440;
    const g=board.getContext('2d',{alpha:false});
    function text(str,x,y,size,color=white,max=938,align='left',weight=800){
      g.font=weight+' '+size+'px "PingFang SC","Microsoft YaHei","Segoe UI",sans-serif';
      g.textBaseline='middle';g.textAlign=align;g.fillStyle=color;g.fillText(str,x,y,max);
    }
    function box(x,y,w,h,color,r=0){
      g.fillStyle=color;
      if(r && g.roundRect){g.beginPath();g.roundRect(x,y,w,h,r);g.fill();}
      else g.fillRect(x,y,w,h);
    }
    const accent=d.mode==='pairs'?gold:d.mode==='faces'?'#8beaff':green;
    box(0,0,1080,1440,navy);
    g.drawImage(window.LaohePitch.backdrop(),-200,232,1480,832);
    const shade=g.createLinearGradient(0,210,0,1064);
    for(const [p,c] of [[0,navy],[.20,'#092341ec'],[.45,'#051b3263'],[.74,'#071e37a8'],[1,navy]])shade.addColorStop(p,c);
    box(0,210,1080,858,shade);
    box(0,0,1080,12,accent);
    for(let i=0;i<3;i++){
      g.save();g.translate(72+i*19,63);g.transform(1,0,-.32,1,0,0);
      box(0,0,12,38,[accent,white,'#5a8cbb'][i]);g.restore();
    }
    text('老和山足球',142,83,38);
    text((d.matchup||(d.history?'历届阵容':'星辰杯'))+'   /   好友挑战',1014,85,32,muted,554,'right',600);
    box(64,137,952,2,'#456782');
    text(d.heading,60,235,100,white,580);
    text(d.metric,1015,235,108,accent,350,'right',900);
    text(d.intro,66,345,43,muted,944,'left',600);
    const three=cards.length===3,passes=d.mode==='passes';
    cards.forEach((card,i)=>{
      const center=three && i===2;
      const x=passes?(i?808:272):center?540:i===0?(three?252:334):(three?828:746);
      const y=center?675:three?695:662;
      const w=center?398:three?336:362,h=Math.round(w*4/3);
      g.save();g.translate(x,y);g.rotate(center?0:(i===0?-1:1)*(three ? .15 : .072));
      g.shadowColor='#010e1fbf';g.shadowBlur=29;g.shadowOffsetY=18;
      box(-w/2-5,-h/2-5,w+10,h+10,card.red?'#f79b75':'#7cd9ff',21);
      g.shadowColor='transparent';
      box(-w/2,-h/2,w,h,navy,16);
      if(images[i]){
        if(g.roundRect){g.beginPath();g.roundRect(-w/2,-h/2,w,h,16);g.clip();}
        g.drawImage(images[i],-w/2,-h/2,w,h);
      }else{
        box(-w/2+12,-h/2+12,w-24,h-24,card.red?'#76212a':'#104e83',10);
        text(String(card.num),0,0,146,white,w-52,'center',900);
      }
      g.restore();
      if(card.caption)text(card.caption,x,967,37,white,390,'center');
    });
    if(passes){
      // A centre spot and an aggregate score strip, independent of every pass.
      g.save();
      g.translate(540,664);
      g.strokeStyle='#ccff8888';g.lineWidth=4;
      g.beginPath();g.arc(0,0,76,0,2*Math.PI);g.stroke();
      for(const y of [-216,76])box(-2,y,4,140,'#ccff8888');
      g.beginPath();g.arc(0,0,52,0,2*Math.PI);g.fillStyle=white;g.fill();
      g.fillStyle=navy;g.strokeStyle=navy;
      for(let i=0;i<5;i++){
        g.rotate(2*Math.PI/5);
        g.beginPath();g.moveTo(0,-16);g.lineTo(0,-40);g.stroke();
        g.beginPath();g.moveTo(0,-32);g.lineTo(-14,-42);g.lineTo(0,-52);g.lineTo(14,-42);g.fill();
      }
      g.beginPath();
      for(let i=0;i<5;i++){
        const a=i*2*Math.PI/5;
        g.lineTo(20*Math.sin(a),-20*Math.cos(a));
      }
      g.fill();g.restore();
      if(d.daily){
        text('五轮接力',64,960,34,white,144);
        for(let i=0;i<5;i++){
          const x=226+i*162;
          box(x,929,144,64,i===4?green:'#225071',13);
          text((3+i)+' 次触球',x+72,961,30,i===4?navy:white,124,'center');
        }
      }else{
        text('触球得分',64,960,34,white,144);
        for(let i=0;i<d.total;i++)box(224+32*i,948,24,24,i<d.score?green:'#35516d');
      }
    }
    box(0,1022,1080,418,'#eaf2fa');
    for(let x=0;x<1080;x+=24)box(x,1022,12,4,'#9ab3c8');
    text(d.ask,62,1110,52,navy,534);
    text(d.hint,64,1195,35,'#38516f',535,'left',600);
    box(62,1270,482,90,navy,45);
    text('长按识别二维码开玩',302,1316,39,white,406,'center');
    // Keep the shorter drill codes spacious. The longer public challenge URLs
    // still fit Q correction with six pixels per module on this 396 px panel.
    if(!drawCode(g,url,624,1032,396,d.mode==='drill' && url.length<=132?'M':'Q'))throw Error('QR unavailable');
    return board.toDataURL('image/png');
  }

  async function open(options){
    const {root,url}=options;
    if(!root?.isConnected || window.TeamStudio)return;
    const pending=document.createElement('p');
    pending.setAttribute('role','status');
    pending.textContent='正在制作海报…';
    root.replaceChildren(pending);
    pending.scrollIntoView({block:'nearest'});
    let timeout;
    try{
      const list=options.mode==='drill'?game.allPlayers:game.roster;
      const players=list(window.LaoheCompetition,window.LAOHE_PLAYER_DATA);
      const d=describe(options,location.href,players);
      if(!d)throw Error('Invalid challenge');
      const cards=art(d,players),images=cards.map(()=>null);
      await Promise.race([
        Promise.all(cards.map(async(card,i)=>{images[i]=await load(card.src);})),
        new Promise(resolve=>{timeout=setTimeout(resolve,4000);})
      ]);
      if(!pending.isConnected)return;
      const png=render(d,cards,images,url);
      const panel=document.createElement('section');
      panel.className='challenge-print';
      panel.innerHTML=(d.daily?'<p>每天换题，长按保存后发群，扫码就能玩当天的路线</p>':'<p>长按保存图片，朋友识别二维码就能玩同一局</p>')+
        '<img width="1080" height="1440"><div><a download>保存图片</a><button type="button">收起海报</button></div><p role="status"></p>';
      const img=panel.querySelector('img'),link=panel.querySelector('a'),close=panel.querySelector('button');
      const label=d.heading+' · '+d.metric;
      img.src=png;img.alt=label+'，'+d.intro+(d.daily?' 扫码挑战今日路线。':' 扫码挑战同一局。');
      link.download='老和山足球-'+label.replace(/\s*\/\s*/,'-')+'.png';link.href=png;
      const trigger=document.activeElement;
      close.onclick=()=>{root.replaceChildren();if(trigger?.isConnected)trigger.focus();};
      if(navigator.canShare && navigator.share && typeof File==='function'){
        try{
          const bytes=Uint8Array.from(atob(png.split(',')[1]),c=>c.charCodeAt(0));
          const files=[new File([bytes],link.download,{type:'image/png'})];
          if(navigator.canShare({files})){
            const send=document.createElement('button');
            send.type='button';send.textContent='分享图片';
            send.onclick=async()=>{
              const status=panel.querySelector('[role=status]');
              try{await navigator.share({files});}
              catch(error){if(error.name!=='AbortError')status.textContent='可长按图片保存，再发到群里。';}
            };
            link.before(send);
          }
        }catch{/* Long-press and download remain available. */}
      }
      root.replaceChildren(panel);
      close.focus({preventScroll:true});
      panel.scrollIntoView({block:'nearest'});
    }catch{
      if(!pending.isConnected)return;
      pending.textContent='海报暂时无法生成，请复制链接或稍后重试。';
      pending.scrollIntoView({block:'nearest'});
    }finally{clearTimeout(timeout);}
  }
  return {open,drawCode,describe};
});
