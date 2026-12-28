import Link from 'next/link';
export default function NotFound() {
  return <main className="empty" style={{ minHeight: '100dvh', alignContent: 'center' }}><img src="/mascot.png" alt="" /><h1>الصفحة دي مش موجودة</h1><Link className="btn p" href="/">ارجع للأول</Link></main>;
}
