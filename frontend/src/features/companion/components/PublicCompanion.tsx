import { useEffect, useState } from "react";
import { AccountProvider } from "../../identity/AccountContext";
import { getMe } from "../../identity/api";
import type { MeResponse } from "../../identity/types";
import { ConversationProvider } from "../../conversation/ConversationProvider";
import { CompanionAvatarProvider } from "../CompanionAvatar";
import { LearningTeacherProvider } from "../LearningTeacherContext";
import { Companion } from "./Companion";

/** Public pages share the existing pet and account preferences without requiring login. */
export function PublicCompanion() {
  const [me, setMe] = useState<MeResponse | null>(null);
  useEffect(() => {
    let active = true;
    void getMe({ optional: true }).then(value => {
      if (active) setMe(value);
    }).catch(() => { /* The guest pet remains available without a session. */ });
    const reset = () => { active = false; setMe(null); };
    const update = (event: Event) => {
      const value = (event as CustomEvent<MeResponse>).detail;
      if (value?.user?.id) { active = false; setMe(value); }
    };
    window.addEventListener("identity:signed-out", reset);
    window.addEventListener("identity:unauthorized", reset);
    window.addEventListener("identity:updated", update);
    return () => {
      active = false;
      window.removeEventListener("identity:signed-out", reset);
      window.removeEventListener("identity:unauthorized", reset);
      window.removeEventListener("identity:updated", update);
    };
  }, []);

  const userId = me?.user.id ?? "guest";
  const companion = <CompanionAvatarProvider userId={userId}>
    <ConversationProvider key={`${userId}:${me?.profile?.stage ?? "unset"}`}>
      <LearningTeacherProvider><Companion userId={userId} guest={!me} /></LearningTeacherProvider>
    </ConversationProvider>
  </CompanionAvatarProvider>;
  return me ? <AccountProvider me={me}>{companion}</AccountProvider> : companion;
}
