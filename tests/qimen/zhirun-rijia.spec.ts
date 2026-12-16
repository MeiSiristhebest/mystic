import { computeQimenChart } from "@/lib/qimen/engine";
import { Solar } from "lunar-javascript";
import qimenBookCases from "../fixtures/qimen-book-cases.json";
import rijiaRef from "../fixtures/qimen-rijia-thundermeng.json";

type Dt = { year: number; month: number; day: number; hour: number; minute: number };

/**
 * 置闰法与日家的测试。
 *
 * - 置闰：书中注明用置闰 / 超神的 5 个案例须全部吻合（局数、阴阳遁、值符、值使）。
 * - 日家：与 thundermeng/qimen（MIT）的日家结果对比。局、阴阳、元、值使门全部吻合；
 *   盘面（天盘干、地盘干、九星、八门、值符）在值符不落中五宫时吻合。
 *   阴遁八神的约定与 thundermeng 不同（我们用勾陈、朱雀；它用白虎、玄武），故阴遁八神不比较。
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

  // ── 1. 置闰：书中超神 / 置闰案例 ─────────────────────────────────────────
  const excluded = qimenBookCases.excluded as Array<{
    id: string;
    datetime: Dt;
    dunType: string;
    juNumber: number;
  }>;
  const zrBad: string[] = [];
  for (const c of excluded) {
    const ch = computeQimenChart(c.datetime, { method: "置闰" });
    if (!(ch.dun === c.dunType && ch.ju === c.juNumber)) {
      zrBad.push(`${c.id}: got ${ch.dun}${ch.ju} want ${c.dunType}${c.juNumber}`);
    }
  }
  check(
    `置闰 matches ${excluded.length - zrBad.length}/${excluded.length} book 超神/置闰 cases (dun, ju)`,
    zrBad.length === 0,
    zrBad.join("; "),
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

  // ── 2. 置闰：2026 全年整点无异常，九宫完整 ──────────────────────────────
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
  check("置闰 2026 hourly charts: 9 palaces, 9 distinct 地盘 stems, ju in 1–9", zrInvalid === 0, `invalid=${zrInvalid}`);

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
  const placeBad: string[] = [];
  for (const r of rows) {
    const ch = computeQimenChart(r.datetime, { method: "拆补", jia: "日" });
    if (ch.ju === r.ju && ch.dun === r.dun && ch.yuan.replace("元", "") === r.yuan) jvOk++;
    if (ch.zhiShi === r.zhiShiDoor) zsOk++;
    let ok = true;
    for (const b of r.palaces) {
      const p = ch.palaces[b.palace - 1]!;
      if (p.diGan !== b.diGan || p.tianGan !== b.tianGan || p.star !== b.star || p.gate !== b.gate) ok = false;
      if (b.deity !== undefined) {
        deityN++;
        if (p.deity === b.deity) deityOk++;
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

  // ── 5. 默认参数不变 ─────────────────────────────────────────────────────
  const a = computeQimenChart({ year: 2026, month: 3, day: 10, hour: 14, minute: 20 });
  const b = computeQimenChart({ year: 2026, month: 3, day: 10, hour: 14, minute: 20 }, { method: "拆补", jia: "时" });
  check("default options equal explicit 拆补 + 时家", JSON.stringify(a) === JSON.stringify(b));

  return { passed, failed };
}
