import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { Crm, CrmContextGuard, HarnessAccess, type RequestContext } from './context';

@Controller('v1')
@UseGuards(CrmContextGuard)
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  /** Every change and comment across the organization's records since a given time, newest first. */
  @Get('activity')
  // TODO: reconsider a dedicated 'activity:read' scope once this covers more than records this
  // endpoint's sibling (comments.controller's per-record activity) already gates the same way;
  // comments:read is reused for consistency, though this reaches further (every object type).
  @HarnessAccess('comments:read')
  list(@Crm() ctx: RequestContext, @Query() query: unknown) {
    return this.activity.list(ctx, query);
  }
}
