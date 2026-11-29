// =============================================================================
// 电路模型：端口、连线、逻辑门求值与真值表校验
// 纯逻辑模块，不依赖 three.js，便于单独测试与复用。
// =============================================================================
import { GATE_TYPES } from './data.js';

export class Circuit {
  constructor(level) {
    this.level = level;
    this.wires = new Map(); // 目标输入端口 → 源输出端口
    this.inputValues = new Map(); // 开关 id → 0 / 1
    this.resetLevel(level);
  }

  resetLevel(level = this.level) {
    this.level = level;
    this.wires.clear();
    this.inputValues.clear();
    for (const sw of level.switches || []) this.inputValues.set(sw.id, 0);
    if (level.kind === 'binary') {
      // 位权关卡：默认给一个错误的初始值（例如 0000），让玩家自己组成目标
      for (const sw of level.switches || []) this.inputValues.set(sw.id, 0);
    }
  }

  resetWires() {
    this.wires.clear();
  }

  // --------------------------------- 端口判定 ---------------------------------
  hasInput(id) {
    return this.inputValues.has(id);
  }

  isOutputPort(portId) {
    if (this.inputValues.has(portId)) return true;
    const [owner, kind] = String(portId).split(':');
    if (kind !== 'out') return false;
    return Boolean((this.level.gates || []).find((gate) => gate.id === owner));
  }

  isInputPort(portId) {
    const [owner, kind] = String(portId).split(':');
    if (!owner || !kind) return false;
    const gate = (this.level.gates || []).find((item) => item.id === owner);
    if (gate) {
      const type = GATE_TYPES[gate.type];
      if (kind === 'in') return type.inputs === 1;
      return type.inputs === 2 && (kind === 'in1' || kind === 'in2');
    }
    return (this.level.bulbs || []).some((bulb) => bulb.id === owner) && kind === 'in';
  }

  portLabel(portId) {
    if (this.inputValues.has(portId)) {
      const sw = (this.level.switches || []).find((item) => item.id === portId);
      return sw ? `开关 ${sw.label}` : portId;
    }
    const [owner, kind] = String(portId).split(':');
    const gate = (this.level.gates || []).find((item) => item.id === owner);
    if (gate) {
      const name = GATE_TYPES[gate.type].name;
      if (kind === 'out') return `${name} 输出`;
      if (kind === 'in') return `${name} 输入`;
      return `${name} 输入 ${kind === 'in1' ? '1' : '2'}`;
    }
    const bulb = (this.level.bulbs || []).find((item) => item.id === owner);
    if (bulb) return `${bulb.label} 输入`;
    return portId;
  }

  // --------------------------------- 连线操作 ---------------------------------
  connect(source, target) {
    if (!this.isOutputPort(source)) {
      return { ok: false, error: '起点必须是输出端口（开关或逻辑门的输出）。' };
    }
    if (!this.isInputPort(target)) {
      return { ok: false, error: '终点必须是输入端口（逻辑门输入或灯泡输入）。' };
    }
    if (this.wires.get(target) === source) {
      return { ok: false, error: '这两个端口已经连接好了。' };
    }
    const replaced = this.wires.has(target);
    this.wires.set(target, source);
    return { ok: true, replaced };
  }

  disconnect(target) {
    return this.wires.delete(target);
  }

  hasWire(target) {
    return this.wires.has(target);
  }

  // --------------------------------- 输入操作 ---------------------------------
  setInput(id, value) {
    if (!this.inputValues.has(id)) return false;
    this.inputValues.set(id, value ? 1 : 0);
    return true;
  }

  toggleInput(id) {
    if (!this.inputValues.has(id)) return false;
    this.inputValues.set(id, this.inputValues.get(id) ? 0 : 1);
    return true;
  }

  getInput(id) {
    return this.inputValues.get(id) || 0;
  }

  getInputs() {
    return Object.fromEntries(this.inputValues);
  }

  binaryValue() {
    let total = 0;
    for (const sw of this.level.switches || []) {
      if (!sw.bit) continue;
      total += sw.bit * this.getInput(sw.id);
    }
    return total;
  }

