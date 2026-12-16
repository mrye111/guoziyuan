/* 站点全部内容配置 —— 改内容只动这个文件
   （streams 回放列表由脚本每日自动更新；开播状态是 public/live-status.json 运行时获取） */
import streamsData from './streams.json';
import extraReplays from './bili-streams.json';
import huya from './huya-streams.json';
import huyaPhotos from './huya-photos.json';
import huyaFrames from './huya-frames.json';

export interface LiveStatus {
  isLive: boolean;
  nick: string;
  roomName: string;
  game: string;
  startTime: number;
  checkedAt: string;
}

export interface StreamDay {
  /** 格式 YYYY-MM-DD */
  date: string;
  title: string;
  /** 当天回放地址 */
  url: string;
}

export interface Photo {
  src: string;
  thumbSrc: string;
  caption: string;
}

export interface Meme {
  src: string;
  preview?: string;
  top?: string;
  bottom?: string;
}

export interface SeedMessage {
  name: string;
  text: string;
}

// 同名照片更新时与 index.html 的首屏预加载链接同步换版。
const photoRevision = '20261217';
function photoUrl(n: number, size: 'thumbs' | 'grid' | 'screen' | 'full' | '8k') {
  const name = `photo-${String(n).padStart(2, '0')}`;
  const ext = size === 'full' ? 'jpg' : 'webp';
  return `${import.meta.env.BASE_URL}photos/${size}/${name}.${ext}?v=${photoRevision}`;
}
export const screenPhoto = (n: number) => photoUrl(n, 'screen');
type PhotoSource = (typeof huyaPhotos)[number] & { second?: number; focusX?: number };
const diaryPhoto = (n: number, caption: string, source?: PhotoSource) => ({
  src: screenPhoto(n),
  thumbSrc: photoUrl(n, 'thumbs'),
  gridSrc: photoUrl(n, 'grid'),
  fullSrc: photoUrl(n, 'full'),
  ultraSrc: photoUrl(n, '8k'),
  objectPosition: `${source?.focusX ?? 50}% 50%`,
  caption,
  source,
});
const stills = huyaFrames.map(item => diaryPhoto(item.number, item.caption, item));
const train = stills.find(photo => photo.source?.number === 49)!;
const lights = stills.find(photo => photo.source?.number === 51)!;
const wink = stills.find(photo => photo.source?.number === 52)!;

const meme = (n: number, ext: 'gif' | 'jpg' | 'webp') => `${import.meta.env.BASE_URL}memes/meme-${String(n).padStart(2, '0')}.${ext}`;
const animatedMeme = (n: number, bottom: string): Meme => ({
  src: meme(n, 'gif'),
  preview: meme(n, 'webp'),
  bottom,
});

const HUYA_URL = 'https://www.huya.com/158924';
const DOUYIN_URL =
  'https://www.douyin.com/user/MS4wLjABAAAAwtjsL_j2iIWoyrQQfUXytyr97lmDiauG2yZ8wPWdJRHsOjUhH_9d_R1CLPx66cTH?from_tab_name=main';

export const content = {
  music: {
    title: '恋爱频率',
    artist: 'Sasablue',
    src: `${import.meta.env.BASE_URL}music/love-frequency.mp3`,
  },

  live: {
    liveUrl: HUYA_URL,
  },

  // 放映厅按顺序展示前两个有效 BV 号，空位从近期切片自动补齐。
  pinnedClips: [] as string[],

  /* 历史直播记录：有记录的日子会在月历上标粉，点击看回放
     虎牙录像、B 站纯净流与弹幕版分别保留 */
  streams: Array.from(new Map([...streamsData, ...extraReplays, ...huya].map(item =>
    [item.url.replace(/\/$/, ''), item])).values()).sort((a, b) => a.date.localeCompare(b.date)),

  /* Hero 照片轮播（精选） */
  heroPhotos: [
    diaryPhoto(23, '眼镜和双麻花辫'),
    lights,
    diaryPhoto(15, '镜头前的剪刀手'),
    diaryPhoto(16, '赛道旁的风'),
    train,
    diaryPhoto(14, '出门走一走'),
  ],
  winkPhoto: wink,
  profileFilm: [train, wink, lights],

  /* 果子的日常（真人照片墙） */
  photos: [
    ...stills,
    diaryPhoto(18, '女仆果的 wink'),
    diaryPhoto(15, '镜头前的剪刀手'),
    diaryPhoto(16, '赛道旁的风'),
    diaryPhoto(4, '歪头看镜头'),
    diaryPhoto(3, '戴上白帽子'),
    diaryPhoto(6, '拉近一点'),
    diaryPhoto(7, '短袖和条纹领带'),
    diaryPhoto(8, '冬天的围巾'),
    diaryPhoto(9, '夜里的餐厅'),
    diaryPhoto(10, '夜晚的草地'),
    diaryPhoto(11, '灯下的侧脸'),
    diaryPhoto(12, '木门边的午后'),
    diaryPhoto(13, '车窗前'),
    diaryPhoto(14, '出门走一走'),
    diaryPhoto(1, '今天的自拍'),
    diaryPhoto(2, '晚安'),
    diaryPhoto(17, '打个招呼'),
    diaryPhoto(23, '眼镜和双麻花辫'),
    diaryPhoto(19, '酷酷的猫耳'),
    diaryPhoto(20, '镜头边的白帽子'),
    diaryPhoto(21, '夜色'),
    diaryPhoto(22, '游乐园发箍'),
    diaryPhoto(5, '和小狗在一起'),
    diaryPhoto(24, '托腮听你说'),
    ...huyaPhotos.map(item => diaryPhoto(item.number, item.caption, item)),
  ],

  /* 内置动图的同名 WebP 为首帧，悬停或打开大图时加载 GIF。 */
  memes: [
    animatedMeme(1, '气鼓鼓'),
    animatedMeme(2, '盯——'),
    animatedMeme(3, '高冷果'),
    animatedMeme(4, '小小的眼睛大大的疑惑'),
    animatedMeme(5, '小丑竟是我自己'),
    { src: meme(6, 'jpg'), bottom: '刚睡醒' },
    { src: meme(7, 'jpg') },
    { src: meme(8, 'jpg') },
    { src: meme(9, 'jpg') },
  ] as Meme[],

  // 配置可收件的投稿邮箱后显示投稿入口。
  fanEmail: '',
  messages: {
    maxLength: 50,
    notice: '留言会化作星星挂在夜空里～保存在你的浏览器中，只有你自己能看到哦',
    seeds: [
      { name: '果小糖', text: '果子加油！每天看你直播下饭！' },
      { name: '苹果核', text: '从首播追到现在，果子越来越棒了' },
      { name: '桃气包', text: '周六的直播我设了三个闹钟' },
      { name: '草莓籽', text: '高能切片已经循环了一百遍' },
      { name: '小叶子', text: '果子要天天开心呀' },
      { name: '果园保安', text: '守护全世界最好的果子' },
      { name: '荧光棒本棒', text: '舞台上闪闪发光的就是你' },
    ] as SeedMessage[],
  },

  social: [
    { name: '虎牙', icon: 'tv' as const, url: HUYA_URL },
    { name: '抖音', icon: 'music' as const, url: DOUYIN_URL },
  ],
};
