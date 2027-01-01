import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-16" data-testid="not-found">
      <h1 >페이지를 찾을 수 없습니다</h1>
      <p className="mt-4 text-muted-foreground">상품이 끝났거나 주소가 바뀌었을 수 있습니다.</p>
      <Link href="/providers" className="btn btn-1 mt-6">
        메이트 찾기
      </Link>
    </main>
  );
}
