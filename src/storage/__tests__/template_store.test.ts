import { createTemplate } from "src/domain/template_mapping";
import { initialMapperState } from "src/domain/mapper_state";
import {
  LocalTemplateStore,
  MemoryTemplateStore,
  STORAGE_KEY,
} from "src/storage/template_store";
import { snapshotOf } from "src/domain/__tests__/fixtures";

class FakeStorage implements Storage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

const template = (name: string) =>
  createTemplate(
    { name, store: "Calgary", variant: "" },
    initialMapperState,
    snapshotOf([]),
  );

describe("template stores", () => {
  it("saves, updates and removes templates in localStorage", async () => {
    const storage = new FakeStorage();
    const store = new LocalTemplateStore(storage);
    const a = template("A");
    await store.save(a);
    await store.save({ ...a, name: "A2" });
    await store.save(template("B"));
    expect((await store.list()).map((t) => t.name)).toEqual(["A2", "B"]);
    await store.remove(a.id);
    expect(
      (await new LocalTemplateStore(storage).list()).map((t) => t.name),
    ).toEqual(["B"]);
  });

  it("keeps unreadable data instead of overwriting it", async () => {
    const storage = new FakeStorage();
    storage.setItem(STORAGE_KEY, "{ broken");
    const store = new LocalTemplateStore(storage);
    expect(await store.list()).toEqual([]);
    const backups = [...storage.data.keys()].filter((k) =>
      k.includes("unreadable"),
    );
    expect(backups).toHaveLength(1);
  });

  it("has an in-memory fallback", async () => {
    const store = new MemoryTemplateStore();
    await store.save(template("A"));
    expect(await store.list()).toHaveLength(1);
    expect(store.persistent).toBe(false);
  });
});
