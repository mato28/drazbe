import { AUCTION_STATUS_LABEL, type AuctionStatus } from '@domik/shared';
import { Pill, type PillTone } from '@/components/ui/pill';

const TONE: Record<AuctionStatus, PillTone> = {
  DRAFT: 'neutral',
  PUBLISHED: 'neutral',
  REGISTRATION_CLOSED: 'neutral',
  LIVE: 'brand',
  PREEMPTION: 'warning',
  ENDED: 'success',
  UNSUCCESSFUL: 'neutral',
  CANCELLED: 'danger',
};

export function AuctionStatusBadge({ status }: { status: AuctionStatus }) {
  return <Pill tone={TONE[status]}>{AUCTION_STATUS_LABEL[status]}</Pill>;
}
