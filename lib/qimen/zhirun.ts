/**
 * 置闰法（超神接气、芒种 / 大雪置闰）定局。
 *
 * 逻辑移植自 thundermeng/qimen（MIT License，Copyright (c) thundermeng），
 * 原文件 src/engines/zhirun.ts。局数表与本项目 JU_TABLE 一致。
 *
 * 与拆补法的区别：符头可以早于节气（超神）或晚于节气（接气）。
 * 超神超过 9 天、且本节或上一节为芒种或大雪时，三元周期延长为 30 天（置闰）。
 *
 * 验证：张志春《神奇之门》中注明用超神法 / 置闰法的 5 个案例，本函数局数全部与书一致。
 */

import { DI_ZHI, JU_TABLE, TIAN_GAN, type Dun } from "./tables";

/** 二十四节气顺序（从冬至起算的循环）。 */
const JIE_QI_ORDER = [
  "冬至", "小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明",
  "谷雨", "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋",
  "处暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪",
];

/** 上元符头：甲子、己卯、甲午、己酉（以六十甲子序号 0-59 判断）。 */
function isUpperYuanFuTou(gzIndex: number): boolean {
  const stem = gzIndex % 10;
  const branch = gzIndex % 12;
  return (stem === 0 || stem === 5) && (branch === 0 || branch === 3 || branch === 6 || branch === 9);
}

/** 从某个甲子序号往前找最近的上元符头，返回回溯天数。 */
function upperYuanFuTouOffset(gzIndex: number): number {
  for (let offset = 0; offset <= 60; offset++) {
    const idx = (((gzIndex - offset) % 60) + 60) % 60;
    if (isUpperYuanFuTou(idx)) return offset;
  }
  return 0;
}

export interface ZhiRunResult {
  dun: Dun;
  ju: number;
  /** 上 / 中 / 下元 */
  yuan: "上元" | "中元" | "下元";
  /** 实际生效的节气（可能是前一个或后一个节气） */
  effectiveTerm: string;
  /** 超神天数（>0 表示符头早于节气到来） */
  chaoShenDays: number;
  /** 是否触发置闰（三元周期为 30 天） */
  isZhiRun: boolean;
}

/**
 * 置闰法取局。
 *
 * @param term 当前节气（节气交节日所在的节气名）
 * @param dayGzIndex 当天的六十甲子序号（0-59）
 * @param daysSinceJieQi 距节气交节日的天数（>= 0）
 * @param nextTerm 下一个节气名
 */
export function zhiRunJu(
  term: string,
  dayGzIndex: number,
  daysSinceJieQi: number,
  nextTerm: string,
): ZhiRunResult {
  // 1. 节气交节日所在的符头，以及超神天数
  const termGz = (((dayGzIndex - daysSinceJieQi) % 60) + 60) % 60;
  const chaoShenDays = upperYuanFuTouOffset(termGz);
  const daysSinceFuTou = daysSinceJieQi + chaoShenDays;

  // 2. 是否置闰：超神 > 9 天，且本节或上一节为芒种 / 大雪
  const idx = JIE_QI_ORDER.indexOf(term);
  const prevTerm = JIE_QI_ORDER[(idx - 1 + 24) % 24];
  const isCurrentZhiRun = (term === "芒种" || term === "大雪") && chaoShenDays > 9;
  const isPrevZhiRun = (prevTerm === "芒种" || prevTerm === "大雪") && chaoShenDays > 9;
  const isZhiRun = isCurrentZhiRun || isPrevZhiRun;
  const cycleDays = isZhiRun ? 30 : 15;

  // 3. 生效节气：符头属于上一节（芒种 / 大雪）的闰周期，或已越过本节三元周期
  let effectiveTerm = term;
  let effectiveDays = daysSinceFuTou;
  if (isPrevZhiRun && !isCurrentZhiRun && daysSinceFuTou < cycleDays) {
    effectiveTerm = prevTerm;
  } else if (daysSinceFuTou >= cycleDays) {
    effectiveTerm = nextTerm;
    effectiveDays = daysSinceFuTou - cycleDays;
  }

  // 4. 三元：每元 5 天
  const entry = JU_TABLE[effectiveTerm];
  if (!entry) throw new Error(`节气 ${effectiveTerm} 无局数`);
  const dayInCycle = effectiveDays % cycleDays;
  const yuanDay = dayInCycle % 15;
  const yuanIdx = yuanDay < 5 ? 0 : yuanDay < 10 ? 1 : 2;

  return {
    dun: entry.dun,
    ju: entry.ju[yuanIdx],
    yuan: (["上元", "中元", "下元"] as const)[yuanIdx],
    effectiveTerm,
    chaoShenDays,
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
