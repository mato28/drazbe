// All business logic lives in this package (see CLAUDE.md). No framework imports here.
export * from './audit';
export * from './auth/roles';
export * from './calendar/working-days';
export * from './clock';
export * from './context';
export * from './errors';
export * from './notifications/outbox-processor';
export { runEndingSoonReminders, timeLeftLabel } from './notifications/bidder-alerts';
export * from './notifications/templates';
export * from './validation/iban';
export * from './validation/tax-id';

export * from './auctions/config';
export * from './auctions/state';
export * from './bidding/eligibility';
export * from './identity/provider';
export * from './payments/bank-statement';
export * from './payments/matching';
export * from './payments/sklic';
export * from './payments/upn-qr';
export * from './registrations/statement';
export {
  type MyAuction,
  type MyAuctionState,
  type MyAuctionTab,
  myAuctionState,
  myAuctionTab,
} from './registrations/overview';
export * from './validation/phone';
export * as auctionService from './auctions/service';
export * as bidderService from './bidders/service';
export * as identityReviewService from './bidders/identity-review';
export type { IdentityReviewItem } from './bidders/identity-review';
export * as registrationService from './registrations/service';
export * as statementSigningService from './registrations/signing';
export type { StatementSigning } from './registrations/signing';
export * as caseService from './cases/service';
export { createTrusteeAccount, type TrusteeAccountResult } from './trustee/accounts';
export { requestTrusteeAccess } from './trustee/access-requests';
export * as documentService from './documents/service';
export * as lotService from './lots/service';
export * as publicService from './public/service';
export * from './public/rules';
export type {
  PublicAuctionDetail,
  PublicAuctionList,
  PublicAuctionListItem,
  PublicAuctionSummary,
  PublicDocument,
} from './public/service';
export * from './bidding/hash';
export * from './bidding/rules';
export * as biddingService from './bidding/engine';
export { recordRefusedBidAttempt, type BidAttempt, type RequestMeta } from './bidding/attempts';
export * as auctionClock from './bidding/clock';
export type { BidResult, BiddingContext } from './bidding/engine';
export type { ClockOutcome } from './bidding/clock';
export {
  getLiveState,
  type LiveAuctionState,
  type LiveBid,
  type LiveSnapshot,
  liveStateFor,
  liveViewerBidderId,
  type LiveViewer,
  loadLiveSnapshot,
} from './bidding/live';
export { verifyAuction, type AuctionVerification } from './bidding/verify';
export {
  getAuctionOutcome,
  type AuctionOutcome,
  type OutcomeBid,
  type OutcomeParty,
} from './bidding/outcome';

export * from './signatures/validator';
export * from './signatures/policy';
export * from './vat/registry';
export * as vatService from './vat/service';
export * from './post-auction/terms';
export { buildPain001, sepaText, type Pain001Input, type Pain001Payment } from './payments/pain001';
export {
  buildAuctionReport,
  generateAuctionReports,
  formatTimestamp,
  type ReportContext,
} from './post-auction/report';
export {
  fillContractTemplate,
  fillText,
  templatePlaceholders,
  TemplateError,
} from './post-auction/contract';
export {
  MOVABLE_SALE_CONTRACT_TEMPLATE,
  SALE_CONTRACT_TEMPLATE,
  saleContractTemplateFor,
} from '../templates/sale-contract';
export { lotSpecs } from './lots/specs';
export * as saleService from './post-auction/sale';
export { SALE_STEPS, SignatureRejectedError, type SaleStep } from './post-auction/sale';
export * as refundService from './post-auction/refunds';
export { runSaleReminders } from './post-auction/reminders';
export {
  getBidderPostAuction,
  getTrusteePostAuction,
  type BidderPostAuctionView,
  type DepositView,
  type SaleView,
  type TrusteePostAuctionView,
} from './post-auction/views';
export {
  NoopTimestampProvider,
  Rfc3161TimestampProvider,
  TimestampError,
  type TimestampProvider,
  type TimestampResult,
} from './timestamping/provider';
export {
  checkBidTimestamp,
  sealAttemptChains,
  timestampEvidenceStamps,
  timestampPendingBids,
  type BidTimestampCheck,
  type EvidenceStampCheck,
  type TimestampPass,
} from './timestamping/service';
export { parseCertificates, verifyTimeStampToken } from './timestamping/rfc3161';
export { builtInTrustAnchors } from './timestamping/trust-anchors';
export { exportBidEvidence, type EvidenceFile } from './timestamping/evidence';
