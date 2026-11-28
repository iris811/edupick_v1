export type UserRole = "PARENT" | "INSTRUCTOR";
export type ViewRole = "PARENT" | "INSTRUCTOR";

/** 1단계는 강사용 도구라 역할 파라미터가 없으면 강사로 본다. 학부모는 ?role=PARENT로만 들어온다. */
export function parseRoleParam(role: string | null | undefined): ViewRole {
  return role === "PARENT" ? "PARENT" : "INSTRUCTOR";
}

export function normalizeRole(role: UserRole | null | undefined): ViewRole {
  return role === "INSTRUCTOR" ? "INSTRUCTOR" : "PARENT";
}

export function getRoleLabel(role: UserRole | null | undefined) {
  return normalizeRole(role) === "INSTRUCTOR" ? "강사" : "학부모";
}

export function isOperatorRole(role: UserRole | null | undefined) {
  return normalizeRole(role) === "INSTRUCTOR";
}

/** 학부모 앱이 닫혀 있는 동안 학부모 계정은 학부모 안내 페이지로 보낸다. */
export const parentAppEnabled = process.env.NEXT_PUBLIC_PARENT_APP === "on";

export function getRoleHomePath(role: UserRole | null | undefined) {
  if (normalizeRole(role) === "INSTRUCTOR") return "/studio";
  return parentAppEnabled ? "/home" : "/parents";
}
