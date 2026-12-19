/* A local, shareable 3:4 scorecard. Only the two public squad cards and
   the clean replay link are used. No screen capture or photo uploads. */
(() => {
  'use strict';
  const navy='#071b33', gold='#ffda86', white='#f8fcff', pale='#c2d7e9';
  const colors=['#87eaff','#ffb869'];
  function label(g, text, x, y, size, color=white, max=940, align='center', weight=800) {
    g.font=weight+' '+size+'px "Segoe UI","Microsoft YaHei","PingFang SC",sans-serif';
    g.fillStyle=color;
    g.textAlign=align;
    g.textBaseline='middle';
    g.fillText(text,x,y,max);
  }
  function box(g,x,y,w,h,fill,r=0) {
    g.fillStyle=fill;
    if(!r || !g.roundRect){g.fillRect(x,y,w,h);return;}
    g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
  }
  function circle(g,x,y,r,fill) {
    g.beginPath();g.arc(x,y,r,0,2*Math.PI);
    g.fillStyle=fill;g.fill();
  }
  async function loadCard(src) {
    const img=new Image();
    img.src=src;
    await img.decode();
    return img;
  }
  function card(g,img,p,r,side,champ) {
    const x=side ? 851:229;
    g.save();g.translate(x,496);g.rotate(side ? .075 : -.075);
    g.shadowColor='#000b';g.shadowBlur=25;g.shadowOffsetY=15;
    box(g,-145,-192,290,384,champ?gold:colors[side],18);
    g.shadowColor='transparent';
    box(g,-142,-189,284,378,navy,15);g.save();
    if(g.roundRect){g.beginPath();g.roundRect(-141,-188,282,376,13);g.clip();}
    if(img){
      g.drawImage(img,-141,-188,282,376);
      if(!p.custom && p.name==='张天乐'&&r.light>0){
        g.globalAlpha=r.light*.057;
        g.globalCompositeOperation='screen';
        for(const [cx,cy,w,h] of [[.503,.35,.17,.20],[.11,.97,.12,.18],[.83,.97,.12,.18]]){
          g.save();g.translate((cx-.5)*282,(cy-.5)*376);g.scale(282*w,376*h);
          const glow=g.createRadialGradient(0,0,.4,0,0,1);
          glow.addColorStop(0,'white');glow.addColorStop(1,'#ffffff00');
          box(g,-1,-1,2,2,glow);g.restore();
        }
      }
    }else label(g,String(p.num),0,0,118,colors[side],235);
    g.restore();g.restore();
    label(g,p.name,x,767,55,white,313);
    label(g,window.LaohePenalty.badge(p,r),x,831,33,colors[side],322);
  }
  function qr(g,url) {
    if(!url || typeof QRCode!=='function')return false;
    // The QR encoder renders synchronously to canvas. Leave a white quiet zone.
    const node=document.createElement('div');
    new QRCode(node,{text:url,width:328,height:328,correctLevel:QRCode.CorrectLevel.M});
    const canvas=node.querySelector('canvas');
    if(!canvas)return false;
    box(g,760,1127,248,248,'white',12);
    g.drawImage(canvas,784,1151,200,200);
    return true;
  }
  function timeline(g,x,y,outcomes) {
    const shown=outcomes.slice(-9);
    const start=x-((shown.length-1)*32)/2;
    shown.forEach((hit,i)=>{
      const cx=start+i*32;
      circle(g,cx,y,11,hit?'#b7ff8d':'#fc9e8f');
      if(!hit)label(g,'×',cx,y-1,21,navy);
    });
  }
  function render(data,images) {
    const {pair,live,mode,match,flash,achievement,comment,url}=data;
    const quick=mode==='flash';
    const saves=flash.filter(f=>f.saved);
    const winner=quick?0:match.winner;
    const board=document.createElement('canvas');
    board.width=1080;board.height=1440;
    const g=board.getContext('2d',{alpha:false});
    const bg=g.createLinearGradient(0,0,0,1440);
    bg.addColorStop(0,navy);bg.addColorStop(.48,'#0c345b');bg.addColorStop(1,'#05172e');
    box(g,0,0,1080,1440,bg);
    g.drawImage(window.LaohePitch.backdrop(data.club),-100,126,1280,720);
    const veil=g.createLinearGradient(0,126,0,846);
    veil.addColorStop(0,navy);veil.addColorStop(.1,'#0a244715');
    veil.addColorStop(.47,'#02142bb7');veil.addColorStop(.84,'#082442f2');veil.addColorStop(1,'#0b3054');
    box(g,0,126,1080,720,veil);
    box(g,0,0,1080,14,gold);
    box(g,62,60,7,40,gold);
    label(g,data.club||'老和山足球　/　星辰杯',91,79,32,white,554,'left');
    label(g,data.club?'队内挑战':'银泉足球场　2026',1018,79,28,pale,385,'right',600);
    box(g,62,124,956,2,'#6192b6');
    g.save();g.transform(1,0,-.09,1,18,0);
    g.shadowColor='#040f21';g.shadowOffsetY=6;g.shadowBlur=16;
    label(g,quick?'闪 电 扑 救':'点 球 大 战',540,211,88,white,770);
    g.restore();
    pair.forEach((p,i)=>card(g,images[i],p,live[i],i,!quick&&winner===i));
    const result=quick?saves.length+' / 8':match.score.join(' : ');
    const caption=quick?'成功扑救':mode==='duo'?'双人同屏':'人机对战';
    box(g,399,355,282,282,'#061528de',28);
    label(g,caption,540,409,34,pale,231);
    label(g,result,540,502,93,gold,242);
    label(g,achievement,540,587,36,white,245);
    if(!quick){
      pair.forEach((_,i)=>timeline(g,i?851:229,894,match.played.filter(p=>p.kicker===i).map(p=>p.goal)));
      label(g,match.taken[0]>9?'最近 9 轮':'逐轮战况',540,894,26,pale);
    } else timeline(g,540,894,flash.map(f=>f.saved));
    box(g,62,945,956,2,'#4476a2');
    const hero=quick ? pair[0].name+' 扑出 '+saves.length+' 球' : pair[winner].name+' 赢了！';
    label(g,hero,540,1025,67,gold,948);
    box(g,62,1096,956,2,'#4476a2');
    const hasQR=qr(g,url);
    const width=hasQR?647:942;
    const boast=quick ? '本机最佳 '+live[0].best+' 球'+(saves.length?'　最快 '+Math.min(...saves.map(s=>s.ms))+' ms':'') :
      data.club?'点球决胜 · '+pair[winner].num+' 号':pair[winner].name==='汪昌强'?'现在请叫我 '+window.LaohePenalty.badge(pair[winner],live[winner]) :
      pair[winner].name==='张天乐'?'天乐开灯　亮度 '+live[winner].light+'°':pair[winner].special[0];
    label(g,boast,64,1166,42,white,width,'left');
    label(g,comment,64,1232,31,pale,width,'left',600);
    label(g,hasQR?'扫码挑战同一组射门  ↗':(data.club||'老和山足球')+'　·　再战一场',64,1333,39,'#d1ff8f',width,'left');
    box(g,0,1426,1080,14,gold);
    return board.toDataURL('image/png');
  }
  window.penaltyScorecard=async data=>{
    const images=await Promise.all(data.sources.map(src=>src?loadCard(src).catch(()=>null):null));
    try{return render(data,images);}
    catch(e){
      // Some browsers restrict canvas export after decoding an SVG preview.
      if(e.name==='SecurityError')return render(data,[null,null]);
      throw e;
    }
  };
})();
