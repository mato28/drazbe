import { bidderService } from '@domik/core';
import { notificationPreferencesSchema } from '@domik/shared';
import { BIDDER, handle, jsonBody } from '@/server/api';
import { serviceContext } from '@/server/services';

export function GET(request: Request): Promise<Response> {
  return handle(request, BIDDER, (actor) =>
    bidderService.getNotificationPreferences(serviceContext(), actor),
  );
}

export function PUT(request: Request): Promise<Response> {
  return handle(request, BIDDER, async (actor) => {
    const input = await jsonBody(request, notificationPreferencesSchema);
    return bidderService.saveNotificationPreferences(serviceContext(), actor, input);
  });
}
