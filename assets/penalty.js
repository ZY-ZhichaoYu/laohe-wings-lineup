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
  function roster(competition, data) {
    return teams.flatMap((team, side) => {
      const pool = competition.buildPlayerData(team, data);
      return [...pool.starters,...pool.bench].sort((a,b)=>a.num-b.num).map(p => ({
        id:p.id, name:p.name, num:p.num, team, side, src:p.avatarAway,
        club:side ? '只因' : '之翼', special:specials[p.name] || ['银泉之星','全场的欢呼都属于你。']
      }));
    });
  }
  function shareLink(href, pair, mode) {
    const url = new URL(href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('team', pair[0].team);
    url.searchParams.set('cup', 'penalty');
    url.searchParams.set('card', [pair[0].num,pair[1].num,mode].join('-'));
    return url.href;
  }
  function initial(players, code) {
    const [,first,second,variant] = String(code || '').match(/^(\d{1,2})-(\d{1,2})-(solo|duo|flash)$/) || [];
    const lookup = n => players.find(p => p.num === Number(n));
    const a = lookup(first), b = lookup(second);
    if (!a || !b || a===b) return {pair:[lookup(18),lookup(77)], mode:'solo'};
    return {pair:[a,b], mode:variant};
  }
  function create() {
    return {played:[], score:[0,0], taken:[0,0], winner:null};
  }
  function validDirection(d) { return Number.isInteger(d) && d>=0 && d<3; }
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
    if(p.name==='汪昌强') return titles[r.rank];
    if(p.name==='张天乐') return r.light ? '天乐白了 '+r.light+' 度' : '天乐开灯';
    return p.special[0];
  }
  function rankAfterGoal(p,r,goal) {
    return p.name==='汪昌强' && goal ? Math.min(5,r.rank+1) : r.rank;
  }
  // Use completed matches only. Live ranks are previews until the last kick.
  function finish(pair,records,match) {
    if(match.winner===null) throw new Error('Unfinished match');
    return records.map((record,i)=>{
      const p=pair[i], r=profile(record), won=match.winner===i;
      r.games++;
      if(won) r.wins++;
      for(const play of match.played) {
        if(play.kicker===i && play.goal) {
          r.goals++;
          r.rank=rankAfterGoal(p,r,true);
        }
        if(play.kicker!==i && !play.goal) r.saves++;
      }
      if(p.name==='汪昌强' && !won) r.rank=Math.max(0,r.rank-1);
      if(p.name==='张天乐' && won) r.light=Math.min(6,r.light+1);
      return r;
    });
  }
  function change(p, before, after, goals=0, lost=false) {
    if(p.name==='张天乐' && after.light!==before.light) return '张天乐赢了，皮肤白一度！  '+before.light+'° → '+after.light+'°';
    if(p.name==='汪昌强' && lost) {
      const peak=Math.min(titles.length-1,before.rank+goals);
      if(peak===0)return '强弟，下一球就能翻身！';
      const up=peak>before.rank ? titles[before.rank]+' → ' : '';
      return '输球降一档　'+up+titles[peak]+' → '+titles[after.rank];
    }
    if(p.name==='汪昌强' && after.rank!==before.rank) return titles[before.rank]+' → '+titles[after.rank];
    return '';
  }
  return {teams, modes, directions, titles, rounds, flashRounds, specials, roster, shareLink, initial,
    create, resolve, cpu, roundText, flashWindow, flashAttempt, profile, badge, rankAfterGoal, finish, change};
});
