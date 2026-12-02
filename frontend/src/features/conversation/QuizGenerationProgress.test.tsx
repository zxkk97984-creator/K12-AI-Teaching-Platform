import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { QuizGenerationProgress } from "./QuizGenerationProgress";
import type { StudentGenerationJob } from "../quiz/api";

afterEach(cleanup);
it("shows the saved question count without inventing completed progress",()=>{
  const job:StudentGenerationJob = {id:"progress-test",status:"RUNNING",error_code:null,quiz_session_id:null,request_summary:{count:20,generated_count:0}};
  const {rerender,container} = render(<QuizGenerationProgress job={job} />);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  expect(container.querySelector<HTMLElement>(".quiz-generation-fill")?.style.width).toBe("0%");
  rerender(<QuizGenerationProgress job={{...job,request_summary:{count:20,generated_count:5}}} />);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("5");
  expect(container.querySelector<HTMLElement>(".quiz-generation-fill")?.style.width).toBe("25%");
  expect(screen.getByRole("status").textContent).toBe("已生成 5／20 题");
});
it("keeps an unknown total indeterminate",()=>{
  render(<QuizGenerationProgress job={{id:"old-progress",status:"QUEUED",error_code:null,quiz_session_id:null}} />);
  expect(screen.getByRole("progressbar").hasAttribute("aria-valuenow")).toBe(false);
  expect(screen.getByText("马上开始，请稍等")).toBeTruthy();
});
it("renders live streaming phases truthfully",()=>{
  const base:StudentGenerationJob = {id:"phase-test",status:"RUNNING",error_code:null,quiz_session_id:null,request_summary:{count:3,generated_count:0,progress_phase:"THINKING"}};
  const {rerender} = render(<QuizGenerationProgress job={base} />);
  expect(screen.getByText("正在构思题目与考点")).toBeTruthy();
  rerender(<QuizGenerationProgress job={{...base,request_summary:{count:3,generated_count:1,progress_phase:"WRITING"}}} />);
  expect(screen.getByText("正在编写题目")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("已生成 1／3 题");
  rerender(<QuizGenerationProgress job={{...base,request_summary:{count:3,generated_count:3,progress_phase:"VALIDATING"}}} />);
  expect(screen.getByText("正在校验并保存这组练习")).toBeTruthy();
  rerender(<QuizGenerationProgress job={{...base,request_summary:{count:3,generated_count:0,progress_phase:"RETRYING"}}} />);
  expect(screen.getByText("正在自动重试补齐题目")).toBeTruthy();
});
