import { parseExpression } from '@babel/parser';

// 从既有选片的发布页核实的 UP 主。按 UID 识别，避免把同名视频收入展馆。
const authors = new Map([
  [44883841, '越过季风'], [261031958, '风月221'], [1893859377, '电竞VUG'],
  [1490966183, '电竞撸播人'], [36564204, '北祀丨'], [480592958, '来口电子榨菜'],
  [178597625, '秋秋又璇璇'], [38020261, '咕雪sama'], [1310022555, 'AJ的心动情人小杨'],
  [1340187987, '听风EQ'], [544362978, '切片模拟器'], [55523931, '江海咪崽干马'],
  [262139115, '库巴亚西咕噜喏_'], [476408549, '你似那璀璨星光'], [33807166, '伽木888'],
]);

function field(node, name) {
  return node?.properties?.find(property => property.key?.name === name)?.value;
}

// 公开搜索页将数据压缩为字面量和参数引用。仅读取视频列表所需的字段，不执行页面脚本。
function videoRows(html) {
  const state = html.match(/window\.__pinia\s*=\s*([\s\S]*?)<\/script>/)?.[1];
  if (!state) throw new Error('搜索页面缺少数据');
  const call = parseExpression(state.trim().replace(/;$/, ''));
  if (call.type !== 'CallExpression' || call.callee.type !== 'FunctionExpression') {
    throw new Error('搜索页面结构变化');
  }
  const values = new Map(call.callee.params.map((param, i) => [param.name, call.arguments[i]?.value]));
  const read = node => node?.type === 'Identifier' ? values.get(node.name) : node?.value;
  const root = call.callee.body.body.find(node => node.type === 'ReturnStatement')?.argument;
  const page = field(field(root, 'searchTypeResponse'), 'searchTypeResponse');
  const rows = field(page, 'result')?.elements;
  if (!Array.isArray(rows) || !rows.length) throw new Error('搜索页没有视频结果');
  return rows.map(row => {
    const value = key => read(field(row, key));
    return {
      bvid: value('bvid'), mid: value('mid'), title: value('title'), pic: value('pic'),
      duration: value('duration'), pubdate: value('pubdate'),
    };
  });
}

export async function searchClips(keyword, headers, since) {
  const query = new URLSearchParams({ keyword, order: 'pubdate' });
  const response = await fetch(`https://search.bilibili.com/video?${query}`, {
    headers: { 'User-Agent': headers['User-Agent'] },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`搜索页面 HTTP ${response.status}`);
  const rows = videoRows(await response.text());
  const entries = [];
  for (const row of rows) {
    if (!Number.isInteger(row.pubdate) || typeof row.title !== 'string' || !/^BV[\da-zA-Z]{10}$/.test(row.bvid)) {
      throw new Error('搜索结果缺少发布时间、标题或 BV 号');
    }
    const author = authors.get(row.mid);
    if (!author || row.pubdate < since || row.pubdate > Date.now() / 1000) continue;
    const duration = /^(\d+):([0-5]?\d)$/.exec(row.duration);
    if (!duration) continue;
    const title = row.title.replace(/<em class="keyword">|<\/em>/g, '').replaceAll('&amp;', '&').trim();
    entries.push({ ...row, title, author, duration: Number(duration[1]) * 60 + Number(duration[2]) });
  }
  return entries;
}
