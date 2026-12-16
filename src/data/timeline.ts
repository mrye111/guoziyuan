// 直播使用录像分组日期，投稿和切片按发布日排列。保留原始视频 ID，
// 即使外部合集滚动更新，手工核实过的条目也能独立回看。
export interface Moment {
  day: number;
  title: string;
  source: '本人投稿' | '切片发布' | '直播回放';
  id: string;
}

interface Chapter {
  month: string;
  cover: number;
  moments: Moment[];
}

export const timeline: Chapter[] = [
  {
    month: '2026-08',
    cover: 25,
    moments: [
      { day: 18, title: '首播片段，姿态来送藏宝图', source: '切片发布', id: 'BV1u7836xESC' },
      { day: 21, title: 'KTV 歌单里的十二首歌', source: '切片发布', id: 'BV1y38q6sEn9' },
      { day: 24, title: '深夜歌单里的五首歌', source: '切片发布', id: 'BV1xB8h6kEuV' },
      { day: 26, title: '晒出前一晚在直播间录的舞', source: '本人投稿', id: '1123589658' },
      { day: 26, title: '和万坤在街头跳《新宝岛》', source: '切片发布', id: 'BV1mB8d6UEkx' },
      { day: 31, title: '重新上传变装短片《我变》', source: '本人投稿', id: '1124205026' },
    ],
  },
  {
    month: '2026-09',
    cover: 26,
    moments: [
      { day: 1, title: '学了一小时的舞，先发一段', source: '本人投稿', id: '1124336744' },
      { day: 2, title: '和能心队完成铁人十八项', source: '切片发布', id: 'BV14VtS6REwW' },
      { day: 9, title: '探访《黑神话：悟空》取景地', source: '切片发布', id: 'BV1KaYs6PEjq' },
      { day: 17, title: '和瑞秋儿现学现跳', source: '切片发布', id: 'BV1PAeG6bEs9' },
      { day: 19, title: '直播满月纪录片上线', source: '切片发布', id: 'BV1AAe264E8R' },
      { day: 30, title: '和粥粥在江边合唱', source: '切片发布', id: 'BV1rRaf6pE8f' },
    ],
  },
  {
    month: '2026-10',
    cover: 27,
    moments: [
      { day: 3, title: '在去横店的路上发来短片', source: '本人投稿', id: '1127900754' },
      { day: 17, title: '武汉小团播，挑战社恐', source: '直播回放', id: 'BV15wJe6BEtV' },
      { day: 20, title: '到农场采摘、玩游戏', source: '直播回放', id: 'BV1mwnF6eEue' },
      { day: 24, title: '有奖竞猜，下一场和谁一起玩？', source: '本人投稿', id: '1130228532' },
      { day: 28, title: '腾冲之行的第一天', source: '直播回放', id: '1130804524' },
      { day: 31, title: '能心团建来到第四天', source: '直播回放', id: 'BV1kgxk6dEYH' },
    ],
  },
  {
    month: '2026-11',
    cover: 31,
    moments: [
      { day: 8, title: '直播间开打 PUBG', source: '直播回放', id: '1132085868' },
      { day: 16, title: '长沙团播，庆祝 BLG 夺冠', source: '直播回放', id: 'BV1FVsw6zEeU' },
      { day: 19, title: '登场 PUBG 表演赛', source: '直播回放', id: '1133554640' },
      { day: 22, title: '团播转场上海', source: '直播回放', id: '1133877500' },
      { day: 27, title: '赶早班机，预告成都联动', source: '本人投稿', id: '1134579148' },
      { day: 30, title: '从 PUBG 打到穿越火线', source: '直播回放', id: '1135070654' },
    ],
  },
  {
    month: '2026-12',
    cover: 34,
    moments: [
      { day: 2, title: '换上捷风造型跳舞', source: '切片发布', id: 'BV1PxkvzhEpq' },
      { day: 3, title: '发给果小将们的一封请假信', source: '本人投稿', id: '1135428114' },
      { day: 5, title: '新电脑终于到了', source: '直播回放', id: 'BV18tkazaEWt' },
      { day: 13, title: '和大家开一场猪仔水友赛', source: '直播回放', id: 'BV1hfC1zkEXL' },
      { day: 14, title: '预告边唱歌边收拾去成都的行李', source: '本人投稿', id: '1136819184' },
      { day: 15, title: '直播间庆祝彩牌，次日更新回放', source: '直播回放', id: '1137068516' },
    ],
  },
];
