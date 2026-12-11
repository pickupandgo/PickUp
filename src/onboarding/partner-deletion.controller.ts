import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { AdminOnly, CurrentIdentity, CurrentPrincipal, DriverOnly, IdentityOnly } from '../auth/decorators';
import type { Principal, SignedInIdentity } from '../auth/principal';
import { PartnerDeletionService } from './partner-deletion.service';

const reference = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,99}$/;

class VerifiedInboxRequest {
  @IsString()
  @Matches(reference)
  inboxReference!: string;

  @IsOptional()
  @IsString()
  @Matches(reference)
  providerReviewReference?: string;

  @IsIn([true])
  ownershipVerified!: true;
}

class ConfirmPartnerDeletion {
  @IsIn([true])
  confirmed!: true;
}

@Controller({ path: 'drivers/me/deletion', version: '1' })
export class DriverDeletionController {
  constructor(private readonly deletion: PartnerDeletionService) {}

  @Get()
  @IdentityOnly()
  @Header('Cache-Control', 'no-store')
  status(@CurrentIdentity() identity: SignedInIdentity) {
    return this.deletion.ownerStatus(identity);
  }

  @Post()
  @DriverOnly()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  request(@CurrentPrincipal() driver: Principal, @Body() _body: ConfirmPartnerDeletion) {
    return this.deletion.requestFromApp(driver);
  }
}

@AdminOnly()
@Controller({ path: 'admin/onboarding/drivers/:driverId/deletion', version: '1' })
export class PartnerDeletionController {
  constructor(private readonly deletion: PartnerDeletionService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  status(@Param('driverId', ParseUUIDPipe) driverId: string) {
    return this.deletion.status(driverId);
  }

  @Post()
  @HttpCode(200)
  record(
    @CurrentPrincipal() admin: Principal,
    @Param('driverId', ParseUUIDPipe) driverId: string,
    @Body() body: VerifiedInboxRequest,
  ) {
    return this.deletion.record(
      driverId,
      admin.userId,
      body.inboxReference,
      body.providerReviewReference,
    );
  }

  @Post('fulfill')
  @HttpCode(200)
  fulfill(
    @CurrentPrincipal() admin: Principal,
    @Param('driverId', ParseUUIDPipe) driverId: string,
    @Body() _body: ConfirmPartnerDeletion,
  ) {
    return this.deletion.fulfill(driverId, admin.userId);
  }
}
