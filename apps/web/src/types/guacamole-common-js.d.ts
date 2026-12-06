declare module 'guacamole-common-js' {
  class WebSocketTunnel {
    constructor(tunnelUrl: string);
  }

  class Display {
    getElement(): HTMLElement;
    scale(scale: number): void;
    getWidth(): number;
    getHeight(): number;
  }

  class Mouse {
    constructor(element: HTMLElement);
    onmousedown: ((state: unknown) => void) | null;
    onmouseup: ((state: unknown) => void) | null;
    onmousemove: ((state: unknown) => void) | null;
  }

  class Keyboard {
    constructor(element: HTMLElement | Document);
    onkeydown: ((keysym: number) => boolean | void) | null;
    onkeyup: ((keysym: number) => void) | null;
  }

  class OutputStream {
    onack: ((status: { code: number; message?: string }) => void) | null;
  }

  class InputStream {
    onblob: ((data: string) => void) | null;
    onend: (() => void) | null;
  }

  class ArrayBufferWriter {
    constructor(stream: OutputStream);
    sendData(data: ArrayBuffer): void;
    sendEnd(): void;
    onack: ((status: { code: number; message?: string }) => void) | null;
  }

  class BlobReader {
    constructor(stream: InputStream, mimetype: string);
    onend: (() => void) | null;
    getBlob(): Blob;
  }

  class Client {
    constructor(tunnel: WebSocketTunnel);
    connect(data?: string): void;
    disconnect(): void;
    getDisplay(): Display;
    sendMouseState(state: unknown): void;
    sendKeyEvent(pressed: number, keysym: number): void;
    sendSize(width: number, height: number): void;
    createFileStream(mimetype: string, filename: string): OutputStream;
    onstatechange: ((state: number) => void) | null;
    onerror: ((status: { code: number; message?: string }) => void) | null;
    onfile: ((stream: InputStream, mimetype: string, filename: string) => void) | null;
  }

  const Guacamole: {
    WebSocketTunnel: typeof WebSocketTunnel;
    Client: typeof Client;
    Mouse: typeof Mouse;
    Keyboard: typeof Keyboard;
    ArrayBufferWriter: typeof ArrayBufferWriter;
    BlobReader: typeof BlobReader;
  };

  export default Guacamole;
}
