import { ConfigService } from '@nestjs/config';
import { GuestOs } from '@prisma/client';
import { GuacTokenService } from './guac-token.service';

describe('GuacTokenService', () => {
  const validKey = '12345678901234567890123456789012';
  let service: GuacTokenService;

  beforeEach(() => {
    service = new GuacTokenService(
      new ConfigService({
        GUAC_CRYPT_KEY: validKey,
        GUAC_DRIVE_BASE_PATH: '/var/lib/cloud-app-stream/drives',
      }),
    );
  });

  it('encrypts and decrypts Windows RemoteApp RAIL token with isolated virtual drive', () => {
    const payload = service.buildConnectionPayload({
      userId: 'user_abc123',
      sessionId: 'sess_01',
      vmIp: '192.168.100.101',
      rdpPort: 3389,
      rdpUsername: 'appuser',
      rdpPassword: 'secret',
      guestOs: GuestOs.WINDOWS,
      remoteAppProgram: '||Photoshop',
      enableDrive: true,
    });

    const token = service.encryptToken(payload);
    const decoded = service.decryptToken(token);

    expect(decoded.connection.type).toBe('rdp');
    expect(decoded.connection.settings['remote-app']).toBe('||Photoshop');
    expect(decoded.connection.settings['enable-drive']).toBe(true);
    expect(decoded.connection.settings['drive-path']).toBe(
      '/var/lib/cloud-app-stream/drives/user_abc123',
    );
  });

  it('omits remote-app flag for Linux xrdp kiosk sessions', () => {
    const payload = service.buildConnectionPayload({
      userId: 'user_linux',
      sessionId: 'sess_02',
      vmIp: '192.168.100.102',
      rdpPort: 3389,
      rdpUsername: 'appuser',
      rdpPassword: 'secret',
      guestOs: GuestOs.LINUX,
      remoteAppProgram: '||ShouldBeIgnored',
      enableDrive: false,
    });

    expect(payload.connection.settings['remote-app']).toBeUndefined();
    expect(payload.connection.settings['enable-drive']).toBeUndefined();
  });

  it('throws if GUAC_CRYPT_KEY is not 32 bytes', () => {
    expect(() => new GuacTokenService(new ConfigService({ GUAC_CRYPT_KEY: 'too-short' }))).toThrow(
      /32 caracteres/,
    );
  });
});
