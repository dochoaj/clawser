export type AgentCommand = {
  id?: string | number | null;
  cmd?: string | null;
  [key: string]: unknown;
};

export type AgentResponse = {
  id: string | number | null;
  ok: boolean;
  result?: unknown;
  error?: string;
};

export type ParseErrorCommand = {
  id: null;
  cmd: null;
  parseError: string;
};

export function parseJsonLine(line: string): AgentCommand | ParseErrorCommand {
  try {
    const value = JSON.parse(line) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { id: null, cmd: null, parseError: 'JSON input must be an object' };
    }
    return value as AgentCommand;
  } catch {
    return { id: null, cmd: null, parseError: 'Invalid JSON input' };
  }
}

export function serializeResponse(response: AgentResponse): string {
  return `${JSON.stringify(response)}\n`;
}
