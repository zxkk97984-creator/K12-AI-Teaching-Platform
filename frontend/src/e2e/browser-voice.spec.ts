import { expect, test, type Page, type Route } from "@playwright/test";
import { fixture, session } from "./ui-reuse-fixtures";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";

type SpeechRequest = { pathname: string; voiceId: string | null; body: string | null };

async function voiceFixture(page: Page) {
  const state = await fixture(page);
  state.account.preferences.voice_preference = "INPUT_AND_OUTPUT";
  Object.assign(state.account.preferences, { auto_read_replies: true });
  await page.route("**/api/v1/quiz-options/conversation", route => route.fulfill({json:{stage:"JUNIOR",max_question_count:3,allowed_difficulties:["EASY"],allowed_question_types:["CHOICE"]}}));
  await page.route("**/api/v1/quiz-generation-jobs**", route => route.fulfill({json:{items:[]}}));
  await page.route("**/api/v1/content/page-context", async route => {
    const value = route.request().postDataJSON();
    await route.fulfill({json:{source_id:"chapter-ui",revision:1,block_id:value.block_id,section_key:null,selected_text:value.selected_text,selected_text_chars:value.selected_text.length}});
  });
  const voiceRequests: SpeechRequest[] = [];
  const wav = Buffer.from("UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=", "base64");
  const respondSpeech = async (route: Route) => {
    const url = new URL(route.request().url());
    voiceRequests.push({
      pathname: url.pathname,
      voiceId: url.searchParams.get("voice_id"),
      body: route.request().postData(),
    });
    await route.fulfill({
      status: 200,
      contentType: "audio/wav",
      headers: { "Cache-Control": "private, no-store" },
      body: wav,
    });
  };
  await page.route("**/api/v1/voice/replies/**", respondSpeech);
  await page.route("**/api/v1/chapters/**/speech**", respondSpeech);
  await page.route("**/api/v1/interactive/sessions/**/speech/**", respondSpeech);
  await page.route("**/api/v1/admin/resources/**/speech/**", respondSpeech);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (["error", "warning"].includes(message.type())) errors.push(message.text()); });
  await page.addInitScript(() => {
    const control = window as typeof window & { voiceTest: {
      captures: Array<{ onresult?: (event: unknown) => void; onerror?: (event: unknown) => void; onend?: () => void; stopped: boolean; aborted: boolean }>;
      audio: Array<{ src: string; playbackRate: number; paused: boolean; ended: boolean; onplaying?: () => void; onpause?: () => void; onended?: () => void }>;
    } };
    const state: typeof control.voiceTest = { captures: [], audio: [] };
    control.voiceTest = state;
    class Recognition {
      lang = ""; continuous = false; interimResults = false; stopped = false; aborted = false;
      onresult?: (event: unknown) => void; onerror?: (event: unknown) => void; onend?: () => void;
      constructor() { state.captures.push(this); }
      start() {} stop() { this.stopped = true; } abort() { this.aborted = true; }
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: Recognition });
    class Audio {
      playbackRate = 1;
      paused = true;
      ended = false;
      onplaying?: () => void;
      onpause?: () => void;
      onended?: () => void;
      onerror?: () => void;
      constructor(public src: string) { state.audio.push(this); }
      async play() { this.paused = false; this.onplaying?.(); }
      pause() { this.paused = true; this.onpause?.(); }
    }
    Object.defineProperty(window, "Audio", { configurable: true, value: Audio });
  });
  return { state, errors, voiceRequests };
}
async function result(page: Page, text: string) {
  await page.evaluate(text => {
    const control = window as unknown as { voiceTest: { captures: Array<{onresult: (event: unknown) => void}> } };
    control.voiceTest.captures.at(-1)!.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
  }, text);
}
async function capture(page: Page, name: string) {
  await mkdir("test-results/browser-voice", {recursive: true});
  await page.screenshot({path: `test-results/reoptimize-20261129/browser-voice/${name}.png`, animations: "disabled"});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.title()).not.toBe("");
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
}

