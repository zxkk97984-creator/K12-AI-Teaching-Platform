/** Two independent pointers let a visitor walk and turn at the same time. */
export class TouchNavigation {
  readonly stick = document.getElementById('walk-stick')!;
  private readonly knob = this.stick.firstElementChild as HTMLElement;
  private readonly events = new AbortController();
  private walkPointer: number | null = null;
  private lookPointer: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private enabled = false;
  active = window.matchMedia('(pointer: coarse)').matches;
  forward = 0;
  strafe = 0;

  constructor(canvas: HTMLCanvasElement, turn: (dx: number, dy: number) => void) {
    const signal = this.events.signal;
    this.updateVisibility();
    // Hybrid tablets can switch back to a real mouse without reloading.
    document.addEventListener('pointerdown', (event) => {
      const touch = event.pointerType !== 'mouse';
      if (this.active === touch) return;
      this.reset();
      this.active = touch;
      this.updateVisibility();
    }, { capture: true, signal });

    this.stick.addEventListener('pointerdown', (event) => {
      if (!this.enabled || !this.active || this.walkPointer !== null) return;
      event.preventDefault();
      this.walkPointer = event.pointerId;
      this.stick.setPointerCapture(event.pointerId);
      this.moveStick(event);
    }, { signal });
    this.stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.walkPointer) this.moveStick(event);
    }, { signal });

    canvas.addEventListener('pointerdown', (event) => {
      if (!this.enabled || !this.active || this.lookPointer !== null) return;
      event.preventDefault();
      this.lookPointer = event.pointerId;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    }, { signal });
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.lookPointer) return;
      turn(event.clientX - this.lastX, event.clientY - this.lastY);
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    }, { signal });
    const finish = (event: PointerEvent) => {
      if (event.pointerId === this.lookPointer) this.lookPointer = null;
      if (event.pointerId === this.walkPointer) this.centerStick();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, finish, { signal });
      this.stick.addEventListener(type, finish, { signal });
    }
  }

  private moveStick(event: PointerEvent): void {
    const box = this.stick.getBoundingClientRect();
    const radius = (box.width - this.knob.offsetWidth) / 2;
    if (radius <= 0) return;
    const dx = event.clientX - box.left - box.width / 2;
    const dy = event.clientY - box.top - box.height / 2;
    const divisor = Math.max(radius, Math.hypot(dx, dy));
    this.strafe = dx / divisor;
    this.forward = -dy / divisor;
    this.knob.style.transform = `translate(${this.strafe * radius}px, ${-this.forward * radius}px)`;
  }

  private centerStick(): void {
    this.walkPointer = null;
    this.forward = this.strafe = 0;
    this.knob.style.transform = '';
  }

  private updateVisibility(): void {
    document.documentElement.classList.toggle('touch-navigation', this.active);
    this.stick.hidden = !this.active || !this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.reset();
    this.updateVisibility();
  }

  reset(): void {
    this.lookPointer = null;
    this.centerStick();
  }

  dispose(): void {
    this.setEnabled(false);
    this.events.abort();
  }
}
