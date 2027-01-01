import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lockPage } from "./page-lock";

const body = { style: { overflow: "" } };
beforeEach(() => {
  body.style.overflow = "auto";
  vi.stubGlobal("document", { body });
});
afterEach(() => void vi.unstubAllGlobals());

it("gives the page back whichever closes first", () => {
  for (const order of [[0, 1], [1, 0]]) {
    // the offer's sheet, then the rules on top of it
    const release = [lockPage(), lockPage()];
    expect(body.style.overflow).toBe("hidden");
    release[order[0]]();
    expect(body.style.overflow).toBe("hidden");
    release[order[1]]();
    expect(body.style.overflow).toBe("auto");
  }
});

it("letting go twice doesn't unlock someone else's", () => {
  const first = lockPage();
  const second = lockPage();
  first();
  first();
  expect(body.style.overflow).toBe("hidden");
  second();
  expect(body.style.overflow).toBe("auto");
});
