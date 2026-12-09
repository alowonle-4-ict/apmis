import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

@ApiTags("health")
@Controller("health")
export class HealthController {
  @Get()
  @ApiOperation({ summary: "Check API process health" })
  health() { return { status: "ok", service: "apmis-api", time: new Date().toISOString() }; }
}
