/**
 * 奇门盘面的文字渲染（提示词与 Journey 共用）。纯函数，不依赖提示词模块。
 */

/** 北京时间的起局时刻文字。 */
export const formatQimenTime = (chart: any): string => {
  const t = chart?.solar;
  if (!t) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}:${pad(t.second ?? 0)}（北京时间）`;
};

/** 盘面文字：首行为起局时间与局数，之后每宫一行。 */
export const renderQimenChart = (chart: any): string => {
  if (!chart || !Array.isArray(chart.palaces)) return '';
  const head = `起局时间 ${formatQimenTime(chart)}\n${chart.dun}${chart.ju}局（${chart.yuan}，${chart.jie}）｜值符 ${chart.zhiFu}｜值使 ${chart.zhiShi}｜旬首 ${chart.xunShou}｜旬空 ${(chart.kong || []).join('')}`;
  const rows = chart.palaces.map((p: any) => {
    const parts = [
      `${p.name}${p.palace}宫`,
      `地盘${p.diGan}`,
      `天盘${p.tianGan}`,
      `星${p.star}${p.lodgedStar ? `(寄${p.lodgedStar})` : ''}`,
      p.gate ? `门${p.gate}` : '',
      p.deity ? `神${p.deity}` : '',
      p.empty ? '旬空' : '',
    ].filter(Boolean);
    return `  ${parts.join('，')}`;
  });
  return [head, ...rows].join('\n');
};

