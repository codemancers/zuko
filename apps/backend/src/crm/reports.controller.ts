import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { Crm, CrmContextGuard, type RequestContext } from './context';
import { ReportDataService } from './report-data.service';
import { ReportsService } from './reports.service';

@Controller('v1/reports')
@UseGuards(CrmContextGuard)
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly data: ReportDataService,
  ) {}

  @Get(':id')
  get(@Crm() ctx: RequestContext, @Param('id') id: string) {
    return this.reports.get(ctx, id);
  }

  @Patch(':id')
  update(@Crm() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reports.update(ctx, id, body);
  }

  /** The report's numbers, worked out now, for the filters it is being read under. */
  @Post(':id/data')
  @HttpCode(200)
  read(@Crm() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown) {
    return this.data.read(ctx, id, body);
  }
}