  binaryString() {
    const bits = (this.level.switches || [])
      .filter((sw) => sw.bit)
      .sort((a, b) => b.bit - a.bit);
    if (!bits.length) return '0';
    return bits.map((sw) => String(this.getInput(sw.id))).join('');
  }

  // --------------------------------- 求值 ------------------------------------
  /**
   * 计算电路输出。
   * @param {object|null} overrideInputs 临时覆盖的输入（例如测试某一行真值表）
   */
  evaluate(overrideInputs = null) {
    const inputs = this.getInputs();
    if (overrideInputs) Object.assign(inputs, overrideInputs);
    const gateMap = new Map((this.level.gates || []).map((gate) => [gate.id, gate]));
    const gateMemo = new Map();
    const visitingGates = new Set();

    const gateOutput = (gateId) => {
      if (gateMemo.has(gateId)) return gateMemo.get(gateId);
      if (visitingGates.has(gateId)) return 0; // 出现环路时按 0 处理
      visitingGates.add(gateId);
      const gate = gateMap.get(gateId);
      if (!gate) {
        visitingGates.delete(gateId);
        return 0;
      }
      const type = GATE_TYPES[gate.type];
      const out =
        type.inputs === 1
          ? type.fn(inputValue(`${gate.id}:in`))
          : type.fn(inputValue(`${gate.id}:in1`), inputValue(`${gate.id}:in2`));
      visitingGates.delete(gateId);
      gateMemo.set(gateId, out);
      return out;
    };

    const outputValue = (portId) => {
      if (Object.prototype.hasOwnProperty.call(inputs, portId)) {
        return inputs[portId] ? 1 : 0;
      }
      const [owner, kind] = String(portId).split(':');
      if (kind === 'out' && gateMap.has(owner)) return gateOutput(owner);
      return 0;
    };

    const inputValue = (portId) => {
      const source = this.wires.get(portId);
      return source ? outputValue(source) : 0;
    };

    const gateValues = {};
    for (const gate of this.level.gates || []) gateValues[gate.id] = gateOutput(gate.id);

    const bulbValues = {};
    for (const bulb of this.level.bulbs || []) bulbValues[bulb.id] = inputValue(`${bulb.id}:in`);

    return { inputs, gateValues, bulbValues };
  }

  // --------------------------------- 目标校验 ---------------------------------
  /**
   * 校验当前电路是否满足关卡目标。
   * 逻辑关卡：遍历目标真值表的所有输入组合，逐行比较所有灯泡输出。
   * 位权关卡：比较二进制数值。
   */
  checkTarget() {
    if (this.level.kind === 'binary') {
      const value = this.binaryValue();
      const passed = value === this.level.targetValue;
      return {
        passed,
        rows: [
          {
            label: '二进制数值',
            actual: [value],
            expected: [this.level.targetValue],
            ok: passed,
          },
        ],
      };
    }

    const rows = [];
    let passed = true;
    for (const row of this.level.targetTruth || []) {
      const result = this.evaluate({ A: row.A, B: row.B });
      const actual = (this.level.bulbs || []).map((bulb) => result.bulbValues[bulb.id] || 0);
      const ok = actual.every((value, index) => value === row.out[index]);
      if (!ok) passed = false;
      rows.push({ A: row.A, B: row.B, actual, expected: row.out, ok });
    }
    return { passed, rows };
  }

  /** 连接是否完整（所有门输入与灯泡输入都已接线）——用于提示玩家 */
  missingInputs() {
    const missing = [];
    for (const gate of this.level.gates || []) {
      const type = GATE_TYPES[gate.type];
      const ports = type.inputs === 1 ? [`${gate.id}:in`] : [`${gate.id}:in1`, `${gate.id}:in2`];
      for (const port of ports) if (!this.wires.has(port)) missing.push(port);
    }
    for (const bulb of this.level.bulbs || []) {
      if (!this.wires.has(`${bulb.id}:in`)) missing.push(`${bulb.id}:in`);
    }
    return missing;
  }

  /** 当前连线数量 */
  wireCount() {
    return this.wires.size;
  }
}
