import Link from 'next/link';

export default function NotFound() {
  return <main className="loading" style={{ minHeight: '75vh', flexDirection: 'column', gap: 8 }}>
    <span className="brand-mark">✦</span>
    <h1 style={{ margin: 0, color: '#202b3c', fontSize: 24 }}>Page not found</h1>
    <p style={{ color: '#7c8798', fontSize: 12 }}>The page you requested does not exist.</p>
    <Link href="/" className="button primary">Back to MessMate</Link>
  </main>;
}
