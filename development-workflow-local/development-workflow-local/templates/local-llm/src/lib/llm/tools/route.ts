// Shared local-LLM module. DO NOT EDIT in a project.
//
// Intent routing (llm.md → Shared tools): picks which of the app's routes handles a message.
// The model sees the routes as short labels (A, B, …) plus "none" and answers with one label;
// code maps it back to the app's route id (rule 3). Routing is not a confidence score: an app that
// needs certainty asks afterwards (askQuestions / buildConfirmQuestion).

import { z } from 'zod/v4';
import { LlmError } from '../errors';
import { defineStructuredTask, runTask, type LlmResult, type LlmTask, type RunOptions } from '../tasks';
import { check } from '../validation';
import { appRoleOf, assertInput, isRecord, orNone } from './shared';

export const ROUTE_LIMIT = 8;
const LABELS = 'ABCDEFGH'.split('');

export interface Route {
  /** The app's id; returned as routeId */
  id: string;
  /** One line the model can decide on, e.g. "The user wants a new image generated" */
  description: string;
}

export interface RouteInput {
  /** The user's latest message */
  request: string;
  /** conversationText() of the last few turns, without the latest message */
  conversation?: string;
  routes: readonly Route[];
  appRole?: string;
}

type RouteAnswer = { route: string };

/** "A", "a", "A:", "Route A", "(A)" → "A"; "none", "None." → "none"; anything else unchanged. */
export function readRouteLabel(raw: string): string {
  const t = raw.trim().replace(/^route\s+/i, '').replace(/^[("'`[]+|[)"'`\].:,!]+$/g, '').trim();
  if (/^none$/i.test(t)) return 'none';
  const m = /^([A-Ha-h])(?:\s*[:.)-].*)?$/s.exec(t);
  return m ? m[1].toUpperCase() : t;
}

function routeTask(labels: readonly string[]): LlmTask<RouteAnswer> {
  const allowed = [...labels, 'none'];
  return defineStructuredTask<RouteAnswer>({
    name: '_tool-route',
    schema: z.object({ route: z.string().describe(`Exactly one of: ${allowed.join(', ')}`) }),
    postProcess: (d) => ({ route: readRouteLabel(d.route) }),
    rules: [check('route', (d) => allowed.includes(d.route), `route must be one of ${allowed.join(', ')}`, 'fail')],
  });
}

export const routeIntentTask: LlmTask<RouteAnswer> = {
  ...routeTask(['A', 'B']),
  runExample: (example) => routeIntent(example as unknown as RouteInput),
};

/** `data.routeId` is the chosen route's id, or null when none fits. */
export async function routeIntent(input: RouteInput, opts: RunOptions = {}): Promise<LlmResult<{ routeId: string | null }>> {
  assertInput(isRecord(input) && typeof input.request === 'string', 'routeIntent: request must be a string');
  const routes = input.routes;
  if (!Array.isArray(routes) || routes.length < 2 || routes.length > ROUTE_LIMIT) {
    throw new LlmError('config', `routeIntent: give 2 to ${ROUTE_LIMIT} routes.`);
  }
  const ids = new Set<string>();
  for (const r of routes) {
    if (!isRecord(r) || typeof r.id !== 'string' || !r.id || typeof r.description !== 'string' || !r.description.trim() || ids.has(r.id)) {
      throw new LlmError('config', 'routeIntent: every route needs a unique id and a description.');
    }
    ids.add(r.id);
  }
  const labels = LABELS.slice(0, routes.length);
  const r = await runTask(
    routeTask(labels),
    {
      request: orNone(input.request),
      conversation: orNone(input.conversation),
      routes: routes.map((route, i) => `${labels[i]}: ${route.description.replace(/\s+/g, ' ').trim()}`),
      appRole: appRoleOf(input.appRole),
    },
    opts,
  );
  const index = labels.indexOf(r.data.route);
  return { ...r, data: { routeId: index >= 0 ? routes[index].id : null } };
}
