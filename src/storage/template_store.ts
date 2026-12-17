import type { FlyerTemplate } from "src/domain/template";
import { exportTemplates, parseTemplates } from "src/domain/template";

/**
 * Where templates are kept. Phase 2 stores them in the browser; a backend
 * store (shared between team members) can implement the same interface.
 */
export type TemplateStore = {
  list(): Promise<FlyerTemplate[]>;
  save(template: FlyerTemplate): Promise<void>;
  remove(id: string): Promise<void>;
  /** True if templates survive closing the app. */
  readonly persistent: boolean;
};

export const STORAGE_KEY = "lucky-flyer:templates:v1";

export class MemoryTemplateStore implements TemplateStore {
  readonly persistent: boolean = false;
  private templates = new Map<string, FlyerTemplate>();

  async list() {
    return [...this.templates.values()];
  }

  async save(template: FlyerTemplate) {
    this.templates.set(template.id, template);
  }

  async remove(id: string) {
    this.templates.delete(id);
  }
}

/**
 * Stores templates in localStorage of the app's iframe. Templates contain
 * layout data only (no credentials), so browser storage is appropriate.
 * Data stays in this browser profile: use JSON export to back up or share.
 */
export class LocalTemplateStore implements TemplateStore {
  readonly persistent: boolean = true;

  constructor(private readonly storage: Storage) {}

  private read(): FlyerTemplate[] {
    const text = this.storage.getItem(STORAGE_KEY);
    if (!text) return [];
    const parsed = parseTemplates(text);
    if (parsed.ok) return parsed.templates;
    // Keep unreadable data instead of overwriting it on the next save.
    this.storage.setItem(`${STORAGE_KEY}:unreadable:${Date.now()}`, text);
    this.storage.removeItem(STORAGE_KEY);
    return [];
  }

  private write(templates: FlyerTemplate[]) {
    this.storage.setItem(STORAGE_KEY, exportTemplates(templates));
  }

  async list() {
    return this.read();
  }

  async save(template: FlyerTemplate) {
    const all = this.read().filter((t) => t.id !== template.id);
    this.write([...all, template]);
  }

  async remove(id: string) {
    this.write(this.read().filter((t) => t.id !== id));
  }
}

/** Uses localStorage when the browser allows it, otherwise memory. */
export function createTemplateStore(): TemplateStore {
  try {
    const storage = window.localStorage;
    const probe = `${STORAGE_KEY}:probe`;
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return new LocalTemplateStore(storage);
  } catch {
    return new MemoryTemplateStore();
  }
}