for (const width of [1366, 390]) test(`full chat and companion keep editable speech drafts and cancel on close at ${width}px`, async ({page}) => {
  const { state, errors } = await voiceFixture(page);
  await page.setViewportSize({width, height: 900});
  await page.goto(`/conversations?session=${session.id}`);
  const full = page.locator(".conversation-content--full");
  const draft = full.locator("textarea");
  await draft.fill("原有草稿");
  await full.getByRole("button", {name: "开始语音输入"}).click();
  await expect(full.getByText("正在听，请说话…")).toBeVisible();
  await draft.fill("手动修改");
  await result(page, "请讲解分类");
  await expect(draft).toHaveValue("手动修改 请讲解分类");
  expect(state.turns).toBe(0);
  await full.getByRole("button", {name: "停止语音输入"}).click();
  await page.evaluate(() => (window as unknown as {voiceTest:{captures:Array<{onend:()=>void}>}}).voiceTest.captures.at(-1)!.onend());
  await expect(full.getByRole("button", {name:"开始语音输入"})).toBeEnabled();
  await capture(page, `chat-${width}`);
  await page.getByRole("button", {name:"打开霜铃学习助手"}).click();
  const panel = page.locator("#companion-panel");
  await panel.getByRole("button", {name:"开始语音输入"}).click();
  await result(page,"桌宠问题");
  await expect(panel.locator("textarea")).toHaveValue("手动修改 请讲解分类 桌宠问题");
  await capture(page, `companion-${width}`);
  await panel.getByRole("button",{name:"收起对话"}).click();
  expect(await page.evaluate(() => (window as unknown as {voiceTest:{captures:Array<{aborted:boolean}>}}).voiceTest.captures.at(-1)!.aborted)).toBe(true);
  await expect(draft).toHaveValue("手动修改 请讲解分类 桌宠问题");
  expect(state.turns).toBe(0);
  expect(errors).toEqual([]);
});

test("new completed reply reads once, history is silent, manual control pauses and resumes", async ({page}) => {
  const { state, errors, voiceRequests } = await voiceFixture(page);
  const markdown = "**老师解释**：看[课程](https://test.invalid/course)。\n```json\n{\"internal_id\":\"secret\"}\n```";
  const card = {message_markdown: markdown, source_refs:[], evidence_refs:[], warnings:[], fixture:true};
  const completed = {id:"new-voice-run",session_id:session.id,operation:"TEACH_TURN",status:"SUCCEEDED",card,result_message_id:"new-voice-message",idempotent_replay:false,completed_at:session.created_at,created_at:session.created_at};
  state.messages = [{id:"old-reply",role:"ASSISTANT",content_markdown:"旧回复不自动播放。",card:{...card,message_markdown:"旧回复不自动播放。"},created_at:session.created_at}];
  await page.route(`**/api/v1/conversations/${session.id}/messages`, async route => { state.messages.push({id:"new-voice-message",role:"ASSISTANT",content_markdown:markdown,card,created_at:session.created_at}); await route.fulfill({json:{run:completed}}); });
  await page.goto(`/conversations?session=${session.id}`);
  const full = page.locator(".conversation-content--full");
  await expect(full.getByTestId("assistant-card")).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as {voiceTest:{audio:unknown[]}}).voiceTest.audio.length)).toBe(0);
  await full.locator("textarea").fill("新问题"); await full.getByTestId("send-turn").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as {voiceTest:{audio:unknown[]}}).voiceTest.audio.length)).toBe(1);
  const automatic = voiceRequests.find(request => request.pathname.endsWith("/voice/replies/new-voice-message/speech"));
  expect(automatic).toEqual({pathname:"/api/v1/voice/replies/new-voice-message/speech",voiceId:"stella",body:null});
  const latest = full.locator(".conv-message-assistant").last();
  await expect(latest.getByRole("button",{name:"朗读回复"})).toHaveText("朗读");
  await latest.getByRole("button",{name:"朗读回复"}).click();
  await expect(latest.getByRole("button",{name:"朗读回复"})).toHaveText("暂停朗读");
  await expect.poll(() => page.evaluate(() => (window as unknown as {voiceTest:{audio:unknown[]}}).voiceTest.audio.length)).toBe(2);
  await latest.getByRole("button",{name:"朗读回复"}).click();
  await expect(latest.getByRole("button",{name:"朗读回复"})).toHaveText("继续朗读");
  expect(await page.evaluate(() => (window as unknown as {voiceTest:{audio:Array<{paused:boolean}>}}).voiceTest.audio[1].paused)).toBe(true);
  await latest.getByRole("button",{name:"朗读回复"}).click();
  await expect(latest.getByRole("button",{name:"朗读回复"})).toHaveText("暂停朗读");
  expect(await page.evaluate(() => (window as unknown as {voiceTest:{audio:Array<{paused:boolean}>}}).voiceTest.audio[1].paused)).toBe(false);
  const requestsBeforeStop = voiceRequests.length;
  await latest.getByRole("button",{name:"停止朗读"}).click();
  await expect(latest.getByRole("button",{name:"朗读回复"})).toHaveText("朗读");
  expect(voiceRequests.length).toBe(requestsBeforeStop);
  await capture(page,"reply-controls");
  await page.reload(); await expect(full.getByTestId("assistant-card")).toHaveCount(2);
  expect(await page.evaluate(() => (window as unknown as {voiceTest:{audio:unknown[]}}).voiceTest.audio.length)).toBe(0);
  expect(voiceRequests.length).toBe(requestsBeforeStop);
  expect(errors).toEqual([]);
});

