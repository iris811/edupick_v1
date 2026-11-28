/** 입금자명에 흔히 붙는 말(‘하린맘’, ‘김지은 학부모’ 등)을 떼고 한글·영문만 남긴다 */
function normalizeName(raw: string | null | undefined) {
  return (raw ?? '')
    .replace(/[^가-힣a-zA-Z]/g, '')
    .replace(/(학부모|어머니|어머님|아버지|아버님|엄마|아빠|맘|대디)$/u, '')
    .toLowerCase();
}

/**
 * 학부모가 알린 입금자명이 원생 또는 학부모 이름과 맞아 보이는지.
 * - 한쪽이 다른 쪽을 포함하면 같은 사람으로 본다(‘김하린’ ↔ ‘하린’, ‘김지은’ ↔ ‘김지은학부모’)
 * - 맞지 않으면 강사가 통장에서 한 번 더 확인하도록 표시한다(입금 확인을 막지는 않는다)
 */
export function depositorMatches(depositor: string | null | undefined, names: Array<string | null | undefined>) {
  const d = normalizeName(depositor);
  if (!d) return true;
  return names.some((name) => {
    const n = normalizeName(name);
    if (!n) return false;
    if (d.includes(n) || n.includes(d)) return true;
    // 성을 뺀 이름이 같으면(‘하린’과 ‘김하린’) 같은 사람으로 본다
    return n.length >= 3 && d.length >= 2 && n.slice(1) === d.slice(-(n.length - 1));
  });
}
