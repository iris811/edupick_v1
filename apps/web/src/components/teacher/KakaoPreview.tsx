"use client";

import { Skeleton } from "@/components/ui/Layout";
import { fillTemplate, type TemplateCode, useMessageTemplates } from "@/lib/messaging";
import { cn } from "@/lib/utils";

/**
 * 학부모가 받을 카카오톡 알림톡 모양 미리보기. 문구는 서버 템플릿 그대로다.
 * 보내기 전에는 항상 이 미리보기로 ‘누가 무엇을 받는지’를 보여 준다(개발 원칙 참고).
 */
export function KakaoPreview({
  code,
  values,
  caption,
  className,
  alimtalkOnly = false,
}: {
  code: TemplateCode;
  /** 템플릿 변수 값(키는 ‘#{}’ 없이) */
  values: Record<string, string>;
  /** 위에 붙일 설명(예: ‘신라온 학부모가 받을 메시지’) */
  caption?: string;
  className?: string;
  /** 문자로 대신 보내지 않는 메시지(차량 승하차) */
  alimtalkOnly?: boolean;
}) {
  const templates = useMessageTemplates();
  const template = templates.data?.templates[code];

  return (
    <div className={cn("rounded-2xl bg-[#bacee0] p-3", className)}>
      {caption ? <p className="mb-2 px-1 text-xs font-medium text-[#3c4b5c]">{caption}</p> : null}
      {!template ? (
        <Skeleton className="h-32 bg-white/60" />
      ) : (
        <div className="max-w-[20rem] overflow-hidden rounded-2xl bg-white shadow-sm">
          <div className="bg-[#fee500] px-3.5 py-2 text-[13px] font-bold text-[#191919]">알림톡 도착</div>
          <p className="whitespace-pre-line px-3.5 py-3 text-[13px] leading-5 text-[#191919]">{fillTemplate(template.body, values)}</p>
          {template.button ? (
            <div className="px-3.5 pb-3.5">
              <div className="rounded-lg bg-[#f1f2f4] py-2.5 text-center text-[13px] font-medium text-[#191919]">{template.button.name}</div>
            </div>
          ) : null}
        </div>
      )}
      <p className="mt-2 px-1 text-[11px] leading-4 text-[#3c4b5c]">
        {alimtalkOnly
          ? templates.data && !templates.data.approved[code]
            ? "카카오 검수 전이라 지금은 보내지지 않아요(문자로 대신 보내지 않아요)."
            : "카카오톡으로만 보내요. 카카오톡이 없으면 받지 못해요(문자로 대신 보내지 않아요)."
          : templates.data && !templates.data.approved[code]
            ? "카카오 검수 전이라 지금은 같은 내용이 문자로 가요."
            : "카카오톡이 없거나 받지 못하면 같은 내용이 문자로 가요."}
      </p>
    </div>
  );
}
