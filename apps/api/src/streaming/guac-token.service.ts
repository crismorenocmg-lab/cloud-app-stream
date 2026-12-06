import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as path from 'path';
import { GuestOs } from '@prisma/client';

export interface BuildGuacTokenInput {
  userId: string;
  sessionId: string;
  vmIp: string;
  rdpPort: number;
  rdpUsername: string;
  rdpPassword: string;
  guestOs: GuestOs;
  remoteAppProgram?: string | null;
  remoteAppDir?: string | null;
  enableDrive: boolean;
  width?: number;
  height?: number;
}

@Injectable()
export class GuacTokenService {
  private readonly cipher = 'AES-256-CBC';
  private readonly cryptKey: string;
  private readonly driveBasePath: string;

  constructor(private readonly config: ConfigService) {
    this.cryptKey =
      this.config.get<string>('GUAC_CRYPT_KEY') || '12345678901234567890123456789012';
    if (this.cryptKey.length !== 32) {
      throw new Error('GUAC_CRYPT_KEY debe tener exactamente 32 caracteres para AES-256-CBC.');
    }
    this.driveBasePath =
      this.config.get<string>('GUAC_DRIVE_BASE_PATH') || '/var/lib/cloud-app-stream/drives';
  }

  buildConnectionPayload(input: BuildGuacTokenInput) {
    const safeUserFolder = input.userId.replace(/[^a-zA-Z0-9_-]/g, '');
    const settings: Record<string, string | number | boolean> = {
      hostname: input.vmIp,
      port: input.rdpPort,
      username: input.rdpUsername,
      password: input.rdpPassword,
      security: 'any',
      'ignore-cert': true,
      'resize-method': 'display-update',
      'enable-wallpaper': false,
      'enable-theming': false,
      'enable-font-smoothing': true,
      'enable-audio-input': false,
      width: input.width || 1920,
      height: input.height || 1080,
      dpi: 96,
    };

    // Windows RemoteApp (RAIL): el usuario solo ve la ventana de la aplicación asignada
    if (input.guestOs === GuestOs.WINDOWS && input.remoteAppProgram) {
      settings['remote-app'] = input.remoteAppProgram;
      if (input.remoteAppDir) {
        settings['remote-app-dir'] = input.remoteAppDir;
      }
    }

    // Disco virtual RDP para transferencia drag-and-drop desde el navegador
    if (input.enableDrive) {
      settings['enable-drive'] = true;
      settings['create-drive-path'] = true;
      settings['drive-name'] = 'MisArchivosWeb';
      settings['drive-path'] = path.posix.join(this.driveBasePath, safeUserFolder);
    }

    return {
      connection: {
        type: 'rdp',
        settings,
      },
      meta: {
        sessionId: input.sessionId,
        userId: input.userId,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000, // Token efímero válido por 60 segundos
      },
    };
  }

  encryptToken(payload: ReturnType<GuacTokenService['buildConnectionPayload']>): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.cipher, Buffer.from(this.cryptKey, 'utf8'), iv);
    let encrypted = cipher.update(JSON.stringify(payload), 'utf8', 'base64');
    encrypted += cipher.final('base64');

    const data = {
      iv: iv.toString('base64'),
      value: encrypted,
    };

    return Buffer.from(JSON.stringify(data), 'utf8').toString('base64');
  }

  decryptToken(token: string): ReturnType<GuacTokenService['buildConnectionPayload']> {
    const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8')) as {
      iv: string;
      value: string;
    };
    const decipher = crypto.createDecipheriv(
      this.cipher,
      Buffer.from(this.cryptKey, 'utf8'),
      Buffer.from(decoded.iv, 'base64'),
    );
    let decrypted = decipher.update(decoded.value, 'base64', 'utf8');
    decrypted += decipher.final('utf8');
    return JSON.parse(decrypted);
  }
}