test("settings share voice and speed with chapter narration; microphone takes ownership", async ({page}) => {
  const { errors, voiceRequests } = await voiceFixture(page);
  await page.goto("/settings");
  await page.getByLabel("DeepSeek 朗读音色").selectOption("tide");
  await page.getByLabel("朗读语速",{exact:true}).selectOption("1.5");
  await page.goto("/chapters/chapter-ui");
  await page.getByRole("button",{name:"朗读本章",exact:true}).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as {voiceTest:{audio:unknown[]}}).voiceTest.audio.length)).toBe(1);
  await expect(page.getByRole("button",{name:"暂停朗读",exact:true})).toBeVisible();
  const first = await page.evaluate(() => (window as unknown as {voiceTest:{audio:Array<{playbackRate:number;paused:boolean}>}}).voiceTest.audio[0]);
  expect(first.playbackRate).toBe(1.5);
  expect(first.paused).toBe(false);
  const chapterRequest = voiceRequests.find(request => request.pathname === "/api/v1/chapters/chapter-ui/speech");
  expect(chapterRequest?.voiceId).toBe("tide");
  expect(chapterRequest?.body).not.toBeNull();
  const body = JSON.parse(chapterRequest!.body!);
  expect(body.revision).toBe(1);
  expect(typeof body.text).toBe("string");
  expect(body.text.length).toBeGreaterThan(0);
  await page.getByRole("button",{name:"暂停朗读",exact:true}).click();
  await expect(page.getByRole("button",{name:"继续朗读",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"继续朗读",exact:true}).click();
  await page.evaluate(() => {
    const text = document.querySelector('[data-block-id="b2"]')!;
    const range = document.createRange(); range.selectNodeContents(text);
    const selection=window.getSelection()!;selection.removeAllRanges();selection.addRange(range);
    text.dispatchEvent(new MouseEvent("mouseup", {bubbles:true}));
  });
  await page.getByRole("button",{name:"朗读这段",exact:true}).click();
  await expect.poll(() => voiceRequests.filter(request => request.pathname === "/api/v1/chapters/chapter-ui/speech").length).toBe(2);
  await page.getByRole("button",{name:"打开霜铃学习助手"}).click();
  const companion = page.locator("#companion-panel");
  await expect(companion).toBeVisible();
  await companion.getByRole("button",{name:"开始语音输入"}).click();
  await expect(companion.getByText("正在听，请说话…",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"播放本章",exact:true})).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as {voiceTest:{audio:Array<{paused:boolean}>}}).voiceTest.audio.every(audio => audio.paused))).toBe(true);
  await capture(page,"reader-microphone");
  expect(errors).toEqual([]);
});

test("compact composer keeps voice feedback below the input controls", async ({ page }) => {
  const { errors } = await voiceFixture(page);
  await page.goto(`/conversations?session=${session.id}`);
  await page.getByRole("button", { name: "打开霜铃学习助手" }).click();
  const panel = page.locator("#companion-panel");
  const feedback = panel.locator(".conv-voice-feedback");
  const expectFeedbackBelowInput = async () => {
    const controlsBottom = await panel.locator(".conv-input-line :is(textarea, button)").evaluateAll(controls =>
      Math.max(...controls.map(control => control.getBoundingClientRect().bottom)),
    );
    expect((await feedback.boundingBox())!.y).toBeGreaterThanOrEqual(controlsBottom);
  };
  await expect(feedback).toBeEmpty();
  expect((await panel.locator(".conv-composer").boundingBox())!.height).toBeLessThanOrEqual(76);
  await panel.getByRole("button", { name: "开始语音输入", exact: true }).click();
  await expect(feedback).toContainText("正在听");
  await expectFeedbackBelowInput();
  await page.evaluate(() => (window as unknown as {voiceTest:{captures:Array<{onerror:(event:unknown)=>void}>}}).voiceTest.captures.at(-1)!.onerror({error:"no-speech"}));
  await expect(panel.getByRole("alert")).toContainText("没有识别到语音");
  await expectFeedbackBelowInput();
  await panel.getByRole("button", { name: "开始语音输入", exact: true }).click();
  await page.evaluate(() => (window as unknown as {voiceTest:{captures:Array<{onerror:(event:unknown)=>void}>}}).voiceTest.captures.at(-1)!.onerror({error:"not-allowed"}));
  await expect(panel.getByRole("alert")).toContainText("麦克风权限被拒绝");
  await expectFeedbackBelowInput();
  await panel.getByLabel("想对老师说什么").fill("继续使用文字提问");
  await expect(panel.getByTestId("send-turn")).toBeEnabled();
  expect(errors).toEqual([]);
});

