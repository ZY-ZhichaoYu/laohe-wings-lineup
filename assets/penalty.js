/* Game rules. The only persistence is a separate, per-browser arcade record. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LaohePenalty = factory();
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const teams = ['wings-8', 'zhiyin-8'];
  const modes = ['solo', 'duo', 'flash'];
  const directions = ['左路', '中路', '右路'];
  const titles = ['强弟', '小强子', 'wangchangqiang', '强哥', '强圣', '强神'];
  const rounds = 3;
  const flashRounds = 8;
  // Nicknames and lines are game dialogue, never written to the real roster.
  // team-specials:start
  const specials = {
    '张天乐': ['天乐开灯', '银泉的灯光师，今晚可以提前下班了。'],
    '汪昌强': ['强者认证', '看台齐声改口，今天该怎么喊你？'],
    '张子冲': ['冲锋号', '队长一声令下，足球先冲了出去！'],
    '徐多': ['再多一个', '比分牌说够了，徐多说再多一个。'],
    '蒋天鸿': ['鸿运当头', '这一脚，连横梁都想鼓掌。'],
    '宋健': ['一脚送达', '银泉快递，球网已签收。'],
    '田子玉': ['金镶玉', '球门的死角，今天镶了块玉。'],
    '范小睿': ['神机妙算', '提前两步，把对手的剧本看完了。'],
    '邓翔宇': ['低空飞行', '航班准点，落地球门内。'],
    '黄于翀': ['一飞翀天', '草皮还没回过神，球已经起飞。'],
    '徐潇': ['潇洒转身', '不用回头，听欢呼就知道结果。'],
    '张启行': ['即刻启行', '从点球点出发，终点是庆祝区。'],
    '徐粟一': ['一锤定音', '一脚就够，别眨眼。'],
    '黄焜宇': ['银泉门锁', '球门上了锁，钥匙在手套里。'],
    '黎兆荣': ['荣光时刻', '今晚的聚光灯，跟着 86 号走。'],
    '程志伟': ['队长指令', '战术板上只有两个字，拿下。'],
    '吴优': ['球门无忧', '前面放心冲，后面有吴优。'],
    '李骁': ['骁勇出击', '哨声一响，胜负已有眉目。'],
    '俞智超': ['超前预判', '对手刚想好，智超已经到了。'],
    '李炳灿': ['灿烂一脚', '这份高光，足够剪进赛季集锦。'],
    '王开来': ['好戏开来', '看台刚坐稳，好戏就来了。'],
    '张文杰': ['满分答卷', '这道方向题，文杰写了标准答案。'],
    '徐正昊': ['昊大声势', '17 号一笑，整个替补席都沸腾了。'],
    '沈熙洲': ['水上漂', '这一脚贴着草尖，划过了半个西湖。'],
    '徐文浩': ['浩气全开', '欢呼声从银泉一路传到校门口。'],
    '刘方年': ['年年有球', '这一晚，值得给队史再添一行。'],
    '孙一凡': ['一脚不凡', '起脚平平无奇，落点一点不凡。'],
    '梁之恒': ['横梁之下', '给横梁留了一张纸的距离。'],
    '郑又畅': ['畅通无阻', '一切都在计划之中，庆祝除外。'],
    '王宇畅': ['全场畅想', '球场音响交给 41 号，循环播放欢呼。'],
    '赖飞扬': ['神采飞扬', '草屑落地之前，庆祝动作已做完。'],
    '张宏飞': ['展翅高飞', '银泉上空，球速刷新了晚风纪录。'],
    '徐乾洲': ['八八大顺', '两个 8，今天一个负责进球，一个负责赢。']
  };
  // Saved challenges identify a person, even if their shirt is reissued. Never
  // reuse a code for a different person or infer a missing code from a number.
  const historicCodes = {
    '陈炫':'h3', '金世纪':'h9', '王泊乔':'h10', '樊世洲':'h12', '钱诚浩':'h14',
    '万江源':'h22', '张柔和':'h23', '孟红历':'h25', '徐戈':'h26', '张帆':'h32',
    '田治华':'h36', '许艺':'h41', '许俊秋':'hm'
  };
  // team-specials:end
  function roster(competition, data) {
    return teams.flatMap((team, side) => {
      const pool = competition.buildPlayerData(team, data);
      return [...pool.starters,...pool.bench].sort((a,b)=>a.num-b.num).map(p => ({
        id:p.id, name:p.name, num:p.num, team, side, src:p.avatarAway, home:p.avatarHome,
        club:side ? '只因' : '之翼', special:specials[p.name] || ['银泉之星','全场的欢呼都属于你。']
      }));
    });
  }
  function withHistory(current,entries) {
    const players=current.slice();
    if(typeof historicCodes==='undefined')return players;
    const seen=new Set(players.map(p=>p.name));
    const extra=[];
    for(const person of entries) {
      if(!person || seen.has(person.name) || !Object.prototype.hasOwnProperty.call(historicCodes,person.name))continue;
      const name=person.name, historyCode=historicCodes[name];
      const src=person.avatarAway || person.cover, home=person.avatarHome || person.home;
      const manager=historyCode==='hm', num=manager?'领':Number(person.num);
      if(!src || !home || (manager ? person.role!=='领队' : !Number.isInteger(num) || num<1 || num>99))continue;
      seen.add(name);
      extra.push({id:'history-'+historyCode,name,num,team:'legacy-11',side:2,club:'队史',
        src,cover:src,home,historyCode,jersey:!!(person.jerseyCard || person.jersey),
        special:[manager?'领队':'队史 · '+num+' 号','本场最佳 · '+name]});
    }
    return players.concat(extra.sort((a,b)=>(a.num==='领'?100:a.num)-(b.num==='领'?100:b.num)));
  }
  function allPlayers(competition,data) {
    const old=competition.buildPlayerData('legacy-11',data);
    return withHistory(roster(competition,data),[...old.starters,...old.bench,...old.legends,...data.alumni,old.coach,old.manager]);
  }
  const playerKey = p => p.historyCode || String(p.num);
  const matchCode = (pair,mode) => [playerKey(pair[0]),playerKey(pair[1]),mode].join('-');
  // A live card is eligible only if it still matches its own published squad.
  // Staff use roles rather than shirt numbers. A second shirt can represent
  // the same player only when both numbers are listed in that edition.
  function cardMatch(players, published, card, staff=false) {
    if (!card || !Array.isArray(published))return null;
    const known=published.filter(p=>p && p.name===card.name);
    if (!known.some(p=>staff ? p.role && p.role===card.role : String(p.num)===String(card.num)))return null;
    const matches=players.filter(p=>p.name===card.name);
    if (matches.length!==1)return null;
    const first=matches[0];
    if (!staff && !known.some(p=>String(p.num)===String(first.num)))return null;
    const rival=players.find(p=>p.num===first.num && !!p.historyCode!==!!first.historyCode) ||
      players.find(p=>playerKey(p)===(playerKey(first)==='77'?'18':'77'));
    if (!rival || first===rival)return null;
    const label=first.num!=='领' && (staff || String(first.num)!==String(card.num))
      ? '用 '+first.num+' 号罚球' : '让他罚点球';
    return {code:matchCode([first,rival],'solo'),label};
  }
  function matchup(pair) {
    if(!pair.some(p=>p.historyCode))return '';
    const [a,b]=pair;
    return a.num===b.num && !!a.historyCode!==!!b.historyCode ? '两代 '+a.num+' 号' : '历届阵容';
  }
  function validMatchCode(code) {
    if(typeof code!=='string' || code.length>13)return false;
    const parts=code.split('-');
    return parts.length===3 && parts[0]!==parts[1] && modes.includes(parts[2]) &&
      parts.slice(0,2).every(part=>/^(?:h?[1-9]\d?|hm)$/.test(part));
  }
  function shareLink(href, pair, mode, play='', red=false, saved=null) {
    const url = new URL(href);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    url.searchParams.set('team', pair[0].team);
    url.searchParams.set('cup', 'penalty');
    url.searchParams.set('card', matchCode(pair,mode));
    const challenge=parseChallenge(play,mode);
    if (challenge) url.searchParams.set('play',play);
    if (red) url.searchParams.set('kit','red');
    const count=parseSharedSaves(challenge,saved);
    if (count!==null) url.searchParams.set('saved',String(count));
    return url.href;
  }
  function initial(players, code) {
    const [first,second,variant] = validMatchCode(code) ? code.split('-') : [];
    const lookup = key => players.find(p => playerKey(p) === String(key));
    const a = lookup(first), b = lookup(second);
    if (!a || !b || a===b) return {pair:[lookup(18),lookup(77)], mode:'solo'};
    return {pair:[a,b], mode:variant};
  }
  function create() {
    return {played:[], score:[0,0], taken:[0,0], winner:null};
  }
  function validDirection(d) { return Number.isInteger(d) && d>=0 && d<3; }
  // A challenge is a tiny local drill, never evidence of a win or a public score.
  // Fixed-length ternary keeps leading lefts. Only exact canonical codes are valid.
  function challengeCode(shots,shooter,benchmark) {
    const flash=benchmark!==undefined;
    if (!Array.isArray(shots) || shots.filter(validDirection).length!==shots.length ||
        (flash ? shots.length!==flashRounds || !Number.isInteger(benchmark) || benchmark<0 ||
          benchmark>flashRounds || shooter!==1 : shots.length<2 || shots.length>5 || ![0,1].includes(shooter))) return '';
    const value=shots.reduce((n,d)=>n*3+d,0).toString(36);
    return (flash?'f'+benchmark:'k'+shooter+shots.length)+value;
  }
  function parseChallenge(code,mode) {
    if (typeof code!=='string' || code.length>6) return null;
    const flash=mode==='flash';
    if (flash ? !/^f[0-8][a-z0-9]{1,3}$/.test(code) :
        mode!=='solo'||!/^k[01][2-5][a-z0-9]{1,2}$/.test(code)) return null;
    const shooter=flash?1:Number(code[1]), length=flash?flashRounds:Number(code[2]);
    const benchmark=flash?Number(code[1]):undefined;
    let value=parseInt(code.slice(flash?2:3),36);
    const shots=[];
    for (let i=0;i<length;i++) {
      shots.unshift(value%3);
      value=Math.floor(value/3);
    }
    if (value || challengeCode(shots,shooter,benchmark)!==code) return null;
    const need=flash ? Math.min(flashRounds,benchmark+1):Math.ceil(length/2);
    return {code,flash,shooter,keeper:1-shooter,shots,need,benchmark};
  }
  // A forwarded result is only a comparison for this exact drill. It cannot update a record.
  function parseSharedSaves(challenge,value) {
    if (!challenge || challenge.flash || !Array.isArray(challenge.shots)) return null;
    if (typeof value==='string' && /^[0-5]$/.test(value)) value=Number(value);
    return Number.isInteger(value) && value>=0 && value<=challenge.shots.length ? value : null;
  }
  function invite(mode,match,flash) {
    if (mode==='flash') return challengeCode(flash.map(p=>p.target),1,flash.filter(p=>p.saved).length);
    if (!match || match.winner===null) return '';
    return challengeCode(match.played.filter(p=>p.kicker===match.winner).slice(-5).map(p=>p.shot),match.winner);
  }
  function challengeText(pair,c,forwarded=false) {
    if(c.flash && forwarded) return '同样的 8 球，好友扑出 '+c.benchmark+' 球。'+(c.benchmark===8?'你能全扑吗？':'你能超过好友吗？');
    if(c.flash) return '同样的 8 球，我扑出 '+c.benchmark+' 球。'+(c.benchmark===8?'你能全扑吗？':'你能超过我吗？');
    return pair[c.shooter].name+' 的 '+c.shots.length+' 脚点球，你能扑出 '+c.need+' 球吗？';
  }
  function drillStep(c,attempts,guess) {
    if(!c || c.flash || !validDirection(guess) || attempts.length>=c.shots.length) throw Error('Invalid challenge');
    const shot=c.shots[attempts.length], saved=shot===guess;
    const plays=attempts.concat({shot,dive:guess,saved});
    const saves=plays.filter(p=>p.saved).length;
    const score=[0,0];
    score[c.shooter]=plays.length-saves;
    score[c.keeper]=saves;
    return {plays,score,saves,saved,shot,complete:plays.length===c.shots.length,passed:saves>=c.need};
  }
  function matches(p,term,badgeText='') {
    const text=String(term||'').trim().replace(/^[#＃]/,'').replace(/強/g,'强').replace(/號/g,'号').toLowerCase();
    if(/^(?:老)?\d{1,2}号$/.test(text))return (p.historyCode?'老'+p.num+'号':'')===text || p.num+'号'===text;
    return !text || p.name.includes(text) || String(p.num).includes(text) || badgeText.toLowerCase().includes(text) ||
      (p.historyCode && ('老'+p.num+'号').includes(text)) ||
      (!p.custom && p.name==='汪昌强' && titles.some(title=>title.includes(text)));
  }
  function award(match,flash) {
    if(flash) {
      const total=flash.filter(p=>p.saved).length;
      return total===flashRounds?'八臂门神':total>=5?'银泉铁闸':'反应训练';
    }
    return match.taken[0]>rounds?'加赛绝杀':match.score[1-match.winner]===0?'零封对手':
      match.score[match.winner]===match.taken[match.winner]?'弹无虚发':'点球胜者';
  }
  function reaction(shot,dive,shooter,keeper,oldRank,newRank,keeperBadge) {
    if(shot!==dive && !shooter.custom && shooter.name==='汪昌强') return oldRank===newRank?'强神继续封神！':titles[oldRank]+' → '+titles[newRank]+'！';
    if(shot===dive && !keeper.custom && keeper.name==='汪昌强') return keeperBadge+' 把这条路封了！';
    if(shot!==dive && !shooter.custom && shooter.name==='张天乐') return '天乐进球，灯光师就位！';
    if(shooter.custom) return shot===dive?'门将判断正确':'射门得分';
    if(shot===1) return shot===dive?'站着不动，也是一种预判。':'一记勺子，骗过了门将！';
    return (shot===dive?keeper:shooter).special[0]+'！';
  }
  function resolve(match,shot,dive) {
    if (match.winner!==null || !validDirection(shot) || !validDirection(dive)) throw new Error('Invalid kick');
    const kicker=match.played.length%2, goal=shot!==dive;
    const score=match.score.slice(), taken=match.taken.slice();
    if(goal) score[kicker]++;
    taken[kicker]++;
    let winner=null;
    if (taken[0]<=rounds) {
      if (score[0]>score[1]+rounds-taken[1]) winner=0;
      if (score[1]>score[0]+rounds-taken[0]) winner=1;
    } else if(taken[0]===taken[1] && score[0]!==score[1]) {
      winner=score[0]>score[1]?0:1;
    }
    const play={kicker, shot, dive, goal, round:taken[kicker]};
    return {played:[...match.played,play],score,taken,winner};
  }
  // Commit the CPU's move before showing buttons. It can only use previous kicks.
  function cpu(match, random = Math.random) {
    const humanKicks=match.played.length%2===0;
    const past=match.played.filter(p=>p.kicker===(humanKicks?0:1)).slice(-2);
    if (past.length===2 && random()<0.5) {
      if (humanKicks && past[0].shot===past[1].shot) return past[1].shot;
      if (!humanKicks && past[0].dive===past[1].dive) return (past[1].dive + 1 + Math.floor(random()*2))%3;
    }
    return Math.floor(random()*3);
  }
  function roundText(match) {
    const round=Math.floor(match.played.length/2)+1;
    return round>rounds ? '加赛第 '+(round-rounds)+' 轮' : '第 '+round+' / '+rounds+' 轮';
  }
  function flashWindow(index) { return Math.max(530, 1300-index*110); }
  function flashAttempt(index,target,guess,elapsed) {
    if(!validDirection(target)) throw new Error('Invalid target');
    const valid=validDirection(guess) && Number.isFinite(elapsed) && elapsed>=0 && elapsed<=flashWindow(index);
    return {target,guess:valid?guess:null,saved:valid && target===guess,ms:valid?Math.round(elapsed):null};
  }
  const number = (n, max, fallback=0) => Number.isSafeInteger(n) && n>=0 ? Math.min(n,max) : fallback;
  function profile(raw) {
    const r=raw||{};
    return {rank:number(r.rank,5,2),light:number(r.light,6),wins:number(r.wins,999999),games:number(r.games,999999),
      goals:number(r.goals,999999),saves:number(r.saves,999999),best:number(r.best,flashRounds),runs:number(r.runs,999999)};
  }
  function badge(p, r) {
    if(!p.custom && p.name==='汪昌强') return titles[r.rank];
    if(!p.custom && p.name==='张天乐') return r.light ? '天乐白了 '+r.light+' 度' : '天乐开灯';
    return p.special[0];
  }
  function rankAfterGoal(p,r,goal) {
    return !p.custom && p.name==='汪昌强' && goal ? Math.min(5,r.rank+1) : r.rank;
  }
  // One source of truth for the scoreboard, final standings and match report.
  function progression(player,record,goals,lost) {
    let rank=profile(record).rank;
    const events=[];
    if(!player.custom && player.name==='汪昌强'){
      let capped=0;
      for(let i=0;i<goals;i++) {
        const next=rankAfterGoal(player,{rank},true);
        if(next===rank)capped++;
        else events.push('第 '+(i+1)+' 球升档 · '+titles[rank]+' → '+titles[next]);
        rank=next;
      }
      if(capped)events.push('已达强神 · 余下 '+capped+' 球不再升级');
      if(lost) {
        events.push(rank?'输球降一档 · '+titles[rank]+' → '+titles[rank-1]:'已是强弟 · 输球不再降档');
        rank=Math.max(0,rank-1);
      }
    }
    return {rank,events};
  }
  // Use completed matches only. Live ranks are previews until the last kick.
  function finish(pair,records,match) {
    if(match.winner===null) throw new Error('Unfinished match');
    return records.map((record,i)=>{
      const p=pair[i], r=profile(record), won=match.winner===i;
      r.games++;
      if(won) r.wins++;
      r.goals+=match.score[i];
      r.saves+=match.taken[1-i]-match.score[1-i];
      r.rank=progression(p,r,match.score[i],!won).rank;
      if(!p.custom && p.name==='张天乐' && won) r.light=Math.min(6,r.light+1);
      return r;
    });
  }
  function change(p, before, after, goals=0, lost=false) {
    if(!p.custom && p.name==='张天乐' && after.light!==before.light) return '张天乐赢了，皮肤白一度！  '+before.light+'° → '+after.light+'°';
    if(!p.custom && p.name==='汪昌强' && lost) {
      const peak=Math.min(titles.length-1,before.rank+goals);
      if(peak===0)return '强弟，下一球就能翻身！';
      const up=peak>before.rank ? titles[before.rank]+' → ' : '';
      return '输球降一档　'+up+titles[peak]+' → '+titles[after.rank];
    }
    if(!p.custom && p.name==='汪昌强' && after.rank!==before.rank) return titles[before.rank]+' → '+titles[after.rank];
    return '';
  }
  function report(pair,before,match) {
    const records=finish(pair,before,match);
    const changes=[];
    pair.forEach((p,i)=>{
      const step=progression(p,before[i],match.score[i],match.winner!==i);
      changes.push(...step.events);
      if(!p.custom && p.name==='张天乐') {
        const line=change(p,before[i],records[i]);
        if(line)changes.push(line);
      }
    });
    return {records,changes,achievement:award(match,null)};
  }
  function flashGroup(previous,random=Math.random) {
    const targets=Array.from({length:flashRounds},()=>Math.floor(random()*3));
    if(previous && targets.every((v,i)=>v===previous[i]))targets[0]=(targets[0]+1)%3;
    return targets;
  }
  function flashReport(record,plays,challenge) {
    if(!Array.isArray(plays) || plays.length!==flashRounds)throw Error('Unfinished flash');
    const after=profile(record), saves=plays.filter(p=>p.saved);
    const count=saves.length;
    after.best=Math.max(after.best,count);
    after.runs++;
    const target=challenge && challenge.flash ? challenge.benchmark : null;
    const changes=[];
    if(target!==null)changes.push(count===target?'和好友打平 · 各扑出 '+count+' 球':
      count>target?'超过好友 '+(count-target)+' 球':'比好友少扑 '+(target-count)+' 球');
    if(count)changes.push('最快扑救 '+Math.min(...saves.map(q=>q.ms))+' 毫秒');
    changes.push('本机最佳 '+after.best+' / '+flashRounds);
    return {record:after,count,changes,achievement:award(null,plays)};
  }
  function recap(pair,match,flash) {
    if(flash && flash.length)return flash.map((q,i)=>({label:'第 '+(i+1)+' 球 · '+directions[q.target],
      result:q.saved?'扑出':q.guess===null?'超时':'扑错',details:q.ms==null?'—':q.ms+' ms'}));
    return match.played.map(q=>({label:(q.round>rounds?'加赛 '+(q.round-rounds):'第 '+q.round+' 轮')+' · '+pair[q.kicker].name,
      result:q.goal?'进球':'被扑',details:'射'+directions[q.shot]+' / 扑'+directions[q.dive]}));
  }
  return {teams, modes, directions, titles, rounds, flashRounds, specials, roster, withHistory, allPlayers,
    playerKey,matchCode,cardMatch,matchup,validMatchCode,shareLink,initial,
    challengeCode,parseChallenge,parseSharedSaves,invite,challengeText,drillStep,matches,award,reaction,progression,report,flashReport,recap,
    create, resolve, cpu, roundText, flashWindow, flashAttempt, flashGroup, profile, badge, rankAfterGoal, finish, change};
});
