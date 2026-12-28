'use client';
export default function Err({ reset }: { reset: () => void }) {
  return <div className="empty"><h1>حصلت مشكلة</h1><p>البيانات محصلهاش حاجة. جرب تاني.</p><button className="btn p" onClick={reset}>جرب تاني</button></div>;
}
