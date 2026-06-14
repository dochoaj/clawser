export type RawSnapshotItem = {
  id?: string;
  role: string;
  name: string;
  text: string;
  selector: string;
  visible: boolean;
  tag: string;
  href?: string;
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  checked?: boolean;
  rect?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

export type SnapshotElement = Omit<RawSnapshotItem, 'id'> & {
  id: string;
};

export type PageSnapshot = {
  url: string;
  title: string;
  elements: SnapshotElement[];
};

export function normalizeSnapshotItems(items: RawSnapshotItem[]): SnapshotElement[] {
  let nextId = 1;

  return items
    .filter((item) => item.visible)
    .map((item) => ({
      id: item.id ?? `e${nextId++}`,
      ...item
    }));
}

export function snapshotValue(name: string, type: string, value: string): string | undefined {
  if (!value) {
    return '';
  }

  const normalized = `${name} ${type}`.toLowerCase();
  const sensitive = ['password', 'passcode', 'otp', '2fa', 'two_factor', 'code', 'token', 'secret'].some((word) =>
    normalized.includes(word)
  );

  return sensitive ? '[redacted]' : value;
}
