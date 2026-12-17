/**
 * 奇门遁甲排盘引擎（拆补法定局、时家转盘）。
 *
 * 规则约定（拆补法口径：自交节瞬间换局；《神奇之门》书例 28/28 吻合，szm-sport-05 为已知差异）：
 * - 日柱用历法的「精确日柱」，即晚子时（23:00）即换次日。
 * - 定局：取日的符头（甲或己日），符头地支决定上 / 中 / 下元；
 *   局数取交节时刻已到的最近一个节气（含中气，精确到秒），三元查表。
 * - 地盘：三奇六仪按局数在九宫排布；阳遁顺排，阴遁逆排。
 * - 天盘：值符星带着地盘干转到时干所在宫，其余星随之转动。
 * - 人盘：值使门由旬首六仪宫按时干数移动（阴遁逆数），其余八门沿环顺时针排布（转盘，环序不随阴阳遁改变）。
 * - 神盘：八神从值符落宫起，阳遁顺排，阴遁逆排。
 */

import { Solar } from "lunar-javascript";
import { riJiaJu } from "./rijia";
import { gzIndexOf, zhiRunJu } from "./zhirun";
import {
  BRANCH_PALACE,
  DEITY_YANG,
  DEITY_YIN,
  DI_ZHI,
  GATE_CYCLE,
  GATE_HOME,
  JIA_DUN,
  JU_TABLE,
  PALACE_NAME,
  RING,
  SAN_QI_LIU_YI,
  STAR_HOME,
  TIAN_GAN,
  XUN,
  type DiZhi,
  type Dun,
  type PalaceNo,
  type Yuan,
} from "./tables";

export interface QimenPalace {
  palace: PalaceNo;
  name: string;
  /** 地盘干 */
  diGan: string;
  /** 天盘干 */
  tianGan: string;
  /** 本宫天盘九星（中五宫为天禽的寄位标记，不代表实际落宫） */
  star: string;
  /** 寄宫的天禽（天禽随天芮，落在天芮所在宫） */
  lodgedStar: string | null;
  /** 八门（中五宫无门；中五宫之门寄坤二） */
  gate: string | null;
  /** 八神 */
  deity: string;
  /** 是否旬空 */
  empty: boolean;
}

export interface QimenChart {
  /** 公历时间（北京时间，与输入一致） */
  solar: { year: number; month: number; day: number; hour: number; minute: number; second: number };
  dun: Dun;
  yuan: Yuan;
  ju: number;
  /** 定局所用的节气（拆补法为当前节气；置闰法可能为前后相邻节气） */
  jie: string;
  /** 定局方法（日家自成定局，标为 "日家定局"）。 */
  method: DingJuRule;
  jia: JiaType;
  yearPillar: string;
  monthPillar: string;
  dayPillar: string;
  hourPillar: string;
  xunShou: string;
  zhiFu: string;
  zhiShi: string;
  kong: [DiZhi, DiZhi];
  palaces: QimenPalace[];
}

export type DingJuMethod = "拆补" | "置闰";
/** 实际采用的定局规则：日家使用自身的冬至/夏至定局，不属于拆补或置闰。 */
export type DingJuRule = DingJuMethod | "日家定局";
export type JiaType = "时" | "日";

export interface QimenOptions {
  /** 定局方法，默认拆补法 */
  method?: DingJuMethod;
  /** 以时柱还是日柱排盘（时家 / 日家），默认时家 */
  jia?: JiaType;
}

export interface QimenInput {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second?: number;
}

const YUAN_NAMES: Yuan[] = ["上元", "中元", "下元"];

/** 符头地支 → 元：子午卯酉上元，寅申巳亥中元，辰戌丑未下元。 */
function yuanOfFuTou(zhi: DiZhi): number {
  if (["子", "午", "卯", "酉"].includes(zhi)) return 0;
  if (["寅", "申", "巳", "亥"].includes(zhi)) return 1;
  return 2;
}

/** 洛书宫位对应的 1-9 顺序与环位（中五宫按寄宫坤二处理）。 */
const onRing = (p: PalaceNo): PalaceNo => (p === 5 ? 2 : p);

