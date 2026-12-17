/**
 * 日家定局：以冬至 / 夏至为起点，按六十甲子周期数定阴阳遁、局数与元。
 *
 * 逻辑移植自 thundermeng/qimen（MIT License，Copyright (c) thundermeng），
 * 原文件 src/engines/rijia.ts 中的 getRiJiaJu。日期运算改用 UTC，结果与原版一致。
 *
 * 日家与拆补、置闰的定局方式不同：日家自成一套定局，因此 jia = "日" 时
 * 局数、阴阳、元均由本函数决定（不再使用拆补 / 置闰的节气局数表）。
 */

import { Solar } from "lunar-javascript";

const DAY_MS = 86400000;

/** 2000-01-07 为甲子日（锚点）。 */
const JIA_ZI_ANCHOR_UTC = Date.UTC(2000, 0, 7);

/** 六十甲子序号（0 = 甲子）。 */
export function dayGzIndexUtc(year: number, month: number, day: number): number {
  const diff = Math.round((Date.UTC(year, month - 1, day) - JIA_ZI_ANCHOR_UTC) / DAY_MS);
  return ((diff % 60) + 60) % 60;
}

/** 节气表中的日期（只用到年月日）。 */
type JieQiDate = { getYear(): number; getMonth(): number; getDay(): number };

export type RiJiaJu = {
  ju: number;
  dun: "阳遁" | "阴遁";
  yuan: "上元" | "中元" | "下元";
  /** 定局所依据的二至节气（冬至 / 夏至）。 */
  anchor: "冬至" | "夏至";
};

/**
 * 日家定局。取该日所在的最近一个冬至或夏至（不晚于该日），
 * 按自二至起的六十日周期数 n 取局：阳遁 [1,7,4]，阴遁 [9,3,6]，元依 n % 3 为 上/中/下。
 * 甲子日若恰为周期边界之外，则 n 加 1（原版约定）。
 */
export function riJiaJu(year: number, month: number, day: number): RiJiaJu {
  const currentMs = Date.UTC(year, month - 1, day);
  const candidates: { ms: number; isDong: boolean; name: "冬至" | "夏至" }[] = [];

  const pushFrom = (table: Record<string, JieQiDate>) => {
    for (const [name, isDong] of [["冬至", true], ["夏至", false]] as const) {
      const s = table[name];
      if (s) candidates.push({ ms: Date.UTC(s.getYear(), s.getMonth() - 1, s.getDay()), isDong, name });
    }
  };

  for (const y of [year - 1, year, year + 1]) {
    pushFrom(Solar.fromYmd(y, 6, 21).getLunar().getJieQiTable() as Record<string, JieQiDate>);
  }
  pushFrom(Solar.fromYmd(year, month, day).getLunar().getJieQiTable() as Record<string, JieQiDate>);

  const valid = candidates.filter((c) => c.ms <= currentMs).sort((a, b) => b.ms - a.ms);
  if (valid.length === 0) return { ju: 1, dun: "阳遁", yuan: "上元", anchor: "冬至" };

  const nearest = valid[0]!;
  const totalDays = Math.round((currentMs - nearest.ms) / DAY_MS);
  let n = Math.floor(totalDays / 60);
  if (totalDays > 0 && dayGzIndexUtc(year, month, day) === 0 && totalDays % 60 !== 0) n += 1;

  const seq = nearest.isDong ? [1, 7, 4] : [9, 3, 6];
  const yuan = (["上元", "中元", "下元"] as const)[n % 3]!;
  return { ju: seq[n % 3]!, dun: nearest.isDong ? "阳遁" : "阴遁", yuan, anchor: nearest.name };
}
