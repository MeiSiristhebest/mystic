import { computeQimenChart, type DingJuMethod, type JiaType, type QimenChart } from "@/lib/qimen/engine";
import { Solar } from "lunar-javascript";

export interface QiMenResult {
  /** 当前节气（拆补法所用的节） */
  jieQi: string;
  /** 四柱（年 月 日 时）：年按立春、月按节、日按晚子时换日 */
  baZi: string[];
  /** 是否白昼（北京时间 06:00–18:00） */
  isDaylight: boolean;
  /** 完整盘面 */
  chart: QimenChart;
}

/** 取北京时间的年月日时分（奇门以北京时间起局，与服务器所在时区无关）。 */
function beijingParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

export class QiMenService {
  /**
   * 拆补法奇门遁甲排盘（转盘），以北京时间起局。
   * jia = "时"（默认）以当前时辰起局；jia = "日"（日家）以当日干支起局。
   */
  static getQiMen(date: Date, jia: JiaType = "时", method: DingJuMethod = "拆补"): QiMenResult {
    const t = beijingParts(date);
    // 日家自成定局，不接受 method；时家按所选定局方法（拆补 / 置闰）
    const chart = computeQimenChart(t, jia === "日" ? { jia } : { jia, method });
    // 当前节气（日家的 chart.jie 为定局的冬至/夏至锚点，不是当前节气）
    const currentJie = Solar.fromYmdHms(t.year, t.month, t.day, t.hour, t.minute, t.second).getLunar().getPrevJieQi(false).getName();  // 与拆补定局同一口径：交节瞬间（精确到秒）
    return {
      jieQi: currentJie,
      baZi: [chart.yearPillar, chart.monthPillar, chart.dayPillar, chart.hourPillar],
      isDaylight: t.hour >= 6 && t.hour < 18,
      chart,
    };
  }
}
