import test from "node:test";
import assert from "node:assert/strict";
import {
  containsPattern,
  likeEscape,
  parseSearchTerms,
  parseSource,
  parseStatus,
  phoneSearchFragment,
} from "./search-terms";

test("likeEscape neutralises LIKE wildcards", () => {
  assert.equal(likeEscape("100%"), "100\\%");
  assert.equal(likeEscape("a_b"), "a\\_b");
  assert.equal(likeEscape("back\\slash"), "back\\\\slash");
  assert.equal(likeEscape("Ada"), "Ada");
});

test("containsPattern wraps and trims", () => {
  assert.equal(containsPattern("  Ada  "), "%Ada%");
  // A query of "%" must not match everything.
  assert.equal(containsPattern("%"), "%\\%%");
});

test("phoneSearchFragment strips Nigerian prefixes and punctuation", () => {
  assert.equal(phoneSearchFragment("0803 394 1875"), "8033941875");
  assert.equal(phoneSearchFragment("08033941875"), "8033941875");
  assert.equal(phoneSearchFragment("+2348033941875"), "8033941875");
  assert.equal(phoneSearchFragment("234 803 394 1875"), "8033941875");
  assert.equal(phoneSearchFragment("8033941875"), "8033941875");
});

test("phoneSearchFragment supports partial numbers", () => {
  // Staff often have only the last few digits from a note.
  assert.equal(phoneSearchFragment("1875"), "1875");
  assert.equal(phoneSearchFragment("394 1875"), "3941875");
});

test("phoneSearchFragment ignores queries with too little to go on", () => {
  for (const input of ["", "Ada", "08", "+", "a1", "0"]) {
    assert.equal(phoneSearchFragment(input), null, `should ignore ${input}`);
  }
});

test("phoneSearchFragment does not over-strip a short query", () => {
  // "0803" reduces to "803", which is still three digits and usable.
  assert.equal(phoneSearchFragment("0803"), "803");
  // "023" would reduce to "3" — too short, so no phone clause at all.
  assert.equal(phoneSearchFragment("023"), null);
});

test("parseSearchTerms splits a name query from a phone query", () => {
  const name = parseSearchTerms("  Ada Okonkwo ");
  assert.equal(name.text, "Ada Okonkwo");
  assert.equal(name.likePattern, "%Ada Okonkwo%");
  assert.equal(name.phoneFragment, null);

  const phone = parseSearchTerms("0803 394 1875");
  assert.equal(phone.likePattern, "%0803 394 1875%");
  assert.equal(phone.phoneFragment, "8033941875");
});

test("parseSearchTerms treats an empty box as no search", () => {
  for (const input of ["", "   ", null, undefined]) {
    assert.deepEqual(parseSearchTerms(input), {
      text: null,
      likePattern: null,
      phoneFragment: null,
    });
  }
});

test("parseStatus and parseSource reject anything unexpected", () => {
  assert.equal(parseStatus("in_progress"), "in_progress");
  assert.equal(parseStatus("resolved"), "resolved");
  assert.equal(parseStatus("deleted"), undefined);
  assert.equal(parseStatus(""), undefined);
  assert.equal(parseStatus(null), undefined);
  assert.equal(parseStatus(["new"]), undefined);

  assert.equal(parseSource("appointment"), "appointment");
  assert.equal(parseSource("contact"), "contact");
  assert.equal(parseSource("'; DROP TABLE patient; --"), undefined);
});
