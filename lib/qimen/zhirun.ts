/**
 * 置闰法（超神接气、芒种 / 大雪置闰）定局。
 *
 * 依据《奇门遁甲统宗》卷一“超神接气”“置闰法”原文：
 * - 上元符头为甲子、甲午、己卯、己酉。相邻符头相距 15 天，故符头是一条 15 日周期的格点。
 * - 每个节气的三元（上中下，各 5 日）从其符头起算。节气交节早于符头为接气，符头早于交节为超神。
 * - 超神天数（交节日距其前一符头的天数，0–14）数到二至为 9（含首尾）时须置闰：
 *   置闰只在芒种、大雪之后、二至之前，以前一节（芒种 / 大雪）的三元在 15 日内重复（闰奇），
 *   闰奇之后二至才从其符头起定上元。
 *   统宗原例：康熙五十七年 五月十六甲子超神（五月二十四壬申交夏至），以芒种闰奇上、中、下元
 *   定五月十六、二十一、二十六，六月初二己卯（即甲子后 15 日）始为夏至上元。
 *
 * 实现上，每个相关节气 X 的生效起点为 S_X = 交节日 − 偏移，偏移取 15 日周期中最接近的代表值（−6 至 8）；
 * 二至且偏移恰为 8 时置闰，偏移改为 −7（即起点后移 15 日）。当天取 S_X ≤ 当天 的节气中起点最晚者，
 * 三元 = ((当天 − S_X) mod 15) / 5。
 *
 * 与拆补法的区别：节气切换随符头（15 日格点）而非交节日。
 *
 * 不做的事：本模块不使用现代节气换算以外的任何数据；超神阈值与二至范围按统宗取值。
 * 权威依据：《奇门遁甲统宗》卷一。《神奇之门》（张志春）的 job-03、law-02 与统宗在冬至超神 8 日的处理相反，
 * 本实现以统宗为准，这两例在测试中标为已知差异（见 tests/qimen/zhirun-rijia.spec.ts）。
 */

import { DI_ZHI, JU_TABLE, TIAN_GAN, type Dun } from "./tables";

/** 置闰的超神阈值：超神天数（交节日减符头，不含首日）≥ 8，即统宗所谓“数到二至为 9”。 */
/** 二至置闰的超神下限：超神 ≥ 8（统宗“数到二至为 9”，含首尾）。 */
export const ZHIRUN_THRESHOLD = 8;

/** 二至：置闰只在二至之前发生。 */
const ER_ZHI = new Set(["夏至", "冬至"]);

/** 上元符头：甲子、己卯、甲午、己酉（以六十甲子序号 0-59 判断）。 */
function isUpperYuanFuTou(gzIndex: number): boolean {
  const stem = gzIndex % 10;
  const branch = gzIndex % 12;
  return (stem === 0 || stem === 5) && (branch === 0 || branch === 3 || branch === 6 || branch === 9);
}

/** 交节日 gz 往前（含当日）数到最近的上元符头的天数，0–14。 */
export function upperYuanFuTouBack(gzIndex: number): number {
  for (let offset = 0; offset < 15; offset++) {
    const idx = (((gzIndex - offset) % 60) + 60) % 60;
    if (isUpperYuanFuTou(idx)) return offset;
  }
  throw new Error("上元符头必在 15 日内出现");
}

export interface ZhiRunInput {
  /** 当天所在节气（最近一个交节的节气，含中气） */
  term: string;
  /** 上一个节气（term 之前一个） */
  prevTerm: string;
  /** 下一个节气（term 之后一个） */
  nextTerm: string;
  /** 当天六十甲子序号（0 = 甲子） */
  dayGzIndex: number;
  /** term 交节日至当天的天数（>= 0） */
  daysSinceTerm: number;
  /** prevTerm 交节日至 term 交节日的天数 */
  daysPrevToTerm: number;
  /** term 交节日至 nextTerm 交节日的天数 */
  daysTermToNext: number;
}

export interface ZhiRunResult {
  dun: Dun;
  ju: number;
  /** 上 / 中 / 下元 */
  yuan: "上元" | "中元" | "下元";
  /** 实际生效的节气（可能是前一个或后一个节气） */
  effectiveTerm: string;
  /** 生效节气的超神天数（0–14；>0 表示符头早于交节） */
  chaoShenDays: number;
  /** 是否处于置闰期间（闰奇 或 闰后的二至） */
  isZhiRun: boolean;
}

