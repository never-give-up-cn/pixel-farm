/* js/npc/hearts.js — P1：爱心事件框架
 * 好感每 20 点 = 1 颗心（2/4/6/8/10 心）。
 * 和居民说话时，如果达到新的心数且事件没看过，就先播放一段爱心事件：
 * 多句对话 + 末尾选项（影响额外好感），结束后给一点小礼物并记为已看。
 * 事件记录进存档（npcState.events），不会重复触发。 */

'use strict';

const HEART_STEPS = [2, 4, 6, 8, 10];
const HEART_AFF = 10;                 /* 1 颗心 = 10 好感 */

/* 事件结束的小礼物（按心数） */
const HEART_REWARD = {
  4:  { id: 'coffee', n: 1 },
  8:  { id: 'quartz', n: 1 },
  10: { id: 'diamond', n: 1 }
};

/* ---------- 专属事件（没写到的 NPC / 心数走通用模板） ---------- */
const HEART_UNIQUE = {
  robin: {
    2: {
      lines: [
        '（罗宾把刨子放下，拍了拍围裙上的木屑。）',
        '罗宾：你来得正好。我刚给镇上的长椅换了块板，剩下的边角料还能做点小东西。',
        '罗宾：你农场那些栅栏要是坏了，别自己硬修，来工坊喊我一声。'
      ],
      choices: [
        { text: '谢谢，有你在我安心多了', aff: 10, reply: '罗宾：那就说定了。木匠的手艺，包在我身上。' },
        { text: '我先自己试试看', aff: 4, reply: '罗宾：行，弄坏了也别逞强，木头不会笑话你。' }
      ]
    },
    6: {
      lines: [
        '（工坊角落里摆着一张有点旧的合影。）',
        '罗宾：那是玛鲁小时候。她总把我的工具藏起来，说要做“会自己走路的椅子”。',
        '罗宾：现在她真的在做发明了。有时候我觉得，时间比刨木头还快。'
      ],
      choices: [
        { text: '她一定很为你骄傲', aff: 12, reply: '罗宾：……谢谢你。这话我记下了。' },
        { text: '会自己走路的椅子听起来不错', aff: 5, reply: '罗宾：哈，你可别给她出主意。' }
      ]
    },
    10: {
      lines: [
        '（罗宾把一把小木凳推到你面前，凳脚上刻着一片叶子。）',
        '罗宾：给你做的。农场里总得有地方坐一会儿，别老是站着干活。',
        '罗宾：你把这个镇子当成家，我也把你当成自家人。'
      ],
      choices: [
        { text: '我会一直用下去的', aff: 12, reply: '罗宾：那我就不收你工钱。' },
        { text: '下次我请你喝茶', aff: 8, reply: '罗宾：成交。我带饼干。' }
      ]
    }
  },
  pierre: {
    2: {
      lines: [
        '（皮埃尔正在把一箱新货搬上货架。）',
        '皮埃尔：你农场的菜长得不错。要是想卖个好价钱，记得赶早市。',
        '皮埃尔：当然，直接卖给我也行——我给的价，全镇最公道。'
      ],
      choices: [
        { text: '那就多关照了', aff: 10, reply: '皮埃尔：好说好说，老主顾了。' },
        { text: '我再比比价', aff: 4, reply: '皮埃尔：哈哈哈，应该的，做生意嘛。' }
      ]
    },
    6: {
      lines: [
        '（店里没什么客人，皮埃尔靠在柜台后面叹气。）',
        '皮埃尔：Joja 的货架越摆越长，我的账本却越来越薄。',
        '皮埃尔：有时候真想把店关了，可这是我从父亲手里接过来的。'
      ],
      choices: [
        { text: '镇子需要你的店', aff: 12, reply: '皮埃尔：……你说得对。至少还有你们这些老邻居。' },
        { text: '要不要试试新品类？', aff: 8, reply: '皮埃尔：嗯，我记下了。也许该进点稀罕种子。' }
      ]
    },
    10: {
      lines: [
        '（皮埃尔从柜台底下拿出一瓶封好的果酱。）',
        '皮埃尔：自家做的，别声张。阿比盖尔总说我偏心，其实我只是……不太会说。',
        '皮埃尔：你常来，店里才像个店。谢谢。'
      ],
      choices: [
        { text: '我会常来的', aff: 12, reply: '皮埃尔：那我给你留最好的货。' },
        { text: '阿比盖尔也会理解的', aff: 8, reply: '皮埃尔：希望吧。家里的事，比账本难算。' }
      ]
    }
  },
  abigail: {
    2: {
      lines: [
        '（阿比盖尔抱着一把旧剑，剑鞘上全是划痕。）',
        '阿比盖尔：你也下矿吧？我在下面见过影子一样的东西，跑得特别快。',
        '阿比盖尔：下次一起去？我保证不抢你的矿。'
      ],
      choices: [
        { text: '好啊，一起', aff: 10, reply: '阿比盖尔：说定了！我带火把，你带吃的。' },
        { text: '矿洞太危险了', aff: 3, reply: '阿比盖尔：危险才有意思嘛。' }
      ]
    },
    6: {
      lines: [
        '（阿比盖尔坐在石墙边，手指绕着紫色的头发。）',
        '阿比盖尔：我妈希望我像她一样，安安静静待在家里。可我一听见矿洞的风声就想往下走。',
        '阿比盖尔：你会不会也觉得，我这样不太正常？'
      ],
      choices: [
        { text: '想做就去做', aff: 12, reply: '阿比盖尔：……你是第一个这么说的人。' },
        { text: '你妈也是担心你', aff: 6, reply: '阿比盖尔：我知道。所以才更烦。' }
      ]
    },
    8: {
      lines: [
        '（阿比盖尔带你走到矿洞深处，只有火把的光。）',
        '阿比盖尔：这里是我最喜欢的地方。没人催我，也没人问我以后干什么。',
        '阿比盖尔：和你待着的时候，也有点像这里。'
      ],
      choices: [
        { text: '我很高兴你愿意带我来', aff: 14, reply: '阿比盖尔：……别说得那么认真，我会不好意思的。' },
        { text: '下次带点吃的来', aff: 8, reply: '阿比盖尔：好，你负责面包，我负责探险。' }
      ]
    },
    10: {
      lines: [
        '（阿比盖尔把剑靠在一边，认真看着你。）',
        '阿比盖尔：我做过很多冲动的事，但认识你这件事，我一次都没后悔。',
        '阿比盖尔：以后下矿、下雨、发呆，都想和你一起。'
      ],
      choices: [
        { text: '我也是', aff: 14, reply: '阿比盖尔：那就别反悔。' },
        { text: '先把今天的矿挖完再说', aff: 10, reply: '阿比盖尔：哈哈，这才像你。' }
      ]
    }
  },
  leah: {
    2: {
      lines: [
        '（莉亚的小屋门口晾着几幅还没干的画。）',
        '莉亚：别踩到颜料。我在画农场后面的那片林子，光每天都不一样。',
        '莉亚：你农场要是种了花，记得叫我去看。'
      ],
      choices: [
        { text: '欢迎随时来', aff: 10, reply: '莉亚：那我就不客气了。' },
        { text: '我种得可没你画得好', aff: 5, reply: '莉亚：植物又不需要画得好。' }
      ]
    },
    6: {
      lines: [
        '（屋里堆着被退回的画框。）',
        '莉亚：有人觉得我离开城市是逃避。可我只是不想把日子过成别人安排的样子。',
        '莉亚：你呢？你后悔过来这里吗？'
      ],
      choices: [
        { text: '没有，这里很好', aff: 12, reply: '莉亚：那就好。我有时候需要听人这么说。' },
        { text: '偶尔会想以前的便利', aff: 7, reply: '莉亚：诚实。至少你不是在骗自己。' }
      ]
    },
    10: {
      lines: [
        '（莉亚把一幅画翻过来，画的是你的农场。）',
        '莉亚：画得不算完美，但每棵树的位置我都记得。',
        '莉亚：我想把这里画成家，而不是一幅风景。'
      ],
      choices: [
        { text: '那就把它画成家', aff: 14, reply: '莉亚：好。你负责住，我负责画。' },
        { text: '我很喜欢这幅画', aff: 10, reply: '莉亚：送给你。挂在农舍里吧。' }
      ]
    }
  },
  linus: {
    2: {
      lines: [
        '（莱纳斯正把一捆柴整齐码在帐篷边。）',
        '莱纳斯：山里的风比镇上的话好听。你愿意停下来，我已经很高兴了。',
        '莱纳斯：别担心我，我过得很好。'
      ],
      choices: [
        { text: '需要帮忙就说', aff: 10, reply: '莱纳斯：会的。你也是。' },
        { text: '你一个人不孤单吗？', aff: 6, reply: '莱纳斯：孤单和孤独，不是一回事。' }
      ]
    },
    6: {
      lines: [
        '（火堆上煮着一锅野菜汤。）',
        '莱纳斯：镇上有人觉得我古怪。其实我只是选了另一种活法。',
        '莱纳斯：你从不问我为什么住在这里。这一点，我记着。'
      ],
      choices: [
        { text: '每个人都有自己的活法', aff: 12, reply: '莱纳斯：说得好。汤分你一碗。' },
        { text: '我只是不知道该怎么问', aff: 7, reply: '莱纳斯：不問，有时候就是最好的尊重。' }
      ]
    },
    10: {
      lines: [
        '（莱纳斯从帐篷里拿出一枚磨得发亮的石头。）',
        '莱纳斯：山里捡的。不值钱，但我留着很久了。',
        '莱纳斯：朋友不需要很多，够真就行。'
      ],
      choices: [
        { text: '我会好好收着', aff: 12, reply: '莱纳斯：那我就放心了。' },
        { text: '下次我带吃的来', aff: 8, reply: '莱纳斯：带点盐就行。' }
      ]
    }
  },
  marnie: {
    2: {
      lines: [
        '（玛妮抱着一只小鸡，围裙上沾着干草。）',
        '玛妮：你看它，才刚学会啄食。养动物啊，急不得。',
        '玛妮：你农场要是想添只鸡，来找我，我给你挑脾气好的。'
      ],
      choices: [
        { text: '那我先预定一只', aff: 10, reply: '玛妮：好，给你留最胖的那只。' },
        { text: '再等等，先把手头顾好', aff: 5, reply: '玛妮：稳当，是好事。' }
      ]
    },
    6: {
      lines: [
        '（牧场安静下来，玛妮坐在门边歇脚。）',
        '玛妮：一个人管这么大个牧场，有时候真怕自己撑不住。',
        '玛妮：可每天早上听见它们叫，又觉得还能再干一天。'
      ],
      choices: [
        { text: '你已经做得很好了', aff: 12, reply: '玛妮：……谢谢你。真的。' },
        { text: '要不要雇个人帮忙？', aff: 8, reply: '玛妮：我考虑过，就是不太放心外人。' }
      ]
    },
    10: {
      lines: [
        '（玛妮把一篮刚捡的鸡蛋塞给你。）',
        '玛妮：拿着。你每次来，牧场都热闹一点。',
        '玛妮：别客气，这是给家人的分量。'
      ],
      choices: [
        { text: '那我常来蹭热闹', aff: 12, reply: '玛妮：随时来，门不上锁。' },
        { text: '我拿东西跟你换', aff: 8, reply: '玛妮：行，拿你农场的菜来。' }
      ]
    }
  },
  willy: {
    2: {
      lines: [
        '（威利正在整理鱼线，店里一股海盐味。）',
        '威利：钓鱼最要紧的是耐心。鱼不咬钩，不是你的错。',
        '威利：雨天来海边试试，鱼比人勤快。'
      ],
      choices: [
        { text: '我记住了', aff: 10, reply: '威利：好。钓到大鱼记得拿来给我看看。' },
        { text: '我总等不住', aff: 5, reply: '威利：那就先钓小鱼。小鱼也考验人。' }
      ]
    },
    6: {
      lines: [
        '（威利从柜台下摸出一张旧海图。）',
        '威利：我年轻时出海，遇过一次风暴。回来以后，就再没离开过这个港口。',
        '威利：海会让人知道自己有多小。'
      ],
      choices: [
        { text: '能回来就好', aff: 12, reply: '威利：是啊。能回来，就好。' },
        { text: '你还想再出海吗？', aff: 8, reply: '威利：想。不过现在这样，也不坏。' }
      ]
    },
    10: {
      lines: [
        '（威利递给你一枚旧鱼钩。）',
        '威利：跟我很多年了。现在给你，算是把运气分你一半。',
        '威利：钓鱼的人，最怕的不是空手，是没人一起等潮。'
      ],
      choices: [
        { text: '我会珍惜的', aff: 12, reply: '威利：好。下次一起出海。' },
        { text: '那我常来陪你等潮', aff: 10, reply: '威利：哈哈，带壶茶来。' }
      ]
    }
  },
  evelyn: {
    2: {
      lines: [
        '（艾芙琳在窗边烤饼干，屋里暖暖的。）',
        '艾芙琳：孩子，别站在门口，进来暖暖手。',
        '艾芙琳：农场活重，记得按时吃饭。'
      ],
      choices: [
        { text: '谢谢奶奶', aff: 10, reply: '艾芙琳：嘴真甜。多拿一块饼干。' },
        { text: '我待会儿还要下地', aff: 5, reply: '艾芙琳：那就带在路上吃。' }
      ]
    },
    6: {
      lines: [
        '（相册摊在桌上，照片边角发黄。）',
        '艾芙琳：这是乔治年轻的时候。他脾气不好，但心不坏。',
        '艾芙琳：人老了，记性会差，可有些日子，怎么都忘不掉。'
      ],
      choices: [
        { text: '这些照片真好看', aff: 12, reply: '艾芙琳：喜欢就多坐一会儿，我给你讲讲。' },
        { text: '乔治爷爷现在也很精神', aff: 8, reply: '艾芙琳：他听见要高兴坏了。' }
      ]
    },
    10: {
      lines: [
        '（艾芙琳把一本手写食谱放进你手里。）',
        '艾芙琳：都是家常菜。做砸了也没关系，重要的是有人一起吃。',
        '艾芙琳：你一个人在外面，要记得，镇上有我们。'
      ],
      choices: [
        { text: '我会常来看您', aff: 12, reply: '艾芙琳：好孩子。门给你留着。' },
        { text: '下次我做给您吃', aff: 10, reply: '艾芙琳：那我可要等着了。' }
      ]
    }
  },
  clint: {
    2: {
      lines: [
        '（克林特在铁砧边擦汗，炉火把脸映得通红。）',
        '克林特：你带来的矿，成色不错。要是想升级工具，尽管来。',
        '克林特：我话不多，但活儿不会糊弄。'
      ],
      choices: [
        { text: '我信你的手艺', aff: 10, reply: '克林特：……嗯。放这儿吧。' },
        { text: '下次带更好的矿来', aff: 6, reply: '克林特：好。我等着。' }
      ]
    },
    6: {
      lines: [
        '（铁匠铺难得安静，克林特盯着炉火。）',
        '克林特：镇上的人有事才来找我。没事的时候，谁也不记得铁匠铺还开着。',
        '克林特：我是不是……挺不会说话的？'
      ],
      choices: [
        { text: '你只是不习惯说废话', aff: 12, reply: '克林特：……这话，我听着舒服。' },
        { text: '多出来走走就好了', aff: 7, reply: '克林特：也许吧。铁砧比人好懂。' }
      ]
    },
    10: {
      lines: [
        '（克林特把一枚亲手打的铁扣放在柜台上。）',
        '克林特：不值钱。就是……想送个人。',
        '克林特：你来了以后，铁匠铺没那么冷清了。'
      ],
      choices: [
        { text: '我会用上的', aff: 12, reply: '克林特：嗯。坏了再拿来。' },
        { text: '以后我常来坐坐', aff: 10, reply: '克林特：……好。' }
      ]
    }
  },
  pam: {
    2: {
      lines: [
        '（帕姆靠在巴士站边，手里转着车钥匙。）',
        '帕姆：今天没出车，腿都闲得发慌。',
        '帕姆：你要是去沙漠，记得早点回来，夜路不好走。'
      ],
      choices: [
        { text: '知道了，谢谢提醒', aff: 10, reply: '帕姆：嘿，别跟我客气。' },
        { text: '你开车我放心', aff: 7, reply: '帕姆：这话我爱听。' }
      ]
    },
    6: {
      lines: [
        '（帕姆坐在长椅上，望着空荡荡的公路。）',
        '帕姆：以前总觉得路在前面，家在路上。现在开不动了，才发现家在这儿。',
        '帕姆：潘妮那孩子，比我强多了。'
      ],
      choices: [
        { text: '她一定也以你为荣', aff: 12, reply: '帕姆：……你这话说的，我都要哭了。' },
        { text: '想开的时候还能开', aff: 8, reply: '帕姆：对，轮子还在呢。' }
      ]
    },
    10: {
      lines: [
        '（帕姆把一枚旧车票塞给你。）',
        '帕姆：第一次跑长途的票根。留着也没用，给你做个纪念。',
        '帕姆：你啊，比我见过的很多人都稳。'
      ],
      choices: [
        { text: '我会收好的', aff: 12, reply: '帕姆：好。别弄丢了。' },
        { text: '下次出车带上我', aff: 10, reply: '帕姆：行，副驾给你留着。' }
      ]
    }
  }
};

