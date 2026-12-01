import { test, expect } from "vitest";
import { extractMerchantName } from "../expenses";

// ── Standard UPI debit ──────────────────────────────────────────────────────
test("WDL UPI/DR extracts and title-cases merchant", () => {
  expect(extractMerchantName("WDL TFR UPI/DR/100000000001/Amazon I/RATN/amazon@rap/You")).toBe("Amazon I");
});

// ── Standard UPI credit ─────────────────────────────────────────────────────
test("DEP UPI/CR extracts and title-cases counterparty", () => {
  expect(extractMerchantName("DEP TFR UPI/CR/100000000002/RAHUL K/HDFC/9000000001/rent")).toBe("Rahul K");
});

test("WDL UPI/DR all-caps merchant title-cased", () => {
  expect(extractMerchantName("WDL TFR UPI/DR/100000000003/GROWW IN/HDFC/groww.brk@/Paid")).toBe("Groww In");
});

test("single-word merchant extracted correctly", () => {
  expect(extractMerchantName("WDL TFR UPI/DR/100000000004/Euronet/UTIB/gpayrechar/UPI")).toBe("Euronet");
});

test("DEP UPI/CR two-word name extracted", () => {
  expect(extractMerchantName("DEP TFR UPI/CR/100000000005/PRIYA M/ICIC/9000000002/Paym")).toBe("Priya M");
});

// ── IMPS ────────────────────────────────────────────────────────────────────
test("IMPS row extracts name segment as-is (no title-case)", () => {
  expect(extractMerchantName("IMPS/100000000006/ICN-XX000-SAMPLE/rcode")).toBe("ICN-XX000-SAMPLE");
});

// ── Non-UPI / fallback ───────────────────────────────────────────────────────
test("salary credit (CEMTEX DEP BY SALARY) returns original", () => {
  expect(extractMerchantName("CEMTEX DEP BY SALARY")).toBe("CEMTEX DEP BY SALARY");
});

test("already-clean name passes through unchanged", () => {
  expect(extractMerchantName("Amazon")).toBe("Amazon");
});

test("long non-matching string is truncated with ellipsis", () => {
  const long = "SOME VERY LONG UNKNOWN TRANSACTION TYPE THAT WONT FIT";
  const result = extractMerchantName(long);
  expect(result.endsWith("…")).toBe(true);
  expect(result.length).toBeLessThanOrEqual(41); // 40 chars + ellipsis
});

test("empty string returns empty string", () => {
  expect(extractMerchantName("")).toBe("");
});
