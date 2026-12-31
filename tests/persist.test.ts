// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Emitter } from "../src/emitter";
import { localStorageStore, persist, type StateStore } from "../src/state/persist";

const createTarget = () => {
  const events = new Emitter<{ stateChange: null; destroy: null }>();
  let state: unknown = "start";
  return {
    getState: () => state,
    setState: (next: unknown) => {
      if (next === "invalid" || next === "{oops") throw new Error("not a state");
      state = next;
      events.emit("stateChange", null);
    },
    on: (event: "stateChange" | "destroy", listener: () => void) => events.on(event, listener),
    destroy: () => {
      events.emit("destroy", null);
      events.clear();
    },
  };
};
const createStore = (saved: unknown) => {
  const save = vi.fn<(state: unknown) => void | Promise<void>>();
  return { load: () => saved, save } satisfies StateStore<unknown>;
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("keeping a chart in storage", () => {
  it("restores what was saved without saving it again", async () => {
    const target = createTarget();
    const store = createStore("saved");
    await persist(target, store);
    expect(target.getState()).toBe("saved");
    vi.runAllTimers();
    expect(store.save).not.toHaveBeenCalled();
  });

  it("saves the latest state once changes pause", async () => {
    const target = createTarget();
    const store = createStore(null);
    await persist(target, store, { delay: 100 });
    for (const state of ["a", "b", "c"]) {
      target.setState(state);
      vi.advanceTimersByTime(90);
    }
    expect(store.save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10);
    expect(store.save.mock.calls).toEqual([["c"]]);
  });

  it("saves at once when the page is left or the chart destroyed", async () => {
    const target = createTarget();
    const store = createStore(null);
    await persist(target, store);
    target.setState("a");
    dispatchEvent(new Event("pagehide"));
    expect(store.save.mock.calls).toEqual([["a"]]);
    target.setState("b");
    target.destroy();
    expect(store.save.mock.calls).toEqual([["a"], ["b"]]);
    vi.runAllTimers();
    dispatchEvent(new Event("pagehide"));
    expect(store.save).toHaveBeenCalledTimes(2);
  });

  it("stops when asked to, after saving what is pending", async () => {
    const target = createTarget();
    const store = createStore(null);
    const stop = await persist(target, store);
    target.setState("a");
    stop();
    target.setState("b");
    vi.runAllTimers();
    expect(store.save.mock.calls).toEqual([["a"]]);
  });

  it("reports a corrupt store and goes on saving", async () => {
    localStorage.setItem("chart", "{oops");
    const target = createTarget();
    const onError = vi.fn();
    await persist(target, localStorageStore("chart"), { onError });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(target.getState()).toBe("start");
    target.setState("a");
    vi.runAllTimers();
    expect(localStorage.getItem("chart")).toBe('"a"');
  });

  it("never replaces what is stored when loading failed", async () => {
    const target = createTarget();
    const onError = vi.fn();
    const store = { load: () => Promise.reject(new Error("offline")), save: vi.fn() };
    await persist(target, store, { onError });
    expect(onError.mock.calls[0]![0].message).toBe("offline");
    target.setState("a");
    vi.runAllTimers();
    dispatchEvent(new Event("pagehide"));
    target.destroy();
    expect(store.save).not.toHaveBeenCalled();
  });

  it("saves changes made while a slow store found nothing", async () => {
    const target = createTarget();
    let answer = (_: unknown) => {};
    const store = { load: () => new Promise((resolve) => (answer = resolve)), save: vi.fn() };
    const done = persist(target, store);
    target.setState("early");
    answer(null);
    await done;
    vi.runAllTimers();
    expect(store.save.mock.calls).toEqual([["early"]]);
  });

  it("waits for a slow save, then saves only the latest state", async () => {
    const target = createTarget();
    const store = createStore(null);
    let finish = () => {};
    store.save.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    await persist(target, store);
    for (const state of ["a", "b", "c"]) {
      target.setState(state);
      vi.runAllTimers();
    }
    expect(store.save.mock.calls).toEqual([["a"]]);
    finish();
    await vi.runAllTimersAsync();
    expect(store.save.mock.calls).toEqual([["a"], ["c"]]);
  });

  it("waits for a slow save also when the page was left and came back meanwhile", async () => {
    const target = createTarget();
    const store = createStore(null);
    store.save.mockImplementationOnce(() => new Promise<void>(() => {}));
    await persist(target, store);
    target.setState("a");
    vi.runAllTimers();
    dispatchEvent(new Event("pagehide"));
    target.setState("b");
    vi.runAllTimers();
    expect(store.save.mock.calls).toEqual([["a"]]);
  });

  it("does not wait for a slow save when the page is left", async () => {
    const target = createTarget();
    const store = createStore(null);
    store.save.mockImplementationOnce(() => new Promise<void>(() => {}));
    await persist(target, store);
    target.setState("a");
    vi.runAllTimers();
    target.setState("b");
    dispatchEvent(new Event("pagehide"));
    expect(store.save).toHaveBeenLastCalledWith("b");
  });

  it("reports a state the chart refuses", async () => {
    const target = createTarget();
    const onError = vi.fn();
    await persist(target, createStore("invalid"), { onError });
    expect(onError.mock.calls[0]![0].message).toBe("not a state");
  });

  it("reports a failed save and tries again after the next change", async () => {
    const target = createTarget();
    const store = createStore(null);
    store.save.mockRejectedValueOnce(new Error("offline"));
    const onError = vi.fn();
    await persist(target, store, { onError });
    target.setState("a");
    await vi.runAllTimersAsync();
    expect(onError.mock.calls[0]![0].message).toBe("offline");
    target.setState("b");
    await vi.runAllTimersAsync();
    expect(store.save).toHaveBeenLastCalledWith("b");
  });

  it("leaves a chart alone that was destroyed while its state was loading", async () => {
    const target = createTarget();
    let answer = (_: unknown) => {};
    const store = { load: () => new Promise((resolve) => (answer = resolve)), save: vi.fn() };
    const done = persist(target, store);
    target.destroy();
    answer("saved");
    await done;
    expect(target.getState()).toBe("start");
    dispatchEvent(new Event("pagehide"));
    expect(store.save).not.toHaveBeenCalled();
  });
});