/* ---------- 通用模板（其余居民 / 心数） ---------- */
function genericHeartEvent(d, h){
  const name = d.name || '居民';
  const job = d.job || '镇民';
  if(h === 2) return {
    lines: [
      `（${name}看到你，放下了手里的活。）`,
      `${name}：最近总在附近看到你。${job}做久了，看人走路都能看出忙不忙。`,
      `${name}：不急着走的话，坐下歇会儿？`
    ],
    choices: [
      { text: '好啊，歇一会儿', aff: 10, reply: `${name}：那我就不跟你客气了。` },
      { text: '今天还有事，改天吧', aff: 4, reply: `${name}：行，别把自己累坏了。` }
    ]
  };
  if(h === 4) return {
    lines: [
      `（${name}从屋里拿出一点吃的，塞到你手里。）`,
      `${name}：你总在路上跑，垫垫肚子。`,
      `${name}：别嫌少，我也就是这点心意。`
    ],
    choices: [
      { text: '谢谢你，我收下', aff: 8, reply: `${name}：这就对了。` },
      { text: '留着你自己吃吧', aff: 4, reply: `${name}：我这儿还有。拿着吧。` }
    ]
  };
  if(h === 6) return {
    lines: [
      `（${name}今天话比平时多，像是攒了很久。）`,
      `${name}：有件事我很少跟人说。有时候我也会想，自己是不是把日子过成了别人期待的样子。`,
      `${name}：你呢？你会怎么选？`
    ],
    choices: [
      { text: '听你自己心里的', aff: 12, reply: `${name}：……嗯。谢谢你听我说这些。` },
      { text: '安稳一点也没什么不好', aff: 6, reply: `${name}：也许吧。安稳也是一种本事。` }
    ]
  };
  if(h === 8) return {
    lines: [
      `（${name}带你走到平时不会去的地方，脚步比往常慢。）`,
      `${name}：我很少带别人来这儿。`,
      `${name}：和你待着的时候，不用想下一句该说什么。`
    ],
    choices: [
      { text: '我也有同感', aff: 14, reply: `${name}：那就多待一会儿。` },
      { text: '下次带点吃的来', aff: 8, reply: `${name}：好，我等着。` }
    ]
  };
  return {
    lines: [
      `（${name}认真看着你，像是下了很大决心。）`,
      `${name}：认识你之后，这个镇子对我来说不太一样了。`,
      `${name}：以后也常来坐坐吧。`
    ],
    choices: [
      { text: '我会的', aff: 14, reply: `${name}：说定了。` },
      { text: '谢谢你一直照顾我', aff: 10, reply: `${name}：彼此彼此。` }
    ]
  };
}

