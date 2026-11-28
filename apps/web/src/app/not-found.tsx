import { ButtonLink } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main id="main-content" className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold text-primary">404</p>
      <h1 className="mt-2 text-xl font-bold text-text-primary">페이지를 찾을 수 없어요</h1>
      <p className="mt-2 text-sm leading-6 text-text-secondary">주소가 바뀌었거나 없는 페이지예요.</p>
      <ButtonLink href="/" className="mt-6">처음으로</ButtonLink>
    </main>
  );
}
