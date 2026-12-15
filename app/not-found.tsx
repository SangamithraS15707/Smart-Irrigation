import Link from "next/link";
import Mascot from "../components/Mascot";

export default function NotFound() {
  return (
    <main className="not-found-page">
      <div className="not-found-card surface-raised">
        <Mascot size={190} mood="idle" />
        <p className="not-found-kicker">Kisan Mitra says</p>
        <h1>This field path doesn’t exist.</h1>
        <p>Let’s get you back to your farm overview.</p>
        <Link href="/" className="primary-button">Return to dashboard</Link>
      </div>
    </main>
  );
}
