import fs from 'node:fs';
import path from 'node:path';
import type { AgentNode } from '../shared/types.ts';

// Subagent graph (D-23, D-36): ~/.claude/projects/<slug>/<sessionId>/subagents/agent-*.jsonl + .meta.json
// Parent: an agent's meta.toolUseId is the Agent tool call that spawned it — found in the parent's transcript.

const ACTIVITY: [RegExp, string][] = [
  [/^(Read|Grep|Glob|LS|NotebookRead)$/, '🔍'],
  [/^(Edit|Write|MultiEdit|NotebookEdit)$/, '✏️'],
  [/^(Bash|PowerShell|BashOutput|KillShell|Monitor)$/, '💻'],
  [/^(WebFetch|WebSearch)$/, '🌐'],
  [/^(Agent|Task)$/, '🧬'],
];

const TAIL = 256 * 1024;
const cache = new Map<string, { key: string; activity: string; toolUseIds: string[] }>();

function readTail(file: string, size: number): any[] {
  const start = Math.max(0, size - TAIL);
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) lines.shift();
    return lines.flatMap((l) => {
      try {
        return l.trim() ? [JSON.parse(l)] : [];
      } catch {
        return [];
      }
    });
  } finally {
    fs.closeSync(fd);
  }
}

/** Last tool the agent called → emoji; plus the Agent tool-call ids it made (to find its children). */
function scan(file: string): { activity: string; toolUseIds: string[] } {
  const st = fs.statSync(file);
  const key = `${st.mtimeMs}:${st.size}`;
  const hit = cache.get(file);
  if (hit?.key === key) return hit;
  let activity = '💭';
  const toolUseIds: string[] = [];
  for (const l of readTail(file, st.size)) {
    if (l.type !== 'assistant' || !Array.isArray(l.message?.content)) continue;
    for (const part of l.message.content) {
      if (part?.type !== 'tool_use') continue;
      const name = String(part.name ?? '');
      activity = ACTIVITY.find(([re]) => re.test(name))?.[1] ?? '🔧';
      if (/^(Agent|Task)$/.test(name) && part.id) toolUseIds.push(part.id);
    }
    // a final text-only message = it's writing its answer
    if (l.message.content.every((p: any) => p?.type === 'text')) activity = '💭';
  }
  const v = { key, activity, toolUseIds };
  cache.set(file, v);
  return v;
}

export function readAgents(transcript: string): AgentNode[] | undefined {
  const dir = path.join(transcript.replace(/\.jsonl$/, ''), 'subagents');
  let metas: string[];
  try {
    metas = fs.readdirSync(dir).filter((f) => f.endsWith('.meta.json'));
  } catch {
    return undefined;
  }
  const nodes: (AgentNode & { toolUseId?: string; spawns: string[] })[] = [];
  for (const f of metas) {
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      const id = f.replace(/\.meta\.json$/, '');
      const jsonl = path.join(dir, `${id}.jsonl`);
      const { activity, toolUseIds } = fs.existsSync(jsonl) ? scan(jsonl) : { activity: '💭', toolUseIds: [] };
      const failed = meta.status === 'failed' || meta.error !== undefined;
      nodes.push({
        id,
        type: String(meta.agentType ?? 'agent'),
        description: String(meta.description ?? ''),
        finished: meta.finished === true,
        activity: failed ? '❌' : meta.finished ? '✅' : activity,
        toolUseId: meta.toolUseId,
        spawns: toolUseIds,
      });
    } catch {
      /* half-written meta */
    }
  }
  // depth > 1: the parent is the agent whose transcript made the spawning tool call
  for (const n of nodes) {
    const parent = nodes.find((p) => p !== n && n.toolUseId && p.spawns.includes(n.toolUseId));
    if (parent) n.parentId = parent.id;
  }
  return nodes.length ? nodes.map(({ toolUseId: _, spawns: __, ...n }) => n) : undefined;
}
