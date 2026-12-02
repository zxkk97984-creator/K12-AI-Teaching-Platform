import { configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { clearReadCache } from "./shared/cache/readCache";

// 全量并行运行时，含多级 lazy import 的渲染链路（ChapterReader 等）偶尔
// 超过默认 1000ms 的异步等待窗口，造成随机超时失败（flaky）。放宽到 5s
// 只影响失败用例的等待上限，断言失败仍会正确报错。
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  clearReadCache();
});
