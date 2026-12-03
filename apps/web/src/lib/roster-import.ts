import { parseStartDate, todayKst } from "@/lib/studio";

/**
 * 엑셀·구글시트 붙여넣기 → 고칠 수 있는 표(PC 원생 추가).
 * 열 순서: 이름 · 학부모 휴대폰 · 수업 시작일 · 월 수강료(선택) · 반 이름(선택)
 */
export interface ImportRow {
  key: string;
  /** 붙여 넣은 글의 몇 번째 줄인지(안내용) */
  line: number;
  name: string;
  phone: string;
  start: string;
  fee: string;
  classId: string;
  /** 서버가 받지 않은 이유(등록을 눌렀는데 빠진 줄) */
  serverError?: string;
}

export type ImportField = "name" | "phone" | "start" | "fee";
export type ImportErrors = Partial<Record<ImportField, string>>;

let seq = 0;
const nextKey = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;

export const phoneDigits = (raw: string) => {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("82")) digits = `0${digits.slice(2)}`;
  return digits;
};
/** 서버와 같은 규칙: 010·011·016·017·018·019 휴대폰만 */
export const isMobilePhone = (raw: string) => /^01[016789]\d{7,8}$/.test(phoneDigits(raw));
export const feeNumber = (raw: string) => Number(raw.replace(/[,\s원]/g, ""));

export function emptyRow(line: number, classId = ""): ImportRow {
  return { key: nextKey(), line, name: "", phone: "", start: "", fee: "", classId };
}

export function parseImport(text: string, classes: Array<{ id: string; name: string }>, defaultClassId = ""): ImportRow[] {
  const today = todayKst();
  const byName = new Map(classes.map((item) => [item.name.replace(/\s/g, ""), item.id]));
  return text
    .split(/\r?\n/)
    .map((line, index) => ({ cells: line.split("\t").map((cell) => cell.trim()), line: index + 1 }))
    .filter(({ cells }) => cells.some(Boolean))
    // 머리줄(이름·원생·휴대폰…)은 건너뛴다
    .filter(({ cells }) => !(/^(이름|원생|학생)/.test(cells[0] ?? "") && /(휴대폰|전화|연락처|번호)/.test(cells[1] ?? "")))
    .map(({ cells: [name = "", phone = "", start = "", fee = "", className = ""], line }) => ({
      key: nextKey(),
      line,
      name,
      phone,
      // 읽을 수 있는 날짜는 2026-11-28로 맞춰 보여 주고, 못 읽으면 그대로 둬서 고치게 한다
      start: parseStartDate(start, today) ?? start,
      fee: fee.replace(/[^\d]/g, "") || fee,
      classId: byName.get(className.replace(/\s/g, "")) ?? defaultClassId,
    }));
}

/**
 * 줄마다 잘못된 칸과 이유. 같은 명단 안의 중복, 이미 등록된 원생(퇴원 제외)도 막는다(서버와 같은 기준: 이름+휴대폰).
 */
export function validateImport(rows: ImportRow[], existing: Array<{ name: string; parentPhone: string; status: string }>) {
  const today = todayKst();
  const known = new Set(existing.filter((item) => item.status !== "LEFT").map((item) => `${item.name}|${item.parentPhone}`));
  const seen = new Map<string, number>();
  const errors = new Map<string, ImportErrors>();
  for (const row of rows) {
    const e: ImportErrors = {};
    const name = row.name.trim();
    if (!name) e.name = "이름을 넣어 주세요";
    else if (name.length > 40) e.name = "40자까지 넣을 수 있어요";
    if (!row.phone.trim()) e.phone = "학부모 휴대폰을 넣어 주세요";
    else if (!isMobilePhone(row.phone)) e.phone = "휴대폰 번호(010…)가 아니에요";
    if (!row.start.trim()) e.start = "수업 시작일을 넣어 주세요";
    else if (!parseStartDate(row.start, today)) e.start = "날짜를 읽을 수 없어요(예: 2026-11-28)";
    if (row.fee.trim() && !(feeNumber(row.fee) > 0 && Number.isInteger(feeNumber(row.fee)))) e.fee = "숫자만 넣어 주세요";
    if (name && !e.phone) {
      const key = `${name}|${phoneDigits(row.phone)}`;
      if (known.has(key)) e.name = "이미 등록된 원생이에요";
      else if (seen.has(key)) e.name = `${seen.get(key)}행과 같은 원생이에요`;
      else seen.set(key, row.line);
    }
    if (Object.keys(e).length) errors.set(row.key, e);
  }
  return errors;
}

export function toStudentInput(row: ImportRow) {
  const fee = row.fee.trim() ? feeNumber(row.fee) : undefined;
  return {
    name: row.name.trim(),
    parentPhone: phoneDigits(row.phone),
    startDate: parseStartDate(row.start, todayKst())!,
    monthlyFee: fee && fee > 0 ? fee : undefined,
    classId: row.classId || undefined,
  };
}
