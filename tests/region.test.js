// Region selector tests: UK / Pakistan / UAE currencies and tax.
// The worked example is the site's own full calculation (40h × 30, 20%
// burden, 800 materials, 500 subcontractors, 60 extras, 10% overhead,
// 25% margin) — ex-tax price 410,667 minor units in every country.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COUNTRIES,
  DEFAULT_COUNTRY,
  resolveCountry,
  taxLabel,
  calculateTax,
  calculateJob,
  customerLines,
  validateCostInputs,
  parseNumber,
  formatMoney,
  formatPence,
  formatDate,
} from "../js/calc.js";
import { createStore, KEYS } from "../js/storage.js";

const EXAMPLE = {
  hours: 40, rate: 3000, burdenPct: 20, materials: 80000, subcontractors: 50000,
  extras: 6000, overheadPct: 10, marginPct: 25,
};

function memoryBackend(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

test("COUNTRIES covers UK, Pakistan and UAE with the agreed rates", () => {
  assert.equal(DEFAULT_COUNTRY, "UK");
  assert.deepEqual(
    Object.keys(COUNTRIES).sort(),
    ["AE", "PK", "UK"],
  );
  assert.equal(COUNTRIES.UK.currency, "GBP");
  assert.equal(COUNTRIES.UK.symbol, "£");
  assert.equal(COUNTRIES.UK.taxName, "VAT");
  assert.equal(COUNTRIES.UK.taxRate, 20);
  assert.equal(COUNTRIES.PK.currency, "PKR");
  assert.equal(COUNTRIES.PK.symbol, "Rs");
  assert.equal(COUNTRIES.PK.taxName, "GST");
  assert.equal(COUNTRIES.PK.taxRate, 18);
  assert.equal(COUNTRIES.AE.currency, "AED");
  assert.equal(COUNTRIES.AE.symbol, "AED");
  assert.equal(COUNTRIES.AE.taxName, "VAT");
  assert.equal(COUNTRIES.AE.taxRate, 5);
});

test("resolveCountry falls back to the UK for unknown values", () => {
  assert.equal(resolveCountry("UK").code, "UK");
  assert.equal(resolveCountry("PK").code, "PK");
  assert.equal(resolveCountry("AE").code, "AE");
  assert.equal(resolveCountry("XX").code, "UK");
  assert.equal(resolveCountry(undefined).code, "UK");
  assert.equal(resolveCountry(null).code, "UK");
  assert.equal(resolveCountry("").code, "UK");
  // Safe to call on an already-resolved country (used by the app, which
  // resolves once and passes the object around).
  assert.equal(resolveCountry(resolveCountry("PK")).code, "PK");
  assert.equal(taxLabel(resolveCountry("PK")), "GST 18%");
  assert.equal(taxLabel(resolveCountry("AE")), "VAT 5%");
});

test("taxLabel names the tax per country", () => {
  assert.equal(taxLabel("UK"), "VAT 20%");
  assert.equal(taxLabel("PK"), "GST 18%");
  assert.equal(taxLabel("AE"), "VAT 5%");
  assert.equal(taxLabel("XX"), "VAT 20%");
});

test("calculateTax rounds to the minor unit and totals price + tax", () => {
  assert.deepEqual(calculateTax(410667, "UK"), { tax: 82133, total: 492800 });
  assert.deepEqual(calculateTax(410667, "PK"), { tax: 73920, total: 484587 });
  assert.deepEqual(calculateTax(410667, "AE"), { tax: 20533, total: 431200 });
  assert.deepEqual(calculateTax(0, "UK"), { tax: 0, total: 0 });
  assert.deepEqual(calculateTax(-100, "PK"), { tax: 0, total: 0 });
  assert.deepEqual(calculateTax(410667), { tax: 82133, total: 492800 }); // default UK
});

test("worked example: same ex-tax price in every country, different tax and total", () => {
  const expected = {
    UK: { tax: 82133, totalIncTax: 492800 },
    PK: { tax: 73920, totalIncTax: 484587 },
    AE: { tax: 20533, totalIncTax: 431200 },
  };
  for (const [code, { tax, totalIncTax }] of Object.entries(expected)) {
    const r = calculateJob(EXAMPLE, code);
    assert.equal(r.price, 410667, `${code} ex-tax price`);
    assert.equal(r.profit, 102667, `${code} profit unchanged by tax`);
    assert.equal(r.tax, tax, `${code} tax`);
    assert.equal(r.totalIncTax, totalIncTax, `${code} total including tax`);
  }
  // No country argument keeps the old UK behaviour.
  const d = calculateJob(EXAMPLE);
  assert.equal(d.tax, 82133);
  assert.equal(d.totalIncTax, 492800);
});

test("customer lines + tax = total including tax, in every country", () => {
  for (const code of ["UK", "PK", "AE"]) {
    const r = calculateJob(EXAMPLE, code);
    const lines = customerLines(r);
    assert.deepEqual(lines.map((l) => l.amount), [211201, 117333, 73333, 8800]);
    assert.equal(lines.reduce((s, l) => s + l.amount, 0), r.price, `${code} lines sum to ex-tax price`);
    assert.equal(r.price + r.tax, r.totalIncTax, `${code} reconciliation`);
  }
});

test("formatMoney formats each currency with 2 decimals", () => {
  assert.equal(formatMoney(410667, "UK"), "£4,106.67");
  assert.equal(formatMoney(410667, "PK"), "Rs 4,106.67");
  assert.equal(formatMoney(410667, "AE"), "AED 4,106.67");
  assert.equal(formatMoney(492800, "UK"), "£4,928.00");
  assert.equal(formatMoney(484587, "PK"), "Rs 4,845.87");
  assert.equal(formatMoney(431200, "AE"), "AED 4,312.00");
  assert.equal(formatMoney(0, "PK"), "Rs 0.00");
  assert.equal(formatMoney(410667), "£4,106.67"); // default UK
  // The old UK formatter is unchanged.
  assert.equal(formatPence(410667), "£4,106.67");
  assert.equal(formatPence(0), "£0.00");
});

test("parseNumber accepts Rs and AED amounts", () => {
  assert.equal(parseNumber("Rs 1,250.50").value, 1250.5);
  assert.equal(parseNumber("Rs1,250.50").value, 1250.5);
  assert.equal(parseNumber("AED 1,250.50").value, 1250.5);
  assert.equal(parseNumber("AED1,250.50").value, 1250.5);
  assert.equal(parseNumber("£1,250.50").value, 1250.5);
  assert.equal(parseNumber("abc").ok, false);
  assert.equal(parseNumber("Rs abc").ok, false);
});

test("validateCostInputs uses the country's currency in the too-large message", () => {
  const uk = validateCostInputs({ materials: "10000000.01" }, "UK");
  assert.equal(uk.errors.materials, "That amount looks too large (maximum £10,000,000).");
  const pk = validateCostInputs({ materials: "10000000.01" }, "PK");
  assert.ok(pk.errors.materials.includes("Rs"), pk.errors.materials);
  const ae = validateCostInputs({ materials: "10000000.01" }, "AE");
  assert.ok(ae.errors.materials.includes("AED"), ae.errors.materials);
  assert.equal(validateCostInputs({ materials: "10000000" }, "PK").ok, true);
});

test("formatDate uses the country's locale", () => {
  assert.equal(formatDate("2026-10-24", "UK"), "24 October 2026");
  assert.equal(formatDate("2026-10-24", "PK"), "24 October 2026");
  assert.equal(formatDate("2026-10-24", "AE"), "24 October 2026");
  assert.equal(formatDate("2026-10-24"), "24 October 2026");
  assert.equal(formatDate("not-a-date", "PK"), "");
});

test("draft round-trips the country and old drafts default to the UK", () => {
  const store = createStore(memoryBackend());
  store.saveDraft({ costs: { hours: "8" }, quote: { customerName: "Ann" }, country: "PK" });
  assert.equal(store.loadDraft().value.country, "PK");

  // A draft saved before countries existed has no country field.
  const old = createStore(memoryBackend({
    [KEYS.draft]: JSON.stringify({ costs: {}, quote: {} }),
  }));
  assert.equal(old.loadDraft().value.country, "UK");

  // An unknown saved value falls back to the UK instead of breaking.
  const weird = createStore(memoryBackend({
    [KEYS.draft]: JSON.stringify({ costs: {}, quote: {}, country: "XX" }),
  }));
  assert.equal(weird.loadDraft().value.country, "UK");

  // Saving with no country saves the UK default.
  const plain = createStore(memoryBackend());
  plain.saveDraft({ costs: {}, quote: {} });
  assert.equal(plain.loadDraft().value.country, "UK");
});