test("permission rejection and unsupported browser keep keyboard input usable", async ({page}) => {
  const {errors}=await voiceFixture(page); await page.goto(`/conversations?session=${session.id}`);
  const full=page.locator(".conversation-content--full");
  await full.getByRole("button",{name:"开始语音输入"}).click();
  await page.evaluate(() => (window as unknown as {voiceTest:{captures:Array<{onerror:(event:unknown)=>void}>}}).voiceTest.captures.at(-1)!.onerror({error:"not-allowed"}));
  await expect(full.getByRole("alert")).toContainText("麦克风权限被拒绝");
  await full.locator("textarea").fill("仍可打字"); await expect(full.getByTestId("send-turn")).toBeEnabled();
  await capture(page,"permission-denied");
  await page.addInitScript(() => {Object.defineProperty(window,"SpeechRecognition",{value:undefined,configurable:true});Object.defineProperty(window,"webkitSpeechRecognition",{value:undefined,configurable:true});});
  await page.reload();
  const unsupported = full.getByTestId("voice-input");
  await expect(unsupported).toBeDisabled();
  await expect(unsupported).toHaveAttribute("title", "当前浏览器不支持语音输入，可直接打字。");
  await full.locator("textarea").fill("纯文字问题"); await expect(full.getByTestId("send-turn")).toBeEnabled();
  expect(errors).toEqual([]);
});

test("records actual Chrome speech capabilities without claiming audible speech or recognized input", async ({page}) => {
  const state = await fixture(page); state.account.preferences.voice_preference = "INPUT_AND_OUTPUT";
  await page.route("**/api/v1/quiz-options/conversation", route => route.fulfill({json:{stage:"JUNIOR",max_question_count:3,allowed_difficulties:["EASY"],allowed_question_types:["CHOICE"]}}));
  await page.route("**/api/v1/quiz-generation-jobs**", route => route.fulfill({json:{items:[]}}));
  await page.goto("/settings");
  await page.waitForTimeout(1600);
  const evidence = await page.evaluate(async () => ({
    userAgent:navigator.userAgent,
    speechRecognition:Boolean((window as unknown as {SpeechRecognition?:unknown;webkitSpeechRecognition?:unknown}).SpeechRecognition || (window as unknown as {webkitSpeechRecognition?:unknown}).webkitSpeechRecognition),
    synthesis:Boolean(window.speechSynthesis),
    voices:window.speechSynthesis?.getVoices().map(v=>({name:v.name,lang:v.lang,localService:v.localService})),
    mediaDevices:Boolean(navigator.mediaDevices),
    microphonePermission: await navigator.permissions.query({name:"microphone" as PermissionName}).then(p=>p.state).catch(()=>"unavailable"),
    audioInputCount: await navigator.mediaDevices.enumerateDevices().then(devices=>devices.filter(d=>d.kind==="audioinput").length).catch(()=>null),
    audibleSpeechVerified:false,actualRecognitionVerified:false,
  }));
  await mkdir("test-results/browser-voice",{recursive:true});
  await capture(page,"actual-voice-settings");
  await page.goto(`/conversations?session=${session.id}`);
  const full=page.locator(".conversation-content--full");
  const microphone=full.getByRole("button",{name:"开始语音输入"});
  if(await microphone.isEnabled()) {
    await microphone.click();
    await page.waitForTimeout(3000);
  }
  const actualInputNotice=await full.locator(".conv-voice-feedback").textContent();
  await writeFile("test-results/reoptimize-20261129/browser-voice/actual-capabilities.json",JSON.stringify({...evidence,actualInputNotice},null,2));
  await capture(page,"actual-microphone-attempt");
});

