import { Body, Controller, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { AcceptInstitutionInvitationDto, PreviewInstitutionInvitationDto } from "./institution-management.dto";
import { InstitutionManagementService } from "./institution-management.service";

@ApiTags("institution invitations")
@Controller("auth")
export class InstitutionInvitationController {
  constructor(private readonly service: InstitutionManagementService) {}

  @Post("accept-invitation")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: "Accept a single-use institution administrator invitation" })
  accept(@Body() dto: AcceptInstitutionInvitationDto) { return this.service.acceptInstitutionInvitation(dto); }

  @Post("invitation-preview")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Check invitation details without consuming the one-time link" })
  preview(@Body() dto: PreviewInstitutionInvitationDto) { return this.service.previewInstitutionInvitation(dto.token); }
}