/* ---------- 查询 / 触发 ---------- */
function heartEventSeen(id, h){
  return !!(npcState.events && npcState.events[id + ':' + h]);
}
function heartEventCount(id){
  let n = 0;
  for(const h of HEART_STEPS) if(heartEventSeen(id, h)) n++;
  return n;
}
function heartEventFor(id, h){
  const d = (typeof npcDef === 'function') ? npcDef(id) : null;
  if(!d) return null;
  const uniq = HEART_UNIQUE[id] && HEART_UNIQUE[id][h];
  const base = uniq || genericHeartEvent(d, h);
  return {
    id, heart: h, key: id + ':' + h,
    lines: (base.lines || []).slice(),
    choices: base.choices ? base.choices.map(c => ({ text: c.text, aff: c.aff | 0, reply: c.reply || '' })) : null,
    reward: HEART_REWARD[h] || null,
    done: false
  };
}
/* 最低的、已经达到但没看过的爱心事件 */
function heartEventPick(id){
  const aff = (typeof npcAff === 'function') ? npcAff(id) : 0;
  for(const h of HEART_STEPS){
    if(aff < h * HEART_AFF) continue;
    if(heartEventSeen(id, h)) continue;
    return heartEventFor(id, h);
  }
  return null;
}

function heartEventStart(d, ev){
  if(!d || !ev || npcOpen) return false;
  npcDlg.id = d.id;
  npcDlg.lines = ev.lines.slice();
  npcDlg.idx = 0; npcDlg.shown = 0; npcDlg.typing = true;
  npcDlg.event = ev;
  npcDlg.choices = ev.choices ? ev.choices.slice() : null;
  npcOpen = true;
  npcLastText = '';
  if(typeof renderNpcDialog === 'function') renderNpcDialog();
  if(typeof setPanelOpen === 'function') setPanelOpen(npcEl, true);
  if(typeof toast === 'function') toast('❤ 触发爱心事件：' + d.name + '（' + ev.heart + ' 心）');
  if(typeof playSfx === 'function') playSfx(700, 'triangle', 0.12, 0.5);
  return true;
}