export function computeQimenChart(input: QimenInput, options: QimenOptions = {}): QimenChart {
  const { year, month, day, hour, minute } = input;
  const second = input.second ?? 0;
  const method: DingJuMethod = options.method ?? "拆补";
  const jia: JiaType = options.jia ?? "时";
  // 运行时校验：未知方法不得静默落入置闰分支并保留错误标签
  if (method !== "拆补" && method !== "置闰") {
    throw new Error(`不支持的定局方法：${String(method)}`);
  }
  if (jia === "日" && options.method !== undefined && options.method !== "拆补") {
    throw new Error("日家自成定局（冬至/夏至起算），不接受 method=置闰");
  }
  const solar = Solar.fromYmdHms(year, month, day, hour, minute, second);
  const lunar = solar.getLunar();
  // 有效日：23:00 起换日（晚子时），与日柱一致。置闰、日家的节气与距节天数均按此日计算。
  const effSolar = hour >= 23 ? solar.nextDay(1) : solar;
  const effYear = effSolar.getYear();
  const effMonth = effSolar.getMonth();
  const effDay = effSolar.getDay();

  // 1. 日柱（精确，晚子时换日）
  const dayGan = lunar.getDayGanExact();
  const dayZhi = lunar.getDayZhiExact() as DiZhi;
  const dayGanIdx = TIAN_GAN.indexOf(dayGan as (typeof TIAN_GAN)[number]);
  const dayZhiIdx = DI_ZHI.indexOf(dayZhi);

  // 2. 定局：局数、阴阳遁、元
  let dun: Dun;
  let ju: number;
  let yuan: Yuan;
  let jie: string;
  if (jia === "日") {
    // 日家自成定局（冬至/夏至起算的六十甲子周期），不使用拆补 / 置闰的节气局数表
    const r = riJiaJu(effYear, effMonth, effDay);
    dun = r.dun;
    ju = r.ju;
    yuan = r.yuan;
    jie = r.anchor;
  } else if (method === "拆补") {
    // 符头（甲或己日）决定三元；节气取当前节气（含中气）
    const fuTouZhi = DI_ZHI[(dayZhiIdx - (dayGanIdx % 5) + 12) % 12];
    // 拆补：自交节瞬间换局（取交节时刻已到的最近节气，精确到秒，北京时间）
    jie = lunar.getPrevJieQi(false).getName();
    const entry = JU_TABLE[jie];
    if (!entry) throw new Error(`节气 ${jie} 无局数`);
    const yuanIdx = yuanOfFuTou(fuTouZhi);
    yuan = YUAN_NAMES[yuanIdx];
    ju = entry.ju[yuanIdx];
    dun = entry.dun;
  } else {
    // 置闰（超神接气）：以节气交节日起算的天数判定，需要前一节、当前节、下一节
    const effLunar = effSolar.getLunar();
    const msPerDay = 86400000;
    const utc = (s: { getYear(): number; getMonth(): number; getDay(): number }) =>
      Date.UTC(s.getYear(), s.getMonth() - 1, s.getDay());
    const cur = effLunar.getPrevJieQi(true);
    const curSolar = cur.getSolar();
    const prevJ = curSolar.nextDay(-1).getLunar().getPrevJieQi(true);
    const prevSolar = prevJ.getSolar();
    const nextJ = effLunar.getNextJieQi(true);
    const nextSolar = nextJ.getSolar();
    const r = zhiRunJu({
      term: cur.getName(),
      prevTerm: prevJ.getName(),
      nextTerm: nextJ.getName(),
      dayGzIndex: gzIndexOf(dayGan, dayZhi),
      daysSinceTerm: Math.round((Date.UTC(effYear, effMonth - 1, effDay) - utc(curSolar)) / msPerDay),
      daysPrevToTerm: Math.round((utc(curSolar) - utc(prevSolar)) / msPerDay),
      daysTermToNext: Math.round((utc(nextSolar) - utc(curSolar)) / msPerDay),
    });
    dun = r.dun;
    ju = r.ju;
    yuan = r.yuan;
    jie = r.effectiveTerm;
  }

  // 3. 时柱（五鼠遁，由精确日干推出）。盘面按时家用时柱，按日家用日柱。
  const hourZhiIdx = Math.floor(((hour + 1) % 24) / 2);
  const hourGanIdx = (((dayGanIdx % 5) * 2) + hourZhiIdx) % 10;
  const hourGan = TIAN_GAN[hourGanIdx];
  const hourZhi = DI_ZHI[hourZhiIdx];
  const shiGanIdx = jia === "时" ? hourGanIdx : dayGanIdx;
  const shiZhiIdx = jia === "时" ? hourZhiIdx : dayZhiIdx;
  const shiZhi = DI_ZHI[shiZhiIdx];
  const xunZhi = DI_ZHI[(shiZhiIdx - shiGanIdx + 12) % 12];
  const xunShou = `甲${xunZhi}`;
  const xun = XUN[xunShou];

  // 4. 地盘：三奇六仪，阳遁顺排、阴遁逆排
  const order: PalaceNo[] = dun === "阳遁" ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [9, 8, 7, 6, 5, 4, 3, 2, 1];
  const start = order.indexOf(ju as PalaceNo);
  const diGan = {} as Record<PalaceNo, string>;
  for (let i = 0; i < 9; i++) diGan[order[(start + i) % 9]] = SAN_QI_LIU_YI[i];

  const palaceOf = (gan: string): PalaceNo => {
    const hit = ([1, 2, 3, 4, 5, 6, 7, 8, 9] as PalaceNo[]).find((p) => diGan[p] === gan);
    if (hit === undefined) throw new Error(`地盘无 ${gan}`);
    return hit;
  };

  // 5. 值符、值使（由旬首六仪所在宫决定）
  const yiPalace = palaceOf(xun.liuYi);
  const zhiFu = Object.keys(STAR_HOME).find((s) => STAR_HOME[s] === yiPalace) as string;
  const zhiShi = Object.keys(GATE_HOME).find((g) => GATE_HOME[g] === onRing(yiPalace)) as string;

  // 6. 时干落宫（值符转到这里）
  const shiGanChar = TIAN_GAN[shiGanIdx];
  const shiGan = shiGanChar === "甲" ? JIA_DUN[`甲${shiZhi}`] : shiGanChar;
  const shiPalace = palaceOf(shiGan);

  // 7. 天盘：值符星带着地盘干转到时干宫，其余星、天盘干随之转动
  const fromIdx = RING.indexOf(onRing(yiPalace));
  const toIdx = RING.indexOf(onRing(shiPalace));
  const steps = (toIdx - fromIdx + 8) % 8;
  const tianGan = {} as Record<PalaceNo, string>;
  const star = {} as Record<PalaceNo, string>;
  for (let i = 0; i < 8; i++) {
    const fromP = RING[i];
    const toP = RING[(i + steps) % 8];
    tianGan[toP] = diGan[fromP];
    star[toP] = Object.keys(STAR_HOME).find((s) => STAR_HOME[s] === fromP) as string;
  }
  // 天禽寄坤二，随天芮转；中五宫的天禽仅为惯例标注
  const qinPalace = RING[(RING.indexOf(2) + steps) % 8];
  tianGan[5] = diGan[5];

  // 8. 人盘：值使门从旬首六仪宫按时干数移动（甲不动，阴遁逆数），其余门沿环顺时针排布
  // 值使落点：阳遁顺数、阴遁逆数（按洛书宫序，含中五宫）
  const dir = dun === "阳遁" ? 1 : -1;
  const gateStart = ((yiPalace - 1 + shiGanIdx * dir) % 9 + 9) % 9 + 1;
  const gateStartIdx = RING.indexOf(onRing(gateStart as PalaceNo));
  // 转盘：八门环序固定为顺时针，不随阴阳遁反转；阴阳遁只影响值使落点与八神
  const zhiShiCycle = GATE_CYCLE.indexOf(zhiShi as (typeof GATE_CYCLE)[number]);
  const gate = {} as Record<PalaceNo, string>;
  for (let i = 0; i < 8; i++) {
    gate[RING[(gateStartIdx + i) % 8]] = GATE_CYCLE[(zhiShiCycle + i) % 8];
  }

  // 9. 神盘：八神从值符（时干）落宫起，阳遁顺排、阴遁逆排
  const deities = dun === "阳遁" ? DEITY_YANG : DEITY_YIN;
  const deityStart = RING.indexOf(onRing(shiPalace));
  const deity = {} as Record<PalaceNo, string>;
  for (let i = 0; i < 8; i++) {
    const ringIdx = (((deityStart + i * dir) % 8) + 8) % 8;
    deity[RING[ringIdx]] = deities[i];
  }

  // 10. 旬空
  const emptyPalaces = new Set<PalaceNo>(xun.kong.map((z) => BRANCH_PALACE[z]));

  // 11. 组装
  const palaces: QimenPalace[] = ([1, 2, 3, 4, 5, 6, 7, 8, 9] as PalaceNo[]).map((p) => {
    const isCenter = p === 5;
    const starName = isCenter ? "天禽" : star[p];
    return {
      palace: p,
      name: PALACE_NAME[p],
      diGan: diGan[p],
      tianGan: tianGan[p] ?? diGan[p],
      star: starName,
      lodgedStar: !isCenter && p === qinPalace ? "天禽" : null,
      gate: isCenter ? null : gate[p],
      deity: deity[p] ?? "",
      empty: emptyPalaces.has(p),
    };
  });

  return {
    solar: { year, month, day, hour, minute, second },
    dun,
    yuan,
    ju,
    jie,
    yearPillar: lunar.getYearInGanZhiExact(),
    monthPillar: lunar.getMonthInGanZhiExact(),
    dayPillar: lunar.getDayInGanZhiExact(),
    hourPillar: `${hourGan}${hourZhi}`,
    method: jia === "日" ? "日家定局" : method,
    jia,
    xunShou,
    zhiFu,
    zhiShi,
    kong: xun.kong,
    palaces,
  };
}