for (const width of [1366,390]) test(`interactive DeepSeek narration uses the selected platform voice and microphone cancels it at ${width}px`, async ({page}) => {
  const {errors, voiceRequests}=await voiceFixture(page);
  const bridge=readFileSync(new URL("../../../backend/app/modules/interactive/bridge.js",import.meta.url),"utf8");
  const manifest={schema_version:"k12-interactive-v1",content_key:"voice-test",title:"语音集成课件",purpose:"GAME",stage:"JUNIOR",subject:"数学",entry:"index.html",cover:null,summary:"平台语音测试",knowledge_points:[],capabilities:["SCENES","CHECKPOINTS","COMPLETION"],scenes:[{id:"main",title:"开始",summary:"观察"}],prompts:[{id:"audio-prompt",scene_id:"main",text:"平台配音讲解。",trigger:"MANUAL"}]};
  const activity={id:"interactive-session-ui",resource_id:"interactive-ui",revision_id:"interactive-version-ui",stage:"JUNIOR",status:"ACTIVE",base_revision:0,current_scene_id:"main",game_state:{},host_state:{},game_result:null,completion_source:null,created_at:session.created_at,updated_at:session.created_at,completed_at:null};
  const html=`<!doctype html><html><head><script>${bridge}</script></head><body><h1>语音集成课件</h1><script>K12.ready();</script></body></html>`;
  await page.route("**/api/v1/interactive/sessions",route=>route.fulfill({json:route.request().method()==="POST"?activity:{items:[]}}));
  await page.route("**/api/v1/interactive/sessions/interactive-session-ui/checkpoint",route=>route.fulfill({json:{...activity,base_revision:route.request().postDataJSON().base_revision+1}}));
  await page.route("**/api/v1/interactive/sessions/interactive-session-ui",route=>route.fulfill({json:{session:activity,resource:{id:"interactive-ui",title:manifest.title,purpose:"GAME",subject:"数学"},manifest}}));
  await page.route("**/api/v1/interactive/sessions/interactive-session-ui/document",route=>route.fulfill({json:{session_id:activity.id,revision_id:activity.revision_id,document_html:html,manifest}}));
  await page.setViewportSize({width,height:900});
  await page.goto("/interactive/interactive-ui");
  await page.getByRole("button",{name:"开始学习",exact:true}).click();
  await page.getByRole("button",{name:"播放讲解",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>(window as unknown as {voiceTest:{audio:unknown[]}}).voiceTest.audio.length)).toBe(1);
  await expect(page.getByRole("button",{name:"暂停讲解",exact:true})).toBeVisible();
  expect(voiceRequests[0]).toEqual({pathname:"/api/v1/interactive/sessions/interactive-session-ui/speech/audio-prompt",voiceId:"stella",body:null});
  await page.getByLabel("声音设置",{exact:true}).click();
  await expect(page.getByLabel("朗读音色",{exact:true})).toBeEnabled();
  await expect(page.getByLabel("朗读音色",{exact:true}).locator('option[value="tide"]')).toHaveCount(1);
  await page.getByLabel("朗读音色",{exact:true}).selectOption("tide");
  await page.getByLabel("朗读语速",{exact:true}).selectOption("1.5");
  await page.getByLabel("声音设置",{exact:true}).click();
  await page.getByRole("button",{name:"重播本段",exact:true}).click();
  await expect.poll(()=>voiceRequests.length).toBe(2);
  expect(voiceRequests[1].voiceId).toBe("tide");
  expect(await page.evaluate(()=>{const audio=(window as unknown as {voiceTest:{audio:Array<{playbackRate:number;paused:boolean}>}}).voiceTest.audio.at(-1)!;return {rate:audio.playbackRate,paused:audio.paused};})).toEqual({rate:1.5,paused:false});
  await page.getByRole("button",{name:"暂停讲解",exact:true}).click();
  await expect(page.getByRole("button",{name:"继续讲解",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"继续讲解",exact:true}).click();
  await expect(page.getByRole("button",{name:"暂停讲解",exact:true})).toBeVisible();
  await capture(page,`interactive-audio-${width}`);
  await page.getByRole("button",{name:"打开霜铃学习助手"}).click();
  await page.locator("#companion-panel").getByRole("button",{name:"开始语音输入"}).click();
  expect(await page.evaluate(()=>(window as unknown as {voiceTest:{audio:Array<{paused:boolean}>}}).voiceTest.audio.every(audio=>audio.paused))).toBe(true);
  await page.locator("#companion-panel textarea").fill("");
  await result(page,"我想问这个实验");
  await expect(page.locator("#companion-panel textarea")).toHaveValue("我想问这个实验");
  await expect(page.locator("#companion-panel").getByText("正在听，请说话…",{exact:true})).toBeVisible();
  await capture(page,`interactive-microphone-${width}`);
  await page.locator("#companion-panel").getByRole("button",{name:"收起对话"}).click();
  expect(errors).toEqual([]);
});
