import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { WelcomePage } from "./WelcomePage";

const observed = vi.fn();
let reduced = false;
let onPreferenceChange: (() => void) | undefined;
beforeEach(() => {
  reduced = false;
  onPreferenceChange = undefined;
  observed.mockClear();
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("matchMedia", () => ({ get matches() { return reduced; }, addEventListener: (_: string, listener: () => void) => { onPreferenceChange = listener; }, removeEventListener: vi.fn() }));
  vi.stubGlobal("IntersectionObserver", class { observe = observed; unobserve = vi.fn(); disconnect = vi.fn(); });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 2000 } as DOMRect);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function mount() { return render(<MemoryRouter><WelcomePage /></MemoryRouter>); }

describe("public product introduction", () => {
  it("supports stage selection with arrow keys without reading or changing an account", () => {
    mount();
    const lower = screen.getByRole("tab", { name: /小学低段/ });
    fireEvent.keyDown(lower, { key: "ArrowRight" });
    const upper = screen.getByRole("tab", { name: /小学高段/ });
    expect(upper.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(upper);
    fireEvent.keyDown(upper, { key: "End" });
    expect(screen.getByRole("tab", { name: /高中/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("二分查找为什么更快？")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("gives local practice feedback and resets it when leaving the demo", () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "练习巩固" }));
    fireEvent.click(screen.getByRole("button", { name: /只给它看红苹果/ }));
    expect(screen.getByRole("status").textContent).toContain("再想想");
    fireEvent.click(screen.getByRole("button", { name: /给它看不同颜色/ }));
    expect(screen.getByRole("status").textContent).toContain("答对了");
    fireEvent.click(screen.getByRole("tab", { name: "学习记忆" }));
    fireEvent.click(screen.getByRole("tab", { name: "练习巩固" }));
    expect(screen.getByRole("status").textContent).toContain("点击一个选项");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps sections visible and never observes them when reduced motion is preferred", () => {
    reduced = true;
    const { container } = mount();
    expect(container.querySelectorAll("[data-reveal]").length).toBeGreaterThan(0);
    expect(container.querySelector(".reveal-pending")).toBeNull();
    expect(observed).not.toHaveBeenCalled();
  });

  it("reveals pending sections immediately when the motion preference changes", () => {
    const { container } = mount();
    expect(container.querySelector(".reveal-pending")).not.toBeNull();
    reduced = true;
    onPreferenceChange?.();
    expect(container.querySelector(".reveal-pending")).toBeNull();
  });
});
