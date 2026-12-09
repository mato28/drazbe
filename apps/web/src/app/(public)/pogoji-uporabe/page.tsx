import type { Metadata } from 'next';
import { ProsePage } from '@/components/site/prose-page';
import { Alert } from '@/components/ui/alert';

export const metadata: Metadata = {
  title: 'Splošni pogoji',
  description: 'Splošni pogoji uporabe platforme Slobid.',
  alternates: { canonical: '/pogoji-uporabe' },
  // Placeholder text: keep it out of search results until the real document is published.
  robots: { index: false, follow: true },
};

// LEGAL-REVIEW: chapter structure from the design template; the text is written by a lawyer.
const CHAPTERS = [
  'Uvodne določbe',
  'Registracija',
  'Varščina',
  'Potek dražbe',
  'Prodaja in plačilo',
  'Varstvo podatkov',
  'Končne določbe',
].map((title, i) => ({ id: `c${String(i + 1)}`, title: `${String(i + 1)}. ${title}` }));

export default function TermsPage() {
  return (
    <ProsePage title="Splošni pogoji" toc={CHAPTERS}>
      <Alert variant="warning">
        Besedilo je v pripravi. Končna različica bo objavljena pred začetkom delovanja platforme.
      </Alert>
      {CHAPTERS.map((c) => (
        <section key={c.id}>
          <h2 id={c.id}>{c.title}</h2>
        </section>
      ))}
    </ProsePage>
  );
}
