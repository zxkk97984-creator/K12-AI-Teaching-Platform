import { describe, expect, it } from "vitest";
import { libraryDetailHref, libraryReturn, libraryScope, scopedUrl } from "./libraryNavigation";
import { practiceReturn } from "../../pages/practice/navigation";

describe("library navigation", () => {
  it("carries explicit scope, stage and a safe filter return to sibling chapters", () => {
    const search = "?scope=library&stage=JUNIOR&returnTo=%2Fresources%3Fcategory%3DTEXTBOOK%26stage%3DJUNIOR";
    const url = new URL(libraryDetailHref("/chapters/another#block", search), "http://localhost");
    expect(url.searchParams.get("scope")).toBe("library");
    expect(url.searchParams.get("stage")).toBe("JUNIOR");
    expect(url.searchParams.get("returnTo")).toBe("/resources?category=TEXTBOOK&stage=JUNIOR");
    expect(url.hash).toBe("#block");
  });
  it("rejects external or unrelated return destinations", () => {
    for (const value of ["https://example.com/resources", "//example.com/resources", "/admin/resources", "/resources/other", "/resources?x=1#outside"]) {
      const result = libraryReturn(`?returnTo=${encodeURIComponent(value)}`);
      expect(result === "/resources" || result === "/resources?x=1").toBe(true);
    }
  });
  it("keeps ordinary learner paths unchanged and extends practice returns for filters", () => {
    expect(libraryScope("?scope=unknown")).toBeUndefined();
    expect(scopedUrl("/api/v1/resources/item?variant=SOURCE", "library")).toBe("/api/v1/resources/item?variant=SOURCE&scope=library");
    expect(libraryDetailHref("/chapters/another", "")).toBe("/chapters/another");
    expect(practiceReturn("/resources?category=ANIMATION&stage=JUNIOR&q=AI")).toBe("/resources?category=ANIMATION&stage=JUNIOR&q=AI");
    expect(libraryReturn("?returnTo=%2Fexperiences-3d%2Fknowledge-galaxy")).toBe("/experiences-3d/knowledge-galaxy");
    expect(libraryReturn("?returnTo=%2Fexperiences-3d%2Fbad%2Fpath")).toBe("/resources");
  });
});
