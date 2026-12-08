import { describe, expect, it } from "vitest";
import { resolveTheme } from "../theme";

describe("theme resolution", () => {
  it("resolves explicit light and dark preferences directly", () => {
    expect(resolveTheme("light")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
  });

  it("falls back cleanly when system preference is requested without browser matchMedia", () => {
    const res = resolveTheme("system");
    expect(res === "light" || res === "dark").toBe(true);
  });
});
