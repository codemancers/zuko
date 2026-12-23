import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { Crm, CrmContextGuard, type RequestContext } from './context';
import { ReportsService } from './reports.service';

@Controller('v1/reports')
@UseGuards(CrmContextGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get(':id')
  get(@Crm() ctx: RequestContext, @Param('id') id: string) {
    return this.reports.get(ctx, id);
  }

  @Patch(':id')
  update(@Crm() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reports.update(ctx, id, body);
  }
}
