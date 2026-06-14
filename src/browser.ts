import fs from 'node:fs/promises';
import { chromium, type Browser, type BrowserContext, type Cookie, type Page } from 'playwright';
import { classifyTarget } from './targets.js';
import { normalizeSnapshotItems, type PageSnapshot, type RawSnapshotItem, type SnapshotElement } from './snapshot.js';

export type OpenResult = {
  url: string;
  title: string;
};

export type BrowserStorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

export interface BrowserDriver {
  open(url: string): Promise<OpenResult>;
  snapshot(): Promise<PageSnapshot>;
  click(target: string): Promise<void>;
  type(target: string, text: string): Promise<void>;
  typeSecret(target: string, text: string): Promise<void>;
  press(key: string): Promise<void>;
  scroll(deltaY: number): Promise<void>;
  waitFor(target: string): Promise<void>;
  wait(ms: number): Promise<void>;
  back(): Promise<OpenResult>;
  forward(): Promise<OpenResult>;
  reload(): Promise<OpenResult>;
  url(): Promise<string>;
  evaluate(code: string): Promise<unknown>;
  screenshot(path: string): Promise<string>;
  cookies(): Promise<Cookie[]>;
  storageState(): Promise<BrowserStorageState>;
  clearCookies(): Promise<void>;
  profileInfo(): Promise<{
    persistent: boolean;
    secure: boolean;
    profilePath: string | null;
    allowDomains: string[];
    readOnly: boolean;
    blockSensitiveOutput: boolean;
    disableEval: boolean;
  }>;
  close(): Promise<void>;
}

export type BrowserDriverOptions = {
  headless?: boolean;
  profilePath?: string;
  secureStateStore?: BrowserStateStore;
  allowDomains?: string[];
  readOnly?: boolean;
  blockSensitiveOutput?: boolean;
  disableEval?: boolean;
};

export type BrowserStateStore = {
  load(): Promise<BrowserStorageState | undefined>;
  save(state: BrowserStorageState): Promise<void>;
};

export class PlaywrightBrowserDriver implements BrowserDriver {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private elements = new Map<string, SnapshotElement>();
  private nextElementId = 1;

  constructor(private readonly options: BrowserDriverOptions = {}) {}

  async open(url: string): Promise<OpenResult> {
    this.assertAllowedUrl(url);
    const page = await this.ensurePage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    return { url: page.url(), title: await page.title() };
  }

  async snapshot(): Promise<PageSnapshot> {
    const page = await this.ensurePage();
    const rawItems = await page
      .locator('a,button,input,textarea,select,[role],[contenteditable="true"],summary,label')
      .evaluateAll((nodes, startId) => {
        let nextId = startId as number;

        const items = nodes.map((node) => {
        const element = node as HTMLElement;
        const tag = element.tagName.toLowerCase();
        const input = element as HTMLInputElement;
        const rect = element.getBoundingClientRect();
        const visible = isVisible(element, rect);
        const ariaLabel = element.getAttribute('aria-label') ?? '';
        const existingId = element.getAttribute('data-clawser-id');
        const id = existingId && /^e\d+$/.test(existingId) ? existingId : visible ? `e${nextId++}` : '';
        if (id) {
          element.setAttribute('data-clawser-id', id);
        }
        const value = tag === 'input' || tag === 'textarea' ? input.value : '';
        const role = element.getAttribute('role') ?? inferRole(tag, input.type);
        const safeValue = tag === 'input' || tag === 'textarea' ? redactValue(input.name || input.placeholder || ariaLabel, input.type, value) : undefined;
        const rawText = element.innerText.trim();
        const text = (rawText || (safeValue === '[redacted]' ? '' : safeValue) || '').trim();
        const name = (ariaLabel || input.placeholder || input.name || rawText || element.getAttribute('title') || '').trim();

        return {
          id: id || undefined,
          role,
          name,
          text,
          selector: id ? `[data-clawser-id="${id}"]` : '',
          visible,
          tag,
          href: tag === 'a' ? (element as HTMLAnchorElement).href : undefined,
          value: safeValue,
          placeholder: input.placeholder || undefined,
          disabled: 'disabled' in element ? Boolean((element as HTMLButtonElement).disabled) : undefined,
          checked: input.type === 'checkbox' || input.type === 'radio' ? input.checked : undefined,
          rect: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          }
        };

        function inferRole(nodeTag: string, inputType: string): string {
          if (nodeTag === 'a') return 'link';
          if (nodeTag === 'button') return 'button';
          if (nodeTag === 'textarea') return 'textbox';
          if (nodeTag === 'select') return 'combobox';
          if (nodeTag === 'input') {
            if (['button', 'submit', 'reset'].includes(inputType)) return 'button';
            if (inputType === 'checkbox') return 'checkbox';
            if (inputType === 'radio') return 'radio';
            return 'textbox';
          }
          return 'generic';
        }

        function isVisible(target: HTMLElement, targetRect: DOMRect): boolean {
          const style = getComputedStyle(target);
          return (
            targetRect.width > 0 &&
            targetRect.height > 0 &&
            style.visibility !== 'hidden' &&
            style.display !== 'none' &&
            Number(style.opacity) !== 0
          );
        }

        function redactValue(inputName: string, inputType: string, inputValue: string): string | undefined {
          if (!inputValue) {
            return '';
          }

          const normalized = `${inputName} ${inputType}`.toLowerCase();
          const sensitive = ['password', 'passcode', 'otp', '2fa', 'two_factor', 'code', 'token', 'secret'].some((word) =>
            normalized.includes(word)
          );

          return sensitive ? '[redacted]' : inputValue;
        }
      });

        return { items, nextId };
      }, this.nextElementId) as { items: RawSnapshotItem[]; nextId: number };

