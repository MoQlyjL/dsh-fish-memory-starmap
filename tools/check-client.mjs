/** 不上宿主，用假的 window.__ModuleLoader__ + 假 react 跑一遍 client.js 的注册逻辑。 */
const registered = [];
let applyFn = null;

const fakeReact = {
  createElement: () => null,
  useRef: (v) => ({ current: v }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
};

globalThis.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      const exp = factory((name) => {
        if (name === "react") return fakeReact;
        throw new Error("unexpected require: " + name);
      });
      applyFn = exp.apply;
      if (typeof applyFn !== "function") throw new Error("client.js 没导出 apply");
      if (!Array.isArray(exp.inject)) throw new Error("client.js 没导出 inject");
    },
  },
};

await import("../lib/client.js");

const ctx = {
  get: () => null,
  effect(fn) { const d = fn(); return () => { try { d?.(); } catch { /* 忽略 */ } }; },
  slots: {
    register(def, comp) { registered.push({ def, comp }); return () => {}; },
    inject(name, fn) {
      const r = fn();
      if (r && typeof r[Symbol.iterator] === "function" && typeof r.next === "function") {
        for (const _ of r) { /* 把 generator 里的 yield 跑完 */ }
      }
      return () => {};
    },
  },
};

applyFn(ctx);

const main = registered.find((r) => r.def.name === "main");
const side = registered.find((r) => r.def.name === "sidebar.panellist");
if (!main) throw new Error("没注册 main 面板");
if (!side) throw new Error("没注册 sidebar.panellist 入口");
if (side.def.id !== main.def.key) throw new Error("侧栏 id 和 main key 对不上：" + side.def.id + " vs " + main.def.key);
if (typeof side.comp !== "function") throw new Error("侧栏图标不是组件");
if (typeof main.comp !== "function") throw new Error("主面板不是组件");

console.log("client ok:", main.def.key, "| label =", side.def.label(), "| order =", side.def.order);
