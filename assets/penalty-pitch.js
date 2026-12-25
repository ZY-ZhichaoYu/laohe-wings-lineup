/* Original illustrated night pitch. World depth is mapped into a fixed 16:9 camera.
   The keeper moves in joint space; the ball follows a separate flight and bounce. */
(() => {
  'use strict';
  const W=960, H=540, PI=Math.PI, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const mix=(a,b,t)=>a+(b-a)*t, smooth=t=>clamp(t)**2*(3-2*clamp(t));
  const colors=['#3bdeff','#ffb562'];
  function ellipse(g,x,y,rx,ry,c) {
    g.beginPath();
    if(g.ellipse)g.ellipse(x,y,rx,ry,0,0,PI*2);
    else {g.save();g.translate(x,y);g.scale(rx,ry);g.arc(0,0,1,0,PI*2);g.restore();}
    g.fillStyle=c;g.fill();
  }
  function stroke(g,pts,c,w=1) {
    g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    g.strokeStyle=c;g.lineWidth=w;g.stroke();
  }
  function poly(g,pts,c) {
    g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    g.closePath();g.fillStyle=c;g.fill();
  }
  function fade(g,y,h,...stops){
    const a=g.createLinearGradient(0,y,0,y+h);
    stops.forEach((c,i)=>a.addColorStop(i/(stops.length-1),c));return a;
  }
  function glow(g,x,y,r,c,stretch=1) {
    g.save();g.translate(x,y);g.scale(1,stretch);
    const a=g.createRadialGradient(0,0,0,0,0,r);
    a.addColorStop(0,c);a.addColorStop(1,'rgba(92,190,255,0)');
    g.fillStyle=a;g.fillRect(-r,-r,2*r,2*r);g.restore();
  }
  function type(g,label,x,y,size,color,bold=800) {
    g.font=bold+' '+size+'px "Segoe UI","Microsoft YaHei",sans-serif';
    g.textAlign='center';g.fillStyle=color;g.fillText(label,x,y);
  }
  const backdropCache=new Map();
  function cachedBackdrop(club) {
    const key=club || '';
    if(backdropCache.has(key))return backdropCache.get(key);
    const canvas=stadium(null,club);
    if(backdropCache.size>=6)backdropCache.delete(backdropCache.keys().next().value);
    backdropCache.set(key,canvas);
    return canvas;
  }
  function stadium(layer,club) {
    if(!layer)layer=document.createElement('canvas');
    layer.width=W;layer.height=H;
    const g=layer.getContext('2d');
    let seed=8608;
    const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
    g.fillStyle=fade(g,0,245,'#041022','#134574','#4388a3');g.fillRect(0,0,W,H);
    for(let i=0;i<110;i++) ellipse(g,rand()*W,rand()*130,rand()*1.3,1,'#b1dcff9c');
    glow(g,490,109,370,'#6ccbf185',.55);
    // The west stand and its roof sweep under the pylons.
    for(let x=0;x<965;x+=22) {
      const y=102+Math.sin(x/170)*10-rand()*36;
      g.fillStyle='#123050';g.fillRect(x,y,24,90);
      for(let m=0;m<4;m++)if(rand()>.44){g.fillStyle='#86beea77';g.fillRect(x+5+m*4,y+3,2,6);}
    }
    poly(g,[[0,42],[200,91],[475,109],[755,88],[960,42],[960,260],[0,260]],'#0a2845');
    for(let j=0;j<4;j++) {
      const y=47+13*j;
      stroke(g,[[0,y],[218,y+48],[480,y+66],[742,y+48],[960,y]],j===3?'#9cdbff':'#285879',j===3?3:6);
    }
    for(let x=0;x<960;x+=24) {
      const top=47+66*(1-Math.pow(Math.abs(480-x)/480,1.55));
      stroke(g,[[x,top],[x+13,top+32],[x+24,top]],'#5d80a565',2);
    }
    g.fillStyle='#091d39';g.fillRect(0,165,960,108);
    const crowd=['#f4edca','#70b9f5','#f1a072','#d2f2fc','#116c9e','#376ab4','#237592'];
    for(let i=0;i<3100;i++) {
      const x=rand()*960, row=Math.floor(rand()*18);
      const y=149+row*6-32*Math.pow((480-x)/480,2)+rand()*4;
      g.globalAlpha=.24+rand()*.52;g.fillStyle=crowd[Math.floor(rand()*crowd.length)];
      g.fillRect(x,y,2+rand()*4,3+rand()*4);
    }
    g.globalAlpha=1;
    stroke(g,[[0,177],[230,198],[500,201],[740,196],[960,177]],'#071a33',9);
    stroke(g,[[0,177],[230,198],[500,201],[740,196],[960,177]],'#57b1dc',1.5);
    for(const side of [-1,1]) {
      const x=480+side*364;
      stroke(g,[[x+side*26,153],[x,30]],'#0a1c33',10);
      g.save();g.translate(x,35);g.rotate(-side*.18);
      g.fillStyle='#304a63';g.fillRect(-63,-19,126,38);
      for(let i=-6;i<=6;i++)for(let j=-1;j<=1;j++){
        g.fillStyle='#edffff';g.fillRect(i*9-3,j*10-4,6.8,8);
      }
      g.restore();
      const beam=fade(g,20,302,'#a9eaff40','#a9eaff00');
      poly(g,[[x-50,25],[x+50,25],[x-side*180+150,325],[x-side*180-150,325]],beam);
      glow(g,x,36,233,'#8ad8ff9f',.77);glow(g,x,37,92,'#ffffffae',.53);
      for(let i=0;i<4;i++)glow(g,x+side*(i*21-28),40,12,'#ffffff');
    }
    g.fillStyle='#0b2744';g.fillRect(0,245,W,29);
    g.fillStyle='#4bdfed';g.fillRect(0,245,W,2);
    for(let i=0;i<6;i++)type(g,i%2?(club?'★  MATCHDAY  ★':'★  STAR CUP  ★'):(club?Array.from(club).slice(0,9).join(''):'老 和 山 足 球'),80+i*160,265,15,i%2?'#ffe2a6':'#a4dffb');
    g.fillStyle=fade(g,274,266,'#349476','#177455','#08533d','#083f35');g.fillRect(0,274,W,266);
    for(let n=-4;n<5;n+=2)poly(g,[[480+n*90,274],[480+(n+1)*90,274],[480+(n+1)*260,H],[480+n*260,H]],'#bcffb715');
    for(let i=0;i<3600;i++) {
      const x=rand()*W,y=274+rand()*266;
      g.fillStyle=rand()<.5?'#adf6b61c':'#021f2629';g.fillRect(x,y,1+rand()*5,.5+rand()*1.7);
    }
    glow(g,500,405,460,'#adffc32b',.55);
    const line='#e9ffe0be';
    stroke(g,[[0,324],[960,324]],line,5);
    stroke(g,[[-8,410],[968,410]],'#f0ffeb94',5);
    stroke(g,[[0,343],[60,324]],line,3);stroke(g,[[960,343],[900,324]],line,3);
    ellipse(g,480,508,14,4,'#f8fff2');
    poly(g,[[130,322],[171,292],[789,292],[830,322]],'#062e3e99');
    for(const x of [130,830]){
      const rear=x<480?170:790;
      stroke(g,[[x,96],[rear,118],[rear,294],[x,323]],'#9fb8d8',4);
      for(let k=1;k<15;k++)stroke(g,[[x,96+k*15],[rear,118+k*11.7]],'#d1eff989',1.3);
    }
    stroke(g,[[170,294],[790,294]],'#ffffff77',3);
    // Small ledges and rails at the centre of the stand.
    poly(g,[[329,11],[631,11],[606,64],[354,64]],'#06192de0');
    type(g,club?Array.from(club).slice(0,10).join(' '):'银   泉   足   球   场',480,35,17,'#ecf9ff');
    type(g,club?'M A T C H D A Y   •   P E N A L T Y':'Z J U    •    S T A R   C U P',480,53,10,'#81c8ef');
    return layer;
  }
  function net(g,impact,ripple) {
    g.lineCap='round';
    const point=(x,y)=>{
      if(!ripple)return [x,y];
      const ds=((x-impact[0])**2+(y-impact[1])**2)/8000;
      const amount=Math.exp(-ds)*ripple;
      return [x+amount*(480-x)*.10,y-amount*21];
    };
    g.beginPath();
    for(let i=0;i<=36;i++)for(let j=0;j<=13;j++){
      const here=point(130+i*700/36,96+j*227/13);
      if(i<36){g.moveTo(...here);g.lineTo(...point(130+(i+1)*700/36,96+j*227/13));}
      if(j<13){g.moveTo(...here);g.lineTo(...point(130+i*700/36,96+(j+1)*227/13));}
    }
    g.strokeStyle='#effffe72';g.lineWidth=1.6;g.stroke();
    stroke(g,[[130,325],[130,96],[830,96],[830,325]],'#0e3048ca',16);
    stroke(g,[[130,324],[130,96],[830,96],[830,324]],'#c2d7e4',12);
    stroke(g,[[128,324],[128,94],[828,94],[828,324]],'#fff',7);
    for(const x of [130,830])glow(g,x,96,40,'#f8ffff83');
  }
  function player(g,num,side,dx,lift,turn,extension,clock,saved) {
    const main=side?'#ff8c26':'#15bde1',shade=side?'#af4612':'#1179a7',trim=side?'#ffe39a':'#b5fbff';
    const sway=extension ? 0:Math.sin(clock/430)*4;
    const x=480+dx+sway,y=254-lift+Math.abs(sway)*.45;
    ellipse(g,480+dx,331,57+Math.abs(turn)*34,9,'#0413235c');
    g.save();g.translate(x,y);g.rotate(turn);
    g.lineCap='round';g.lineJoin='round';
    for(const sign of [-1,1]){
      const knee=[sign*(27-extension*13),31+extension*(sign===1?1:8)];
      const foot=[sign*(38-extension*20),67+extension*(sign===1?4:-9)];
      const hip=[sign*10,-2];
      stroke(g,[hip,knee,foot],'#051629',20);
      stroke(g,[hip,knee],'#172f42',17);
      stroke(g,[knee,foot],shade,15);
      stroke(g,[[knee[0],knee[1]+4],[knee[0]+sign*1.2,knee[1]+10]],trim,13);
      stroke(g,[foot,[foot[0]+sign*10,foot[1]+4]],'#061426',14);
      stroke(g,[[foot[0]-sign*2,foot[1]+7],[foot[0]+sign*13,foot[1]+8]],'#eaff82',3);
      stroke(g,[hip,[sign*19,14]],'#0b2136',22);
      stroke(g,[[sign*18,-2],[sign*25,11]],main,3);
    }
    const centerSave = saved && Math.abs(turn)<.2;
    for(const sign of [-1,1]){
      const shoulder=[sign*19,-39];
      const elbow=[sign*mix(44,centerSave?29:39,extension),mix(-23,centerSave?-19:-70,extension)];
      const wrist=[sign*mix(62,centerSave?10:16,extension),mix(-10,centerSave?-30:-106,extension)];
      stroke(g,[shoulder,elbow,wrist],'#081c31',18);
      stroke(g,[shoulder,elbow,wrist],shade,15);
      stroke(g,[shoulder,[elbow[0],elbow[1]-3]],main,11);
      stroke(g,[elbow,wrist],main,9);
      g.save();g.translate(...wrist);g.rotate(sign*(.6-extension*.7));
      ellipse(g,0,0,12,14,'#10293a');
      ellipse(g,-1,-1,10,12,'#fff9e1');
      stroke(g,[[-6,5],[5,5]],'#62b7b2',4);
      for(let k=-1;k<2;k++)stroke(g,[[k*4,-10],[k*4,-5]],'#abc5cd',1.4);
      g.restore();
    }
    const jersey=fade(g,-45,51,main,main,shade);
    poly(g,[[-14,-53],[-28,-44],[-19,-1],[19,-1],[28,-44],[14,-53]],'#092437');
    poly(g,[[-14,-51],[-26,-43],[-17,-3],[17,-3],[26,-43],[14,-51]],jersey);
    stroke(g,[[-21,-42],[-9,-30],[11,-30],[21,-42]],trim,3);
    type(g,String(num),0,-8,21,'#07172d',900);
    ellipse(g,0,-50,9,8,'#bf714e');
    ellipse(g,0,-65,17,19,'#311e26');
    ellipse(g,0,-63,15.5,17.5,'#eeb085');
    ellipse(g,0,-58,13,10,'#ffbf91');
    poly(g,[[-16,-62],[-17,-74],[-9,-84],[10,-83],[17,-76],[16,-61],[10,-72],[0,-69],[-9,-71]],'#152236');
    stroke(g,[[-11,-78],[-2,-82],[10,-79]],'#475365',2);
    for(const s of [-1,1]){
      ellipse(g,6*s,-63,1.7,2,'#3d2330');
      stroke(g,[[4*s,-67],[9*s,-68]],'#45303b',1.6);
    }
    stroke(g,[[-3,-54],[3,-54]],'#763736',1.5);
    g.restore();
  }
  function ball(g,x,y,r,spin,shadowY) {
    const gap=clamp((shadowY-y-r)/120);
    ellipse(g,x,shadowY,r*(1.02+.2*gap),r*.23,'rgba(3,22,29,'+(.54-.32*gap)+')');
    g.save();g.translate(x,y);g.rotate(spin);g.scale(r,r);
    g.beginPath();g.arc(0,0,1,0,2*PI);g.fillStyle='#fff';g.fill();g.clip();
    const pentagon=(cx,cy,scale,angle)=>Array.from({length:5},(_,i)=>[cx+scale*Math.cos(angle+i*PI*.4),cy+scale*Math.sin(angle+i*PI*.4)]);
    const centre=pentagon(-.05,-.08,.352,-PI/2);
    poly(g,centre,'#08233c');
    centre.forEach(([sx,sy],i)=>{
      const a=i*PI*.4-PI/2, dx=Math.cos(a),dy=Math.sin(a);
      const tx=dx*.95-.04,ty=dy*.95-.04;
      stroke(g,[[sx,sy],[tx,ty]],'#425268',.038);
      poly(g,pentagon(tx,ty,.285,a+PI),'#0a233a');
      stroke(g,[[tx-dy*.23,ty+dx*.23],[tx-dx*.25-dy*.25,ty-dy*.25+dx*.25]],'#00b2c4',.065);
      const next=a+PI*.4;
      stroke(g,[[tx,ty],[Math.cos(next)*.95-.04,Math.sin(next)*.95-.04]],'#6a8595',.028);
    });
    g.rotate(-spin);
    const gloss=g.createRadialGradient(-.34,-.51,.07,0,0,1.1);
    gloss.addColorStop(0,'#ffffff80');gloss.addColorStop(.47,'#ffffff00');
    gloss.addColorStop(.83,'#02215249');gloss.addColorStop(1,'#021336ca');
    g.fillStyle=gloss;g.fillRect(-1,-1,2,2);g.restore();
  }
  function drawTargets(g,active,flash) {
    for(let i=0;i<3;i++) {
      if(flash && active!==i)continue;
      const x=[231,480,729][i],y=i===1?137:198;
      const on=active===i;
      if(on)glow(g,x,y,94,'#ceff5f9c');
      g.lineWidth=3;g.strokeStyle=on?'#d9ff69':'#fff9';g.beginPath();g.arc(x,y,on?37:30,0,PI*2);g.stroke();
      ellipse(g,x,y,on?29:23,on?29:23,on?'#d9ff6c':'#04172eb5');
      type(g,['左','中','右'][i],x,y+(on?10:8),on?29:21,on?'#091c29':'#f6fbff');
    }
  }
  class Pitch {
    static backdrop(club,layer) { return layer ? stadium(layer,club) : cachedBackdrop(club); }
    constructor(canvas,options={}) {
      this.canvas=canvas;
      canvas.width=W;canvas.height=H;
      this.ctx=canvas.getContext('2d');
      this.layer=options.layer || cachedBackdrop(options.club);
      this.platform=options.platform || window;
      this.clock=options.clock || (()=>performance.now());
      this.reduced=options.reduced || !!(this.platform.matchMedia && this.platform.matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.active=options.active || (()=>this.canvas.isConnected!==false);
      this.onError=options.onError;
      this.frame=0;
    }
    stop() {
      if(this.frame && this.platform.cancelAnimationFrame)this.platform.cancelAnimationFrame(this.frame);
      this.frame=0;
      this.generation=(this.generation||0)+1;
    }
    schedule(frame) {
      const generation=this.generation;
      this.frame=this.platform.requestAnimationFrame(()=>{
        if(generation!==this.generation || !this.active())return;
        try { frame(this.clock()); }
        catch(error) { if(this.onError)this.onError(error); else throw error; }
      });
    }
    render(keeper,side,move,time,targets,flash) {
      const g=this.ctx;
      const goal=move && move.shot!==move.dive;
      const miss=!move || move.dive==null;
      const sign=miss ? 0 : move.dive-1;
      const target=move ? move.shot-1 : 0;
      const travel=clamp(time/.52), react=smooth((time-.065)/.455);
      const land=smooth((time-.53)/.32);
      const ready=!move;
      const end=[480+target*250,target ? 197:220];
      const kick=move ? move.shot : 1;
      const settle=move ? clamp((time-.53)/.62) : 0;
      const impact=goal && time>.52 ? Math.sin(settle*PI*3.5)*Math.exp(-settle*3.3) : 0;
      const gx=sign*(react*147+land*30);
      const gy=sign?(react*25-land*72):((goal||miss)?-6*react:-13*react);
      const angle=sign*(1.26*react+.24*land);
      let bx=480,by=463,r=44,shadow=508;
      if(move){
        const perspective=(travel*2.6)/(1+travel*1.6);
        bx=mix(480,end[0],perspective)+target*15*Math.sin(PI*travel);
        by=mix(463,end[1],perspective)-60*4*travel*(1-travel)/(1+travel);
        r=mix(44,12,perspective);
        shadow=mix(508,326,perspective);
        if(travel>=1){
          if(goal){
            bx=end[0]+target*(16*settle-15*impact);
            const drop=clamp(settle*1.5);
            by=mix(end[1],300,drop*drop)-19*Math.sin(PI*clamp((settle-.66)*3));
            shadow=314;
          }else if(sign){
            const grip=106-18*land;
            bx=480+gx+Math.sin(angle)*grip;by=254-gy-Math.cos(angle)*grip;
          } else by=224+land*5;
        }
      }
      g.drawImage(this.layer,0,0);
      net(g,end,impact);
      if(move && travel>0 && travel<1 && !this.reduced) {
        const streak=g.createLinearGradient(bx,by,bx-target*65,by+77);
        streak.addColorStop(0,'#fffcdab9');streak.addColorStop(1,'#a4ffdb00');
        poly(g,[[bx-r,by],[bx+r,by],[bx-target*68,by+80]],streak);
      }
      if(goal && travel>=1)ball(g,bx,by,r,travel*9+settle*4,shadow);
      player(g,keeper.num,side,gx,gy,angle,miss?0:react,ready?time:0,!goal&&!ready);
      if(!(goal && travel>=1))ball(g,bx,by,r,travel*9,shadow);
      if(ready && targets)drawTargets(g,flash?targets-1:-1,flash);
      if(move && time>.53 && !this.reduced){
        const t=clamp((time-.53)/.66);
        for(let i=0;i<35;i++){
          const a=i*2.4,s=26+(i%8)*15;
          const xx=end[0]+Math.cos(a)*s*t,yy=end[1]+Math.sin(a)*s*t+85*t*t;
          g.globalAlpha=1-t;g.fillStyle=goal?['#baeefa','#dcff78','#ffe8a3'][i%3]:colors[side];g.fillRect(xx,yy,5,3);
        }
        g.globalAlpha=1;
      }
    }
    idle(keeper,side,targets=1,flash=false) {
      this.stop();
      let last=-Infinity;
      const frame=now=>{
        if(now-last>=40){
          this.render(keeper,side,null,now,targets,flash);
          last=now;
        }
        if(!this.reduced && this.active())this.schedule(frame);
      };
      frame(0);
    }
    play(keeper,side,move,onHit,done) {
      this.stop();
      let hit=false, start=this.clock();
      const frame=now=>{
        const time=this.reduced?1.22:Math.max(0,now-start)/1000;
        this.render(keeper,side,move,time);
        if(time>=.52&&!hit){hit=true;onHit();}
        if(time<1.19)this.schedule(frame);
        else {this.frame=0;done();}
      };
      this.schedule(frame);
    }
  }
  if(typeof module==='object' && module.exports)module.exports=Pitch;
  else window.LaohePitch=Pitch;
})();
