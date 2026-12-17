import { computeQimenChart } from "@/lib/qimen/engine";
import { Solar } from "lunar-javascript";
import rijiaRef from "../fixtures/qimen-rijia-thundermeng.json";

type Dt = { year: number; month: number; day: number; hour: number; minute: number };

/**
 * 日家与拆补（精确交节）的测试。
 *
 * - 日家：与 thundermeng/qimen（MIT）的参照结果对比：局、阴阳、元、值使门、盘面、八神、值符。
 *   参照数据只覆盖 2026 年 1–12 月的部分日期，不含冬至之后的窗口，因此冬至切换另有专项检查。
 * - 拆补：节气按日历日划分（含中气），以《神奇之门》书例校验。
 * - 八神按《烟波钓叟歌》：阳遁勾陈、朱雀，阴遁白虎、玄武。thundermeng 阳遁用白虎、玄武，
 *   比较时按 白虎→勾陈、玄武→朱雀 映射（已知约定差异）。
 */
export function testQimenRijiaSuite() {
  console.log("▶ [TEST SUITE] Qi Men 日家 (thundermeng reference, 冬至/夏至 cycle, invariants)");

  let passed = 0;
  let failed = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    if (ok) {
      console.log(`  ✓ ${name}`);
      passed++;
    } else {
      console.error(`  ✗ ${name} ${detail}`);
      failed++;
    }
  };

  // ── 3. 日家：与 thundermeng 参照对比 ─────────────────────────────────────
  const rows = (rijiaRef as any).rows as Array<{
    datetime: Dt;
    dun: string;
    ju: number;
    yuan: string;
    zhiFuStar: string;
    zhiShiDoor: string;
    palaces: Array<{ palace: number; diGan: string; tianGan: string; star: string; gate: string; deity?: string }>;
  }>;
  let jvOk = 0;
  let zsOk = 0;
  let placeOk = 0;
  let deityOk = 0;
  let deityN = 0;
  let zfBad = 0;
  const placeBad: string[] = [];
  for (const r of rows) {
    const ch = computeQimenChart(r.datetime, { jia: "日" });
    if (ch.ju === r.ju && ch.dun === r.dun && ch.yuan.replace("元", "") === r.yuan) jvOk++;
    if (ch.zhiShi === r.zhiShiDoor) zsOk++;
    let ok = true;
    if (ch.zhiFu !== r.zhiFuStar) zfBad++;
    for (const b of r.palaces) {
      const p = ch.palaces[b.palace - 1]!;
      if (p.diGan !== b.diGan || p.tianGan !== b.tianGan || p.star !== b.star || p.gate !== b.gate) ok = false;
      if (b.deity !== undefined) {
        deityN++;
        // thundermeng 阳遁用白虎/玄武；本项目阳遁用勾陈/朱雀（标准排法），按此映射比较
        const want = r.dun === "阳遁" ? (({ 白虎: "勾陈", 玄武: "朱雀" }) as Record<string, string>)[b.deity] ?? b.deity : b.deity;
        if (p.deity === want) deityOk++;
      }
    }
    if (ok) placeOk++;
    else placeBad.push(`${r.datetime.year}-${r.datetime.month}-${r.datetime.day} ${r.datetime.hour}:30`);
  }
  check(`日家 局/阴阳/元 match thundermeng ${jvOk}/${rows.length}`, jvOk === rows.length);
  check(`日家 值使门 matches thundermeng ${zsOk}/${rows.length}`, zsOk === rows.length);
  check(
    `日家 盘面 (天盘干/地盘干/星/门) matches thundermeng ${placeOk}/${rows.length}`,
    placeOk === rows.length,
    placeBad.slice(0, 3).join("; "),
  );
  check(
    `日家 八神 matches thundermeng ${deityOk}/${deityN} (阳遁 白虎/玄武 mapped to 勾陈/朱雀)`,
    deityOk === deityN,
    `${deityOk}/${deityN}`,
  );
  check(`日家 值符星 matches thundermeng ${rows.length - zfBad}/${rows.length}`, zfBad === 0);

  // ── 4. 日家：旬首取自日柱 ───────────────────────────────────────────────
  // 2026-01-31 00:30 为乙巳日，旬首甲辰（日家），时家则随时柱。
  const dj = computeQimenChart({ year: 2026, month: 1, day: 31, hour: 0, minute: 30 }, { jia: "日" });
  const sj = computeQimenChart({ year: 2026, month: 1, day: 31, hour: 0, minute: 30 });
  check(
    "日家 旬首 comes from the day pillar (乙巳日 → 甲辰)",
    dj.xunShou === "甲辰" && dj.dayPillar === "乙巳",
    `xun=${dj.xunShou} day=${dj.dayPillar}`,
  );
  const sjExplicit = computeQimenChart({ year: 2026, month: 1, day: 31, hour: 0, minute: 30 }, { jia: "时" });
  check(
    "时家 is the default: xunShou from hour pillar (no options argument)",
    JSON.stringify(sj) === JSON.stringify(sjExplicit) && sj.xunShou !== dj.xunShou,
  );

  // ── 4b. 日家：标签与参数校验 ───────────────────────────────────────────
  check(
    "日家 reports method 日家定局 and jie = 冬至 or 夏至 (the solstice that sets 局)",
    dj.method === "日家定局" && (dj.jie === "冬至" || dj.jie === "夏至"),
    `method=${dj.method} jie=${dj.jie}`,
  );
  // ── 5. 默认参数不变 ─────────────────────────────────────────────────────
  const a = computeQimenChart({ year: 2026, month: 3, day: 10, hour: 14, minute: 20 });
  const b = computeQimenChart({ year: 2026, month: 3, day: 10, hour: 14, minute: 20 }, { method: "拆补", jia: "时" });
  check("default options equal explicit 拆补 + 时家", JSON.stringify(a) === JSON.stringify(b));

  // ── 6. 拆补：节气按日历日划分（《神奇之门》书例 szm-sport-05 校验）────────
  // 1998-07-07 小暑交节为 15:30，书例 10:00 仍记为小暑·阴遁 2 局（中元）。
  const sportCase = computeQimenChart({ year: 1998, month: 7, day: 7, hour: 10, minute: 0 });
  check(
    "拆补 uses calendar-day 节: 1998-07-07 10:00 is 小暑 阴遁 2 (book szm-sport-05), before 15:30 交节",
    sportCase.jie === "小暑" && sportCase.dun === "阴遁" && sportCase.ju === 2,
    `jie=${sportCase.jie} ${sportCase.dun}${sportCase.ju}`,
  );

  // ── 7. 日家：冬至之后切换为阳遁（修复：冬至候选节气跨年）─────────────────
  const beforeZhi = computeQimenChart({ year: 2026, month: 12, day: 20, hour: 12, minute: 0 }, { jia: "日" });
  const afterZhi = computeQimenChart({ year: 2026, month: 12, day: 22, hour: 12, minute: 0 }, { jia: "日" });
  check(
    "日家 flips to 阳遁 after 冬至 2026 (12-20 阴, 12-22 阳)",
    beforeZhi.dun === "阴遁" && afterZhi.dun === "阳遁",
    `12-20=${beforeZhi.dun} 12-22=${afterZhi.dun}`,
  );

  // ── 8. 八神：阳遁勾陈/朱雀，阴遁白虎/玄武（《烟波钓叟歌》）──────────────────
  const yinChart = computeQimenChart({ year: 2026, month: 7, day: 10, hour: 10, minute: 0 });
  const deitiesYin = yinChart.palaces.map((p) => p.deity);
  check(
    "阴遁八神 uses 白虎/玄武 (not 勾陈/朱雀)",
    yinChart.dun === "阴遁" && deitiesYin.includes("白虎") && deitiesYin.includes("玄武") && !deitiesYin.includes("勾陈") && !deitiesYin.includes("朱雀"),
    deitiesYin.join(","),
  );
  const yangChart = computeQimenChart({ year: 2026, month: 1, day: 10, hour: 10, minute: 0 });
  const deitiesYang = yangChart.palaces.map((p) => p.deity);
  check(
    "阳遁八神 uses 勾陈/朱雀 (not 白虎/玄武)",
    yangChart.dun === "阳遁" && deitiesYang.includes("勾陈") && deitiesYang.includes("朱雀") && !deitiesYang.includes("白虎") && !deitiesYang.includes("玄武"),
    deitiesYang.join(","),
  );

  // ── 9. 日家：冬至/夏至切换在 1900–2100 每年都成立（跨年候选节气回归）──────────
  const crossBad: string[] = [];
  let crossN = 0;
  for (let y = 1900; y <= 2100; y++) {
    const probes: Array<[number, number, string]> = [
      [6, 20, "阳遁"],
      [6, 22, "阴遁"],
      [12, 20, "阴遁"],
      [12, 22, "阳遁"],
    ];
    for (const [m, d, want] of probes) {
      crossN++;
      const ch = computeQimenChart({ year: y, month: m, day: d, hour: 12, minute: 0 }, { jia: "日" });
      if (ch.dun !== want) crossBad.push(`${y}-${m}-${d}=${ch.dun}`);
    }
  }
  check(
    `日家 solstice flips hold every year 1900–2100 (${crossN - crossBad.length}/${crossN})`,
    crossBad.length === 0,
    crossBad.slice(0, 5).join(" "),
  );

  return { passed, failed };
}
