import { isGarbledText } from "../../lib/text-sanitize";

/** Regression suite: accented names are kept, mojibake and replacement characters are not. */
export function testGarbledTextSuite(): { passed: number; failed: number } {
  console.log("▶ [TEST SUITE] text sanitisation (accented names vs garbled text)");
  let passed = 0;
  let failed = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    if (ok) { passed++; console.log(`  ✅ ${name}`); }
    else { failed++; console.log(`  ❌ ${name} ${detail}`); }
  };

  check("accented Latin name is kept (José)", !isGarbledText("José"));
  check("diaeresis name is kept (Zoë)", !isGarbledText("Zoë"));
  check("CJK name is kept", !isGarbledText("李明"));
  check("mojibake is detected (JosÃ©)", isGarbledText("JosÃ©"));
  check("replacement character is detected", isGarbledText("Jos\uFFFD"));
  check("plain ASCII is kept", !isGarbledText("Ada Lovelace"));

  console.log(`  ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}
