import type { Metadata } from 'next';
import { ProsePage } from '@/components/site/prose-page';
import { COOKIES } from '@/lib/cookies';

export const metadata: Metadata = {
  title: 'Piškotki',
  description: 'Katere piškotke uporablja platforma Slobid in zakaj.',
  alternates: { canonical: '/piskotki' },
};

export default function CookiesPage() {
  return (
    <ProsePage title="Piškotki">
      <p>
        Piškotki so majhne datoteke, ki jih spletna stran shrani v vaš brskalnik. Slobid uporablja
        samo piškotke, ki so nujni za delovanje: brez njih se ne morete prijaviti ne dražiti. Zanje
        po zakonu ne potrebujemo vaše privolitve.
      </p>
      <p>
        <strong>Ne uporabljamo</strong> piškotkov za analitiko, oglaševanje ali sledenje in vaših
        podatkov ne delimo z oglaševalci.
      </p>

      <h2>Piškotki, ki jih uporabljamo</h2>
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full border-collapse text-[15px] leading-normal">
          <thead>
            <tr className="text-left text-xs text-subtle">
              <th className="border-b border-border px-4 py-3 font-semibold">Ime</th>
              <th className="border-b border-border px-4 py-3 font-semibold">Namen</th>
              <th className="border-b border-border px-4 py-3 font-semibold">Trajanje</th>
            </tr>
          </thead>
          <tbody>
            {COOKIES.map((c) => (
              <tr key={c.name} className="align-top [&:last-child>td]:border-b-0">
                <td className="border-b border-divider px-4 py-3 font-mono text-[13px] text-ink">
                  {c.name}
                </td>
                <td className="border-b border-divider px-4 py-3">{c.purpose}</td>
                <td className="border-b border-divider px-4 py-3 whitespace-nowrap">
                  {c.duration}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Kako jih izbrišete</h2>
      <p>
        Piškotke lahko kadarkoli izbrišete v nastavitvah brskalnika. S tem se boste odjavili.
        Podatek, da ste obvestilo o piškotkih že videli, je shranjen v brskalniku (ne kot piškotek)
        in se izbriše skupaj s podatki strani.
      </p>
      <p>
        Več o obdelavi osebnih podatkov: <a href="/varstvo-osebnih-podatkov">Zasebnost</a>.
      </p>
    </ProsePage>
  );
}
