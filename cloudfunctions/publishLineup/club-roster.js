'use strict';

// A person's key survives shirt changes. Never generate it from an account,
// display name or jersey. Add new seasons as explicit assignments.
const seasons = {
  'wings-8': { label: '星辰杯 · 老和山之翼', match: 'cup26-final', members: [] },
  'zhiyin-8': { label: '星辰杯 · 老和山只因', match: 'cup26-final', members: [] },
  'legacy-11': { label: '老和山 · 十一人制', match: 'eleven-archive', members: [] }
};
// [stable person, name, Wings, Zhiyin, eleven-a-side]. Distinct old slots
// without a verified link stay distinct even if the names happen to match.
const people = [
  ['p01','张天乐',18,null,18], ['p02','邓翔宇',28,null,28],
  ['p03','汪昌强',77,null,77], ['p04','张子冲',20,null,20],
  ['p05','黄于翀',31,null,31], ['p06','徐多',4,null,4],
  ['p07','宋健',8,null,8], ['p08','黄焜宇',84,null,84],
  ['p09','蒋天鸿',7,null,7], ['p10','田子玉',11],
  ['p11','范小睿',14], ['p12','徐潇',35], ['p13','张启行',55,null,55],
  ['p14','徐粟一',82], ['p15','黎兆荣',86,null,86],
  ['p16','李炳灿',null,9], ['p17','王开来',null,37,37],
  ['p18','张文杰',null,10,10], ['p19','赖飞扬',null,47,47],
  ['p20','李骁',null,2,2], ['p21','俞智超',null,5,5],
  ['p22','程志伟',null,15,15], ['p23','吴优',null,1,1],
  ['p24','徐正昊',null,17], ['p25','沈熙洲',null,19,19],
  ['p26','徐文浩',null,21,21], ['p27','刘方年',null,24,24],
  ['p28','孙一凡',null,29], ['p29','梁之恒',null,33,33],
  ['p30','郑又畅',null,39,39], ['p31','王宇畅',null,41],
  ['p32','张宏飞',null,83], ['p33','徐乾洲',null,88,88],
  ['p34','金世纪',null,null,9], ['p35','樊世洲',null,null,12],
  ['p36','钱诚浩',null,null,14], ['p37','万江源',null,null,22],
  ['p38','徐戈',null,null,26], ['p39','张帆',null,null,32],
  ['p40','许艺',null,null,41], ['p41','吴优',null,null,90],
  ['p42','陈炫',null,null,3], ['p43','孟红历',null,null,25],
  ['p44','张柔和',null,null,23], ['p45','田治华',null,null,36],
  ['p46','王泊乔',null,null,10]
];
for (const [person,name,...numbers] of people) {
  numbers.forEach((num, i) => {
    if (!num) return;
    const season = Object.values(seasons)[i];
    const role = i === 2 && ['p08','p17','p44','p45','p46'].includes(person) ? '球队记忆' : '球员';
    season.members.push({ person, name, num, role });
  });
}
for (const [team, season] of Object.entries(seasons)) {
  season.members.sort((a,b) => a.num-b.num);
  if (team === 'zhiyin-8') season.members.push({ person:'p43', name:'孟红历', num:null, role:'教练' });
  else season.members.push({ person:'p47', name:'许俊秋', num:null, role:'领队' });
}
module.exports = { seasons };
