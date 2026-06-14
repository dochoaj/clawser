export type ClassifiedTarget =
  | { kind: 'elementId'; value: string }
  | { kind: 'selector'; value: string };

export function classifyTarget(target: string): ClassifiedTarget {
  if (/^e\d+$/.test(target)) {
    return { kind: 'elementId', value: target };
  }

  if (target.startsWith('css:')) {
    return { kind: 'selector', value: target.slice(4) };
  }

  return { kind: 'selector', value: target };
}
