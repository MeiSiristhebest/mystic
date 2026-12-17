import { computeQimenChart } from "@/lib/qimen/engine";
import { Lunar, Solar } from "lunar-javascript";
import rijiaRef from "../fixtures/qimen-rijia-thundermeng.json";

type Dt = { year: number; month: number; day: number; hour: number; minute: number };

/**
 * 日家与拆补（精确交节）的测试。
 *
 * - 日家：与 thundermeng/qimen（MIT）的参照结果对比：局、阴阳、元、值使门、盘面、八神、值符。
 *   参照数据只覆盖 2026 年 1–12 月的部分日期，不含冬至之后的窗口，因此冬至切换另有专项检查。
 * - 拆补：自交节瞬间换局（精确到秒，北京时间），与主流拆补口径一致；《神奇之门》szm-sport-05 为已知差异。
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

  // ── 6. 拆补：自交节瞬间换局（1998-07-07 小暑交节 15:30:25）────────────────
  // 交节前为夏至·阴遁3，交节后为小暑·阴遁2。书例 szm-sport-05（10:00 记为小暑·阴遁2）为已知差异。
  // 交节精确到秒：1998-07-07 小暑 15:30:25。在 15:30:24 与 15:30:25 之间切换，不能靠整分钟判断。
  const probe = (sec: number, min: number) => computeQimenChart({ year: 1998, month: 7, day: 7, hour: 15, minute: min, second: sec });
  const p24 = probe(24, 30);
  const p25 = probe(25, 30);
  const p26 = probe(26, 30);
  const p59 = probe(59, 29);
  check(
    "拆补 switches at exact 交节 second: 15:29:59 夏至·阴遁3, 15:30:24 夏至·阴遁3, 15:30:25 小暑·阴遁2, 15:30:26 小暑·阴遁2",
    p59.jie === "夏至" && p59.dun === "阴遁" && p59.ju === 3 &&
      p24.jie === "夏至" && p24.dun === "阴遁" && p24.ju === 3 &&
      p25.jie === "小暑" && p25.dun === "阴遁" && p25.ju === 2 &&
      p26.jie === "小暑" && p26.dun === "阴遁" && p26.ju === 2,
    `59=${p59.jie}${p59.ju} 24=${p24.jie}${p24.ju} 25=${p25.jie}${p25.ju} 26=${p26.jie}${p26.ju}`,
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

  // ── 8b. 置闰 end-to-end：统宗 1718 闰奇链经 computeQimenChart（农历→阳历）──────
  const zhiRunE2E: Array<[number, number, string, number, string]> = [
    [5, 16, "阳遁", 6, "上元"], // 闰奇上
    [5, 21, "阳遁", 3, "中元"], // 闰奇中
    [5, 26, "阳遁", 9, "下元"], // 闰奇下
    [6, 1, "阳遁", 9, "下元"], // 闰奇终
    [6, 2, "阴遁", 9, "上元"], // 夏至上
  ];
  const e2eBad: string[] = [];
  for (const [m, d, dun, ju, yuan] of zhiRunE2E) {
    const s = Lunar.fromYmd(1718, m, d).getSolar();
    const c = computeQimenChart({ year: s.getYear(), month: s.getMonth(), day: s.getDay(), hour: 12, minute: 0 }, { method: "置闰" });
    if (c.dun !== dun || c.ju !== ju || c.yuan !== yuan) e2eBad.push(`农${m}/${d}=${c.dun}${c.ju}${c.yuan}`);
  }
  check(
    `统宗 1718 闰奇链 end-to-end via computeQimenChart ${zhiRunE2E.length - e2eBad.length}/${zhiRunE2E.length}`,
    e2eBad.length === 0,
    e2eBad.join(" "),
  );

  // ── 9. 日家：冬至/夏至切换在 1900–2100 每年都成立（跨年候选节气回归）──────────
  // 切换日取自历法本身（每年实际的冬至、夏至日），而非固定日期：
  // 同一年份的冬至可能落在 12-21、12-22 或 12-23。
  const flipProbes: Array<[string, number, number]> = [];
  const solsticeDay = (y: number, from: number, name: "冬至" | "夏至") => {
    let t = Solar.fromYmd(y, from, 1).getLunar().getNextJieQi(true);
    while (t.getName() !== name) t = t.getSolar().getLunar().getNextJieQi(true);
    return t.getSolar();
  };
  for (let y = 1900; y <= 2100; y++) {
    const dong = solsticeDay(y, 12, "冬至");
    const xia = solsticeDay(y, 6, "夏至");
    // 节前一日仍是旧遁，节当日起为新遁（冬至后阳遁，夏至后阴遁）
    for (const [sol, newDun] of [[dong, "阳遁"], [xia, "阴遁"]] as const) {
      const before = sol.nextDay(-1);
      const cb = computeQimenChart({ year: before.getYear(), month: before.getMonth(), day: before.getDay(), hour: 12, minute: 0 }, { jia: "日" });
      const ca = computeQimenChart({ year: sol.getYear(), month: sol.getMonth(), day: sol.getDay(), hour: 12, minute: 0 }, { jia: "日" });
      const oldDun = newDun === "阳遁" ? "阴遁" : "阳遁";
      if (cb.dun !== oldDun) flipProbes.push([`${before.getYear()}-${before.getMonth()}-${before.getDay()} 应为${oldDun}`, 1, 0]);
      if (ca.dun !== newDun) flipProbes.push([`${sol.getYear()}-${sol.getMonth()}-${sol.getDay()} 应为${newDun}`, 1, 0]);
    }
  }
  const flipTotal = 201 * 4; // 201 年 × (冬至、夏至) × (节前、节当日)
  const flipBad = flipProbes.filter(([, bad]) => bad === 1);
  check(
    `日家 solstice flips hold every year 1900–2100 (${flipTotal - flipBad.length}/${flipTotal})`,
    flipBad.length === 0,
    flipBad.slice(0, 5).map(([l]) => l).join("; "),
  );

  return { passed, failed };
}
