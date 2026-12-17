import { computeQimenChart } from "@/lib/qimen/engine";
import { gzIndexOf, zhiRunJu } from "@/lib/qimen/zhirun";
import { Solar } from "lunar-javascript";
import qimenBookCases from "../fixtures/qimen-book-cases.json";
import rijiaRef from "../fixtures/qimen-rijia-thundermeng.json";

type Dt = { year: number; month: number; day: number; hour: number; minute: number };

/**
 * 置闰法与日家的测试。
 *
 * - 置闰：以《奇门遁甲统宗》卷一为准。统宗 1718 闰奇链须全部吻合。
 *   《神奇之门》书例中 job-03、law-02 与统宗相反（已知差异，不按其修改），其余 3 例须吻合。
 * - 日家：与 thundermeng/qimen（MIT）的日家结果对比。局、阴阳、元、值使门全部吻合；
 *   盘面（天盘干、地盘干、九星、八门、值符）在值符不落中五宫时吻合。
 *   八神：本项目阳遁用勾陈、朱雀，阴遁用白虎、玄武（《烟波钓叟歌》）；thundermeng 阳遁用白虎、玄武，
 *   比较时按映射处理（见 rijia.spec.ts）。
 */
export function testQimenZhiRunRiJiaSuite() {
  console.log("▶ [TEST SUITE] Qi Men 置闰法 and 日家 (book cases, thundermeng reference, invariants)");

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

  // ── 1a. 置闰：《奇门遁甲统宗》卷一 康熙五十七年 闰奇链（必须全部吻合） ──────
  // 以五月十六甲子为锚点（offset 0）。芒种交节 offset −7，夏至交节 offset +8（壬申）。
  // 统宗原文：五月初一芒种上、初六中、十一下；十六甲子超神九日→芒种闰奇上，
  // 二十一己巳闰奇中，二十六甲戌闰奇下，六月初一戊寅闰奇终，六月初二己卯夏至上。
  const gzOf = (off: number) => (((gzIndexOf("甲", "子") + off) % 60) + 60) % 60;
  const termAt = (off: number) => {
    if (off < -7) return { term: "小满", prev: "谷雨", next: "芒种", daysSince: off + 22 };
    if (off < 8) return { term: "芒种", prev: "小满", next: "夏至", daysSince: off + 7 };
    return { term: "夏至", prev: "芒种", next: "小暑", daysSince: off - 8 };
  };
  const tongZong1718: Array<[number, string, string, number]> = [
    // [offset, label, 阴阳遁, 局]
    [-15, "五月初一 芒种上", "阳遁", 6],
    [-10, "五月初六 芒种中", "阳遁", 3],
    [-5, "五月十一 芒种下", "阳遁", 9],
    [0, "五月十六甲子 闰奇上", "阳遁", 6],
    [5, "五月二十一己巳 闰奇中", "阳遁", 3],
    [10, "五月二十六甲戌 闰奇下", "阳遁", 9],
    [14, "六月初一戊寅 闰奇终", "阳遁", 9],
    [15, "六月初二己卯 夏至上", "阴遁", 9],
  ];
  const tzBad: string[] = [];
  for (const [off, label, dun, ju] of tongZong1718) {
    const t = termAt(off);
    const r = zhiRunJu({
      term: t.term,
      prevTerm: t.prev,
      nextTerm: t.next,
      dayGzIndex: gzOf(off),
      daysSinceTerm: t.daysSince,
      daysPrevToTerm: 15,
      daysTermToNext: 15,
    });
    if (r.dun !== dun || r.ju !== ju) tzBad.push(`${label}: got ${r.dun}${r.ju} want ${dun}${ju}`);
  }
  check(
    `统宗 1718 闰奇链 (五月初一 → 六月初二) 8/8 局数吻合`,
    tzBad.length === 0,
    tzBad.join("; "),
  );

  // 闰后符头不重用（统宗“接气乃换正授”）：闰后的夏至占用 5/31 符头，小暑须从 6/15（符头 +15）起算。
  const after = (off: number) => {
    const t = termAt(off);
    return zhiRunJu({ term: t.term, prevTerm: t.prev, nextTerm: t.next, dayGzIndex: gzOf(off), daysSinceTerm: t.daysSince, daysPrevToTerm: 15, daysTermToNext: 15 });
  };
  const jieOk = after(29).effectiveTerm === "夏至" && after(30).effectiveTerm === "小暑";
  check("闰后符头不重用：6/14 仍为夏至，6/15 起为小暑", jieOk);

  // ── 1b. 《神奇之门》书例（参考，非权威） ───────────────────────────────────
  // 以统宗为准。job-03、law-02 为冬至超神 8 日：统宗置闰，《神奇之门》不置闰，故按统宗这两例不应吻合。
  // 其余 3 例（marriage-02、lost-01、health-01）须吻合。
  // 统宗模型对这两例的输出（钉住，防止无意改动）。书例为另一结果：job-03 阳2 天柱/惊，law-02 阳1 天蓬/休。
  const KNOWN_TONGZONG_CONFLICT: Record<string, { dun: string; ju: number; zhiFu: string; zhiShi: string }> = {
    "szm-job-03": { dun: "阳遁", ju: 1, zhiFu: "天心", zhiShi: "开" },
    "szm-law-02": { dun: "阴遁", ju: 4, zhiFu: "天辅", zhiShi: "杜" },
  };
  const conflictIds = Object.keys(KNOWN_TONGZONG_CONFLICT);
  const excluded = qimenBookCases.excluded as Array<{
    id: string;
    datetime: Dt;
    dunType: string;
    juNumber: number;
    zhiFu?: string;
    zhiShi?: string;
  }>;
  const zrBad: string[] = [];
  const zrUnexpectedMatch: string[] = [];
  for (const c of excluded) {
    const ch = computeQimenChart(c.datetime, { method: "置闰" });
    const ok =
      ch.dun === c.dunType &&
      ch.ju === c.juNumber &&
      (c.zhiFu === undefined || ch.zhiFu === c.zhiFu) &&
      (c.zhiShi === undefined || ch.zhiShi === c.zhiShi);
    const pin = KNOWN_TONGZONG_CONFLICT[c.id];
    if (pin) {
      const pinned = ch.dun === pin.dun && ch.ju === pin.ju && ch.zhiFu === pin.zhiFu && ch.zhiShi === pin.zhiShi;
      if (!pinned) zrUnexpectedMatch.push(`${c.id}: got ${ch.dun}${ch.ju} ${ch.zhiFu}/${ch.zhiShi} want pinned ${pin.dun}${pin.ju} ${pin.zhiFu}/${pin.zhiShi}`);
      if (ok) zrUnexpectedMatch.push(`${c.id}: now matches book (口径已变，须重新审视)`);
    } else if (!ok) {
      zrBad.push(`${c.id}: got ${ch.dun}${ch.ju} ${ch.zhiFu}/${ch.zhiShi} want ${c.dunType}${c.juNumber} ${c.zhiFu}/${c.zhiShi}`);
    }
  }
  check(
    `神奇之门 书例（参考）：${excluded.length - conflictIds.length}/${excluded.length - conflictIds.length} 非冲突例吻合；job-03、law-02 为已知差异，按统宗模型钉住局与值符值使`,
    zrBad.length === 0,
    zrBad.join("; "),
  );
  check(
    `已知差异例：统宗模型输出与钉住值一致，且未吻合书例`,
    zrUnexpectedMatch.length === 0,
    zrUnexpectedMatch.join("; "),
  );

  // 同一批书例若用拆补法，应当不全部吻合——说明两种定局确实不同。
  let zrOn29 = 0;
  for (const c of qimenBookCases.cases) {
    const ch = computeQimenChart(c.datetime as Dt, { method: "置闰" });
    if (ch.dun === c.dunType && ch.ju === c.juNumber) zrOn29++;
  }
  check(
    `置闰 is a different method from 拆补: matches ${zrOn29}/${qimenBookCases.cases.length} 拆补 book cases (not all)`,
    zrOn29 < qimenBookCases.cases.length,
  );

  // ── 2. 置闰：2026 全年每小时（:30）无异常，九宫完整 ─────────────────────
  let zrInvalid = 0;
  for (let d = 0; d < 365; d++) {
    for (let h = 0; h < 24; h++) {
      const s = Solar.fromYmdHms(2026, 1, 1, h, 30, 0).nextDay(d);
      const ch = computeQimenChart(
        { year: s.getYear(), month: s.getMonth(), day: s.getDay(), hour: h, minute: 30 },
        { method: "置闰" },
      );
      const nine = ch.palaces.length === 9 && new Set(ch.palaces.map((p) => p.diGan)).size === 9;
      if (!nine || ch.ju < 1 || ch.ju > 9) zrInvalid++;
    }
  }
  check("置闰 2026 hourly charts (:30): 9 palaces, 9 distinct 地盘 stems, ju in 1–9", zrInvalid === 0, `invalid=${zrInvalid}`);

  // 晚子时一致性：23:30 与次日 00:30 日柱相同，置闰与日家的局、阴阳、元必须相同
  let lateMismatch = 0;
  const lateOpts = [
    { method: "置闰", jia: "时" },
    { jia: "日" },
  ] as const;
  for (const opt of lateOpts) {
    for (let d = 0; d < 365; d++) {
      const s0 = Solar.fromYmdHms(2026, 1, 1, 0, 0, 0).nextDay(d);
      const s1 = s0.nextDay(1);
      const late = computeQimenChart({ year: s0.getYear(), month: s0.getMonth(), day: s0.getDay(), hour: 23, minute: 30 }, { ...opt });
      const early = computeQimenChart({ year: s1.getYear(), month: s1.getMonth(), day: s1.getDay(), hour: 0, minute: 30 }, { ...opt });
      if (late.dayPillar !== early.dayPillar) { lateMismatch++; continue; } // 日柱不同即为失败（晚子时应同日柱）
      if (late.dun !== early.dun || late.ju !== early.ju || late.yuan !== early.yuan) lateMismatch++;
    }
  }
  check(
    "晚子时: 23:30 and next-day 00:30 give the same 局/阴阳/元 (置闰 时家, and 日家)",
    lateMismatch === 0,
    `mismatch=${lateMismatch}`,
  );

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
    const ch = computeQimenChart(r.datetime, { method: "拆补", jia: "日" });
    if (ch.ju === r.ju && ch.dun === r.dun && ch.yuan.replace("元", "") === r.yuan) jvOk++;
    if (ch.zhiShi === r.zhiShiDoor) zsOk++;
    let ok = true;
    if (ch.zhiFu !== r.zhiFuStar) zfBad++; // 每行计一次
    for (const b of r.palaces) {
      const p = ch.palaces[b.palace - 1]!;
      if (p.diGan !== b.diGan || p.tianGan !== b.tianGan || p.star !== b.star || p.gate !== b.gate) ok = false;
      if (b.deity !== undefined) {
        deityN++;
        // thundermeng 阳遁用白虎/玄武；本项目阳遁用勾陈/朱雀（《烟波钓叟歌》），按此映射比较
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
    `日家 盘面 (天盘干/地盘干/星/门) matches thundermeng ${placeOk}/${rows.length} (值符不在中五宫)`,
    placeOk === rows.length,
    placeBad.slice(0, 3).join("; "),
  );
  check(`日家 阳遁八神 matches thundermeng ${deityOk}/${deityN}`, deityOk === deityN, `${deityOk}/${deityN}`);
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
  let rejected = false;
  try {
    computeQimenChart({ year: 2026, month: 1, day: 31, hour: 0, minute: 30 }, { method: "置闰", jia: "日" });
  } catch {
    rejected = true;
  }
  check("日家 with method 置闰 is rejected (日家 has its own 定局)", rejected);

  // ── 5. 默认参数不变 ─────────────────────────────────────────────────────
  const a = computeQimenChart({ year: 2026, month: 3, day: 10, hour: 14, minute: 20 });
  const b = computeQimenChart({ year: 2026, month: 3, day: 10, hour: 14, minute: 20 }, { method: "拆补", jia: "时" });
  check("default options equal explicit 拆补 + 时家", JSON.stringify(a) === JSON.stringify(b));

  return { passed, failed };
}
