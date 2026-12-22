/* The website and the mini program deal the same cards from the same public roster.
   A challenge contains only a game, a seed and optionally the previous player's score. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LaoheArcade = factory();
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const labels = { hub:'球场加时赛', memory:'阵容翻牌', faces:'看脸猜队友', passes:'传球接力' };
  const maxSeed = 2147483646;
  const isGame = game => game === 'memory' || game === 'faces' || game === 'passes';
  const passLengths = [3,4,5,6,7];
  const passTotal = passLengths.reduce((sum,n) => sum + n,0);
  const today = () => Number(new Date(Date.now() + 8*3600000).toISOString().slice(0,10).replace(/-/g,''));
  function integer(value, min, max) {
    if (!['string','number'].includes(typeof value) || !/^(0|[1-9]\d{0,9})$/.test(value)) return null;
    const n = Number(value);
    return n >= min && n <= max ? n : null;
  }

  function shuffleWith(seed) {
    return items => {
      const result = items.slice();
      for (let i = result.length - 1; i > 0; i--) {
        seed = (seed * 48271) % 2147483647;
        const j = Math.floor(seed / 2147483647 * (i + 1));
        [result[i],result[j]] = [result[j],result[i]];
      }
      return result;
    };
  }

  function roster(players,history) {
    const seen = new Set();
    const pool = [];
    // A returning player may also appear in an old shirt or as staff. Use
    // the same numbered entry even if the archive is loaded in reverse.
    const rank = p => integer(p && p.num,1,99) || 100;
    const source = players || [];
    for (const player of history ? source.slice().sort((a,b) => rank(a)-rank(b)) : source) {
      if (!player) continue;
      const num = integer(player.num, 1, 99);
      const name = String(player.name || '').trim();
      const role = history && ['领队','教练'].includes(player.role) ? player.role : '';
      const key = history ? name : num;
      if ((!num && !role) || !name || seen.has(key)) continue;
      seen.add(key);
      pool.push({ num:num || '', role, name, jersey:!!player.jersey, home:player.home || '', away:player.away || player.src || player.cover || '' });
    }
    return pool.sort((a,b) => (a.num || 100) - (b.num || 100) || (a.name<b.name ? -1 : a.name>b.name ? 1 : 0));
  }

  // Generate once. Animations, retries and image failures never consume randomness.
  function passRounds(pool,shuffle) {
    const players = shuffle(pool);
    return passLengths.map(length => {
      const field = [];
      const used = new Set();
      const size = Math.min(players.length,6);
      // Move picked teammates to the back. A repeated shirt stays near the
      // front for the next round instead of skipping its owner entirely.
      while (field.length < size) {
        const left = players.length - field.length;
        const found = players.findIndex((p,i) => i < left && !used.has(p.num || p.role));
        const [p] = players.splice(Math.max(0,found),1);
        field.push(p);
        used.add(p.num || p.role);
        players.push(p);
      }
      const squad = shuffle(field);
      const positions = squad.map((p,i) => i);
      const route = [];
      while (route.length < length) {
        const previous = route[route.length - 1];
        const choices = positions.filter(i => i !== previous &&
          (squad.length < 3 || route.length !== 2 || i !== route[0]));
        route.push(shuffle(choices)[0]);
      }
      return {squad,route};
    });
  }

  // Percent coordinates on the same 3:2 pitch in both clients. Centre short rows.
  function pitchPosition(i,count) {
    const top = count <= 3 ? count : Math.ceil(count / 2);
    const row = i < top ? 0 : 1;
    return {x:100 * ((row ? i-top : i)+0.5) / (row ? count-top : top),
      y:count <= 3 ? 50 : row ? 75 : 25};
  }

  function passTrail(from,to) {
    const dx = to.x - from.x, dy = (to.y - from.y) * 2 / 3;
    const angle = Math.atan2(dy,dx) * 180 / Math.PI;
    return 'left:' + from.x + '%;top:' + from.y + '%;width:' +
      Math.sqrt(dx*dx + dy*dy) + '%;transform:rotate(' + angle + 'deg)';
  }

  const scoreText = (game, score, total) => game === 'memory' ? score + ' 步' :
    score + '/' + total + (game === 'passes' ? ' 分' : ' 题');
  const wins = (game, score, target) => game === 'memory' ? score < target : score > target;
  function validScore(game, score, total) {
    return game === 'memory' ? integer(score,total,999999) : integer(score,0,total);
  }

  class Session {
    constructor(players, options = {}, store = {}, localId = null) {
      this.history = localId === null && options.pool === 'history';
      this.players = roster(players,this.history);
      this.faces = this.history ? this.players.filter(p=>!p.jersey) : this.players;
      this.count = { memory:Math.min(this.players.length,6), faces:Math.min(this.faces.length,8), passes:passTotal };
      this.store = store;
      this.local = localId !== null;
      this.key = 'laohe.arcade.1.' + (this.local ? 'local.' + localId : this.history ? 'history' : 'cup') + '.' +
        this.players.map(p => p.num).join('-') + '.';
      this.broken = new Set();
      this.best = {};
      for (const game of ['memory','faces','passes']) {
        this.best[game] = null;
        try {
          if (store.get) this.best[game] = validScore(game,store.get(this.key + game),this.count[game]);
        } catch (e) {} // Blocked storage never prevents a round.
      }
      this.screen = 'hub';
      if (isGame(options.game)) this.start(options.game,options.seed,options.target);
    }
    start(game, seed, target, random=false) {
      if (!isGame(game) || this.players.length < 2 || this.count[game] < 2) return false;
      const incoming = integer(seed,1,maxSeed);
      const daily = game === 'passes' && !random;
      const fresh = incoming || (daily ? today() : 1 + Math.floor(Math.random() * maxSeed));
      this.seed = !incoming && !daily && fresh === this.seed ? 1 + fresh % maxSeed : fresh;
      this.screen = this.game = game;
      this.total = this.count[game];
      this.target = incoming ? validScore(game,target,this.total) : null;
      this.score = this.turn = this.streak = this.longest = 0;
      this.picks = [];
      this.misses = [];
      this.practice = false;
      this.choice = null;
      this.hits = new Set();
      const shuffle = shuffleWith(this.seed);
      if (game === 'passes') {
        this.rounds = passRounds(this.players,shuffle);
        this.resetPass();
        return true;
      }
      const squad = shuffle(game==='faces' ? this.faces : this.players).slice(0,this.total);
      if (game === 'memory') {
        const deck = [];
        for (const player of squad) deck.push({player,kit:'home'},{player,kit:'away'});
        this.deck = shuffle(deck);
      } else {
        this.questions = squad.map((player,i) => {
          const others = shuffle(this.faces.filter(p => p !== player && (!this.history || p.num !== player.num))).slice(0,3);
          return { player, kit:(this.seed + i) % 2 ? 'home' : 'away', options:shuffle([player].concat(others)) };
        });
      }
      return true;
    }
    resetPass() {
      this.phase = 'ready';
      this.step = 0;
      this.choice = null;
      this.cue = -1;
    }
    get watching() { return this.screen === 'passes' && this.phase === 'watch'; }
    get cueDelay() { return 900 - this.turn * 55; }
    passAction(action,index,turn,step) {
      if (turn !== this.turn) return false;
      const {squad,route} = this.rounds[turn];
      if (action === 'watch' && (this.phase === 'ready' || (this.phase === 'play' && !this.step))) {
        this.phase = 'watch';
        this.cue = 0;
        return true;
      }
      if (action === 'pause' && this.watching) {
        this.resetPass();
        return true;
      }
      if (action === 'cue' && this.watching && index === this.cue) {
        if (++this.cue === route.length) { this.phase = 'play'; this.cue = -1; }
        return true;
      }
      if (action === 'next' && this.phase === 'review') {
        if (++this.turn === this.rounds.length) this.finish();
        else this.resetPass();
        return true;
      }
      if (action !== 'pass' || this.phase !== 'play' || step !== this.step ||
        !Number.isInteger(index) || !squad[index]) return false;
      this.choice = index;
      const right = index === route[this.step];
      this.run(right);
      if (right) { this.step++; this.score++; }
      if (!right || this.step === route.length) this.phase = 'review';
      return true;
    }
    passView(data) {
      const {squad,route} = this.rounds[this.turn];
      const {phase,step,turn,cue,choice} = this;
      const review = phase === 'review';
      const complete = step === route.length;
      const highlight = this.watching ? route[cue] : review && !complete ? route[step] : choice;
      const label = p => (p.num ? p.num + ' 号' : p.role) + ' ' + p.name;
      const spots = squad.map((p,i) => pitchPosition(i,squad.length));
      Object.assign(data,{
        phase,turn,step,roundCount:this.rounds.length,length:route.length,
        trail:this.watching && cue > 0 ? passTrail(spots[route[cue-1]],spots[highlight]) : '',
        daily:this.seed === today(),complete,
        prompt:phase === 'ready' ? '看球传给谁，再按顺序点球员' :
          this.watching ? '记住第 ' + (cue + 1) + ' 脚 · ' + label(squad[highlight]) :
          !review ? '轮到你 · 第 ' + (step + 1) + ' 脚传给谁？' :
          complete ? '全接住了！本轮 +' + step + ' 分' : '第 ' + (step+1) + ' 脚应传给 ' + label(squad[highlight]),
        next:turn+1 === this.rounds.length ? '看成绩' : '下一轮 · ' + passLengths[turn+1] + ' 次触球',
        marks:route.map((i,k) => ({index:k,state:k < step ? 'hit' : review && k === step ? 'miss' :
          this.watching && k === cue ? 'lit' : this.watching && k < cue ? 'past' : '',
          label:review ? String(squad[i].num || squad[i].role) : String(k+1)})),
        field:squad.map((p,i) => ({index:i,name:p.name,num:p.num,role:p.role,
          x:spots[i].x,y:spots[i].y,
          src:this.picture(p,(i+turn)%2 ? 'home' : 'away'),
          state:i === highlight ? (this.watching ? 'lit' : 'hit') : review && i === choice ? 'miss' : ''}))
      });
    }
    finish() {
      this.screen = 'result';
      const game = this.game;
      if (this.practice || validScore(game,this.score,this.total) === null) return;
      if (this.best[game] === null || wins(game,this.score,this.best[game])) {
        this.best[game] = this.score;
        try { if (this.store.set) this.store.set(this.key + game,this.score); } catch (e) {}
      }
    }
    run(hit) {
      this.streak = hit ? this.streak + 1 : 0;
      this.longest = Math.max(this.streak,this.longest);
    }
    get waiting() {
      return this.screen === 'memory' && this.picks.length === 2;
    }
    act(action, index, turn, step) {
      if (action === 'hub') { this.screen = 'hub'; return true; }
      if (isGame(action)) return this.start(action);
      if (this.screen === 'hub') return false;
      if (action === 'new') return this.start(this.game,undefined,undefined,true);
      if (action === 'restart') return this.start(this.game,this.seed,this.target);
      if (this.screen === 'passes') return this.passAction(action,index,turn,step);
      if (this.screen === 'memory') {
        if (action === 'settle' && this.waiting) {
          this.picks = [];
          if (this.hits.size === this.total) this.finish();
          return true;
        }
        if (action !== 'pick' || this.waiting || !Number.isInteger(index) || !this.deck[index]) return false;
        const {player} = this.deck[index];
        if (this.hits.has(player) || this.picks.includes(index)) return false;
        this.picks.push(index);
        if (this.waiting) {
          this.score++;
          const hit = this.deck[this.picks[0]].player === player;
          this.run(hit);
          if (hit) this.hits.add(player);
        }
        return true;
      }
      if (this.screen === 'faces') {
        if (turn !== this.turn) return false;
        const question = this.questions[this.turn];
        if (action === 'next' && this.choice !== null) {
          this.choice = null;
          if (++this.turn === this.total) this.finish();
          return true;
        }
        if (action !== 'answer' || this.choice !== null || !Number.isInteger(index) || !question.options[index]) return false;
        this.choice = index;
        const hit = question.options[index] === question.player;
        if (hit) this.score++;
        else this.misses.push({question,guess:question.options[index]});
        this.run(hit);
        return true;
      }
      if (action === 'relay' && !this.practice) return this.start(this.game,this.seed,this.score);
      if (action === 'practice' && this.misses.length) {
        const shuffle = shuffleWith(this.seed);
        this.questions = this.misses.map(({question:q}) => ({...q,options:shuffle(q.options)}));
        this.total = this.questions.length;
        this.screen = 'faces';
        this.practice = true;
        this.misses = [];
        this.choice = null;
        this.score = this.turn = this.streak = this.longest = 0;
        return true;
      }
      return false;
    }

    picture(player,kit) {
      const alt = player[kit === 'home' ? 'away' : 'home'];
      if (player[kit] && !this.broken.has(player[kit])) return player[kit];
      return alt && !this.broken.has(alt) ? alt : '';
    }
    share() {
      if (this.local) return null;
      const scope = this.history ? '&pool=history' : '';
      if (this.screen === 'hub' || this.practice) return {title:'传球接力、阵容翻牌和看脸猜队友，来比一局',query:'cup=arcade'+scope};
      const game = this.game;
      const result = this.screen === 'result';
      const target = result ? this.score : this.target;
      const scored = validScore(game,target,this.total) !== null;
      const score = scored ? ' · ' + scoreText(game,target,this.total) : '';
      return {
        title:(this.history?'历届 · ':'') + labels[game] + score + (!scored ? '，来和我比一局' :
          target === this.total ? '，你也能全中吗？' : '，同一局你能赢吗？'),
        query:'cup=arcade&game=' + game + '&seed=' + this.seed + (scored ? '&target=' + target : '') + scope
      };
    }

    // Only publicly visible cards and choices are sent through the mini-program view bridge.
    view() {
      const game = this.game;
      const screen = this.screen;
      if (screen === 'hub') {
        const pool = this.players;
        const sample = [0,1,Math.floor(pool.length/2)].map((i,k) => {
          const player = pool[i % pool.length];
          return player ? {src:this.picture(player,k ? 'away':'home'),num:player.num} : {};
        });
        return { screen,title:labels.hub,size:pool.length,history:this.history,count:this.count,sample,
          memoryBest:this.record('memory'),facesBest:this.record('faces'),passesBest:this.record('passes') };
      }
      const total = this.total;
      const score = this.score;
      // Practice is unranked. Keep the challenge on the session for a full replay.
      const target = this.practice ? null : this.target;
      const data = { screen,game,score,total,streak:this.streak,longest:this.longest,practice:this.practice,
        title:this.practice ? '错题重练' : (this.history?'历届 · ':'')+labels[game],
        target:target === null ? '' : scoreText(game,target,total),
        best:this.practice ? '' : this.record(game) };
      if (screen === 'memory') {
        data.hits = this.hits.size;
        data.waiting = this.waiting;
        data.note = !this.picks.length ? '翻出同一名球员的两张卡，步数越少越好' :
          !this.waiting ? '再翻一张，找到他的另一张卡' :
            this.streak ? '配对成功 · ' + this.deck[this.picks[0]].player.name : '没配上，记住这两个位置';
        data.cards = this.deck.map(({player,kit},i) => {
          const hit = this.hits.has(player);
          if (!hit && !this.picks.includes(i)) return { index:i };
          return { index:i,hit,up:true,turning:i === this.picks[this.picks.length-1],
            kit,num:player.num,name:player.name,src:this.picture(player,kit) };
        });
      } else if (screen === 'faces') {
        const {player,kit,options} = this.questions[this.turn];
        const answered = this.choice !== null;
        const src = player.jersey ? '' : this.picture(player,kit);
        data.turn = this.turn;
        data.src = src;
        // The blue 77 portrait is framed higher than the others.
        data.high = !this.local && player.num === 77 && src === player.away;
        data.number = src ? '' : player.num || player.role;
        data.answered = answered;
        data.right = answered && options[this.choice] === player;
        data.note = answered ? (data.right ? '答对了' : '答案是') + ' · ' +
          (player.num ? player.num + ' 号 ' : player.role+' ') + player.name :
          src ? '认得这位队友吗？' : player.num ? '看球衣号码猜队友' : '看岗位猜队友';
        data.options = options.map((p,i) => ({
          index:i, label:'ABCD'[i], name:p.name + (options.some(other => other !== p && other.name === p.name) ? ' · ' + p.num + ' 号' : ''),
          state:!answered ? '' : p === player ? 'right' : i === this.choice ? 'wrong' : ''
        }));
      } else if (screen === 'passes') {
        this.passView(data);
      } else {
        data.result = scoreText(game,score,total);
        data.rate = Math.round(100 * (game === 'memory' ? total / score : score / total));
        data.verdict = target === null ? (game === 'memory' ? '全员配对' : score === total ? '全对！' : '挑战完成') :
          score === target ? '平局' : wins(game,score,target) ? '赢下挑战' : '对手领先';
        data.wrong = this.misses.map(({question:q,guess}) => ({
          src:this.picture(q.player,q.kit),name:q.player.name,num:q.player.num,role:q.player.role,guess:guess.name
        }));
      }
      return data;
    }
    record(game) {
      return this.best[game] === null ? '' : scoreText(game,this.best[game],this.count[game]);
    }
  }
  return { Session };
});
