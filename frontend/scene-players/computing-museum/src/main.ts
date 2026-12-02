import './style.css';
import { MuseumApp } from './app';
import { isSceneInit, SCENE_CHANNEL, type SceneEvent } from '../../../src/features/experiences3d/protocol';

const origin = window.location.origin;

function send(message: SceneEvent): void {
  window.parent.postMessage(message, origin);
}

function showFatal(message: string): void {
  document.getElementById('intro')?.classList.add('hidden');
  document.getElementById('loading')?.classList.remove('hidden');
  const phase = document.getElementById('loading-phase');
  if (phase) phase.textContent = message;
}

function onInit(event: MessageEvent<unknown>): void {
  if (event.source !== window.parent || event.origin !== origin || !isSceneInit(event.data)) return;
  window.removeEventListener('message', onInit);
  const { audience, storageKey } = event.data;

  const boot = async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('#scene');
    if (!canvas) throw new Error('缺少 3D 画布。');
    const app = new MuseumApp(canvas, audience, storageKey);
    if (import.meta.env.DEV) Object.assign(window, { __museumApp: app });

    let disposed = false;
    app.onLoadingProgress = (label, progress) => {
      if (!disposed) send({ channel: SCENE_CHANNEL, type: 'progress', label, progress });
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      app.dispose();
    };
    window.addEventListener('pagehide', (event) => {
      if (event.persisted) app.progress.flush();
      else dispose();
    });
    document.querySelectorAll('[data-scene-exit]').forEach((button) => {
      button.addEventListener('click', () => {
        dispose();
        send({ channel: SCENE_CHANNEL, type: 'exit' });
      });
    });

    try {
      await app.boot();
      if (!disposed) send({ channel: SCENE_CHANNEL, type: 'ready' });
    } catch (error) {
      dispose();
      throw error;
    }
  };
  void boot().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    showFatal(message);
    send({ channel: SCENE_CHANNEL, type: 'error', message });
  });
}

if (window.parent === window) showFatal('请从霜铃 K12 的「3D 体验」进入场景。');
else window.addEventListener('message', onInit);