    this.nextElementId = rawItems.nextId;
    const elements = normalizeSnapshotItems(rawItems.items);
    this.elements = new Map(elements.map((element) => [element.id, element]));

    return { url: page.url(), title: await page.title(), elements };
  }

  async click(target: string): Promise<void> {
    const page = await this.ensurePage();
    const element = this.elementForTarget(target);
    if (this.options.readOnly && element && isRiskyClick(element)) {
      throw new Error(`Blocked by read-only mode: ${element.name || element.text || target}`);
    }
    if (element?.href) {
      this.assertAllowedUrl(element.href);
    }
    await page.locator(this.resolveTarget(target)).first().click();
    this.assertAllowedUrl(page.url());
  }

  async type(target: string, text: string): Promise<void> {
    if (this.options.readOnly) {
      throw new Error('Blocked by read-only mode: typing is disabled');
    }
    const page = await this.ensurePage();
    await page.locator(this.resolveTarget(target)).first().fill(text);
  }

  async typeSecret(target: string, text: string): Promise<void> {
    if (this.options.readOnly) {
      throw new Error('Blocked by read-only mode: typing secrets is disabled');
    }
    const page = await this.ensurePage();
    const locator = page.locator(this.resolveTarget(target)).first();
    await locator.fill('');
    await locator.pressSequentially(text, { delay: 25 });
  }

  async press(key: string): Promise<void> {
    const page = await this.ensurePage();
    await page.keyboard.press(key);
  }

  async scroll(deltaY: number): Promise<void> {
    const page = await this.ensurePage();
    await page.mouse.wheel(0, deltaY);
  }

  async waitFor(target: string): Promise<void> {
    const page = await this.ensurePage();
    await page.locator(this.resolveTarget(target)).first().waitFor({ state: 'visible' });
  }

  async wait(ms: number): Promise<void> {
    const page = await this.ensurePage();
    await page.waitForTimeout(ms);
  }

  async back(): Promise<OpenResult> {
    const page = await this.ensurePage();
    await page.goBack({ waitUntil: 'domcontentloaded' });
    return { url: page.url(), title: await page.title() };
  }

  async forward(): Promise<OpenResult> {
    const page = await this.ensurePage();
    await page.goForward({ waitUntil: 'domcontentloaded' });
    return { url: page.url(), title: await page.title() };
  }

  async reload(): Promise<OpenResult> {
    const page = await this.ensurePage();
    await page.reload({ waitUntil: 'domcontentloaded' });
    return { url: page.url(), title: await page.title() };
  }

  async url(): Promise<string> {
    const page = await this.ensurePage();
    return page.url();
  }

  async evaluate(code: string): Promise<unknown> {
    if (this.options.disableEval) {
      throw new Error('Blocked by eval policy: page evaluation is disabled');
    }
    const page = await this.ensurePage();
    return page.evaluate((source) => {
      return eval(source);
    }, code);
  }

  async screenshot(path: string): Promise<string> {
    const page = await this.ensurePage();
    await page.screenshot({ path, fullPage: true });
    return path;
  }

  async cookies(): Promise<Cookie[]> {
    if (this.options.blockSensitiveOutput) {
      throw new Error('Blocked by sensitive output policy: cookies export is disabled');
    }
    const context = await this.ensureContext();
    return context.cookies();
  }

  async storageState(): Promise<BrowserStorageState> {
    if (this.options.blockSensitiveOutput) {
      throw new Error('Blocked by sensitive output policy: storage state export is disabled');
    }
    const context = await this.ensureContext();
    return context.storageState();
  }

  async clearCookies(): Promise<void> {
    if (this.options.readOnly) {
      throw new Error('Blocked by read-only mode: clearing cookies is disabled');
    }
    const context = await this.ensureContext();
    await context.clearCookies();
  }

  async profileInfo(): Promise<{
    persistent: boolean;
    secure: boolean;
    profilePath: string | null;
    allowDomains: string[];
    readOnly: boolean;
    blockSensitiveOutput: boolean;
    disableEval: boolean;
  }> {
    return {
      persistent: Boolean(this.options.profilePath || this.options.secureStateStore),
      secure: Boolean(this.options.secureStateStore),
      profilePath: this.options.profilePath ?? null,
      allowDomains: this.options.allowDomains ?? [],
      readOnly: this.options.readOnly ?? false,
      blockSensitiveOutput: this.options.blockSensitiveOutput ?? false,
      disableEval: this.options.disableEval ?? false
    };
  }

  async close(): Promise<void> {
    let closeError: unknown;

    try {
      if (this.context && this.options.secureStateStore) {
        await this.options.secureStateStore.save(await this.context.storageState());
      }
    } catch (error) {
      closeError = error;
    } finally {
      try {
        await this.context?.close();
      } finally {
        await this.browser?.close();
        this.browser = null;
        this.context = null;
        this.page = null;
        this.elements.clear();
      }
    }

    if (closeError) {
      throw closeError;
    }
  }

  private async ensurePage(): Promise<Page> {
    if (this.page) {
      return this.page;
    }

    const context = await this.ensureContext();
    this.page = context.pages()[0] ?? (await context.newPage());
    return this.page;
  }

  private async ensureContext(): Promise<BrowserContext> {
    if (this.context) {
      return this.context;
    }

    if (this.options.profilePath) {
      await fs.mkdir(this.options.profilePath, { recursive: true, mode: 0o700 });
      await fs.chmod(this.options.profilePath, 0o700);
      this.context = await chromium.launchPersistentContext(this.options.profilePath, {
        headless: this.options.headless ?? true
      });
      return this.context;
    }

    this.browser = await chromium.launch({ headless: this.options.headless ?? true });
    const storageState = await this.options.secureStateStore?.load();
    this.context = await this.browser.newContext(storageState ? { storageState } : undefined);
    return this.context;
  }

  private resolveTarget(target: string): string {
    const classified = classifyTarget(target);
    if (classified.kind === 'selector') {
      return classified.value;
    }

    const element = this.elements.get(classified.value);
    if (!element) {
      throw new Error(`Unknown element id: ${classified.value}. Run snapshot first.`);
    }

    return element.selector;
  }

  private elementForTarget(target: string): SnapshotElement | null {
    const classified = classifyTarget(target);
    if (classified.kind === 'selector') {
      return null;
    }
    return this.elements.get(classified.value) ?? null;
  }

  private assertAllowedUrl(url: string): void {
    const allowDomains = this.options.allowDomains ?? [];
    if (allowDomains.length === 0 || url.startsWith('about:') || url.startsWith('data:')) {
      return;
    }

    const hostname = new URL(url).hostname;
    const allowed = allowDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
    if (!allowed) {
      throw new Error(`Navigation blocked by allow-domain policy: ${hostname}`);
    }
  }
}

function isRiskyClick(element: SnapshotElement): boolean {
  if (element.role !== 'button' && element.tag !== 'button') {
    return false;
  }

  const label = `${element.name} ${element.text}`.toLowerCase();
  return [
    'transfer',
    'transferir',
    'pagar',
    'pay',
    'confirm',
    'confirmar',
    'submit',
    'enviar',
    'delete',
    'borrar',
    'eliminar',
    'save',
    'guardar'
  ].some((word) => label.includes(word));
}
