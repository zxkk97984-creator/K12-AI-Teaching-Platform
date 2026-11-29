(async () => {
  const m = window.__museum;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const wait = async (fn, timeout = 12000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try {
        if (fn()) return true;
      } catch (e) {}
      await sleep(250);
    }
    return false;
  };
  const key = (code, k) => document.dispatchEvent(new KeyboardEvent('keydown', { code, key: k, bubbles: true }));
  const click = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.click();
    return true;
  };
  if (m.getState().mode === 'intro') {
    await m.start();
  }
  await wait(() => m.getState().mode === 'explore', 20000);
  const log = [];
  for (let i = 0; i < 30; i++) {
    const st = m.guide.state();
    if (!st.active || !st.step) {
      log.push({ i, step: null, mode: m.getState().mode });
      break;
    }
    const step = st.step;
    log.push({ i, step, mode: m.getState().mode });
    if (step === 'finale') break;
    if (m.getState().mode !== 'explore') {
      key('Escape', 'Escape');
      await wait(() => m.getState().mode === 'explore', 6000);
    }
    if (step.startsWith('intro') || step.startsWith('travel') || step.startsWith('main') || step.startsWith('story') || step.startsWith('ai-history')) {
      key('KeyT', 't');
      await wait(() => !m.guide.isTeleporting, 8000);
      await sleep(900);
    }
    if (step.startsWith('main')) {
      key('KeyE', 'e');
      await wait(() => m.getState().mode === 'focus', 5000);
      await sleep(500);
      click('#mission-assist');
      await sleep(1400);
      if (m.getState().modal === 'reward') {
        click('#reward-primary');
        await sleep(1000);
      }
      if (m.getState().mode === 'focus') {
        key('Escape', 'Escape');
        await wait(() => m.getState().mode === 'explore', 6000);
      }
    } else if (step.startsWith('story') || step.startsWith('ai-history')) {
      key('KeyE', 'e');
      await wait(() => m.getState().mode === 'focus', 5000);
      await sleep(500);
      if (!click('#focus-tab-knowledge')) {
        // 有时候第一次点击被窗口激活吞掉，再点一次
        click('#focus-tab-knowledge');
      }
      await sleep(900);
      click('.story-skip');
      await sleep(900);
      if (m.getState().mode === 'focus') {
        key('Escape', 'Escape');
        await wait(() => m.getState().mode === 'explore', 6000);
      }
      await sleep(500);
    }
  }
  return JSON.stringify({
    log,
    mode: m.getState().mode,
    progress: m.getState().progress,
    aiHistory: m.app.progress.aiHistoryDone,
    finaleVisible: !document.querySelector('#finale-panel').classList.contains('hidden'),
    errors: m.getErrors(),
    learned: m.app.progress.storiesSeen.length,
  });
})()
