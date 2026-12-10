import { Steps } from '@/components/ui/steps';

/** The guided "Nova dražba" flow: item → photos and documents → auction terms. */
export const NEW_AUCTION_STEPS = ['Predmet prodaje', 'Fotografije in dokumenti', 'Pogoji dražbe'];

/** Query flag that keeps the item and auction pages in the guided flow. */
export const NEW_AUCTION_FLAG = 'nova';

export function NewAuctionSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <div className="mb-6 max-w-[820px] rounded-2xl border border-border bg-card px-5 py-4">
      <div className="hidden md:block [&_li]:whitespace-nowrap">
        <Steps steps={NEW_AUCTION_STEPS} current={current} />
      </div>
      {/* Phones: the three labels don't fit side by side. */}
      <div className="md:hidden">
        <div className="text-[13px] font-semibold text-subtle">
          Korak {current} od {NEW_AUCTION_STEPS.length}
        </div>
        <div className="mt-0.5 font-bold">{NEW_AUCTION_STEPS[current - 1]}</div>
        <div className="mt-3 flex gap-1.5" aria-hidden>
          {NEW_AUCTION_STEPS.map((s, i) => (
            <span
              key={s}
              className={`h-1 flex-1 rounded-full ${i < current ? 'bg-brand' : 'bg-border'}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
