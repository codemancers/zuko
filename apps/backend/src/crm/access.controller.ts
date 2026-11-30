import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AccessService } from './access.service';
import { AssignmentsService } from './assignments.service';
import { Crm, CrmContextGuard, HarnessAccess, type RequestContext } from './context';
import { SharesService } from './shares.service';

@Controller('v1')
@UseGuards(CrmContextGuard)
export class AccessController {
  constructor(
    private readonly access: AccessService,
    private readonly shares: SharesService,
    private readonly assignments: AssignmentsService,
  ) {}

  @Get('access/roles')
  list(@Crm() ctx: RequestContext) {
    return this.access.list(ctx);
  }

  @Put('access/roles/:role')
  set(@Crm() ctx: RequestContext, @Param('role') role: string, @Body() body: unknown) {
    return this.access.set(ctx, role, body);
  }

  @Delete('access/roles/:role')
  unset(@Crm() ctx: RequestContext, @Param('role') role: string, @Query('object') object?: string) {
    return this.access.remove(ctx, role, object);
  }

  @Get('objects/:object/records/:id/shares')
  listShares(@Crm() ctx: RequestContext, @Param('object') object: string, @Param('id') id: string) {
    return this.shares.list(ctx, object, id);
  }

  @Post('objects/:object/records/:id/shares')
  share(@Crm() ctx: RequestContext, @Param('object') object: string, @Param('id') id: string, @Body() body: unknown) {
    return this.shares.add(ctx, object, id, body);
  }

  @Delete('objects/:object/records/:id/shares/:shareId')
  unshare(
    @Crm() ctx: RequestContext,
    @Param('object') object: string,
    @Param('id') id: string,
    @Param('shareId') shareId: string,
  ) {
    return this.shares.remove(ctx, object, id, shareId);
  }

  @Get('objects/:object/records/:id/assignments')
  @HarnessAccess('records:read')
  listAssignments(@Crm() ctx: RequestContext, @Param('object') object: string, @Param('id') id: string) {
    return this.assignments.list(ctx, object, id);
  }

  @Post('objects/:object/records/:id/assignments')
  @HarnessAccess('records:write')
  assign(@Crm() ctx: RequestContext, @Param('object') object: string, @Param('id') id: string, @Body() body: unknown) {
    return this.assignments.assign(ctx, object, id, body);
  }

  @Delete('objects/:object/records/:id/assignments/:userId')
  @HarnessAccess('records:write')
  unassign(
    @Crm() ctx: RequestContext,
    @Param('object') object: string,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.assignments.unassign(ctx, object, id, userId);
  }
}