/* 事件结束：记已看 + 发小礼物（只发一次） */
function heartEventFinish(){
  const ev = npcDlg.event;
  if(!ev || ev.done) return false;
  ev.done = true;
  if(!npcState.events) npcState.events = {};
  npcState.events[ev.key] = 1;
  const d = (typeof npcDef === 'function') ? npcDef(ev.id) : null;
  if(ev.reward && ev.reward.id && typeof addItem === 'function'){
    if(addItem(ev.reward.id, ev.reward.n | 0)){
      const it = (typeof itemDef === 'function') ? itemDef(ev.reward.id) : null;
      if(typeof toast === 'function')
        toast('❤ ' + (d ? d.name : '') + ' 的心意：' + (it ? it.name : ev.reward.id) +
              ' ×' + (ev.reward.n | 0));
    }
  }else if(typeof toast === 'function'){
    toast('❤ 和 ' + (d ? d.name : '居民') + ' 的关系更近了');
  }
  return true;
}

function heartEventChoose(i){
  const ev = npcDlg.event;
  if(!ev || !ev.choices || !ev.choices[i]) return false;
  const c = ev.choices[i];
  if(c.aff && typeof npcAddAff === 'function') npcAddAff(ev.id, c.aff);
  npcDlg.choices = null;
  if(c.reply){
    npcDlg.lines.push(c.reply);
    npcDlg.idx = npcDlg.lines.length - 1;
    npcDlg.shown = 0;
    npcDlg.typing = true;
  }
  heartEventFinish();
  if(typeof renderNpcDialog === 'function') renderNpcDialog();
  if(typeof playSfx === 'function') playSfx(660, 'triangle', 0.1, 0.5);
  return true;
}

Object.assign(window, {
  HEART_STEPS, HEART_AFF, HEART_UNIQUE, HEART_REWARD,
  genericHeartEvent, heartEventSeen, heartEventCount, heartEventFor, heartEventPick,
  heartEventStart, heartEventFinish, heartEventChoose
});
export {
  HEART_STEPS, HEART_AFF, HEART_UNIQUE, HEART_REWARD,
  genericHeartEvent, heartEventSeen, heartEventCount, heartEventFor, heartEventPick,
  heartEventStart, heartEventFinish, heartEventChoose
};
