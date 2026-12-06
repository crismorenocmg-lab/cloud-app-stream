import { Module } from '@nestjs/common';
import { GuacTokenService } from './guac-token.service';
import { GuacTunnelService } from './guac-tunnel.service';

@Module({
  providers: [GuacTokenService, GuacTunnelService],
  exports: [GuacTokenService],
})
export class StreamingModule {}