interface Candidate {
  name: string;
  /** 生效起点相对当天的偏移（<= 0 表示已生效） */
  startRel: number;
  backDays: number;
  zhiRun: boolean;
}

function candidateOf(name: string, relDay: number, gzOfDay: number): Candidate {
  const gz = (((gzOfDay + relDay) % 60) + 60) % 60;
  const raw = upperYuanFuTouBack(gz); // 0-14：交节日往前到上元符头的天数
  const isErZhi = ER_ZHI.has(name);
  // 非二至：超神至多 10 日（统宗“他节虽超至十日，不可置闰”），超过则取接气的代表值。
  // 二至：超神 8–10 日即置闰（统宗“数到二至为 9”），符头后移一个周期（偏移 −7 至 −5）。
  const offset = raw <= 10 ? raw : raw - 15;
  const zhiRun = isErZhi && raw >= ZHIRUN_THRESHOLD && raw <= 10;
  const effOffset = zhiRun ? raw - 15 : offset;
  return {
    name,
    startRel: relDay - effOffset,
    backDays: zhiRun ? raw : offset,
    zhiRun,
  };
}

/**
 * 置闰法取局。
 *
 * 当天的节气与前后两节共同决定生效节气：取生效起点不晚于当天、且起点最晚者。
 */
export function zhiRunJu(input: ZhiRunInput): ZhiRunResult {
  const { term, prevTerm, nextTerm, dayGzIndex, daysSinceTerm, daysPrevToTerm, daysTermToNext } = input;

  const cands: Candidate[] = [
    candidateOf(prevTerm, -(daysSinceTerm + daysPrevToTerm), dayGzIndex),
    candidateOf(term, -daysSinceTerm, dayGzIndex),
    candidateOf(nextTerm, daysTermToNext - daysSinceTerm, dayGzIndex),
  ];

  // 符头不重复使用（统宗“接气乃换正授”）：后一节的起点至少晚于前一节 15 日。
  // 闰后的夏至占用了其符头，小暑不能再以同一符头起算，只能顺延到下一个符头。
  cands[1].startRel = Math.max(cands[1].startRel, cands[0].startRel + 15);
  cands[2].startRel = Math.max(cands[2].startRel, cands[1].startRel + 15);

  // 生效者：起点 <= 0（已生效），且起点最晚
  let eff: Candidate | undefined;
  for (const c of cands) {
    if (c.startRel <= 0 && (eff === undefined || c.startRel > eff.startRel)) eff = c;
  }
  if (!eff) throw new Error("置闰法：没有生效节气");

  const entry = JU_TABLE[eff.name];
  if (!entry) throw new Error(`节气 ${eff.name} 无局数`);

  // 三元：符头起算，每元 5 日，15 日一循环（闰奇即同一节气的 15 日重复）
  const dayInCycle = ((-eff.startRel) % 15 + 15) % 15;
  const yuanIdx = Math.floor(dayInCycle / 5);

  // 置闰期间：生效的是前一节（芒种 / 大雪）的闰奇
  const ZR_PREV: Record<string, string> = { 夏至: "芒种", 冬至: "大雪" };
  // 仅闰奇日为真：前一节的 15 日之后（符头 + 15 起）且其后节为置闰的二至。
  const dayRel = -eff.startRel;
  const isZhiRun = dayRel >= 15 && cands.some((c) => c.zhiRun && ZR_PREV[c.name] === eff.name);

  return {
    dun: entry.dun,
    ju: entry.ju[yuanIdx],
    yuan: (["上元", "中元", "下元"] as const)[yuanIdx],
    effectiveTerm: eff.name,
    chaoShenDays: eff.backDays,
    isZhiRun,
  };
}

/** 日干支在六十甲子中的序号（0 = 甲子）。 */
export function gzIndexOf(gan: string, zhi: string): number {
  const g = TIAN_GAN.indexOf(gan as (typeof TIAN_GAN)[number]);
  const z = DI_ZHI.indexOf(zhi as (typeof DI_ZHI)[number]);
  for (let n = 0; n < 60; n++) {
    if (n % 10 === g && n % 12 === z) return n;
  }
  throw new Error(`无效干支 ${gan}${zhi}`);
}
