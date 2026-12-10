import { bidderService } from '@domik/core';
import { identitySubmissionSchema, MAX_DOCUMENT_BYTES } from '@domik/shared';
import { apiFailure, BIDDER, handle, optionalFormFile, parse } from '@/server/api';
import { toBidderProfileDto } from '@/server/dto';
import { serviceContext } from '@/server/services';

/** Sign-up step 2, multipart: `data` (JSON) + `idFront` + `idBack`. */
export function POST(request: Request): Promise<Response> {
  return handle(request, BIDDER, async (actor) => {
    const form = await request.formData().catch(() => null);
    if (!form) throw apiFailure(400, 'VALIDATION', 'Zahteva ni veljavna.');
    const raw = form.get('data');
    let data: unknown;
    try {
      data = JSON.parse(typeof raw === 'string' ? raw : '');
    } catch {
      throw apiFailure(400, 'VALIDATION', 'Zahteva ni veljavna.');
    }
    const { refundIban, ...profile } = parse(identitySubmissionSchema, data);
    const ctx = serviceContext();
    const row = await bidderService.submitIdentity(ctx, actor, {
      profile,
      refundIban,
      idFront: await optionalFormFile(form, 'idFront', MAX_DOCUMENT_BYTES),
      idBack: await optionalFormFile(form, 'idBack', MAX_DOCUMENT_BYTES),
    });
    const { phone } = await bidderService.getOnboarding(ctx, actor);
    return toBidderProfileDto(row, phone);
  });
}
