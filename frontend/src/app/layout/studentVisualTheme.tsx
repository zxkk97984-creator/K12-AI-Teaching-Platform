import { createContext, useContext } from "react";
import { matchPath } from "react-router-dom";
import type { MeResponse, Stage } from "../../features/identity/types";

// Presentation follows the server-owned stage. These are existing addressable
// student routes; auth, admin, status and the catch-all never receive a theme.
export const STUDENT_VISUAL_ROUTES = {
  home: ["/workbench"],
  catalog: ["/resources", "/study", "/courses", "/picturebooks", "/animations", "/activities", "/practice", "/history", "/growth", "/settings", "/more", "/learn/:path"],
  learning: ["/resources/:resourceId", "/courses/:courseId", "/chapters/:chapterId", "/books/:bookSlug", "/picturebooks/:storyId", "/practice/sessions/:quizId"],
  workspace: ["/conversations", "/code", "/interactive/:resourceId", "/animations/:animationId", "/lessons", "/study/lesson"],
} as const;
const enabledRoutes: readonly string[] = Object.values(STUDENT_VISUAL_ROUTES).flat();
const themes: Record<Stage, Exclude<StudentVisualTheme, undefined>> = {
  PRIMARY_LOWER: "primary-lower", PRIMARY_UPPER: "primary-upper", JUNIOR: "junior", SENIOR: "senior",
};
export type StudentVisualTheme = "primary-lower" | "primary-upper" | "junior" | "senior" | undefined;
export const StudentVisualThemeContext = createContext<StudentVisualTheme>(undefined);

export function studentVisualTheme(me: MeResponse, pathname: string): StudentVisualTheme {
  const stage = me.profile?.stage;
  if (me.user.role !== "student" || !stage || !Object.hasOwn(themes, stage) || !enabledRoutes.some(path => matchPath({ path, end: true }, pathname))) return undefined;
  return themes[stage];
}

export function useStudentVisualTheme() {
  return useContext(StudentVisualThemeContext);
}
