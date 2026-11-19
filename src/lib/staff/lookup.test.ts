import test from "node:test";
import assert from "node:assert/strict";
import { isFiltered, lookupHref, parseLookupParams } from "./lookup";

/* ------------------------------------------------------------------ */
/* Reading the query string                                            */
/* ------------------------------------------------------------------ */

test("a plain search is read through", () => {
  assert.deepEqual(parseLookupParams({ q: "  Okonkwo  " }), {
    q: "Okonkwo",
    source: undefined,
    status: undefined,
    page: 1,
  });
});

test("an empty or blank search is treated as no search", () => {
  assert.equal(parseLookupParams({ q: "" }).q, undefined);
  assert.equal(parseLookupParams({ q: "   " }).q, undefined);
  assert.equal(parseLookupParams({}).q, undefined);
});

test("filters are narrowed against their allowed values", () => {
  assert.equal(parseLookupParams({ source: "contact" }).source, "contact");
  assert.equal(parseLookupParams({ status: "in_progress" }).status, "in_progress");

  // Anything else is dropped rather than passed towards a query.
  assert.equal(parseLookupParams({ source: "deleted" }).source, undefined);
  assert.equal(parseLookupParams({ status: "'; DROP TABLE patient; --" }).status, undefined);
  assert.equal(parseLookupParams({ source: "" }).source, undefined);
});

test("a repeated parameter uses the first value, not an array", () => {
  // ?q=a&q=b arrives as an array; the query layer expects a string.
  assert.equal(parseLookupParams({ q: ["Ada", "Tunde"] }).q, "Ada");
  assert.equal(parseLookupParams({ source: ["contact", "appointment"] }).source, "contact");
});

test("the page number is clamped to something sane", () => {
  assert.equal(parseLookupParams({ page: "3" }).page, 3);
  assert.equal(parseLookupParams({ page: "1" }).page, 1);

  for (const hostile of ["0", "-1", "abc", "", "NaN", "Infinity", "1e9999"]) {
    assert.equal(
      parseLookupParams({ page: hostile }).page,
      1,
      `page=${hostile} should fall back to 1`,
    );
  }

  assert.equal(parseLookupParams({ page: "2.7" }).page, 2);
  assert.equal(parseLookupParams({ page: "999999999" }).page, 10_000);
});

/* ------------------------------------------------------------------ */
/* isFiltered                                                          */
/* ------------------------------------------------------------------ */

test("isFiltered distinguishes searching from browsing", () => {
  assert.equal(isFiltered({ page: 1 }), false);
  assert.equal(isFiltered({ page: 4 }), false);
  assert.equal(isFiltered({ q: "Ada", page: 1 }), true);
  assert.equal(isFiltered({ source: "contact", page: 1 }), true);
  assert.equal(isFiltered({ status: "resolved", page: 1 }), true);
});

/* ------------------------------------------------------------------ */
/* Building links                                                      */
/* ------------------------------------------------------------------ */

test("paging keeps the current search and filters", () => {
  const params = {
    q: "Okonkwo",
    source: "contact" as const,
    status: "new" as const,
    page: 1,
  };
  assert.equal(
    lookupHref(params, { page: 3 }),
    "/staff/patients?q=Okonkwo&source=contact&status=new&page=3",
  );
});

test("page 1 is left out of the URL", () => {
  assert.equal(lookupHref({ q: "Ada", page: 5 }, { page: 1 }), "/staff/patients?q=Ada");
  assert.equal(lookupHref({ page: 1 }), "/staff/patients");
});

test("a search term is encoded, not interpolated", () => {
  const href = lookupHref({ q: 'Ada & "Tunde" #1', page: 1 });
  assert.ok(!href.includes('"'));
  assert.ok(!href.includes("#"));
  assert.equal(href, "/staff/patients?q=Ada+%26+%22Tunde%22+%231");
});

test("changing a filter can also clear it", () => {
  const params = { q: "Ada", source: "contact" as const, page: 2 };
  assert.equal(
    lookupHref(params, { source: undefined, page: 1 }),
    "/staff/patients?q=Ada",
  );
});
