import { startInteractive, type InteractiveSession } from "./api";
import type { AccessScope } from "../study/libraryNavigation";

/** Library access to an existing activity is recorded by the CSRF-protected
 * start operation. Completed records remain read-only, and start(false) keeps
 * the active activity's original ID, revision and progress. */
export async function openInteractiveSession(
  resourceId: string,
  previous: InteractiveSession | null,
  scope?: AccessScope,
): Promise<InteractiveSession> {
  if (!previous) return startInteractive(resourceId, false, scope);
  if (previous.resource_id !== resourceId) throw new Error("这条记录不属于当前活动。");
  if (previous.status !== "ACTIVE" || scope !== "library") return previous;
  const session = await startInteractive(resourceId, false, scope);
  if (session.id !== previous.id) throw new Error("活动记录已变化，请返回目录后重新打开。");
  return session;
}
