/**
 * 奇门遁甲拆补法排盘所用的基础表。
 *
 * 这些是历法与八卦方位的常识表（天干地支、洛书九宫、节气局数等），
 * 不含任何解读文字。局数表依据张志春《神奇之门》（拆补法，上中下三元）。
 */

export const TIAN_GAN = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
export const DI_ZHI = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;

export type TianGan = (typeof TIAN_GAN)[number];
export type DiZhi = (typeof DI_ZHI)[number];
export type PalaceNo = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type Dun = "阳遁" | "阴遁";
export type Yuan = "上元" | "中元" | "下元";

/** 九宫名称（洛书编号 1-9）。 */
export const PALACE_NAME: Record<PalaceNo, string> = {
  1: "坎", 2: "坤", 3: "震", 4: "巽", 5: "中", 6: "乾", 7: "兑", 8: "艮", 9: "离",
};

/** 八门本宫（死门寄坤二，中五宫无门）。 */
export const GATE_HOME: Record<string, PalaceNo> = {
  休: 1, 生: 8, 伤: 3, 杜: 4, 景: 9, 死: 2, 惊: 7, 开: 6,
};

/** 九星本宫（天禽在中五宫，随天芮寄坤二）。 */
export const STAR_HOME: Record<string, PalaceNo> = {
  天蓬: 1, 天芮: 2, 天冲: 3, 天辅: 4, 天禽: 5, 天心: 6, 天柱: 7, 天任: 8, 天英: 9,
};

/** 八门、九星在环上的顺序（顺时针，跳过中五宫）。 */
export const RING: PalaceNo[] = [1, 8, 3, 4, 9, 2, 7, 6];

/** 八门环上的循环（与 RING 的本宫位置一一对应）。 */
export const GATE_CYCLE = ["休", "生", "伤", "杜", "景", "死", "惊", "开"] as const;

/** 三奇六仪，阳遁、阴遁皆按此顺序在地盘排布。 */
export const SAN_QI_LIU_YI = ["戊", "己", "庚", "辛", "壬", "癸", "丁", "丙", "乙"] as const;

/** 甲遁于六仪之下：甲子戊、甲戌己、甲申庚、甲午辛、甲辰壬、甲寅癸。 */
export const JIA_DUN: Record<string, string> = {
  甲子: "戊", 甲戌: "己", 甲申: "庚", 甲午: "辛", 甲辰: "壬", 甲寅: "癸",
};

/**
 * 八神（《烟波钓叟歌》）：阳遁顺排用勾陈、朱雀；阴遁逆排用白虎、玄武。
 * 注：thundermeng 参照数据的阳遁行用白虎、玄武，为其约定，与此不同（测试中已标注）。
 */
export const DEITY_YANG = ["值符", "螣蛇", "太阴", "六合", "勾陈", "朱雀", "九地", "九天"] as const;
export const DEITY_YIN = ["值符", "螣蛇", "太阴", "六合", "白虎", "玄武", "九地", "九天"] as const;

/** 旬首（甲X）→ 六仪、旬空（空亡地支）。 */
export const XUN: Record<string, { liuYi: string; kong: [DiZhi, DiZhi] }> = {
  甲子: { liuYi: "戊", kong: ["戌", "亥"] },
  甲戌: { liuYi: "己", kong: ["申", "酉"] },
  甲申: { liuYi: "庚", kong: ["午", "未"] },
  甲午: { liuYi: "辛", kong: ["辰", "巳"] },
  甲辰: { liuYi: "壬", kong: ["寅", "卯"] },
  甲寅: { liuYi: "癸", kong: ["子", "丑"] },
};

/** 地支所在宫位（空亡判定用）。戌、亥均属乾六宫。 */
export const BRANCH_PALACE: Record<DiZhi, PalaceNo> = {
  子: 1, 丑: 8, 寅: 8, 卯: 3, 辰: 4, 巳: 4, 午: 9, 未: 2, 申: 2, 酉: 7, 戌: 6, 亥: 6,
};

/**
 * 拆补法局数表：节气 → [上元, 中元, 下元] 局数。
 * 阳遁：冬至至芒种；阴遁：夏至至大雪。
 */
export const JU_TABLE: Record<string, { dun: Dun; ju: [number, number, number] }> = {
  冬至: { dun: "阳遁", ju: [1, 7, 4] },
  小寒: { dun: "阳遁", ju: [2, 8, 5] },
  大寒: { dun: "阳遁", ju: [3, 9, 6] },
  立春: { dun: "阳遁", ju: [8, 5, 2] },
  雨水: { dun: "阳遁", ju: [9, 6, 3] },
  惊蛰: { dun: "阳遁", ju: [1, 7, 4] },
  春分: { dun: "阳遁", ju: [3, 9, 6] },
  清明: { dun: "阳遁", ju: [4, 1, 7] },
  谷雨: { dun: "阳遁", ju: [5, 2, 8] },
  立夏: { dun: "阳遁", ju: [4, 1, 7] },
  小满: { dun: "阳遁", ju: [5, 2, 8] },
  芒种: { dun: "阳遁", ju: [6, 3, 9] },
  夏至: { dun: "阴遁", ju: [9, 3, 6] },
  小暑: { dun: "阴遁", ju: [8, 2, 5] },
  大暑: { dun: "阴遁", ju: [7, 1, 4] },
  立秋: { dun: "阴遁", ju: [2, 5, 8] },
  处暑: { dun: "阴遁", ju: [1, 4, 7] },
  白露: { dun: "阴遁", ju: [9, 3, 6] },
  秋分: { dun: "阴遁", ju: [7, 1, 4] },
  寒露: { dun: "阴遁", ju: [6, 9, 3] },
  霜降: { dun: "阴遁", ju: [5, 8, 2] },
  立冬: { dun: "阴遁", ju: [6, 9, 3] },
  小雪: { dun: "阴遁", ju: [5, 8, 2] },
  大雪: { dun: "阴遁", ju: [4, 7, 1] },
};
