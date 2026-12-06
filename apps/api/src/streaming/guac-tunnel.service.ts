import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const GuacamoleLite = require('guacamole-lite');

@Injectable()
export class GuacTunnelService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GuacTunnelService.name);
  private guacServer: { close?: () => void } | null = null;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    const wsPort = Number(this.config.get<string>('GUAC_WS_PORT') || 8080);
    const guacdHost = this.config.get<string>('GUACD_HOST') || '127.0.0.1';
    const guacdPort = Number(this.config.get<string>('GUACD_PORT') || 4822);
    const cryptKey =
      this.config.get<string>('GUAC_CRYPT_KEY') || '12345678901234567890123456789012';

    const websocketOptions = {
      port: wsPort,
    };

    const guacdOptions = {
      host: guacdHost,
      port: guacdPort,
    };

    const clientOptions = {
      crypt: {
        cypher: 'AES-256-CBC',
        key: cryptKey,
      },
      log: {
        level: 'ERRORS',
      },
      allowedUnencryptedConnectionSettings: {
        rdp: ['width', 'height', 'dpi'],
      },
    };

    this.guacServer = new GuacamoleLite(websocketOptions, guacdOptions, clientOptions);
    this.logger.log(
      `Túnel WebSocket guacamole-lite escuchando en ws://0.0.0.0:${wsPort} -> guacd (${guacdHost}:${guacdPort})`,
    );
  }

  onModuleDestroy() {
    if (this.guacServer && typeof this.guacServer.close === 'function') {
      this.guacServer.close();
    }
  }
}
