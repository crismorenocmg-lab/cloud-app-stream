import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/auth.guards';
import { SessionsService } from './sessions.service';

class StartSessionDto {
  @IsOptional()
  @IsInt()
  @Min(800)
  @Max(3840)
  width?: number;

  @IsOptional()
  @IsInt()
  @Min(600)
  @Max(2160)
  height?: number;
}

class EndSessionDto {
  @IsOptional()
  @IsBoolean()
  shutdownVm?: boolean;
}

@UseGuards(JwtAuthGuard)
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Get('my-apps')
  getMyApps(@Req() req: { user: { userId: string } }) {
    return this.sessionsService.getUserAppsWithStatus(req.user.userId);
  }

  @Post('start/:assignmentId')
  startSession(
    @Req() req: { user: { userId: string } },
    @Param('assignmentId') assignmentId: string,
    @Body() dto: StartSessionDto,
  ) {
    return this.sessionsService.startSession(req.user.userId, assignmentId, dto.width, dto.height);
  }

  @Post(':sessionId/heartbeat')
  heartbeat(
    @Req() req: { user: { userId: string } },
    @Param('sessionId') sessionId: string,
  ) {
    return this.sessionsService.heartbeat(req.user.userId, sessionId);
  }

  @Post(':sessionId/end')
  endSession(
    @Req() req: { user: { userId: string } },
    @Param('sessionId') sessionId: string,
    @Body() dto: EndSessionDto,
  ) {
    return this.sessionsService.endSession(req.user.userId, sessionId, dto.shutdownVm ?? true);
  }
}
