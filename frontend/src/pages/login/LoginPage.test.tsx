import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { getDemoLoginAccounts, login } from "../../features/identity/api";
import { navigate } from "../../features/identity/session";
import type { AuthResponse } from "../../features/identity/types";
import { LoginPage } from "./LoginPage";

vi.mock("../../features/identity/api", () => ({ getDemoLoginAccounts: vi.fn(), login: vi.fn() }));
vi.mock("../../features/identity/session", () => ({ navigate: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDemoLoginAccounts).mockResolvedValue([]);
});
afterEach(cleanup);
function mount() { render(<MemoryRouter><LoginPage /></MemoryRouter>); }
function fill() {
  fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "demo-student" } });
  fireEvent.change(screen.getByLabelText("密码", { exact: true }), { target: { value: "test-only-password" } });
}
function submit() { fireEvent.submit(screen.getByRole("button", { name: "登录并继续" }).closest("form")!); }

describe("login form and existing identity flow", () => {
  it("fills both fields and submits one real login when a demo stage is picked", async () => {
    const account = { username: "demo-upper", password: "sample-only", stage: "PRIMARY_UPPER", grade: 5 } as const;
    vi.mocked(getDemoLoginAccounts).mockResolvedValue([account]);
    let finish!: (response: AuthResponse) => void;
    vi.mocked(login).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    mount();
    const demo = await screen.findByRole("button", { name: /小学高段.*五年级/ });
    fireEvent.click(demo);
    fireEvent.click(demo);
    expect((screen.getByLabelText("用户名") as HTMLInputElement).value).toBe(account.username);
    expect((screen.getByLabelText("密码", { exact: true }) as HTMLInputElement).value).toBe(account.password);
    expect(login).toHaveBeenCalledTimes(1);
    expect(login).toHaveBeenCalledWith({ username: account.username, password: account.password });
    await act(async () => finish({ user: { role: "student" }, profile: { onboarding_completed: true } } as AuthResponse));
    expect(navigate).toHaveBeenCalledWith("/workbench");
  });

  it("leaves the normal form usable if the demo catalog is unavailable", async () => {
    vi.mocked(getDemoLoginAccounts).mockRejectedValue(new Error("服务暂时不可用"));
    vi.mocked(login).mockResolvedValue({ user: { role: "student" }, profile: null } as AuthResponse);
    mount(); fill(); submit();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/onboarding"));
    expect(screen.queryByRole("region", { name: "演示账号" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["admin", true, "/admin/resources"],
    ["student", true, "/workbench"],
    ["student", false, "/onboarding"],
    ["student", null, "/onboarding"],
  ])("retains the %s role and onboarding %s redirect", async (role, onboarding, path) => {
    vi.mocked(login).mockResolvedValue({ user: { role }, profile: onboarding === null ? null : { onboarding_completed: onboarding } } as AuthResponse);
    mount(); fill(); submit();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(path));
    expect(login).toHaveBeenCalledWith({ username: "demo-student", password: "test-only-password" });
  });

  it("shows and hides the password without submitting or losing the draft", () => {
    mount(); fill();
    const input = screen.getByLabelText("密码", { exact: true }) as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "显示密码" }));
    expect(input.type).toBe("text");
    expect(input.value).toBe("test-only-password");
    fireEvent.click(screen.getByRole("button", { name: "隐藏密码" }));
    expect(input.type).toBe("password");
    expect(login).not.toHaveBeenCalled();
  });

  it("rejects empty or whitespace-only credentials before any request", () => {
    mount();
    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "   " } });
    submit();
    expect(screen.getByRole("alert").textContent).toContain("请输入用户名和密码");
    expect(document.activeElement).toBe(screen.getByRole("alert"));
    expect(login).not.toHaveBeenCalled();
  });

  it("prevents duplicate submissions while the real login promise is pending", async () => {
    let finish!: (response: AuthResponse) => void;
    vi.mocked(login).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    mount(); fill();
    const form = screen.getByRole("button", { name: "登录并继续" }).closest("form")!;
    fireEvent.submit(form); fireEvent.submit(form);
    expect(login).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: "正在登录…" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("用户名") as HTMLInputElement).readOnly).toBe(true);
    await act(async () => finish({ user: { role: "student" }, profile: null } as AuthResponse));
    expect(navigate).toHaveBeenCalledWith("/onboarding");
  });

  it("announces a server rejection, keeps the form retryable and preserves credentials", async () => {
    vi.mocked(login).mockRejectedValue(new Error("用户名或密码不正确"));
    mount(); fill(); submit();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("用户名或密码不正确"));
    expect(document.activeElement).toBe(screen.getByRole("alert"));
    expect((screen.getByRole("button", { name: "登录并继续" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByLabelText("密码", { exact: true }) as HTMLInputElement).value).toBe("test-only-password");
    expect(navigate).not.toHaveBeenCalled();
  });
});
