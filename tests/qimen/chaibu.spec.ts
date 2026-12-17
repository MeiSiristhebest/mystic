import { computeQimenChart } from "@/lib/qimen/engine";
import { QiMenService } from "@/lib/services/qimenService";
import { Solar } from "lunar-javascript";
import qimenBookCases from "../fixtures/qimen-book-cases.json";

type Dt = { year: number; month: number; day: number; hour: number; minute: number };

export function testQimenSuite() {
  console.log("▶ [TEST SUITE] Qi Men Dun Jia, 拆补法 (book cases, invariants, 23:00 day rule)");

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

  // ── 1. 书中案例：局数、阴阳遁、值符、值使 ───────────────────────────────
  // 已知差异（不改逻辑）：szm-sport-05 书例按整日记为小暑，本引擎按交节瞬间（1998-07-07 15:30）换局，
  // 10:00 属夏至·阴遁3。主流拆补（交节起算）为准，书例单独列出。
  const KNOWN_BOOK_DIFF = new Set(["szm-sport-05"]);
  let bookOk = 0;
  const bookBad: string[] = [];
  let bookKnown = 0;
  for (const c of qimenBookCases.cases) {
    if (KNOWN_BOOK_DIFF.has(c.id)) { bookKnown++; continue; }
    const ch = computeQimenChart(c.datetime as Dt);
    const good =
      ch.dun === c.dunType &&
      ch.ju === c.juNumber &&
      (!("zhiFu" in c) || ch.zhiFu === (c as any).zhiFu) &&
      (!("zhiShi" in c) || ch.zhiShi === (c as any).zhiShi);
    if (good) bookOk++;
    else bookBad.push(`${c.id}: got ${ch.dun}${ch.ju} ${ch.zhiFu}/${ch.zhiShi}`);
  }
  check(
    `book cases ${bookOk}/${qimenBookCases.cases.length - bookKnown} match (dun, ju, 值符, 值使); ${bookKnown} known difference (szm-sport-05, 交节 15:30)`,
    bookBad.length === 0,
    bookBad.join("; "),
  );

  // ── 1a. 已知差异案例的当前口径（交节瞬间）：固定期望，不与书例比较 ─────────
  // szm-sport-05 按交节 15:30:25 换局，10:00 为夏至·阴遁3（书例记为小暑·阴遁2）。
  {
    const sp = computeQimenChart({ year: 1998, month: 7, day: 7, hour: 10, minute: 0 });
    const spZf = sp.palaces.find((p) => p.deity === "值符")!.palace;
    const spZs = sp.palaces.find((p) => p.gate === sp.zhiShi)!.palace;
    check(
      "szm-sport-05 current method pinned: 夏至 阴遁3, 值符 天芮 落九宫, 值使 死 落四宫",
      sp.jie === "夏至" && sp.dun === "阴遁" && sp.ju === 3 && sp.zhiFu === "天芮" && sp.zhiShi === "死" && spZf === 9 && spZs === 4,
      `jie=${sp.jie} ${sp.dun}${sp.ju} ${sp.zhiFu}@${spZf} ${sp.zhiShi}@${spZs}`,
    );
  }

  // ── 1b. 书中落宫：值符（天禽随天芮寄宫）与值使门 ────────────────────────
  // 书中 szm-marriage-04 的值使记在中五宫（六仪所在宫），本引擎按寄坤二记法，
  // 两者指同一个门，因此单独列为记法约定，不计入失败。
  const CENTER_CONVENTION = new Set(["szm-marriage-04"]);
  let zfOk = 0, zfN = 0, zsOk = 0, zsN = 0;
  const landingBad: string[] = [];
  for (const c of qimenBookCases.cases) {
    const ch = computeQimenChart(c.datetime as Dt);
    const s = c as any;
    if (KNOWN_BOOK_DIFF.has(c.id)) continue; // pinned separately below
    if (s.zhiFuPalace != null) {
      zfN++;
      const at = ch.palaces.find((p) => p.deity === "值符")!.palace;
      if (at === s.zhiFuPalace) zfOk++; else landingBad.push(`${c.id} 值符 ${at}/${s.zhiFuPalace}`);
    }
    if (s.zhiShiPalace != null && !CENTER_CONVENTION.has(c.id)) {
      zsN++;
      const at = ch.palaces.find((p) => p.gate === ch.zhiShi)!.palace;
      if (at === s.zhiShiPalace) zsOk++; else landingBad.push(`${c.id} 值使 ${at}/${s.zhiShiPalace}`);
    }
  }
  // szm-marriage-01 records no landing palaces in the book, so it is not counted.
  check(
    `book 值符 landing ${zfOk}/${zfN}, 值使 landing ${zsOk}/${zsN} (cases that record palaces; szm-marriage-01 has none; szm-marriage-04 center convention excluded)`,
    landingBad.length === 0,
    landingBad.join("; "),
  );

  // ── 2. 每个盘面的结构不变量（2026 全年整点） ─────────────────────────────
  let structOk = true;
  let gateRingBad = "";
  let hourPillarOk = true;
  let firstStructBad = "";
  let firstHourBad = "";
    for (let d = 0; d < 365; d++) {
    for (let h = 0; h < 24; h++) {
      const s = Solar.fromYmdHms(2026, 1, 1, h, 30, 0).nextDay(d);
      const dt = { year: s.getYear(), month: s.getMonth(), day: s.getDay(), hour: h, minute: 30 };
      const ch = computeQimenChart(dt);
      const palaces = ch.palaces;
      const diSet = new Set(palaces.map((p) => p.diGan));
      const gates = palaces.filter((p) => p.gate).map((p) => p.gate);
      const deities = palaces.filter((p) => p.deity).map((p) => p.deity);
      const STAR_NAMES = ["天蓬", "天芮", "天冲", "天辅", "天禽", "天心", "天柱", "天任", "天英"];
      const stars = palaces.map((p) => p.star);
      // 每宫星名都必须是合法星名，且九星各出现一次
      const starsOk =
        stars.every((x) => typeof x === "string" && STAR_NAMES.includes(x)) &&
        STAR_NAMES.every((name) => stars.filter((x) => x === name).length === 1);
      const ok =
        palaces.length === 9 &&
        diSet.size === 9 &&
        new Set(gates).size === 8 &&
        gates.length === 8 &&
        new Set(deities).size === 8 &&
        starsOk &&
        // 旬空为两个地支；戌亥同属乾六宫，故空宫为 1 或 2 个
        [1, 2].includes(palaces.filter((p) => p.empty).length) &&
        ch.palaces[4].gate === null;
      // 八门环序：不论阴阳遁，沿顺时针八门依次为 休生伤杜景死惊开
      const ringOrder = [1, 8, 3, 4, 9, 2, 7, 6];
      const gateSeq = ["休", "生", "伤", "杜", "景", "死", "惊", "开"];
      const gateRingOk = ringOrder.every((pal, i) => {
        const g = ch.palaces[pal - 1].gate;
        return g === gateSeq[(gateSeq.indexOf(ch.palaces[ringOrder[0] - 1].gate!) + i) % 8];
      });
      if (!gateRingOk && gateRingBad === "") gateRingBad = `${s.toYmd()} ${h}:30 dun=${ch.dun}`;
      const ok2 = ok && gateRingOk;
      if (!ok2 && structOk) {
        structOk = false;
        firstStructBad = `${s.toYmd()} ${h}:30`;
      }

      // 时柱与历法时柱一致（五鼠遁，晚子时）
      const lunarHour = s.getLunar();
      const hourFromLunar = lunarHour.getTimeGan() + lunarHour.getTimeZhi();
      if (ch.hourPillar !== hourFromLunar && hourPillarOk) {
        hourPillarOk = false;
        firstHourBad = `${s.toYmd()} ${h}:30 ours=${ch.hourPillar} lunar=${hourFromLunar}`;
      }
    }
  }
  check("every 2026 hourly chart has 9 palaces, 9 distinct 地盘 stems, 8 gates, 8 deities, 9 stars, 1-2 empty", structOk, firstStructBad);
  check("gates run clockwise 休生伤杜景死惊开 in both 阴遁 and 阳遁 (转盘)", gateRingBad === "", gateRingBad);
  check("hour pillar matches calendar hour pillar for all 2026 hours", hourPillarOk, firstHourBad);

  // ── 3. 23:00 换日：晚子时，日柱取次日 ───────────────────────────────────
  const at2259 = computeQimenChart({ year: 2026, month: 1, day: 3, hour: 22, minute: 59 });
  const at2300 = computeQimenChart({ year: 2026, month: 1, day: 3, hour: 23, minute: 0 });
  check(
    "23:00 starts the next day pillar (22:59 丁丑, 23:00 戊寅)",
    at2259.dayPillar === "丁丑" && at2300.dayPillar === "戊寅",
    `got ${at2259.dayPillar} / ${at2300.dayPillar}`,
  );

  // ── 4. 旬空：戌属乾六宫 ─────────────────────────────────────────────────
  let wuCount = 0;
  let wuBad = "";
  for (let d = 0; d < 365; d++) {
    for (let h = 0; h < 24; h++) {
      const s = Solar.fromYmdHms(2026, 1, 1, h, 30, 0).nextDay(d);
      const ch = computeQimenChart({ year: s.getYear(), month: s.getMonth(), day: s.getDay(), hour: h, minute: 30 });
      if (ch.kong.includes("戌")) {
        wuCount++;
        if (!ch.palaces[5].empty && !wuBad) wuBad = `${s.toYmd()} ${h}:30`;
      }
    }
  }
  check(
    `when 戌 is empty (${wuCount} hours in 2026), 乾六宫 is marked empty`,
    wuCount > 0 && wuBad === "",
    wuBad,
  );

  // ── 5. 服务层：北京时间起局 ─────────────────────────────────────────────
  // UTC 15:00 = 北京时间 2026-01-03 23:00，按晚子时换日取次日戊寅
  const svc = QiMenService.getQiMen(new Date("2026-01-03T15:00:00Z"));
  check(
    "QiMenService uses Beijing time (UTC 15:00 = 23:00 Beijing, day 戊寅)",
    svc.chart.solar.hour === 23 && svc.chart.dayPillar === "戊寅" && svc.baZi.length === 4,
    `hour=${svc.chart.solar.hour} day=${svc.chart.dayPillar} baZi=${svc.baZi.join(" ")}`,
  );

  return { passed, failed };
}
